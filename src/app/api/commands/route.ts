import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { query, withTransaction } from '@/db/pool';
import { getClientIp, getCurrentSessionUser } from '@/lib/security/auth';
import { validateSameOrigin } from '@/lib/security/csrf';
import { recordAuditLog } from '@/lib/security/audit';
import { detectPromptInjectionSignals } from '@/lib/security/untrusted';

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

const AGENT_DEFAULT_PLANS: Record<
  string,
  { category: string; steps: Array<{ title: string }> }
> = {
  'work-agent': {
    category: 'software_engineering',
    steps: [
      { title: 'Resolve target project profile and repository permissions' },
      { title: 'Inspect source code in isolated execution workspace' },
      { title: 'Run test suite and prepare pull request' },
    ],
  },
  'brand-agent': {
    category: 'personal_brand',
    steps: [
      { title: 'Query verified Personal Brand Knowledge Library' },
      { title: 'Draft platform-specific content & classify authority level' },
      { title: 'Schedule eligible Level 1 posts or queue Level 2 approval' },
    ],
  },
  'meeting-agent': {
    category: 'meeting_intelligence',
    steps: [
      { title: 'Verify organiser permission and meeting mode (Observer / Representative)' },
      { title: 'Prepare briefing notes and talking points' },
      { title: 'Generate post-meeting summary and action items' },
    ],
  },
  'academy-agent': {
    category: 'academy_mentorship',
    steps: [
      { title: 'Load approved curriculum materials and session mode' },
      { title: 'Prepare lesson outline, exercises, or assessments' },
      { title: 'Compile mentorship session report' },
    ],
  },
  'intelligence-agent': {
    category: 'intelligence_reporting',
    steps: [
      { title: 'Aggregate completed jobs, deployments, posts, meetings, and classes' },
      { title: 'Verify budget & free-tier quota status' },
      { title: 'Compile executive daily intelligence report' },
    ],
  },
  'assistant-agent': {
    category: 'personal_assistant',
    steps: [
      { title: 'Parse command intent and check approval policy' },
      { title: 'Resolve calendar, email, or engagement context' },
      { title: 'Prepare draft or reminder and notify owner' },
    ],
  },
};

function classifyCommand(text: string, targetAgentCode?: string): {
  category: string;
  agentCode: string;
  steps: Array<{ title: string }>;
} {
  if (targetAgentCode && AGENT_DEFAULT_PLANS[targetAgentCode]) {
    const preset = AGENT_DEFAULT_PLANS[targetAgentCode]!;
    return {
      agentCode: targetAgentCode,
      category: preset.category,
      steps: preset.steps,
    };
  }

  const lower = text.toLowerCase();
  if (/(fix|bug|deploy|repo|pull request|payment|project|code|test|staging|production)/.test(lower)) {
    return { agentCode: 'work-agent', ...AGENT_DEFAULT_PLANS['work-agent']! };
  }
  if (/(linkedin|instagram|facebook|youtube|tiktok|post|content|brand|caption)/.test(lower)) {
    return { agentCode: 'brand-agent', ...AGENT_DEFAULT_PLANS['brand-agent']! };
  }
  if (/(meeting|zoom|google meet|represent|attend|minutes|summary)/.test(lower)) {
    return { agentCode: 'meeting-agent', ...AGENT_DEFAULT_PLANS['meeting-agent']! };
  }
  if (/(class|mentor|student|teach|lesson|assignment|quiz|academy)/.test(lower)) {
    return { agentCode: 'academy-agent', ...AGENT_DEFAULT_PLANS['academy-agent']! };
  }
  if (/(report|completed today|audit|quota|budget)/.test(lower)) {
    return { agentCode: 'intelligence-agent', ...AGENT_DEFAULT_PLANS['intelligence-agent']! };
  }
  return { agentCode: 'assistant-agent', ...AGENT_DEFAULT_PLANS['assistant-agent']! };
}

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
  const classification = classifyCommand(trimmed, body.targetAgentCode);

  const created = await withTransaction(async (client) => {
    const agentRes = await client.query<{ id: string }>(
      'SELECT id FROM agent_profiles WHERE owner_user_id = $1 AND code = $2 LIMIT 1',
      [user.id, classification.agentCode],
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
        classification.category,
        trimmed.length > 90 ? `${trimmed.slice(0, 87)}...` : trimmed,
        trimmed,
        JSON.stringify(classification.steps),
        classification.steps[0]?.title ?? 'Queued for worker',
      ],
    );

    const taskId = taskRes.rows[0]!.id;

    for (let i = 0; i < classification.steps.length; i++) {
      await client.query(
        `INSERT INTO task_steps (task_id, step_order, title, status)
         VALUES ($1, $2, $3, 'pending')`,
        [taskId, i + 1, classification.steps[i]!.title],
      );
    }

    await client.query(
      `INSERT INTO task_logs (task_id, level, message, context)
       VALUES ($1, 'info', 'Command queued in PostgreSQL durable task queue.', $2::jsonb)`,
      [taskId, JSON.stringify({ agentCode: classification.agentCode, injectionSignals })],
    );

    return {
      id: taskId,
      status: taskRes.rows[0]!.status,
      title: taskRes.rows[0]!.title,
      category: classification.category,
      agentCode: classification.agentCode,
      steps: classification.steps,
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
    created_at: string;
  }>(
    `SELECT id, category, title, command_text, status, current_step, created_at
     FROM tasks WHERE owner_user_id = $1
     ORDER BY created_at DESC LIMIT 20`,
    [user.id],
  );

  return NextResponse.json({ tasks: res.rows });
}
