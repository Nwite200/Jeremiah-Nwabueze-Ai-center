import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { getEnv } from '@/lib/env';
import { query } from '@/db/pool';

function resolveEncryptionKey(): Buffer {
  const { encryptionKey } = getEnv();
  if (!encryptionKey) {
    throw new Error('APP_ENCRYPTION_KEY is required for SecretsVault operations.');
  }
  if (/^[0-9a-fA-F]{64}$/.test(encryptionKey)) {
    return Buffer.from(encryptionKey, 'hex');
  }
  // Derive deterministic 32-byte key from passphrase/base64 string
  return createHash('sha256').update(encryptionKey, 'utf8').digest();
}

export function encryptSecretValue(plaintext: string): {
  ivB64: string;
  authTagB64: string;
  ciphertextB64: string;
} {
  const key = resolveEncryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return {
    ivB64: iv.toString('base64'),
    authTagB64: authTag.toString('base64'),
    ciphertextB64: encrypted.toString('base64'),
  };
}

export function decryptSecretValue(payload: {
  ivB64: string;
  authTagB64: string;
  ciphertextB64: string;
}): string {
  const key = resolveEncryptionKey();
  const iv = Buffer.from(payload.ivB64, 'base64');
  const authTag = Buffer.from(payload.authTagB64, 'base64');
  const ciphertext = Buffer.from(payload.ciphertextB64, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf8');
}

export async function storeEncryptedSecret(params: {
  ownerUserId: string;
  scope: string;
  label: string;
  plaintext: string;
  metadata?: Record<string, unknown>;
}): Promise<string> {
  const encrypted = encryptSecretValue(params.plaintext);
  const res = await query<{ id: string }>(
    `INSERT INTO encrypted_secrets (
       owner_user_id, scope, label, key_version, iv_b64, auth_tag_b64, ciphertext_b64, metadata
     ) VALUES ($1, $2, $3, 1, $4, $5, $6, $7::jsonb)
     RETURNING id`,
    [
      params.ownerUserId,
      params.scope,
      params.label,
      encrypted.ivB64,
      encrypted.authTagB64,
      encrypted.ciphertextB64,
      JSON.stringify(params.metadata ?? {}),
    ],
  );
  return res.rows[0]!.id;
}

export async function readEncryptedSecret(params: {
  secretId: string;
  ownerUserId: string;
}): Promise<{ plaintext: string; scope: string; label: string }> {
  const res = await query<{
    scope: string;
    label: string;
    iv_b64: string;
    auth_tag_b64: string;
    ciphertext_b64: string;
  }>(
    `SELECT scope, label, iv_b64, auth_tag_b64, ciphertext_b64
     FROM encrypted_secrets
     WHERE id = $1 AND owner_user_id = $2`,
    [params.secretId, params.ownerUserId],
  );
  const row = res.rows[0];
  if (!row) {
    throw new Error('Secret not found or access denied.');
  }
  return {
    scope: row.scope,
    label: row.label,
    plaintext: decryptSecretValue({
      ivB64: row.iv_b64,
      authTagB64: row.auth_tag_b64,
      ciphertextB64: row.ciphertext_b64,
    }),
  };
}
