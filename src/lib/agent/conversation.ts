import { query } from '@/db/pool';
import { runBudgetedAIInference } from '@/lib/ai/router';
import { enqueueCommand } from '@/lib/orchestration/queue';
import type { AgentCode, PlannedStep } from '@/lib/orchestration/planner';

export const ARIA_AGENT_CODE = 'assistant-agent';

export interface AgentChatMessage {
  id: string;
  role: 'user' | 'agent' | 'system';
  content: string;
  taskId: string | null;
  meta: Record<string, unknown>;
  createdAt: string;
}

interface Row {
  id: string;
  role: 'user' | 'agent' | 'system';
  content: string;
  task_id: string | null;
  meta: Record<string, unknown> | null;
  created_at: string;
}

const AGENT_LABELS: Record<AgentCode, string> = {
  'work-agent': 'the Work & Engineering agent',
  'brand-agent': 'the Brand & Publishing agent',
  'meeting-agent': 'the Meetings & Representation agent',
  'academy-agent': 'the Academy & Mentorship agent',
  'assistant-agent': 'your Personal Assistant agent',
  'intelligence-agent': 'the Intelligence & Reporting agent',
};

const DEPARTMENT_LABELS: Record<string, string> = {
  work: 'software engineering',
  brand: 'personal brand',
  meetings: 'meetings',
  academy: 'academy',
  assistant: 'personal operations',
  intelligence: 'intelligence',
};

const personaLabels: Record<AgentCode, string> = {
  'work-agent': 'Work & engineering',
  'brand-agent': 'Brand & publishing',
  'meeting-agent': 'Meetings',
  'academy-agent': 'Academy & mentorship',
  'assistant-agent': 'Personal assistant',
  'intelligence-agent': 'Intelligence & reporting',
};

function toMessage(row: Row): AgentChatMessage {
  return {
    id: row.id,
    role: row.role,
    content: row.content,
    taskId: row.task_id,
    meta: row.meta ?? {},
    createdAt: row.created_at,
  };
}

export async function getOrCreateThread(ownerUserId: string): Promise<{ id: string; title: string }> {
  await query(
    `INSERT INTO agent_threads (owner_user_id, agent_code, title)
     VALUES ($1, $2, 'Executive thread')
     ON CONFLICT (owner_user_id, agent_code) DO NOTHING`,
    [ownerUserId, ARIA_AGENT_CODE],
  );

  const res = await query<{ id: string; title: string }>(
    `SELECT id, title FROM agent_threads
     WHERE owner_user_id = $1 AND agent_code = $2
     LIMIT 1`,
    [ownerUserId, ARIA_AGENT_CODE],
  );

  const thread = res.rows[0];
  if (!thread) throw new Error('Unable to open the agent thread.');
  return thread;
}

export async function listAgentMessages(
  ownerUserId: string,
  limit = 40,
): Promise<AgentChatMessage[]> {
  const thread = await getOrCreateThread(ownerUserId);
  const res = await query<Row>(
    `SELECT id, role, content, task_id, meta, created_at
     FROM agent_messages
     WHERE thread_id = $1 AND owner_user_id = $2
     ORDER BY created_at ASC
     LIMIT $3`,
    [thread.id, ownerUserId, limit],
  );
  return res.rows.map(toMessage);
}

async function appendMessage(params: {
  threadId: string;
  ownerUserId: string;
  role: 'user' | 'agent' | 'system';
  content: string;
  taskId?: string | null;
  meta?: Record<string, unknown>;
}): Promise<AgentChatMessage> {
  const res = await query<Row>(
    `INSERT INTO agent_messages (thread_id, owner_user_id, role, content, task_id, meta)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)
     RETURNING id, role, content, task_id, meta, created_at`,
    [
      params.threadId,
      params.ownerUserId,
      params.role,
      params.content,
      params.taskId ?? null,
      JSON.stringify(params.meta ?? {}),
    ],
  );

  await query(`UPDATE agent_threads SET updated_at = NOW() WHERE id = $1`, [params.threadId]);

  const row = res.rows[0];
  if (!row) throw new Error('Unable to persist the agent message.');
  return toMessage(row);
}

interface OperationalContext {
  ownerFirstName: string;
  completed: number;
  active: number;
  awaiting: number;
  failed: number;
  pendingApprovals: Array<{ title: string; riskLevel: string; department: string }>;
  latestTask: { title: string; status: string; createdAt: string } | null;
  workerOnline: boolean;
  pendingApprovalsTotal: number;
}

async function getOperationalContext(ownerUserId: string): Promise<OperationalContext> {
  const [ownerRes, taskStatsRes, approvalsRes, latestRes, workerRes] = await Promise.all([
    query<{ full_name: string }>('SELECT full_name FROM users WHERE id = $1 LIMIT 1', [ownerUserId]),
    query<{
      completed: number;
      active: number;
      awaiting: number;
      failed: number;
    }>(
      `SELECT
         COUNT(*) FILTER (WHERE status = 'completed')::int AS completed,
         COUNT(*) FILTER (WHERE status IN ('queued', 'planning', 'running', 'retrying', 'paused'))::int AS active,
         COUNT(*) FILTER (WHERE status = 'awaiting_approval')::int AS awaiting,
         COUNT(*) FILTER (WHERE status = 'failed')::int AS failed
       FROM tasks WHERE owner_user_id = $1`,
      [ownerUserId],
    ),
    query<{ title: string; risk_level: string; department: string }>(
      `SELECT title, risk_level, department FROM approvals
       WHERE owner_user_id = $1 AND status = 'pending'
       ORDER BY created_at DESC LIMIT 5`,
      [ownerUserId],
    ),
    query<{ title: string; status: string; created_at: string }>(
      `SELECT title, status, created_at FROM tasks
       WHERE owner_user_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [ownerUserId],
    ),
    query<{ online: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM infrastructure_events
         WHERE event_type = 'worker_heartbeat' AND created_at > NOW() - INTERVAL '2 minutes'
       ) AS online`,
    ),
  ]);

  const stats = taskStatsRes.rows[0];
  const latest = latestRes.rows[0];

  return {
    ownerFirstName: ownerRes.rows[0]?.full_name?.split(' ')[0] ?? 'Jeremiah',
    completed: stats?.completed ?? 0,
    active: stats?.active ?? 0,
    awaiting: stats?.awaiting ?? 0,
    failed: stats?.failed ?? 0,
    pendingApprovals: approvalsRes.rows.map((row) => ({
      title: row.title,
      riskLevel: row.risk_level,
      department: row.department,
    })),
    latestTask: latest
      ? { title: latest.title, status: latest.status, createdAt: latest.created_at }
      : null,
    workerOnline: workerRes.rows[0]?.online ?? false,
    pendingApprovalsTotal: approvalsRes.rows.length,
  };
}

function lagosGreeting(): string {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Lagos',
      hour: '2-digit',
      hour12: false,
    }).format(new Date()),
  );
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function statusReply(context: OperationalContext): string {
  const lines = [
    `${context.completed} completed, ${context.active} active, ${context.awaiting} waiting at the gate${context.failed > 0 ? `, ${context.failed} failed` : ''}.`,
    context.workerOnline
      ? 'The durable worker is online and polling the queue.'
      : 'The worker is currently in standby, so queued work will start as soon as it reconnects.',
  ];
  if (context.latestTask) {
    lines.push(
      `Most recent operation: “${context.latestTask.title}” — ${context.latestTask.status.replace(/_/g, ' ')}.`,
    );
  } else {
    lines.push('No operations have been recorded yet. Give me the first one.');
  }
  if (context.pendingApprovalsTotal > 0) {
    lines.push(`${context.pendingApprovalsTotal} decision(s) need you in the approval gate.`);
  }
  return lines.join(' ');
}

function approvalReply(context: OperationalContext): string {
  if (context.pendingApprovals.length === 0) {
    return 'Nothing is waiting at the approval gate. Production deploys, financial actions and Level 2 announcements will pause there automatically.';
  }
  const items = context.pendingApprovals
    .map((item) => `• ${item.title} — ${item.riskLevel} risk, ${item.department.replace(/_/g, ' ')}`)
    .join('\n');
  return `You have ${context.pendingApprovals.length} decision(s) waiting:\n\n${items}\n\nApprove or reject them from the overview deck. I will not execute any of them without your sign-off.`;
}

function capabilitiesReply(context: OperationalContext): string {
  return [
    `I am ARIA, your executive agent — a working presence, not a search box.`,
    '',
    'Think — I hold the context of your projects, brand, academy and operations, and I explain trade-offs before acting.',
    'Plan — I turn a request into a department plan with explicit verification steps.',
    'Execute — I queue the work on the durable worker and track every step in the ledger.',
    'Guard — I pause risky actions at the approval gate and never move money or production without you.',
    'Talk — I listen with your voice and I can answer aloud.',
    '',
    `${context.workerOnline ? 'The core is online now.' : 'The core is in standby right now.'} Ask me for status at any point.`,
  ].join('\n');
}

function greetingReply(context: OperationalContext): string {
  const approvals =
    context.pendingApprovalsTotal > 0
      ? ` You also have ${context.pendingApprovalsTotal} approval decision(s) waiting.`
      : '';
  return `${lagosGreeting()}, ${context.ownerFirstName}. ARIA here, and I am listening. I can think through a problem, plan it across the six departments, queue the work and report back.${approvals} What are we handling?`;
}

function planReply(params: {
  enqueued: Awaited<ReturnType<typeof enqueueCommand>>;
  context: OperationalContext;
}): string {
  const { enqueued, context } = params;
  const department = DEPARTMENT_LABELS[enqueued.department] ?? enqueued.department;
  const firstStep = enqueued.steps[0]?.title ?? 'resolve the request';
  const statusLine = enqueued.requiresApproval
    ? `It is prepared and held at the approval gate as task ${enqueued.id.slice(0, 8)}. The plan has ${enqueued.steps.length} checks and starts with “${firstStep}”.`
    : `It is queued now as task ${enqueued.id.slice(0, 8)}. The plan has ${enqueued.steps.length} checks and starts with “${firstStep}”.`;

  const lines = [
    `I have taken this as a ${department} request and routed it to ${AGENT_LABELS[enqueued.agentCode]}.`,
    '',
    statusLine,
  ];

  if (enqueued.requiresApproval) {
    lines.push(
      `This needs your explicit approval before it proceeds: ${enqueued.approvalReason ?? 'the action is classified as high risk.'} I will hold at the gate.`,
    );
  } else if (context.workerOnline) {
    lines.push('The durable worker is online and will pick it up from the queue. I will record every step and report the outcome here.');
  } else {
    lines.push('The worker is in standby. The task is safely stored in PostgreSQL and will start as soon as the core reconnects.');
  }

  lines.push('You can keep talking to me meanwhile — ask “status” and I will read the ledger.');
  return lines.join('\n');
}

function looksConversational(text: string): 'status' | 'approvals' | 'capabilities' | 'greeting' | 'thanks' | null {
  const t = text.trim().toLowerCase();
  if (/^(hi|hello|hey|yo|good (morning|afternoon|evening))\b[!. ]*$/.test(t) || (t.length < 26 && /^(hi|hello|hey)\b/.test(t))) {
    return 'greeting';
  }
  if (/^(thanks|thank you|nice|great|well done|perfect|okay|ok)\b[!. ]*$/.test(t)) {
    return 'thanks';
  }
  if (/(who are you|what can you do|what do you do|your capabilities|how do you work|help me understand you)/.test(t)) {
    return 'capabilities';
  }
  if (/(what needs my approval|pending approval|approval gate|what.*waiting for me)/.test(t)) {
    return 'approvals';
  }
  if (
    /^(status|progress|update|report|summary)\b/.test(t) ||
    /(what.*(completed|done|happening|going on)|how.*going|give me.*(status|update|summary)|what did.*(do|complete))/.test(t)
  ) {
    return 'status';
  }
  return null;
}

export interface AgentTurnResult {
  threadId: string;
  userMessage: AgentChatMessage;
  agentMessage: AgentChatMessage;
}

export async function respondToOwner(params: {
  ownerUserId: string;
  message: string;
}): Promise<AgentTurnResult> {
  const thread = await getOrCreateThread(params.ownerUserId);
  const context = await getOperationalContext(params.ownerUserId);
  const text = params.message.trim();

  const userMessage = await appendMessage({
    threadId: thread.id,
    ownerUserId: params.ownerUserId,
    role: 'user',
    content: text,
  });

  const intent = looksConversational(text);

  if (intent) {
    let content: string;
    switch (intent) {
      case 'greeting':
        content = greetingReply(context);
        break;
      case 'thanks':
        content = `Always, ${context.ownerFirstName}. I will keep the ledger current and tell you the moment something needs your judgement.`;
        break;
      case 'capabilities':
        content = capabilitiesReply(context);
        break;
      case 'approvals':
        content = approvalReply(context);
        break;
      default:
        content = statusReply(context);
    }

    const agentMessage = await appendMessage({
      threadId: thread.id,
      ownerUserId: params.ownerUserId,
      role: 'agent',
      content,
      meta: { kind: intent, provider: 'local_reply_composer' },
    });

    return { threadId: thread.id, userMessage, agentMessage };
  }

  try {
    const enqueued = await enqueueCommand({
      ownerUserId: params.ownerUserId,
      commandText: text,
    });

    const fallback = planReply({ enqueued, context });
    const inference = await runBudgetedAIInference({
      ownerUserId: params.ownerUserId,
      department: enqueued.department,
      taskId: enqueued.id,
      request: {
        systemPrompt: [
          'You are ARIA, the executive agent inside Jeremiah Nwabueze Nwite\'s AI Command Centre.',
          'You are calm, precise, warm and professional. You speak as a trusted chief of staff.',
          'The owner\'s request has been QUEUED, not completed. Never claim that work is finished, deployed, or verified.',
          'Summarise what was understood, which department owns it, and what happens next.',
          'If approval is required, say plainly that you are holding at the gate.',
          'Never invent facts, metrics, meetings, clients or achievements. No markdown headings. Max 120 words.',
        ].join(' '),
        userPrompt: [
          `Owner message: ${text}`,
          `Routed department: ${enqueued.department}`,
          `Owning agent: ${personaLabels[enqueued.agentCode]}`,
          `Task status: ${enqueued.status}`,
          `Plan steps: ${enqueued.steps.map((step, index) => `${index + 1}. ${step.title}`).join(' | ')}`,
          `Approval required: ${enqueued.requiresApproval ? `yes — ${enqueued.approvalReason ?? 'high-risk action'}` : 'no'}`,
          `Worker online: ${context.workerOnline ? 'yes' : 'no'}`,
          'Reply to the owner now, in second person, confirming the task is queued and explaining the next step.',
        ].join('\n'),
        maxTokens: 220,
        temperature: 0.4,
      },
      deterministicFallbackSummary: fallback,
    });

    const content = inference.text.trim() || fallback;
    const agentMessage = await appendMessage({
      threadId: thread.id,
      ownerUserId: params.ownerUserId,
      role: 'agent',
      content,
      taskId: enqueued.id,
      meta: {
        kind: 'plan',
        taskStatus: enqueued.status,
        agentCode: enqueued.agentCode,
        department: enqueued.department,
        steps: enqueued.steps as PlannedStep[],
        requiresApproval: enqueued.requiresApproval,
        approvalReason: enqueued.approvalReason,
        provider: inference.usedProvider,
        model: inference.model,
        isLiveRemoteCall: inference.isLiveRemoteCall,
      },
    });

    return { threadId: thread.id, userMessage, agentMessage };
  } catch (err) {
    const content = `I hit a problem while queueing that request. Nothing was executed. I have kept your message, and you can retry in a moment — or send a shorter instruction and I will route it again.`;
    const agentMessage = await appendMessage({
      threadId: thread.id,
      ownerUserId: params.ownerUserId,
      role: 'agent',
      content,
      meta: {
        kind: 'error',
        degraded: true,
        error: err instanceof Error ? err.message : 'Unknown agent error',
      },
    });
    return { threadId: thread.id, userMessage, agentMessage };
  }
}
