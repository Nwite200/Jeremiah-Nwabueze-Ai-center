import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { query } from '@/db/pool';
import { getClientIp, getCurrentSessionUser, hasPermission } from '@/lib/security/auth';
import { validateSameOrigin } from '@/lib/security/csrf';
import { recordAuditLog } from '@/lib/security/audit';
import { updateProjectProfileCommands } from '@/lib/work/service';

const updateSchema = z.object({
  buildCommand: z.string().max(500).nullable().optional(),
  testCommand: z.string().max(500).nullable().optional(),
  lintCommand: z.string().max(500).nullable().optional(),
  instructions: z.string().max(4000).nullable().optional(),
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const { id } = await context.params;
  const projectRes = await query<{
    id: string;
    name: string;
    slug: string;
    description: string | null;
    status: string;
    created_at: string;
    profile: Record<string, unknown> | null;
  }>(
    `SELECT p.id, p.name, p.slug, p.description, p.status, p.created_at,
            pp.intelligence_profile AS profile
     FROM projects p
     LEFT JOIN project_profiles pp ON pp.project_id = p.id
     WHERE p.id = $1 AND p.owner_user_id = $2`,
    [id, user.id],
  );

  const project = projectRes.rows[0];
  if (!project) return NextResponse.json({ error: 'Project not found.' }, { status: 404 });

  const [reposRes, workspacesRes] = await Promise.all([
    query<{
      id: string;
      provider: string;
      repo_owner: string;
      repo_name: string;
      repo_url: string;
      default_branch: string;
      last_synced_at: string | null;
    }>(
      `SELECT id, provider, repo_owner, repo_name, repo_url, default_branch, last_synced_at
       FROM repositories WHERE project_id = $1 AND owner_user_id = $2 ORDER BY created_at ASC`,
      [id, user.id],
    ),
    query<{
      id: string;
      branch_name: string;
      base_branch: string;
      status: string;
      workspace_type: string;
      last_used_at: string | null;
      created_at: string;
    }>(
      `SELECT id, branch_name, base_branch, status, workspace_type, last_used_at, created_at
       FROM execution_workspaces WHERE project_id = $1 ORDER BY created_at DESC LIMIT 10`,
      [id],
    ),
  ]);

  return NextResponse.json({
    project,
    repositories: reposRes.rows,
    workspaces: workspacesRes.rows,
  });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  if (!validateSameOrigin(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }
  const user = await getCurrentSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  if (!hasPermission(user, 'work.code.modify')) {
    return NextResponse.json({ error: 'Permission denied.' }, { status: 403 });
  }

  const { id } = await context.params;
  let body: z.infer<typeof updateSchema>;
  try {
    body = updateSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: 'Invalid profile update payload.' }, { status: 400 });
  }

  const ok = await updateProjectProfileCommands({
    ownerUserId: user.id,
    projectId: id,
    buildCommand: body.buildCommand,
    testCommand: body.testCommand,
    lintCommand: body.lintCommand,
    instructions: body.instructions,
  });

  if (!ok) {
    return NextResponse.json({ error: 'Project profile not found.' }, { status: 404 });
  }

  await recordAuditLog({
    actorUserId: user.id,
    action: 'project.profile.update',
    resourceType: 'project_profile',
    resourceId: id,
    outcome: 'allowed',
    ipAddress: getClientIp(request),
    details: body,
  });

  return NextResponse.json({ ok: true });
}
