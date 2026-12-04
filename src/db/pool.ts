import { Pool, type PoolClient, type QueryResultRow } from 'pg';
import { getEnv } from '@/lib/env';

declare global {
  // eslint-disable-next-line no-var
  var __commandCentrePgPool: Pool | undefined;
}

export function getPool(): Pool {
  if (!global.__commandCentrePgPool) {
    const { databaseUrl } = getEnv();
    global.__commandCentrePgPool = new Pool({
      connectionString: databaseUrl,
      max: 15,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });
  }
  return global.__commandCentrePgPool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<{ rows: T[]; rowCount: number | null }> {
  const pool = getPool();
  const res = await pool.query<T>(text, params);
  return { rows: res.rows, rowCount: res.rowCount };
}

export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function closePool(): Promise<void> {
  if (global.__commandCentrePgPool) {
    await global.__commandCentrePgPool.end();
    global.__commandCentrePgPool = undefined;
  }
}
