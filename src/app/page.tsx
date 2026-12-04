import { CommandShell } from '@/components/CommandShell';
import { OverviewClient } from '@/components/OverviewClient';
import { getOverviewSnapshot } from '@/lib/dashboard/service';
import { requireShellContext } from '@/lib/shell-data';

export const dynamic = 'force-dynamic';

export default async function OverviewPage() {
  const ctx = await requireShellContext();
  const snapshot = await getOverviewSnapshot(ctx.user.id);

  return (
    <CommandShell
      user={ctx.user}
      monthlyBudgetNgn={ctx.budget.monthlyLimitNgn}
      currentSpendNgn={ctx.budget.currentMonthSpendNgn}
      initialTheme={ctx.theme}
    >
      <div>
        <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>Command Overview</h1>
        <p style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--text-secondary)' }}>
          Cloud-first digital operations across all six departments · Timezone {ctx.timezone}
        </p>
      </div>
      <OverviewClient initialSnapshot={snapshot} />
    </CommandShell>
  );
}
