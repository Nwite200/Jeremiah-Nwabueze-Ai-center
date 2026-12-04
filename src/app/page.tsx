import { CommandShell } from '@/components/CommandShell';
import { OverviewClient } from '@/components/OverviewClient';
import { getOverviewSnapshot } from '@/lib/dashboard/service';
import { requireShellContext } from '@/lib/shell-data';

export const dynamic = 'force-dynamic';

export default async function OverviewPage() {
  const ctx = await requireShellContext();
  const snapshot = await getOverviewSnapshot(ctx.user.id);
  const firstName = ctx.user.fullName.split(' ')[0] ?? 'Jeremiah';

  return (
    <CommandShell
      user={ctx.user}
      monthlyBudgetNgn={ctx.budget.monthlyLimitNgn}
      currentSpendNgn={ctx.budget.currentMonthSpendNgn}
      initialTheme={ctx.theme}
    >
      <OverviewClient initialSnapshot={snapshot} ownerFirstName={firstName} />
    </CommandShell>
  );
}
