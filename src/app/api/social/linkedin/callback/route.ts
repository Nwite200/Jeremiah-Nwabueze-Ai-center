import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/db/pool';
import { getCurrentSessionUser } from '@/lib/security/auth';
import { recordAuditLog } from '@/lib/security/audit';
import {
  exchangeLinkedInCode,
  fetchLinkedInProfile,
  saveLinkedInConnection,
} from '@/lib/social/linkedin';

export async function GET(request: NextRequest) {
  const user = await getCurrentSessionUser(request);
  if (!user) return NextResponse.redirect(new URL('/login', request.url));

  const code = request.nextUrl.searchParams.get('code');
  const state = request.nextUrl.searchParams.get('state');
  const error = request.nextUrl.searchParams.get('error_description');

  if (error) {
    return NextResponse.redirect(new URL(`/social?linkedin=denied`, request.url));
  }
  if (!code || !state) {
    return NextResponse.redirect(new URL('/social?linkedin=invalid', request.url));
  }

  const stateRes = await query<{ owner_user_id: string }>(
    `DELETE FROM social_oauth_states
     WHERE state = $1 AND owner_user_id = $2 AND expires_at > NOW()
     RETURNING owner_user_id`,
    [state, user.id],
  );
  if (!stateRes.rows[0]) {
    return NextResponse.redirect(new URL('/social?linkedin=state-expired', request.url));
  }

  try {
    const token = await exchangeLinkedInCode(code);
    const profile = await fetchLinkedInProfile(token.access_token);
    const account = await saveLinkedInConnection({
      ownerUserId: user.id,
      profile,
      token,
    });

    await recordAuditLog({
      actorUserId: user.id,
      action: 'social.linkedin.connect',
      resourceType: 'social_account',
      resourceId: account.accountId,
      outcome: 'allowed',
      ipAddress: request.headers.get('x-forwarded-for') ?? undefined,
      details: { handle: profile.name },
    });

    return NextResponse.redirect(new URL('/social?linkedin=connected', request.url));
  } catch (err) {
    console.error('[LinkedIn] callback failed', err);
    return NextResponse.redirect(new URL('/social?linkedin=failed', request.url));
  }
}
