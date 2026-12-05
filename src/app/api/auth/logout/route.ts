import { NextRequest, NextResponse } from 'next/server';
import {
  getClientIp,
  getCurrentSessionUser,
  revokeSessionByToken,
  SESSION_COOKIE_NAME,
} from '@/lib/security/auth';
import { validateSameOrigin } from '@/lib/security/csrf';
import { recordAuditLog } from '@/lib/security/audit';

export async function POST(request: NextRequest) {
  if (!validateSameOrigin(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const user = await getCurrentSessionUser(request);
  const rawToken = request.cookies.get(SESSION_COOKIE_NAME)?.value;

  if (rawToken) {
    await revokeSessionByToken(rawToken);
  }

  if (user) {
    await recordAuditLog({
      actorUserId: user.id,
      action: 'auth.logout',
      resourceType: 'user_session',
      resourceId: user.sessionId,
      outcome: 'allowed',
      ipAddress: getClientIp(request),
    });
  }

  const response = NextResponse.json({ ok: true });
  const secureCookie =
    request.headers.get('x-forwarded-proto') === 'https' ||
    request.nextUrl.protocol === 'https:';

  response.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: secureCookie,
    path: '/',
    maxAge: 0,
  });
  return response;
}
