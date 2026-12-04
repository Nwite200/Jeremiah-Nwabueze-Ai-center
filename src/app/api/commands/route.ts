import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { query, withTransaction } from '@/db/pool';
import { getClientIp, getCurrentSessionUser } from '@/lib/security/auth';
import { validateSameOrigin } from '@/lib/security/csrf';
import { recordAuditLog } from '@/lib/security/audit';
import { detectPromptInjectionSignals } from '@/lib/security/untrusted';
import { interpretAndPlanCommand } from '@/lib/orchestration/planner';

const commandSchema = z.object({
  commandText: z.string().min(3).max(2000),
  targetAgentCode: z
    .enum([
      'work-agent',
      'brand-agent',
      'meeting-agent',
      'academy-agent',
      'assistant-agent',
      'intelligence-agent',
    ])
    .optional(),
});

export async function POST(request: NextRequest) {
  if (!validateSameOrigin(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const user = await getCurrentSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  let body: z.infer<typeof commandSchema>;
  try {
    body = commandSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: 'Command text must be 3–2000 characters.' }, { status: 400 });
  }

  const trimmed = body.commandText.trim();
  const injectionSignals = detectPromptInjectionSignals(trimmed);
  const plan = await interpretAndPlanCommand({
    ownerUserId: user.id,
    commandText: trimmed,
    targetAgentCode: body.targetAgentCode,
  });

  const created = await withTransaction(async (client) => {
    const agentRes = await client.query<{ id: string }>(
      'SELECT id FROM agent_profiles WHERE owner_user_id = $1 AND code = $2 LIMIT 1',
      [user.id, plan.agentCode],
    );

    const taskRes = await client.query<{ id: string; status: string; title: string }>(
      `INSERT INTO tasks (
         owner_user_id, agent_profile_id, category, title, command_text,
         execution_plan, status, current_step
       ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, 'queued', $7)
       RETURNING id, status, title`,
      [
        user.id,
        agentRes.rows[0]?.id ?? null,
        plan.category,
        trimmed.length > 90 ? `${trimmed.slice(0, 87)}...` : trimmed,
        trimmed,
        JSON.stringify(plan.steps),
        plan.steps[0]?.title ?? 'Queued for worker',
      ],
    );

    const taskId = taskRes.rows[0]!.id;

    for (let i = 0; i < plan.steps.length; i++) {
      await client.query(
        `INSERT INTO task_steps (task_id, step_order, title, status)
         VALUES ($1, $2, $3, 'pending')`,
        [taskId, i + 1, plan.steps[i]!.title],
      );
    }

    await client.query(
      `INSERT INTO task_logs (task_id, level, message, context)
       VALUES ($1, 'info', 'Command interpreted, planned, and queued in PostgreSQL.', $2::jsonb)`,
      [
        taskId,
        JSON.stringify({
          agentCode: plan.agentCode,
          recalledMemoryCount: plan.recalledMemoryCount,
          requiresApproval: plan.requiresApproval,
          injectionSignals,
        }),
      ],
    );

    return {
      id: taskId,
      status: taskRes.rows[0]!.status,
      title: taskRes.rows[0]!.title,
      category: plan.category,
      agentCode: plan.agentCode,
      requiresApproval: plan.requiresApproval,
      steps: plan.steps,
    };
  });

  await recordAuditLog({
    actorUserId: user.id,
    action: 'command.enqueue',
    resourceType: 'task',
    resourceId: created.id,
    outcome: 'allowed',
    ipAddress: getClientIp(request),
    details: { category: created.category, agentCode: created.agentCode },
  });

  return NextResponse.json({ task: created }, { status: 201 });
}

export async function GET(request: NextRequest) {
  const user = await getCurrentSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const res = await query<{
    id: string;
    category: string;
    title: string;
    command_text: string;
    status: string;
    current_step: string | null;
    result_summary: string | null;
    error_message: string | null;
    created_at: string;
    completed_at: string | null;
  }>(
    `SELECT id, category, title, command_text, status, current_step,
            result_summary, error_message, created_at, completed_at
     FROM tasks WHERE owner_user_id = $1
     ORDER BY created_at DESC LIMIT 25`,
    [user.id],
  );

  return NextResponse.json({ tasks: res.rows });
}
