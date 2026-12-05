import { query } from '@/db/pool';
import { readEncryptedSecret, storeEncryptedSecret } from '@/lib/security/vault';

const AUTH_URL = 'https://www.linkedin.com/oauth/v2/authorization';
const TOKEN_URL = 'https://www.linkedin.com/oauth/v2/accessToken';
const USERINFO_URL = 'https://api.linkedin.com/v2/userinfo';
const POSTS_URL = 'https://api.linkedin.com/rest/posts';
const SCOPES = ['openid', 'profile', 'w_member_social'];

export interface LinkedInConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  apiVersion: string;
  mock: boolean;
}

export function linkedinConfig(): LinkedInConfig {
  const baseUrl = (process.env.APP_BASE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
  return {
    clientId: process.env.LINKEDIN_CLIENT_ID ?? '',
    clientSecret: process.env.LINKEDIN_CLIENT_SECRET ?? '',
    redirectUri:
      process.env.LINKEDIN_REDIRECT_URI ?? `${baseUrl}/api/social/linkedin/callback`,
    apiVersion: process.env.LINKEDIN_API_VERSION ?? '202512',
    mock: process.env.LINKEDIN_MOCK === '1',
  };
}

export function isLinkedInConfigured(): boolean {
  const config = linkedinConfig();
  return Boolean(config.clientId && config.clientSecret);
}

export function buildLinkedInAuthUrl(state: string): string {
  const config = linkedinConfig();
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    state,
    scope: SCOPES.join(' '),
  });
  return `${AUTH_URL}?${params.toString()}`;
}

export function buildLinkedInPostPayload(params: {
  personId: string;
  commentary: string;
}): Record<string, unknown> {
  return {
    author: `urn:li:person:${params.personId}`,
    commentary: params.commentary.slice(0, 3000),
    visibility: 'PUBLIC',
    distribution: { feedDistribution: 'MAIN_FEED' },
    lifecycleState: 'PUBLISHED',
    isReshareDisabledByAuthor: false,
  };
}

interface LinkedInTokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  refresh_token_expires_in?: number;
  scope?: string;
}

async function requestToken(body: URLSearchParams): Promise<LinkedInTokenResponse> {
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const data = (await response.json().catch(() => ({}))) as LinkedInTokenResponse & {
    error_description?: string;
    error?: string;
  };
  if (!response.ok || !data.access_token) {
    throw new Error(
      `LinkedIn token exchange failed (${response.status}): ${data.error_description ?? data.error ?? 'unknown error'}`,
    );
  }
  return data;
}

export async function exchangeLinkedInCode(code: string): Promise<LinkedInTokenResponse> {
  const config = linkedinConfig();
  return requestToken(
    new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: config.redirectUri,
    }),
  );
}

async function refreshAccessToken(refreshToken: string): Promise<LinkedInTokenResponse> {
  const config = linkedinConfig();
  return requestToken(
    new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: config.clientId,
      client_secret: config.clientSecret,
    }),
  );
}

export async function fetchLinkedInProfile(accessToken: string): Promise<{
  sub: string;
  name: string;
  email: string | null;
}> {
  const response = await fetch(USERINFO_URL, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = (await response.json().catch(() => ({}))) as {
    sub?: string;
    name?: string;
    email?: string;
    error_description?: string;
  };
  if (!response.ok || !data.sub) {
    throw new Error(
      `LinkedIn profile lookup failed (${response.status}): ${data.error_description ?? 'no subject'}`,
    );
  }
  return { sub: data.sub, name: data.name ?? 'LinkedIn member', email: data.email ?? null };
}

export async function saveLinkedInConnection(params: {
  ownerUserId: string;
  profile: { sub: string; name: string; email: string | null };
  token: LinkedInTokenResponse;
}): Promise<{ accountId: string }> {
  const config = linkedinConfig();
  const expiresAt = new Date(Date.now() + params.token.expires_in * 1000);
  const secretId = await storeEncryptedSecret({
    ownerUserId: params.ownerUserId,
    scope: 'social:linkedin',
    label: 'LinkedIn OAuth tokens',
    plaintext: JSON.stringify({
      accessToken: params.token.access_token,
      refreshToken: params.token.refresh_token ?? null,
      expiresAt: expiresAt.toISOString(),
    }),
  });

  const existing = await query<{ id: string }>(
    `SELECT id FROM social_accounts
     WHERE owner_user_id = $1 AND platform = 'linkedin' LIMIT 1`,
    [params.ownerUserId],
  );

  let accountId: string;
  if (existing.rows[0]) {
    accountId = existing.rows[0].id;
    await query(
      `UPDATE social_accounts
       SET account_handle = $2, external_account_id = $3, connection_status = 'connected',
           publishing_enabled = TRUE,
           capabilities = $4::jsonb, updated_at = NOW()
       WHERE id = $1`,
      [
        accountId,
        params.profile.name,
        params.profile.sub,
        JSON.stringify({ memberPosting: true, apiVersion: config.apiVersion }),
      ],
    );
  } else {
    const inserted = await query<{ id: string }>(
      `INSERT INTO social_accounts (
         owner_user_id, platform, account_handle, external_account_id,
         connection_status, publishing_enabled, capabilities
       ) VALUES ($1, 'linkedin', $2, $3, 'connected', TRUE, $4::jsonb)
       RETURNING id`,
      [
        params.ownerUserId,
        params.profile.name,
        params.profile.sub,
        JSON.stringify({ memberPosting: true, apiVersion: config.apiVersion }),
      ],
    );
    accountId = inserted.rows[0]!.id;
  }

  await query(
    `INSERT INTO social_credentials (social_account_id, secret_id, scopes, token_expires_at)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (social_account_id)
     DO UPDATE SET secret_id = EXCLUDED.secret_id, scopes = EXCLUDED.scopes,
                   token_expires_at = EXCLUDED.token_expires_at, updated_at = NOW()`,
    [accountId, secretId, SCOPES, expiresAt.toISOString()],
  );

  return { accountId };
}

export async function getLinkedInAccount(ownerUserId: string): Promise<{
  id: string;
  handle: string;
  externalId: string | null;
  status: string;
  publishingEnabled: boolean;
  scopes: string[] | null;
  tokenExpiresAt: string | null;
} | null> {
  const res = await query<{
    id: string;
    account_handle: string;
    external_account_id: string | null;
    connection_status: string;
    publishing_enabled: boolean;
    scopes: string[] | null;
    token_expires_at: string | null;
  }>(
    `SELECT sa.id, sa.account_handle, sa.external_account_id, sa.connection_status,
            sa.publishing_enabled, sc.scopes, sc.token_expires_at
     FROM social_accounts sa
     LEFT JOIN social_credentials sc ON sc.social_account_id = sa.id
     WHERE sa.owner_user_id = $1 AND sa.platform = 'linkedin'
     LIMIT 1`,
    [ownerUserId],
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    id: row.id,
    handle: row.account_handle,
    externalId: row.external_account_id,
    status: row.connection_status,
    publishingEnabled: row.publishing_enabled,
    scopes: row.scopes,
    tokenExpiresAt: row.token_expires_at,
  };
}

export async function disconnectLinkedIn(ownerUserId: string): Promise<void> {
  const account = await getLinkedInAccount(ownerUserId);
  if (!account) return;
  await query(`DELETE FROM social_credentials WHERE social_account_id = $1`, [account.id]);
  await query(
    `UPDATE social_accounts
     SET connection_status = 'disconnected', publishing_enabled = FALSE, updated_at = NOW()
     WHERE id = $1`,
    [account.id],
  );
}

async function currentAccessToken(accountId: string, ownerUserId: string): Promise<string> {
  const cred = await query<{ secret_id: string; token_expires_at: string | null }>(
    `SELECT secret_id, token_expires_at FROM social_credentials WHERE social_account_id = $1`,
    [accountId],
  );
  const row = cred.rows[0];
  if (!row) throw new Error('LinkedIn is not connected.');

  const secret = await readEncryptedSecret({
    secretId: row.secret_id,
    ownerUserId,
  });
  const tokens = JSON.parse(secret.plaintext) as {
    accessToken: string;
    refreshToken: string | null;
    expiresAt: string;
  };

  const expiresSoon = new Date(tokens.expiresAt).getTime() < Date.now() + 90_000;
  if (!expiresSoon) return tokens.accessToken;
  if (!tokens.refreshToken) return tokens.accessToken;

  const refreshed = await refreshAccessToken(tokens.refreshToken);
  const nextExpiry = new Date(Date.now() + refreshed.expires_in * 1000);
  const newSecretId = await storeEncryptedSecret({
    ownerUserId,
    scope: 'social:linkedin',
    label: 'LinkedIn OAuth tokens',
    plaintext: JSON.stringify({
      accessToken: refreshed.access_token,
      refreshToken: refreshed.refresh_token ?? tokens.refreshToken,
      expiresAt: nextExpiry.toISOString(),
    }),
  });
  await query(
    `UPDATE social_credentials
     SET secret_id = $2, token_expires_at = $3, updated_at = NOW()
     WHERE social_account_id = $1`,
    [accountId, newSecretId, nextExpiry.toISOString()],
  );
  return refreshed.access_token;
}

export interface PublishResult {
  mock: boolean;
  externalId: string | null;
  externalUrl: string | null;
  logId: string;
}

export async function publishLinkedInPost(params: {
  ownerUserId: string;
  text: string;
}): Promise<PublishResult> {
  const config = linkedinConfig();
  const account = await getLinkedInAccount(params.ownerUserId);
  const mock = config.mock || !config.clientId;

  if (!account && !mock) {
    throw new Error('Connect LinkedIn before publishing.');
  }

  const log = await query<{ id: string }>(
    `INSERT INTO social_publish_log (owner_user_id, social_account_id, platform, body, status, mock)
     VALUES ($1, $2, 'linkedin', $3, 'publishing', $4)
     RETURNING id`,
    [params.ownerUserId, account?.id ?? null, params.text, mock],
  );
  const logId = log.rows[0]!.id;

  try {
    if (mock) {
      const externalId = `mock-${Date.now()}`;
      const externalUrl = `https://www.linkedin.com/feed/update/mock-${externalId}`;
      await query(
        `UPDATE social_publish_log
         SET status = 'published', external_post_id = $2, external_url = $3
         WHERE id = $1`,
        [logId, externalId, externalUrl],
      );
      return { mock: true, externalId, externalUrl, logId };
    }

    if (!account?.externalId) throw new Error('LinkedIn author id is missing.');
    const accessToken = await currentAccessToken(account.id, params.ownerUserId);
    const response = await fetch(POSTS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'LinkedIn-Version': config.apiVersion,
        'X-Restli-Protocol-Version': '2.0.0',
      },
      body: JSON.stringify(
        buildLinkedInPostPayload({ personId: account.externalId, commentary: params.text }),
      ),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`LinkedIn publish failed (${response.status}): ${errorText.slice(0, 300)}`);
    }

    const externalId =
      response.headers.get('x-restli-id') ?? response.headers.get('x-linkedin-id') ?? null;
    const externalUrl = externalId
      ? `https://www.linkedin.com/feed/update/${externalId}`
      : 'https://www.linkedin.com/feed/';

    await query(
      `UPDATE social_publish_log
       SET status = 'published', external_post_id = $2, external_url = $3
       WHERE id = $1`,
      [logId, externalId, externalUrl],
    );

    return { mock: false, externalId, externalUrl, logId };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'LinkedIn publish failed.';
    await query(
      `UPDATE social_publish_log SET status = 'failed', error = $2 WHERE id = $1`,
      [logId, message.slice(0, 500)],
    );
    throw error;
  }
}

export async function listPublishLog(ownerUserId: string, limit = 10) {
  const res = await query<{
    id: string;
    body: string;
    status: string;
    mock: boolean;
    external_url: string | null;
    error: string | null;
    created_at: string;
  }>(
    `SELECT id, body, status, mock, external_url, error, created_at
     FROM social_publish_log
     WHERE owner_user_id = $1
     ORDER BY created_at DESC LIMIT $2`,
    [ownerUserId, limit],
  );
  return res.rows;
}
