import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { query } from '@/db/pool';
import { getClientIp, getCurrentSessionUser } from '@/lib/security/auth';
import { validateSameOrigin } from '@/lib/security/csrf';
import { recordAuditLog } from '@/lib/security/audit';
import { cancelTaskById, retryTaskById } from '@/lib/orchestration/executor';

const actionSchema = z.object({
  action: z.enum(['retry', 'cancel']),
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const { id } = await context.params;
  const taskRes = await query<{
    id: string;
    category: string;
    title: string;
    command_text: string;
    status: string;
    current_step: string | null;
    result_summary: string | null;
    error_message: string | null;
    attempt_count: number;
    max_attempts: number;
    created_at: string;
    started_at: string | null;
    completed_at: string | null;
  }>(
    `SELECT id, category, title, command_text, status, current_step,
            result_summary, error_message, attempt_count, max_attempts,
            created_at, started_at, completed_at
     FROM tasks WHERE id = $1 AND owner_user_id = $2`,
    [id, user.id],
  );

  const task = taskRes.rows[0];
  if (!task) {
    return NextResponse.json({ error: 'Task not found.' }, { status: 404 });
  }

  const [stepsRes, logsRes] = await Promise.all([
    query<{
      id: string;
      step_order: number;
      title: string;
      status: string;
      output: Record<string, unknown>;
    }>(
      'SELECT id, step_order, title, status, output FROM task_steps WHERE task_id = $1 ORDER BY step_order ASC',
      [id],
    ),
    query<{
      id: string;
      level: string;
      message: string;
      context: Record<string, unknown>;
      created_at: string;
    }>(
      'SELECT id, level, message, context, created_at FROM task_logs WHERE task_id = $1 ORDER BY created_at ASC',
      [id],
    ),
  ]);

  return NextResponse.json({
    task,
    steps: stepsRes.rows,
    logs: logsRes.rows,
  });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  if (!validateSameOrigin(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }
  const user = await getCurrentSessionUser(request);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const { id } = await context.params;
  let body: z.infer<typeof actionSchema>;
  try {
    body = actionSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: 'Invalid task action.' }, { status: 400 });
  }

  const ok =
    body.action === 'retry'
      ? await retryTaskById(id, user.id)
      : await cancelTaskById(id, user.id);

  if (!ok) {
    return NextResponse.json({ error: 'Task cannot transition from its current state.' }, { status: 409 });
  }

  await recordAuditLog({
    actorUserId: user.id,
    action: `task.${body.action}`,
    resourceType: 'task',
    resourceId: id,
    outcome: 'allowed',
    ipAddress: getClientIp(request),
  });

  return NextResponse.json({ ok: true });
}
