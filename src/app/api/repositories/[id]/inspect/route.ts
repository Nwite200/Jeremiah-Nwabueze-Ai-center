import { NextRequest, NextResponse } from 'next/server';
import { getClientIp, getCurrentSessionUser, hasPermission } from '@/lib/security/auth';
import { validateSameOrigin } from '@/lib/security/csrf';
import { recordAuditLog } from '@/lib/security/audit';
import { inspectRepository, WorkDepartmentError } from '@/lib/work/service';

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
  if (!hasPermission(user, 'work.repo.read')) {
    return NextResponse.json({ error: 'Permission denied.' }, { status: 403 });
  }

  const { id } = await context.params;

  try {
    const profile = await inspectRepository({ repositoryId: id, ownerUserId: user.id });

    await recordAuditLog({
      actorUserId: user.id,
      action: 'repository.inspect',
      resourceType: 'repository',
      resourceId: id,
      outcome: 'allowed',
      ipAddress: getClientIp(request),
      details: {
        fileCount: profile.fileCount,
        frameworks: profile.detectedStack.frameworks,
        riskNotes: profile.riskNotes.length,
      },
    });

    return NextResponse.json({ profile });
  } catch (error) {
    if (error instanceof WorkDepartmentError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const message = error instanceof Error ? error.message : 'Repository inspection failed.';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
