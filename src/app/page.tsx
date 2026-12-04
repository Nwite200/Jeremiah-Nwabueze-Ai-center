import { CommandShell } from '@/components/CommandShell';
import { OverviewClient } from '@/components/OverviewClient';
import { getOverviewSnapshot } from '@/lib/dashboard/service';
import { requireShellContext } from '@/lib/shell-data';

export const dynamic = 'force-dynamic';

export default async function OverviewPage() {
  const ctx = await requireShellContext();
  const snapshot = await getOverviewSnapshot(ctx.user.id);
  const firstName = ctx.user.fullName.split(' ')[0] ?? 'Jeremiah';

  const now = new Date();
  const todayLabel = new Intl.DateTimeFormat('en-NG', {
    timeZone: 'Africa/Lagos',
    weekday: 'long',
    day: '2-digit',
    month: 'long',
  }).format(now);
  const hourPart = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Lagos',
    hour: '2-digit',
    hour12: false,
  })
    .formatToParts(now)
    .find((part) => part.type === 'hour');
  const lagosHour = Number(hourPart?.value ?? '0');
  const greeting = lagosHour < 12 ? 'Good morning' : lagosHour < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <CommandShell
      user={ctx.user}
      monthlyBudgetNgn={ctx.budget.monthlyLimitNgn}
      currentSpendNgn={ctx.budget.currentMonthSpendNgn}
      initialTheme={ctx.theme}
    >
      <OverviewClient
        initialSnapshot={snapshot}
        ownerFirstName={firstName}
        greeting={greeting}
        todayLabel={todayLabel}
      />
    </CommandShell>
  );
}
