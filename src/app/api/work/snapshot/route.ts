import { NextRequest, NextResponse } from 'next/server';
import { getCurrentSessionUser } from '@/lib/security/auth';
import { getWorkDepartmentSnapshot } from '@/lib/work/service';

export async function GET(request: NextRequest) {
  const user = await getCurrentSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const snapshot = await getWorkDepartmentSnapshot(user.id);
  return NextResponse.json({ snapshot });
}
