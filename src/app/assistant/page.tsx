import { query } from '@/db/pool';
import { CommandShell } from '@/components/CommandShell';
import { AssistantClient } from '@/components/AssistantClient';
import { AgentConversation } from '@/components/AgentConversation';
import { DailyBriefingCard } from '@/components/DailyBriefingCard';
import { listAgentMessages } from '@/lib/agent/conversation';
import { buildDailyBriefing } from '@/lib/agent/briefing';
import { listMemories } from '@/lib/orchestration/memory';
import { requireShellContext } from '@/lib/shell-data';

export const dynamic = 'force-dynamic';

export default async function AssistantPage() {
  const ctx = await requireShellContext();

  const [messages, tasksRes, memories, providersRes, approvalsRes, workerRes, briefing, projectsRes] =
    await Promise.all([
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
    buildDailyBriefing(ctx.user.id),
    query<{
      id: string;
      name: string;
      slug: string;
      repo_owner: string | null;
      repo_name: string | null;
    }>(
      `SELECT p.id, p.name, p.slug, r.repo_owner, r.repo_name
       FROM projects p
       LEFT JOIN LATERAL (
         SELECT repo_owner, repo_name FROM repositories
         WHERE project_id = p.id ORDER BY created_at ASC LIMIT 1
       ) r ON TRUE
       WHERE p.owner_user_id = $1
       ORDER BY p.updated_at DESC`,
      [ctx.user.id],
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
  const fullName = briefing.fullName || ctx.user.fullName;

  return (
    <CommandShell
      user={ctx.user}
      monthlyBudgetNgn={ctx.budget.monthlyLimitNgn}
      currentSpendNgn={ctx.budget.currentMonthSpendNgn}
      initialTheme={ctx.theme}
    >
      <DailyBriefingCard briefing={briefing} />

      <AgentConversation
        initialMessages={messages}
        ownerFirstName={firstName}
        ownerFullName={fullName}
        projects={projectsRes.rows.map((project) => ({
          id: project.id,
          name: project.name,
          repo: project.repo_owner && project.repo_name
            ? `${project.repo_owner}/${project.repo_name}`
            : null,
        }))}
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
