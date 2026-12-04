import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { query } from '@/db/pool';
import { getClientIp, getCurrentSessionUser, hasPermission } from '@/lib/security/auth';
import { validateSameOrigin } from '@/lib/security/csrf';
import { storeEncryptedSecret } from '@/lib/security/vault';
import { recordAuditLog } from '@/lib/security/audit';
import { getBudgetPolicy } from '@/lib/budget/controller';

const updateProviderSchema = z.object({
  slug: z.enum(['gemini', 'openai', 'anthropic']),
  apiKey: z.string().min(10).max(500).optional(),
  isEnabled: z.boolean().optional(),
});

export async function GET(request: NextRequest) {
  const user = await getCurrentSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const res = await query<{
    id: string;
    slug: string;
    display_name: string;
    is_free_tier_eligible: boolean;
    is_enabled: boolean;
    paid_fallback_blocked: boolean;
    has_secret: boolean;
  }>(
    `SELECT id, slug, display_name, is_free_tier_eligible, is_enabled,
            paid_fallback_blocked, (secret_id IS NOT NULL) AS has_secret
     FROM ai_providers
     WHERE owner_user_id = $1
     ORDER BY is_free_tier_eligible DESC, slug ASC`,
    [user.id],
  );

  return NextResponse.json({ providers: res.rows });
}

export async function PATCH(request: NextRequest) {
  if (!validateSameOrigin(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }
  const user = await getCurrentSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  if (!hasPermission(user, 'system.settings.manage')) {
    return NextResponse.json({ error: 'Permission denied.' }, { status: 403 });
  }

  let body: z.infer<typeof updateProviderSchema>;
  try {
    body = updateProviderSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: 'Invalid provider update payload.' }, { status: 400 });
  }

  const providerRes = await query<{
    id: string;
    is_free_tier_eligible: boolean;
    secret_id: string | null;
  }>(
    'SELECT id, is_free_tier_eligible, secret_id FROM ai_providers WHERE owner_user_id = $1 AND slug = $2',
    [user.id, body.slug],
  );

  const provider = providerRes.rows[0];
  if (!provider) {
    return NextResponse.json({ error: 'Provider not found.' }, { status: 404 });
  }

  const budget = await getBudgetPolicy(user.id);
  if (body.isEnabled && !provider.is_free_tier_eligible && budget.monthlyLimitNgn <= 0) {
    return NextResponse.json(
      {
        error: `Cannot enable ${body.slug}: Zero-Budget Policy (₦0) blocks paid API providers.`,
      },
      { status: 402 },
    );
  }

  let newSecretId = provider.secret_id;
  if (body.apiKey) {
    newSecretId = await storeEncryptedSecret({
      ownerUserId: user.id,
      scope: `ai_provider:${body.slug}`,
      label: `${body.slug} API Key`,
      plaintext: body.apiKey.trim(),
    });
  }

  await query(
    `UPDATE ai_providers
     SET secret_id = COALESCE($2, secret_id),
         is_enabled = COALESCE($3, is_enabled),
         updated_at = NOW()
     WHERE id = $1`,
    [provider.id, newSecretId, body.isEnabled ?? null],
  );

  await recordAuditLog({
    actorUserId: user.id,
    action: 'ai.provider.update',
    resourceType: 'ai_provider',
    resourceId: provider.id,
    outcome: 'allowed',
    ipAddress: getClientIp(request),
    details: { slug: body.slug, updatedKey: Boolean(body.apiKey), isEnabled: body.isEnabled },
  });

  return NextResponse.json({ ok: true });
}
