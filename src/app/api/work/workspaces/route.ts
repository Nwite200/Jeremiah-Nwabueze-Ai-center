import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getClientIp, getCurrentSessionUser, hasPermission } from '@/lib/security/auth';
import { validateSameOrigin } from '@/lib/security/csrf';
import { recordAuditLog } from '@/lib/security/audit';
import {
  createWorkspace,
  listWorkspaces,
  WorkDepartmentError,
} from '@/lib/work/service';

const createSchema = z.object({
  projectId: z.string().uuid(),
  repositoryId: z.string().uuid().optional(),
  branchName: z.string().min(1).max(200),
  baseBranch: z.string().min(1).max(200).optional(),
  initialize: z.enum(['empty', 'clone']).optional(),
  taskId: z.string().uuid().optional(),
});

export async function GET(request: NextRequest) {
  const user = await getCurrentSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  const workspaces = await listWorkspaces(user.id, 30);
  return NextResponse.json({ workspaces });
}

export async function POST(request: NextRequest) {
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

  let body: z.infer<typeof createSchema>;
  try {
    body = createSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: 'Invalid workspace creation payload.' }, { status: 400 });
  }

  try {
    const workspace = await createWorkspace({
      ownerUserId: user.id,
      projectId: body.projectId,
      repositoryId: body.repositoryId,
      branchName: body.branchName,
      baseBranch: body.baseBranch,
      initialize: body.initialize ?? 'empty',
      taskId: body.taskId,
    });

    await recordAuditLog({
      actorUserId: user.id,
      action: 'workspace.create',
      resourceType: 'execution_workspace',
      resourceId: workspace.id,
      outcome: 'allowed',
      ipAddress: getClientIp(request),
      details: {
        projectId: body.projectId,
        branchName: workspace.branch_name,
        initialize: body.initialize ?? 'empty',
      },
    });

    return NextResponse.json({ workspace }, { status: 201 });
  } catch (error) {
    if (error instanceof WorkDepartmentError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const message = error instanceof Error ? error.message : 'Workspace creation failed.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
