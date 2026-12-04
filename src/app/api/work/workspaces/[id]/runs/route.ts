import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { query } from '@/db/pool';
import { getClientIp, getCurrentSessionUser, hasPermission } from '@/lib/security/auth';
import { validateSameOrigin } from '@/lib/security/csrf';
import { recordAuditLog } from '@/lib/security/audit';
import { runWorkspaceCommandByKind, WorkDepartmentError } from '@/lib/work/service';

const runSchema = z.object({
  commandKind: z.enum(['install', 'build', 'test', 'lint', 'typecheck']),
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

  const runsRes = await query<{
    id: string;
    command_kind: string;
    command_display: string;
    status: string;
    exit_code: number | null;
    stdout_excerpt: string | null;
    stderr_excerpt: string | null;
    duration_ms: number | null;
    created_at: string;
  }>(
    `SELECT r.id, r.command_kind, r.command_display, r.status, r.exit_code,
            r.stdout_excerpt, r.stderr_excerpt, r.duration_ms, r.created_at
     FROM workspace_command_runs r
     JOIN execution_workspaces w ON w.id = r.workspace_id
     JOIN projects p ON p.id = w.project_id
     WHERE r.workspace_id = $1 AND p.owner_user_id = $2
     ORDER BY r.created_at DESC LIMIT 30`,
    [id, user.id],
  );

  return NextResponse.json({ runs: runsRes.rows });
}

export async function POST(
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
  let body: z.infer<typeof runSchema>;
  try {
    body = runSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: 'Unsupported workspace command kind.' }, { status: 400 });
  }

  try {
    const result = await runWorkspaceCommandByKind({
      ownerUserId: user.id,
      workspaceId: id,
      commandKind: body.commandKind,
    });

    await recordAuditLog({
      actorUserId: user.id,
      action: 'workspace.command.run',
      resourceType: 'workspace_command_run',
      resourceId: result.run.id,
      outcome: result.run.status === 'passed' ? 'allowed' : 'failed',
      ipAddress: getClientIp(request),
      details: {
        workspaceId: id,
        commandKind: body.commandKind,
        command: result.run.command_display,
        exitCode: result.run.exit_code,
      },
    });

    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    if (error instanceof WorkDepartmentError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const message = error instanceof Error ? error.message : 'Workspace command failed.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
