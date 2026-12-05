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
  const turn = await respondToOwner({ ownerUserId: ownerId, message: 'status' });
  assert.equal(turn.agentMessage.meta.kind, 'status');
  assert.match(turn.agentMessage.content, /worker|No operations/i);

  const created = await query<{ id: string }>(
    `SELECT id FROM tasks
     WHERE owner_user_id = $1 AND command_text = 'status'`,
    [ownerId],
  );
  assert.equal(created.rows.length, 0, 'a status question must not enqueue work');

  await query('DELETE FROM agent_messages WHERE id = ANY($1::uuid[])', [
    [turn.userMessage.id, turn.agentMessage.id],
  ]);
});

test('independent tasks execute in parallel without blocking each other', async () => {
  const commands = [
    'Prepare my meeting briefing notes for tomorrow',
    'Summarise my reminders for today',
    'Compile the weekly intelligence report',
  ];

  const tasks = await Promise.all(
    commands.map((commandText) => enqueueCommand({ ownerUserId: ownerId, commandText })),
  );
  assert.equal(new Set(tasks.map((task) => task.id)).size, commands.length);

  const results = await Promise.all(
    tasks.map((task, index) =>
      claimAndExecuteNextTask(`phase4-parallel-${index}`, { taskId: task.id }),
    ),
  );

  for (const result of results) {
    assert.equal(result.processed, true);
    assert.equal(result.finalStatus, 'completed');
  }

  const stored = await query<{ status: string }>(
    'SELECT status FROM tasks WHERE id = ANY($1::uuid[])',
    [tasks.map((task) => task.id)],
  );
  assert.equal(stored.rows.length, commands.length);
  assert.ok(stored.rows.every((row) => row.status === 'completed'));

  await query('DELETE FROM tasks WHERE id = ANY($1::uuid[])', [
    tasks.map((task) => task.id),
  ]);
});

test('work tasks carry explicit project context and pause honestly without a repository', async () => {
  const project = await query<{ id: string }>(
    `INSERT INTO projects (owner_user_id, name, slug, description)
     VALUES ($1, 'Phase 4 Context Project', 'phase-4-context-project', 'test')
     ON CONFLICT (owner_user_id, slug)
     DO UPDATE SET name = EXCLUDED.name
     RETURNING id`,
    [ownerId],
  );
  const projectId = project.rows[0]!.id;

  const enqueued = await enqueueCommand({
    ownerUserId: ownerId,
    commandText: 'Inspect the repository and report its current state',
    projectId,
  });
  assert.equal(enqueued.projectId, projectId);

  const stored = await query<{ project_id: string | null }>(
    'SELECT project_id FROM tasks WHERE id = $1',
    [enqueued.id],
  );
  assert.equal(stored.rows[0]?.project_id, projectId);

  const result = await claimAndExecuteNextTask('phase4-context-worker', {
    taskId: enqueued.id,
  });
  assert.equal(result.finalStatus, 'paused');

  const paused = await query<{ current_step: string | null; status: string }>(
    'SELECT current_step, status FROM tasks WHERE id = $1',
    [enqueued.id],
  );
  assert.equal(paused.rows[0]?.status, 'paused');
  assert.match(paused.rows[0]?.current_step ?? '', /Repository link required/i);

  await query('DELETE FROM tasks WHERE id = $1', [enqueued.id]);
  await query('DELETE FROM projects WHERE id = $1', [projectId]);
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
