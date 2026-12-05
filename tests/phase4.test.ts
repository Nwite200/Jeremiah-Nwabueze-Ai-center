import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { loadDotEnv } from '@/lib/env';
import { seedDatabase } from '@/db/seed';
import { closePool, query } from '@/db/pool';
import { enqueueCommand } from '@/lib/orchestration/queue';
import { claimAndExecuteNextTask } from '@/lib/orchestration/executor';
import {
  getOrCreateThread,
  listAgentMessages,
  respondToOwner,
} from '@/lib/agent/conversation';

let ownerId = '';

before(async () => {
  loadDotEnv();
  const seeded = await seedDatabase();
  ownerId = seeded.ownerId;
});

after(async () => {
  await closePool();
});

test('agent thread is stable and the owner always receives a reply', async () => {
  const first = await getOrCreateThread(ownerId);
  const second = await getOrCreateThread(ownerId);
  assert.equal(first.id, second.id);

  const turn = await respondToOwner({ ownerUserId: ownerId, message: 'hello' });
  assert.equal(turn.agentMessage.role, 'agent');
  assert.equal(turn.agentMessage.meta.kind, 'greeting');
  assert.match(turn.agentMessage.content, /ARIA/);

  const persisted = await listAgentMessages(ownerId);
  assert.ok(persisted.some((message) => message.id === turn.agentMessage.id));

  await query('DELETE FROM agent_messages WHERE id = ANY($1::uuid[])', [
    [turn.userMessage.id, turn.agentMessage.id],
  ]);
});

test('status questions are answered from the ledger without creating a task', async () => {
  const before = await query<{ count: string }>(
    'SELECT COUNT(*)::text AS count FROM tasks WHERE owner_user_id = $1',
    [ownerId],
  );

  const turn = await respondToOwner({ ownerUserId: ownerId, message: 'status' });
  assert.equal(turn.agentMessage.meta.kind, 'status');
  assert.match(turn.agentMessage.content, /worker|No operations/i);

  const after = await query<{ count: string }>(
    'SELECT COUNT(*)::text AS count FROM tasks WHERE owner_user_id = $1',
    [ownerId],
  );
  assert.equal(before.rows[0]?.count, after.rows[0]?.count);

  await query('DELETE FROM agent_messages WHERE id = ANY($1::uuid[])', [
    [turn.userMessage.id, turn.agentMessage.id],
  ]);
});

test('production deployments are gated at enqueue, approved once, and then executed', async () => {
  const enqueued = await enqueueCommand({
    ownerUserId: ownerId,
    commandText: 'Deploy release 9 to production tonight and announce it',
  });

  assert.equal(enqueued.requiresApproval, true);
  assert.equal(enqueued.status, 'awaiting_approval');

  const pending = await query<{ id: string; status: string }>(
    'SELECT id, status FROM approvals WHERE task_id = $1 ORDER BY created_at ASC',
    [enqueued.id],
  );
  assert.equal(pending.rows.length, 1);
  const approval = pending.rows[0]!;
  assert.equal(approval.status, 'pending');

  await query(
    `UPDATE approvals
     SET status = 'approved', decided_by = $2, decided_at = NOW()
     WHERE id = $1`,
    [approval.id, ownerId],
  );
  await query(`UPDATE tasks SET status = 'queued' WHERE id = $1`, [enqueued.id]);

  const result = await claimAndExecuteNextTask('phase4-test-worker', {
    taskId: enqueued.id,
  });
  assert.equal(result.finalStatus, 'completed');

  const approvals = await query<{ id: string; status: string }>(
    'SELECT id, status FROM approvals WHERE task_id = $1',
    [enqueued.id],
  );
  assert.equal(approvals.rows.length, 1, 'approval must not be duplicated after execution');
  assert.equal(approvals.rows[0]?.status, 'approved');

  await query('DELETE FROM tasks WHERE id = $1', [enqueued.id]);
});
