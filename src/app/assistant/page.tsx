import { query } from '@/db/pool';
import { CommandShell } from '@/components/CommandShell';
import { AssistantClient } from '@/components/AssistantClient';
import { AgentConversation } from '@/components/AgentConversation';
import { listAgentMessages } from '@/lib/agent/conversation';
import { listMemories } from '@/lib/orchestration/memory';
import { requireShellContext } from '@/lib/shell-data';

export const dynamic = 'force-dynamic';

export default async function AssistantPage() {
  const ctx = await requireShellContext();

  const [messages, tasksRes, memories, providersRes, approvalsRes, workerRes] = await Promise.all([
    listAgentMessages(ctx.user.id),
    query<{
      id: string;
      category: string;
      title: string;
      command_text: string;
      status: string;
      current_step: string | null;
      result_summary: string | null;
      created_at: string;
    }>(
      `SELECT id, category, title, command_text, status, current_step, result_summary, created_at
       FROM tasks WHERE owner_user_id = $1 ORDER BY created_at DESC LIMIT 20`,
      [ctx.user.id],
    ),
    listMemories({ ownerUserId: ctx.user.id, limit: 25 }),
    query<{
      id: string;
      slug: string;
      display_name: string;
      is_free_tier_eligible: boolean;
      is_enabled: boolean;
      has_secret: boolean;
    }>(
      `SELECT id, slug, display_name, is_free_tier_eligible, is_enabled, (secret_id IS NOT NULL) AS has_secret
       FROM ai_providers WHERE owner_user_id = $1 ORDER BY is_free_tier_eligible DESC, slug ASC`,
      [ctx.user.id],
    ),
    query<{ pending: number }>(
      `SELECT COUNT(*)::int AS pending FROM approvals
       WHERE owner_user_id = $1 AND status = 'pending'`,
      [ctx.user.id],
    ),
    query<{ online: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM infrastructure_events
         WHERE event_type = 'worker_heartbeat' AND created_at > NOW() - INTERVAL '2 minutes'
       ) AS online`,
    ),
  ]);

  const liveProvider = providersRes.rows.find((provider) => provider.is_enabled && provider.has_secret);
  const workerOnline = workerRes.rows[0]?.online ?? false;
  const approvalsPending = approvalsRes.rows[0]?.pending ?? 0;
  const providerLabel = liveProvider ? liveProvider.display_name : 'Local composer · ₦0';
  const budgetLabel =
    ctx.budget.monthlyLimitNgn > 0
      ? `₦${ctx.budget.monthlyLimitNgn.toLocaleString('en-NG')}`
      : '₦0 policy';
  const firstName = ctx.user.fullName.split(' ')[0] ?? 'Jeremiah';

  return (
    <CommandShell
      user={ctx.user}
      monthlyBudgetNgn={ctx.budget.monthlyLimitNgn}
      currentSpendNgn={ctx.budget.currentMonthSpendNgn}
      initialTheme={ctx.theme}
    >
      <header className="agent-hero">
        <div className="agent-hero-copy">
          <p className="md-eyebrow">
            <span className="md-live-dot" />
            Executive agent
            <span className="md-eyebrow-sep">/</span>
            Always on
          </p>
          <h1 className="agent-hero-title">
            ARIA<span>thinks, plans, executes.</span>
          </h1>
          <p className="agent-hero-lede">
            {firstName}, this is your working presence: a conversational chief of staff that reads
            the thread, routes work across the six departments, speaks the answer aloud, and stops
            anything risky at the gate.
          </p>
        </div>
        <div className="agent-hero-meta">
          <span className="agent-hero-chip">
            <span className="md-live-dot" />
            {workerOnline ? 'Worker live' : 'Worker standby'}
          </span>
          <span className="agent-hero-chip">{providerLabel}</span>
          <span className="agent-hero-chip">{budgetLabel}</span>
        </div>
      </header>

      <AgentConversation
        initialMessages={messages}
        ownerFirstName={firstName}
        providerLabel={providerLabel}
        workerOnline={workerOnline}
        approvalsPending={approvalsPending}
        budgetLabel={budgetLabel}
      />

      <section className="agent-console" aria-label="Operations console">
        <div className="md-panel-head">
          <div>
            <p className="md-eyebrow">
              <span className="md-eyebrow-index">02</span> Operations console
            </p>
            <h2 className="md-h2">Tasks, memory and providers</h2>
          </div>
          <p className="md-panel-note">The ledger behind every conversation</p>
        </div>
        <AssistantClient
          initialTasks={tasksRes.rows}
          initialMemories={memories}
          initialProviders={providersRes.rows}
        />
      </section>
    </CommandShell>
  );
}
