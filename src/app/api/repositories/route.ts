import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { query } from '@/db/pool';
import { getClientIp, getCurrentSessionUser, hasPermission } from '@/lib/security/auth';
import { validateSameOrigin } from '@/lib/security/csrf';
import { recordAuditLog } from '@/lib/security/audit';
import { registerRepository, WorkDepartmentError } from '@/lib/work/service';

const registerSchema = z.object({
  connectionId: z.string().uuid().optional(),
  projectId: z.string().uuid().optional(),
  repository: z.string().min(3).max(200),
  defaultBranch: z.string().min(1).max(200).optional(),
});

export async function GET(request: NextRequest) {
  const user = await getCurrentSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const res = await query<{
    id: string;
    project_id: string;
    project_name: string;
    provider: string;
    repo_owner: string;
    repo_name: string;
    repo_url: string;
    default_branch: string;
    is_private: boolean;
    connection_id: string | null;
    last_synced_at: string | null;
    created_at: string;
  }>(
    `SELECT r.id, r.project_id, p.name AS project_name, r.provider, r.repo_owner, r.repo_name,
            r.repo_url, r.default_branch, r.is_private, r.connection_id, r.last_synced_at, r.created_at
     FROM repositories r
     JOIN projects p ON p.id = r.project_id
     WHERE r.owner_user_id = $1
     ORDER BY r.created_at DESC`,
    [user.id],
  );

  return NextResponse.json({ repositories: res.rows });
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

  let body: z.infer<typeof registerSchema>;
  try {
    body = registerSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: 'Provide a valid owner/name repository reference.' }, { status: 400 });
  }

  try {
    const result = await registerRepository({
      ownerUserId: user.id,
      connectionId: body.connectionId,
      projectId: body.projectId,
      repository: body.repository,
      defaultBranch: body.defaultBranch,
    });

    await recordAuditLog({
      actorUserId: user.id,
      action: 'repository.link',
      resourceType: 'repository',
      resourceId: result.repositoryId,
      outcome: 'allowed',
      ipAddress: getClientIp(request),
      details: { projectId: result.projectId, repository: result.repository.fullName },
    });

    return NextResponse.json(
      {
        repositoryId: result.repositoryId,
        projectId: result.projectId,
        repository: result.repository,
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof WorkDepartmentError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const message = error instanceof Error ? error.message : 'Repository registration failed.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
