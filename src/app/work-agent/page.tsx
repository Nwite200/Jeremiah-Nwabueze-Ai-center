import { CommandShell } from '@/components/CommandShell';
import { WorkAgentClient } from '@/components/WorkAgentClient';
import { getWorkDepartmentSnapshot } from '@/lib/work/service';
import { requireShellContext } from '@/lib/shell-data';

export const dynamic = 'force-dynamic';

export default async function WorkAgentPage() {
  const ctx = await requireShellContext();
  const snapshot = await getWorkDepartmentSnapshot(ctx.user.id);

  return (
    <CommandShell
      user={ctx.user}
      monthlyBudgetNgn={ctx.budget.monthlyLimitNgn}
      currentSpendNgn={ctx.budget.currentMonthSpendNgn}
      initialTheme={ctx.theme}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>AI Work &amp; Software Development</h1>
          <p style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--text-secondary)' }}>
            Repository discovery, Project Intelligence Profiles, isolated workspace execution, and reviewable pull requests.
          </p>
        </div>
        <span className="cc-pill cc-pill-accent mono">Phase 3 · Live</span>
      </div>

      <WorkAgentClient initialSnapshot={snapshot} />
    </CommandShell>
  );
}
