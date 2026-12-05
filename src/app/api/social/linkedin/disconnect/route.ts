import { NextRequest, NextResponse } from 'next/server';
import { getCurrentSessionUser } from '@/lib/security/auth';
import { validateSameOrigin } from '@/lib/security/csrf';
import { disconnectLinkedIn } from '@/lib/social/linkedin';

export async function POST(request: NextRequest) {
  if (!validateSameOrigin(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }
  const user = await getCurrentSessionUser(request);
  if (!user) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });

  await disconnectLinkedIn(user.id);
  return NextResponse.json({ ok: true });
}
