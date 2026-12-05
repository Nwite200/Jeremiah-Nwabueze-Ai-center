import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { query } from '@/db/pool';
import { verifyPassword } from '@/lib/security/password';
import { createSession, getClientIp, SESSION_COOKIE_NAME } from '@/lib/security/auth';
import { validateSameOrigin } from '@/lib/security/csrf';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { recordAuditLog, recordSecurityEvent } from '@/lib/security/audit';

const loginSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(1).max(200),
  deviceLabel: z.string().max(80).optional(),
});

export async function POST(request: NextRequest) {
  if (!validateSameOrigin(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const ip = getClientIp(request);
  const rate = checkRateLimit({
    key: `login:${ip}`,
    limit: 10,
    windowMs: 15 * 60 * 1000,
  });

  if (!rate.allowed) {
    await recordSecurityEvent({
      eventType: 'login_rate_limited',
      severity: 'high',
      sourceIp: ip,
      summary: `Login rate limit exceeded from IP ${ip}.`,
    });
    return NextResponse.json(
      { error: `Too many login attempts. Retry in ${rate.retryAfterSeconds}s.` },
      { status: 429 },
    );
  }

  let parsedBody: z.infer<typeof loginSchema>;
  try {
    parsedBody = loginSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: 'Invalid email or password format.' }, { status: 400 });
  }

  const email = parsedBody.email.trim().toLowerCase();
  const userRes = await query<{
    id: string;
    email: string;
    full_name: string;
    password_hash: string;
    is_owner: boolean;
    is_active: boolean;
  }>(
    `SELECT id, email, full_name, password_hash, is_owner, is_active
     FROM users WHERE LOWER(email) = $1 LIMIT 1`,
    [email],
  );

  const user = userRes.rows[0];
  const valid = user && user.is_active && (await verifyPassword(parsedBody.password, user.password_hash));

  if (!valid) {
    await recordAuditLog({
      actorUserId: user?.id ?? null,
      action: 'auth.login',
      resourceType: 'user_session',
      outcome: 'denied',
      ipAddress: ip,
      details: { email },
    });
    await recordSecurityEvent({
      userId: user?.id ?? null,
      eventType: 'failed_login',
      severity: 'medium',
      sourceIp: ip,
      summary: `Failed sign-in attempt for ${email}.`,
    });
    return NextResponse.json({ error: 'Invalid credentials.' }, { status: 401 });
  }

  const session = await createSession({
    userId: user.id,
    deviceLabel: parsedBody.deviceLabel ?? 'Command Centre Browser',
    userAgent: request.headers.get('user-agent'),
    ipAddress: ip,
  });

  await recordAuditLog({
    actorUserId: user.id,
    action: 'auth.login',
    resourceType: 'user_session',
    resourceId: session.sessionId,
    outcome: 'allowed',
    ipAddress: ip,
  });

  const response = NextResponse.json({
    user: {
      id: user.id,
      email: user.email,
      fullName: user.full_name,
      isOwner: user.is_owner,
    },
  });

  const secureCookie =
    request.headers.get('x-forwarded-proto') === 'https' ||
    request.nextUrl.protocol === 'https:';

  response.cookies.set(SESSION_COOKIE_NAME, session.rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: secureCookie,
    path: '/',
    expires: session.expiresAt,
  });

  return response;
}
