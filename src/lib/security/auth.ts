import { createHash, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import type { NextRequest } from 'next/server';
import { query } from '@/db/pool';

export const SESSION_COOKIE_NAME = 'cc_session';
const SESSION_TTL_DAYS = 14;

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  isOwner: boolean;
  mfaEnabled: boolean;
  sessionId: string;
  permissions: string[];
}

export function hashSessionToken(rawToken: string): string {
  return createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

export async function createSession(params: {
  userId: string;
  deviceLabel?: string;
  userAgent?: string | null;
  ipAddress?: string | null;
}): Promise<{ rawToken: string; sessionId: string; expiresAt: Date }> {
  const rawToken = randomBytes(32).toString('base64url');
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);

  const res = await query<{ id: string }>(
    `INSERT INTO user_sessions (
       user_id, token_hash, device_label, user_agent, ip_address, expires_at
     ) VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id`,
    [
      params.userId,
      tokenHash,
      params.deviceLabel ?? 'Web / Mobile PWA',
      params.userAgent ?? null,
      params.ipAddress ?? null,
      expiresAt.toISOString(),
    ],
  );

  await query('UPDATE users SET last_login_at = NOW(), updated_at = NOW() WHERE id = $1', [
    params.userId,
  ]);

  return { rawToken, sessionId: res.rows[0]!.id, expiresAt };
}

export async function getSessionUserByToken(rawToken: string): Promise<AuthenticatedUser | null> {
  if (!rawToken) return null;
  const tokenHash = hashSessionToken(rawToken);

  const res = await query<{
    id: string;
    email: string;
    full_name: string;
    is_owner: boolean;
    mfa_enabled: boolean;
    session_id: string;
  }>(
    `SELECT u.id, u.email, u.full_name, u.is_owner, u.mfa_enabled, s.id AS session_id
     FROM user_sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1
       AND s.revoked_at IS NULL
       AND s.expires_at > NOW()
       AND u.is_active = TRUE
     LIMIT 1`,
    [tokenHash],
  );

  const user = res.rows[0];
  if (!user) return null;

  const permRes = await query<{ code: string }>(
    `SELECT DISTINCT p.code
     FROM permissions p
     JOIN role_permissions rp ON rp.permission_id = p.id
     JOIN user_roles ur ON ur.role_id = rp.role_id
     WHERE ur.user_id = $1`,
    [user.id],
  );

  await query('UPDATE user_sessions SET last_seen_at = NOW() WHERE id = $1', [user.session_id]);

  return {
    id: user.id,
    email: user.email,
    fullName: user.full_name,
    isOwner: user.is_owner,
    mfaEnabled: user.mfa_enabled,
    sessionId: user.session_id,
    permissions: permRes.rows.map((r) => r.code),
  };
}

export async function getCurrentSessionUser(request?: NextRequest): Promise<AuthenticatedUser | null> {
  if (request) {
    const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
    if (!token) return null;
    return getSessionUserByToken(token);
  }
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return getSessionUserByToken(token);
}

export function hasPermission(user: AuthenticatedUser, permissionCode: string): boolean {
  if (user.isOwner) return true;
  return user.permissions.includes(permissionCode);
}

export async function revokeSessionByToken(rawToken: string): Promise<void> {
  const tokenHash = hashSessionToken(rawToken);
  await query('UPDATE user_sessions SET revoked_at = NOW() WHERE token_hash = $1', [tokenHash]);
}

export async function revokeSessionById(sessionId: string, ownerUserId: string): Promise<boolean> {
  const res = await query(
    `UPDATE user_sessions
     SET revoked_at = NOW()
     WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL`,
    [sessionId, ownerUserId],
  );
  return (res.rowCount ?? 0) > 0;
}

export async function listActiveSessions(ownerUserId: string) {
  const res = await query<{
    id: string;
    device_label: string | null;
    user_agent: string | null;
    ip_address: string | null;
    last_seen_at: string;
    expires_at: string;
    created_at: string;
  }>(
    `SELECT id, device_label, user_agent, ip_address, last_seen_at, expires_at, created_at
     FROM user_sessions
     WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > NOW()
     ORDER BY last_seen_at DESC`,
    [ownerUserId],
  );
  return res.rows;
}

export function getClientIp(request: NextRequest): string {
  const fwd = request.headers.get('x-forwarded-for');
  if (fwd) {
    return fwd.split(',')[0]?.trim() || 'unknown';
  }
  return request.headers.get('x-real-ip') ?? 'localhost';
}
