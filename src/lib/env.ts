import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

let envLoaded = false;

export function loadDotEnv(): void {
  if (envLoaded) return;
  envLoaded = true;
  const envPath = resolve(process.cwd(), '.env');
  if (!existsSync(envPath)) return;
  const raw = readFileSync(envPath, 'utf8');
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let value = trimmed.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

export function getEnv() {
  loadDotEnv();
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL environment variable is required.');
  }
  const encryptionKey = process.env.APP_ENCRYPTION_KEY ?? '';
  return {
    databaseUrl,
    appBaseUrl: process.env.APP_BASE_URL ?? 'http://localhost:3000',
    encryptionKey,
    monthlyBudgetNgn: Number(process.env.MONTHLY_BUDGET_NGN ?? '0'),
    defaultTimezone: process.env.DEFAULT_TIMEZONE ?? 'Africa/Lagos',
    nodeEnv: process.env.NODE_ENV ?? 'development',
  };
}
