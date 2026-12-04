import { loadDotEnv } from '@/lib/env';
import { closePool, query } from '@/db/pool';

const WORKER_ID = `worker-${process.pid}`;
const HEARTBEAT_MS = 15_000;

async function recoverStaleTasks(): Promise<number> {
  const res = await query<{ id: string }>(
    `UPDATE tasks
     SET status = 'retrying', locked_by = NULL, locked_at = NULL, updated_at = NOW()
     WHERE status = 'running'
       AND locked_at < NOW() - INTERVAL '5 minutes'
     RETURNING id`,
  );
  return res.rowCount ?? 0;
}

async function emitHeartbeat(): Promise<void> {
  const recovered = await recoverStaleTasks();
  await query(
    `INSERT INTO infrastructure_events (event_type, severity, component, message, metadata)
     VALUES ('worker_heartbeat', 'info', 'worker', $1, $2::jsonb)`,
    [
      `Worker ${WORKER_ID} active`,
      JSON.stringify({ workerId: WORKER_ID, recoveredTasks: recovered }),
    ],
  );
}

async function main() {
  loadDotEnv();
  console.log(`[CommandCentre Worker] Starting ${WORKER_ID}...`);
  await emitHeartbeat();

  const timer = setInterval(() => {
    emitHeartbeat().catch((err) => {
      console.error('[CommandCentre Worker] Heartbeat error:', err);
    });
  }, HEARTBEAT_MS);

  const shutdown = async () => {
    clearInterval(timer);
    console.log(`[CommandCentre Worker] Shutting down ${WORKER_ID}...`);
    await closePool();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch(async (err) => {
  console.error('[CommandCentre Worker] Fatal error:', err);
  await closePool();
  process.exit(1);
});
