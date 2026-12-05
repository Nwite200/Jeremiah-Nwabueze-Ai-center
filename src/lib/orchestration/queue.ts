import { query, withTransaction } from '@/db/pool';
import {
  interpretAndPlanCommand,
  type AgentCode,
  type CommandPlan,
  type PlannedStep,
} from './planner';

export interface EnqueuedCommand {
  id: string;
  status: string;
  title: string;
  category: string;
  department: string;
  agentCode: AgentCode;
  requiresApproval: boolean;
  approvalReason: string | null;
  recalledMemoryCount: number;
  projectId: string | null;
  steps: PlannedStep[];
}

/**
 * Single write path for every owner command, shared by the command bar,
 * the ARIA conversation and any future department UI.
 */
export async function enqueueCommand(params: {
  ownerUserId: string;
  commandText: string;
  targetAgentCode?: AgentCode;
  projectId?: string;
}): Promise<EnqueuedCommand> {
  const trimmed = params.commandText.trim();

  let projectId: string | null = null;
  if (params.projectId) {
    const owned = await query(
      'SELECT id FROM projects WHERE id = $1 AND owner_user_id = $2 LIMIT 1',
      [params.projectId, params.ownerUserId],
    );
    if (!owned.rows[0]) throw new Error('Project not found for this owner.');
    projectId = params.projectId;
  }
  const plan: CommandPlan = await interpretAndPlanCommand({
    ownerUserId: params.ownerUserId,
    commandText: trimmed,
    targetAgentCode: params.targetAgentCode,
  });

  return withTransaction(async (client) => {
    const agentRes = await client.query<{ id: string }>(
      'SELECT id FROM agent_profiles WHERE owner_user_id = $1 AND code = $2 LIMIT 1',
      [params.ownerUserId, plan.agentCode],
    );

    const taskRes = await client.query<{ id: string; status: string; title: string }>(
      `INSERT INTO tasks (
         owner_user_id, agent_profile_id, category, title, command_text,
         execution_plan, status, current_step, project_id
       ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, 'queued', $7, $8)
       RETURNING id, status, title`,
      [
        params.ownerUserId,
        agentRes.rows[0]?.id ?? null,
        plan.category,
        trimmed.length > 90 ? `${trimmed.slice(0, 87)}...` : trimmed,
        trimmed,
        JSON.stringify(plan.steps),
        plan.steps[0]?.title ?? 'Queued for worker',
        projectId,
      ],
    );

    const task = taskRes.rows[0];
    if (!task) throw new Error('Task creation returned no row.');

    for (let i = 0; i < plan.steps.length; i++) {
      await client.query(
        `INSERT INTO task_steps (task_id, step_order, title, status)
         VALUES ($1, $2, $3, 'pending')`,
        [task.id, i + 1, plan.steps[i]!.title],
      );
    }

    await client.query(
      `INSERT INTO task_logs (task_id, level, message, context)
       VALUES ($1, 'info', 'Command interpreted, planned, and queued in PostgreSQL.', $2::jsonb)`,
      [
        task.id,
        JSON.stringify({
          agentCode: plan.agentCode,
          recalledMemoryCount: plan.recalledMemoryCount,
          requiresApproval: plan.requiresApproval,
        }),
      ],
    );

    let status = task.status;

    // Gate risky work before the worker can claim it. The approval row is the
    // single source of truth: approving it requeues the task, rejecting cancels it.
    if (plan.requiresApproval) {
      await client.query(
        `INSERT INTO approvals (
           owner_user_id, task_id, department, action_type, risk_level, title, summary, payload
         ) VALUES ($1, $2, $3, 'orchestrated_action', 'high', $4, $5, $6::jsonb)`,
        [
          params.ownerUserId,
          task.id,
          plan.department,
          `Approval required: ${task.title}`,
          plan.approvalReason ?? 'Owner approval required before execution.',
          JSON.stringify({ agentCode: plan.agentCode, commandText: trimmed }),
        ],
      );

      await client.query(
        `UPDATE tasks
         SET status = 'awaiting_approval',
             current_step = 'Awaiting explicit owner approval',
             updated_at = NOW()
         WHERE id = $1`,
        [task.id],
      );

      await client.query(
        `INSERT INTO notifications (owner_user_id, department, severity, title, body, action_url)
         VALUES ($1, $2, 'urgent', $3, $4, '/')`,
        [
          params.ownerUserId,
          plan.department,
          `Approval Gate: ${task.title}`,
          plan.approvalReason ?? 'Requires your approval before proceeding.',
        ],
      );

      status = 'awaiting_approval';
    }

    return {
      id: task.id,
      status,
      title: task.title,
      category: plan.category,
      department: plan.department,
      agentCode: plan.agentCode,
      requiresApproval: plan.requiresApproval,
      approvalReason: plan.approvalReason,
      recalledMemoryCount: plan.recalledMemoryCount,
      projectId,
      steps: plan.steps,
    };
  });
}
