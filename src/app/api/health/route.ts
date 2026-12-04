import { NextResponse } from 'next/server';
import { query } from '@/db/pool';

export async function GET() {
  try {
    const dbCheck = await query<{ ok: number; now: string }>(
      'SELECT 1 AS ok, NOW()::text AS now',
    );
    const workerRes = await query<{ created_at: string }>(
      `SELECT created_at FROM infrastructure_events
       WHERE component = 'worker' AND event_type = 'worker_heartbeat'
       ORDER BY created_at DESC LIMIT 1`,
    );

    return NextResponse.json({
      status: 'healthy',
      database: dbCheck.rows[0]?.ok === 1 ? 'connected' : 'degraded',
      serverTimeUtc: dbCheck.rows[0]?.now ?? new Date().toISOString(),
      timezone: 'Africa/Lagos',
      workerLastHeartbeat: workerRes.rows[0]?.created_at ?? null,
    });
  } catch (error) {
    return NextResponse.json(
      {
        status: 'unhealthy',
        database: 'disconnected',
        error: error instanceof Error ? error.message : 'Database check failed',
      },
      { status: 503 },
    );
  }
}
