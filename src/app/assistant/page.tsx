import { query } from '@/db/pool';
import { CommandShell } from '@/components/CommandShell';
import { AssistantClient } from '@/components/AssistantClient';
import { listMemories } from '@/lib/orchestration/memory';
import { requireShellContext } from '@/lib/shell-data';

export const dynamic = 'force-dynamic';

export default async function AssistantPage() {
  const ctx = await requireShellContext();
  const [tasksRes, memories, providersRes] = await Promise.all([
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
  ]);

  return (
    <CommandShell
      user={ctx.user}
      monthlyBudgetNgn={ctx.budget.monthlyLimitNgn}
      currentSpendNgn={ctx.budget.currentMonthSpendNgn}
      initialTheme={ctx.theme}
    >
      <div>
        <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>AI Assistant &amp; Orchestration Engine</h1>
        <p style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--text-secondary)' }}>
          Interchangeable AI provider adapters, persistent agent memory, task planning, and durable background execution history.
        </p>
      </div>

      <AssistantClient
        initialTasks={tasksRes.rows}
        initialMemories={memories}
        initialProviders={providersRes.rows}
      />
    </CommandShell>
  );
}
