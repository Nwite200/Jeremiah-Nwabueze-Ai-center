import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { query } from '@/db/pool';
import {
  getClientIp,
  getCurrentSessionUser,
  hasPermission,
  listActiveSessions,
  revokeSessionById,
} from '@/lib/security/auth';
import { validateSameOrigin } from '@/lib/security/csrf';
import { recordAuditLog } from '@/lib/security/audit';
import { getBudgetPolicy } from '@/lib/budget/controller';

const settingsPatchSchema = z.object({
  timezone: z.string().min(3).max(64).optional(),
  theme: z.enum(['dark', 'light', 'system']).optional(),
  voiceEnabled: z.boolean().optional(),
  pushNotificationsEnabled: z.boolean().optional(),
  emailDigestEnabled: z.boolean().optional(),
  dailyReportHour: z.number().int().min(0).max(23).optional(),
  autoPublishLevel1: z.boolean().optional(),
  requireProdDeployApproval: z.boolean().optional(),
  revokeSessionId: z.string().uuid().optional(),
});

export async function GET(request: NextRequest) {
  const user = await getCurrentSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const [settingsRes, budget, sessions, providersRes] = await Promise.all([
    query<{
      timezone: string;
      theme: 'dark' | 'light' | 'system';
      voice_enabled: boolean;
      push_notifications_enabled: boolean;
      email_digest_enabled: boolean;
      daily_report_hour: number;
      auto_publish_level1: boolean;
      require_prod_deploy_approval: boolean;
    }>('SELECT * FROM user_settings WHERE user_id = $1', [user.id]),
    getBudgetPolicy(user.id),
    listActiveSessions(user.id),
    query<{
      id: string;
      slug: string;
      display_name: string;
      is_free_tier_eligible: boolean;
      is_enabled: boolean;
      paid_fallback_blocked: boolean;
    }>(
      `SELECT id, slug, display_name, is_free_tier_eligible, is_enabled, paid_fallback_blocked
       FROM ai_providers WHERE owner_user_id = $1 ORDER BY slug`,
      [user.id],
    ),
  ]);

  const s = settingsRes.rows[0];
  return NextResponse.json({
    settings: {
      timezone: s?.timezone ?? 'Africa/Lagos',
      theme: s?.theme ?? 'dark',
      voiceEnabled: s?.voice_enabled ?? true,
      pushNotificationsEnabled: s?.push_notifications_enabled ?? true,
      emailDigestEnabled: s?.email_digest_enabled ?? true,
      dailyReportHour: s?.daily_report_hour ?? 20,
      autoPublishLevel1: s?.auto_publish_level1 ?? true,
      requireProdDeployApproval: s?.require_prod_deploy_approval ?? true,
    },
    budget,
    sessions: sessions.map((sess) => ({
      ...sess,
      isCurrent: sess.id === user.sessionId,
    })),
    aiProviders: providersRes.rows,
  });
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

  let body: z.infer<typeof settingsPatchSchema>;
  try {
    body = settingsPatchSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: 'Invalid settings payload.' }, { status: 400 });
  }

  const ip = getClientIp(request);

  if (body.revokeSessionId) {
    const revoked = await revokeSessionById(body.revokeSessionId, user.id);
    await recordAuditLog({
      actorUserId: user.id,
      action: 'security.session.revoke',
      resourceType: 'user_session',
      resourceId: body.revokeSessionId,
      outcome: revoked ? 'allowed' : 'failed',
      ipAddress: ip,
    });
    return NextResponse.json({ ok: revoked });
  }

  await query(
    `UPDATE user_settings SET
       timezone = COALESCE($2, timezone),
       theme = COALESCE($3, theme),
       voice_enabled = COALESCE($4, voice_enabled),
       push_notifications_enabled = COALESCE($5, push_notifications_enabled),
       email_digest_enabled = COALESCE($6, email_digest_enabled),
       daily_report_hour = COALESCE($7, daily_report_hour),
       auto_publish_level1 = COALESCE($8, auto_publish_level1),
       require_prod_deploy_approval = COALESCE($9, require_prod_deploy_approval),
       updated_at = NOW()
     WHERE user_id = $1`,
    [
      user.id,
      body.timezone ?? null,
      body.theme ?? null,
      body.voiceEnabled ?? null,
      body.pushNotificationsEnabled ?? null,
      body.emailDigestEnabled ?? null,
      body.dailyReportHour ?? null,
      body.autoPublishLevel1 ?? null,
      body.requireProdDeployApproval ?? null,
    ],
  );

  await recordAuditLog({
    actorUserId: user.id,
    action: 'system.settings.update',
    resourceType: 'user_settings',
    resourceId: user.id,
    outcome: 'allowed',
    ipAddress: ip,
    details: body,
  });

  return NextResponse.json({ ok: true });
}
