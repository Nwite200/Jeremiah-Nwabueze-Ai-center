import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getClientIp, getCurrentSessionUser, hasPermission } from '@/lib/security/auth';
import { validateSameOrigin } from '@/lib/security/csrf';
import { recordAuditLog } from '@/lib/security/audit';
import {
  createCodeChangeDraft,
  listCodeChanges,
  WorkDepartmentError,
} from '@/lib/work/service';

const createSchema = z.object({
  projectId: z.string().uuid(),
  repositoryId: z.string().uuid(),
  workspaceId: z.string().uuid().optional(),
  title: z.string().min(3).max(240),
  summary: z.string().max(4000).optional(),
  branchName: z.string().min(1).max(200),
  baseBranch: z.string().min(1).max(200).optional(),
  files: z
    .array(
      z.object({
        path: z.string().min(1).max(400),
        content: z.string().max(200_000),
      }),
    )
    .min(1)
    .max(25),
});

export async function GET(request: NextRequest) {
  const user = await getCurrentSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  const changes = await listCodeChanges(user.id, 30);
  return NextResponse.json({ changes });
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
    return NextResponse.json({ error: 'Invalid code change payload.' }, { status: 400 });
  }

  try {
    const change = await createCodeChangeDraft({
      ownerUserId: user.id,
      projectId: body.projectId,
      repositoryId: body.repositoryId,
      workspaceId: body.workspaceId,
      title: body.title,
      summary: body.summary ?? '',
      branchName: body.branchName,
      baseBranch: body.baseBranch,
      files: body.files,
    });

    await recordAuditLog({
      actorUserId: user.id,
      action: 'code_change.create',
      resourceType: 'code_change_set',
      resourceId: change.id,
      outcome: 'allowed',
      ipAddress: getClientIp(request),
      details: { files: body.files.map((file) => file.path), branchName: body.branchName },
    });

    return NextResponse.json({ change }, { status: 201 });
  } catch (error) {
    if (error instanceof WorkDepartmentError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const message = error instanceof Error ? error.message : 'Could not create code change.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
