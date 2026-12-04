import { CommandShell } from '@/components/CommandShell';
import { requireShellContext } from '@/lib/shell-data';

export async function DepartmentPlaceholder({
  title,
  department,
  phaseNumber,
  summary,
  policies,
}: {
  title: string;
  department: string;
  phaseNumber: number;
  summary: string;
  policies: string[];
}) {
  const ctx = await requireShellContext();

  return (
    <CommandShell
      user={ctx.user}
      monthlyBudgetNgn={ctx.budget.monthlyLimitNgn}
      currentSpendNgn={ctx.budget.currentMonthSpendNgn}
      initialTheme={ctx.theme}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>{title}</h1>
          <p style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--text-secondary)' }}>
            {department}
          </p>
        </div>
        <span className="cc-pill cc-pill-accent mono">Scheduled: Phase {phaseNumber}</span>
      </div>

      <section className="cc-card">
        <h2 style={{ margin: '0 0 8px', fontSize: 15, fontWeight: 700 }}>Architecture & Scope</h2>
        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)' }}>{summary}</p>
      </section>

      <section className="cc-card">
        <h2 style={{ margin: '0 0 10px', fontSize: 15, fontWeight: 700 }}>Enforced Governance & Guardrails</h2>
        <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13.5, color: 'var(--text-secondary)' }}>
          {policies.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </section>
    </CommandShell>
  );
}
