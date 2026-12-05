import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { query } from '@/db/pool';
import { getClientIp, getCurrentSessionUser } from '@/lib/security/auth';
import { validateSameOrigin } from '@/lib/security/csrf';
import { recordAuditLog } from '@/lib/security/audit';
import { detectPromptInjectionSignals } from '@/lib/security/untrusted';
import { enqueueCommand } from '@/lib/orchestration/queue';

const commandSchema = z.object({
  commandText: z.string().min(3).max(2000),
  projectId: z.string().uuid().optional(),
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
  const created = await enqueueCommand({
    ownerUserId: user.id,
    commandText: trimmed,
    targetAgentCode: body.targetAgentCode,
    projectId: body.projectId,
  });

  await recordAuditLog({
    actorUserId: user.id,
    action: 'command.enqueue',
    resourceType: 'task',
    resourceId: created.id,
    outcome: 'allowed',
    ipAddress: getClientIp(request),
    details: {
      category: created.category,
      agentCode: created.agentCode,
      injectionSignals,
    },
  });

  return NextResponse.json(
    {
      task: {
        id: created.id,
        status: created.status,
        title: created.title,
        category: created.category,
        agentCode: created.agentCode,
        requiresApproval: created.requiresApproval,
        steps: created.steps,
      },
    },
    { status: 201 },
  );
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
