import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentSessionUser, hasPermission } from '@/lib/security/auth';
import { validateSameOrigin } from '@/lib/security/csrf';
import { discoverRepositories, WorkDepartmentError } from '@/lib/work/service';

const discoverSchema = z.object({
  connectionId: z.string().uuid(),
});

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

  let body: z.infer<typeof discoverSchema>;
  try {
    body = discoverSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: 'A repository connection id is required.' }, { status: 400 });
  }

  try {
    const repositories = await discoverRepositories({
      ownerUserId: user.id,
      connectionId: body.connectionId,
    });
    return NextResponse.json({ repositories });
  } catch (error) {
    if (error instanceof WorkDepartmentError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: 'Repository discovery failed.' }, { status: 502 });
  }
}
