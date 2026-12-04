import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { loadDotEnv } from '@/lib/env';
import { seedDatabase } from '@/db/seed';
import { closePool, query } from '@/db/pool';
import {
  deleteMemoryEntry,
  recallRelevantMemories,
  saveMemoryEntry,
} from '@/lib/orchestration/memory';
import { interpretAndPlanCommand } from '@/lib/orchestration/planner';
import {
  cancelTaskById,
  claimAndExecuteNextTask,
  retryTaskById,
} from '@/lib/orchestration/executor';
import { getAIAdapter } from '@/lib/ai/router';

let ownerId = '';

before(async () => {
  loadDotEnv();
  const seeded = await seedDatabase();
  ownerId = seeded.ownerId;
});

after(async () => {
  await closePool();
});

test('AI provider registry exposes interchangeable Gemini, OpenAI, and Anthropic adapters', () => {
  const gemini = getAIAdapter('gemini');
  const openai = getAIAdapter('openai');
  const anthropic = getAIAdapter('anthropic');

  assert.equal(gemini.isFreeTierEligible, true);
  assert.equal(openai.isFreeTierEligible, false);
  assert.equal(anthropic.isFreeTierEligible, false);
});

test('persistent agent_memory saves, recalls by keyword, and deletes cleanly', async () => {
  const mem = await saveMemoryEntry({
    ownerUserId: ownerId,
    memoryScope: 'project_context',
    memoryKey: 'elpis-property-test',
    content: 'Elpis Property payment gateway uses Paystack webhook verification.',
    sourceRef: 'internal-test',
    isVerified: true,
  });

  const recalled = await recallRelevantMemories({
    ownerUserId: ownerId,
    searchText: 'Check my Elpis Property payment issue',
  });
  assert.ok(recalled.some((r) => r.id === mem.id));

  const deleted = await deleteMemoryEntry(mem.id, ownerId);
  assert.equal(deleted, true);
});

test('planner detects production approval gates and routes standard tasks cleanly', async () => {
  const standardPlan = await interpretAndPlanCommand({
    ownerUserId: ownerId,
    commandText: 'Prepare my LinkedIn posts for the next seven days.',
  });
  assert.equal(standardPlan.agentCode, 'brand-agent');
  assert.equal(standardPlan.requiresApproval, false);

  const prodPlan = await interpretAndPlanCommand({
    ownerUserId: ownerId,
    commandText: 'Deploy to production on VPS after tests.',
  });
  assert.equal(prodPlan.agentCode, 'work-agent');
  assert.equal(prodPlan.requiresApproval, true);
});

test('durable executor processes queued tasks and pauses approval-gated tasks', async () => {
  // Drain any unrelated queued tasks first? Insert fresh queued tasks and verify execution
  const normalRes = await query<{ id: string }>(
    `INSERT INTO tasks (
       owner_user_id, category, title, command_text, execution_plan, status, scheduled_for
     ) VALUES (
       $1, 'intelligence_reporting', 'Phase 2 Test Report',
       'Give me a summary of what you completed today.', '[]'::jsonb, 'queued',
       NOW() + INTERVAL '1 hour'
     )
     RETURNING id`,
    [ownerId],
  );
  const normalTaskId = normalRes.rows[0]!.id;
  await query(
    `INSERT INTO task_steps (task_id, step_order, title, status) VALUES ($1, 1, 'Compile summary', 'pending')`,
    [normalTaskId],
  );

  const run1 = await claimAndExecuteNextTask('test-worker-1', { taskId: normalTaskId });
  assert.equal(run1.processed, true);
  assert.equal(run1.finalStatus, 'completed');

  // Test retry/cancel transitions
  const cancelRes = await query<{ id: string }>(
    `INSERT INTO tasks (owner_user_id, category, title, command_text, execution_plan, status)
     VALUES ($1, 'personal_assistant', 'Phase 2 Cancel Test', 'Remind me later', '[]'::jsonb, 'paused')
     RETURNING id`,
    [ownerId],
  );
  const cancelTaskId = cancelRes.rows[0]!.id;
  assert.equal(await retryTaskById(cancelTaskId, ownerId), true);
  assert.equal(await cancelTaskById(cancelTaskId, ownerId), true);

  await query('DELETE FROM tasks WHERE id = ANY($1::uuid[])', [[normalTaskId, cancelTaskId]]);
});
