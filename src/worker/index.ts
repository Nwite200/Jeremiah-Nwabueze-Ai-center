import { loadDotEnv } from '@/lib/env';
import { closePool, query } from '@/db/pool';
import { claimAndExecuteNextTask, recoverStaleRunningTasks } from '@/lib/orchestration/executor';

const WORKER_ID = `worker-${process.pid}`;
const POLL_MS = 2_500;
const HEARTBEAT_MS = 15_000;

function parseConcurrency(value: string | undefined): number {
  const parsed = Number(value ?? '3');
  if (!Number.isFinite(parsed)) return 3;
  return Math.min(8, Math.max(1, Math.floor(parsed)));
}

const CONCURRENCY = parseConcurrency(process.env.WORKER_CONCURRENCY);
let activeSlots = 0;
let stopping = false;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function emitHeartbeat(): Promise<void> {
  const recovered = await recoverStaleRunningTasks();
  await query(
    `INSERT INTO infrastructure_events (event_type, severity, component, message, metadata)
     VALUES ('worker_heartbeat', 'info', 'worker', $1, $2::jsonb)`,
    [
      `Worker ${WORKER_ID} active`,
      JSON.stringify({
        workerId: WORKER_ID,
        concurrency: CONCURRENCY,
        activeSlots,
        recoveredTasks: recovered,
      }),
    ],
  );
}

/**
 * Each slot is an independent claim → execute loop. Because task claiming uses
 * SELECT … FOR UPDATE SKIP LOCKED, N slots (or N worker processes) can run
 * different tasks at the same time without ever claiming the same row twice.
 */
async function runSlot(slotNumber: number): Promise<void> {
  const slotId = `${WORKER_ID}-slot${slotNumber}`;

  while (!stopping) {
    let processed = false;
    let exhausted = false;

    activeSlots++;
    try {
      const result = await claimAndExecuteNextTask(slotId);
      processed = result.processed;
      exhausted = !result.processed;
      if (result.processed) {
        console.log(
          `[CommandCentre Worker] slot ${slotNumber} · task ${result.taskId} -> ${result.finalStatus}`,
        );
      }
    } catch (err) {
      console.error(`[CommandCentre Worker] slot ${slotNumber} error:`, err);
    } finally {
      activeSlots--;
    }

    if (exhausted) {
      // Jitter prevents all slots waking at exactly the same millisecond.
      await sleep(POLL_MS + Math.floor(Math.random() * 400));
    } else if (processed && !stopping) {
      await sleep(50);
    }
  }
}

async function shutdown(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  console.log(
    `[CommandCentre Worker] ${signal} received. Draining ${activeSlots} active slot(s) with concurrency ${CONCURRENCY}…`,
  );

  const deadline = Date.now() + 20_000;
  while (activeSlots > 0 && Date.now() < deadline) {
    await sleep(250);
  }

  await closePool();
  process.exit(0);
}

async function main() {
  loadDotEnv();
  console.log(
    `[CommandCentre Worker] Starting ${WORKER_ID} with ${CONCURRENCY} parallel slot(s)…`,
  );

  await emitHeartbeat();

  const heartbeatTimer = setInterval(() => {
    emitHeartbeat().catch((err) => {
      console.error('[CommandCentre Worker] Heartbeat error:', err);
    });
  }, HEARTBEAT_MS);

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  await Promise.all(
    Array.from({ length: CONCURRENCY }, (_, index) => runSlot(index + 1)),
  );

  clearInterval(heartbeatTimer);
  await closePool();
}

main().catch(async (err) => {
  console.error('[CommandCentre Worker] Fatal error:', err);
  await closePool();
  process.exit(1);
});
