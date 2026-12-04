import { loadDotEnv } from '@/lib/env';
import { closePool, query } from '@/db/pool';
import { claimAndExecuteNextTask, recoverStaleRunningTasks } from '@/lib/orchestration/executor';

const WORKER_ID = `worker-${process.pid}`;
const POLL_MS = 2_500;
const HEARTBEAT_MS = 15_000;

async function emitHeartbeat(): Promise<void> {
  const recovered = await recoverStaleRunningTasks();
  await query(
    `INSERT INTO infrastructure_events (event_type, severity, component, message, metadata)
     VALUES ('worker_heartbeat', 'info', 'worker', $1, $2::jsonb)`,
    [
      `Worker ${WORKER_ID} active`,
      JSON.stringify({ workerId: WORKER_ID, recoveredTasks: recovered }),
    ],
  );
}

async function pollQueue(): Promise<void> {
  let keepDraining = true;
  let processedInCycle = 0;
  while (keepDraining && processedInCycle < 5) {
    const res = await claimAndExecuteNextTask(WORKER_ID);
    if (!res.processed) {
      keepDraining = false;
    } else {
      processedInCycle++;
      console.log(`[CommandCentre Worker] Processed task ${res.taskId} -> ${res.finalStatus}`);
    }
  }
}

async function main() {
  loadDotEnv();
  console.log(`[CommandCentre Worker] Starting ${WORKER_ID}...`);
  await emitHeartbeat();
  await pollQueue();

  const heartbeatTimer = setInterval(() => {
    emitHeartbeat().catch((err) => {
      console.error('[CommandCentre Worker] Heartbeat error:', err);
    });
  }, HEARTBEAT_MS);

  let polling = false;
  const pollTimer = setInterval(() => {
    if (polling) return;
    polling = true;
    pollQueue()
      .catch((err) => {
        console.error('[CommandCentre Worker] Poll error:', err);
      })
      .finally(() => {
        polling = false;
      });
  }, POLL_MS);

  const shutdown = async () => {
    clearInterval(heartbeatTimer);
    clearInterval(pollTimer);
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
