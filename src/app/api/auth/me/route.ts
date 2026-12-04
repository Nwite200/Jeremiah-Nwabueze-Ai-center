import { NextRequest, NextResponse } from 'next/server';
import { getCurrentSessionUser } from '@/lib/security/auth';

export async function GET(request: NextRequest) {
  const user = await getCurrentSessionUser(request);
  if (!user) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }
  return NextResponse.json({ authenticated: true, user });
}
