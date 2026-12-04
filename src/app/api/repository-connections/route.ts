import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { query } from '@/db/pool';
import { getClientIp, getCurrentSessionUser, hasPermission } from '@/lib/security/auth';
import { validateSameOrigin } from '@/lib/security/csrf';
import { recordAuditLog } from '@/lib/security/audit';
import {
  connectGitHubToken,
  listRepositoryConnections,
  WorkDepartmentError,
} from '@/lib/work/service';

const connectSchema = z.object({
  token: z.string().min(20).max(500),
  accountLogin: z.string().min(1).max(100).optional(),
});

export async function GET(request: NextRequest) {
  const user = await getCurrentSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const connections = await listRepositoryConnections(user.id);
  return NextResponse.json({ connections });
}

export async function POST(request: NextRequest) {
  if (!validateSameOrigin(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }
  const user = await getCurrentSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  if (!hasPermission(user, 'work.repo.read')) {
    return NextResponse.json({ error: 'Permission denied.' }, { status: 403 });
  }

  let body: z.infer<typeof connectSchema>;
  try {
    body = connectSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: 'A valid GitHub token is required.' }, { status: 400 });
  }

  try {
    const connection = await connectGitHubToken({
      ownerUserId: user.id,
      token: body.token,
      accountLogin: body.accountLogin,
    });

    await recordAuditLog({
      actorUserId: user.id,
      action: 'repository.connection.create',
      resourceType: 'repository_connection',
      resourceId: connection.id,
      outcome: 'allowed',
      ipAddress: getClientIp(request),
      details: { provider: 'github', accountLogin: connection.accountLogin },
    });

    return NextResponse.json({ connection }, { status: 201 });
  } catch (error) {
    if (error instanceof WorkDepartmentError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: 'Could not validate the GitHub connection.' }, { status: 502 });
  }
}

export async function DELETE(request: NextRequest) {
  if (!validateSameOrigin(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }
  const user = await getCurrentSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const id = request.nextUrl.searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'Connection id required.' }, { status: 400 });

  const res = await query(
    `UPDATE repository_connections
     SET status = 'revoked', updated_at = NOW()
     WHERE id = $1 AND owner_user_id = $2 AND status <> 'revoked'`,
    [id, user.id],
  );

  await recordAuditLog({
    actorUserId: user.id,
    action: 'repository.connection.revoke',
    resourceType: 'repository_connection',
    resourceId: id,
    outcome: (res.rowCount ?? 0) > 0 ? 'allowed' : 'failed',
    ipAddress: getClientIp(request),
  });

  return NextResponse.json({ ok: (res.rowCount ?? 0) > 0 });
}
