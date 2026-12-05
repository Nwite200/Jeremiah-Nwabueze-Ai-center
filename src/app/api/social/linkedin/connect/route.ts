import { NextRequest, NextResponse } from 'next/server';
import { randomBytes } from 'node:crypto';
import { query } from '@/db/pool';
import { getCurrentSessionUser } from '@/lib/security/auth';
import { buildLinkedInAuthUrl, isLinkedInConfigured } from '@/lib/social/linkedin';

export async function GET(request: NextRequest) {
  const user = await getCurrentSessionUser(request);
  if (!user) return NextResponse.redirect(new URL('/login', request.url));

  if (!isLinkedInConfigured()) {
    return NextResponse.redirect(new URL('/social?linkedin=not-configured', request.url));
  }

  const state = randomBytes(24).toString('hex');
  await query(
    `INSERT INTO social_oauth_states (state, owner_user_id, platform)
     VALUES ($1, $2, 'linkedin')`,
    [state, user.id],
  );
  await query(`DELETE FROM social_oauth_states WHERE expires_at < NOW()`);

  return NextResponse.redirect(buildLinkedInAuthUrl(state));
}
