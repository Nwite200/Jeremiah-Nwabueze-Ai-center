import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getClientIp, getCurrentSessionUser } from '@/lib/security/auth';
import { validateSameOrigin } from '@/lib/security/csrf';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { recordAuditLog } from '@/lib/security/audit';
import { publishLinkedInPost } from '@/lib/social/linkedin';

const schema = z.object({ text: z.string().trim().min(1).max(3000) });

export async function POST(request: NextRequest) {
  if (!validateSameOrigin(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }
  const user = await getCurrentSessionUser(request);
  if (!user) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });

  const limit = checkRateLimit({ key: `linkedin-publish:${user.id}`, limit: 10, windowMs: 60_000 });
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `Please wait ${limit.retryAfterSeconds}s before publishing again.` },
      { status: 429 },
    );
  }

  let body: z.infer<typeof schema>;
  try {
    body = schema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: 'Post must be 1–3000 characters.' }, { status: 400 });
  }

  try {
    const result = await publishLinkedInPost({ ownerUserId: user.id, text: body.text });
    await recordAuditLog({
      actorUserId: user.id,
      action: 'social.linkedin.publish',
      resourceType: 'social_post',
      resourceId: result.logId,
      outcome: 'allowed',
      ipAddress: getClientIp(request),
      details: { mock: result.mock, externalId: result.externalId },
    });
    return NextResponse.json({ result }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'LinkedIn publish failed.';
    return NextResponse.json({ error: message.slice(0, 300) }, { status: 502 });
  }
}
