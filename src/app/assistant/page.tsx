import { query } from '@/db/pool';
import { CommandShell } from '@/components/CommandShell';
import { VoiceCommandBar } from '@/components/VoiceCommandBar';
import { requireShellContext } from '@/lib/shell-data';

export const dynamic = 'force-dynamic';

export default async function AssistantPage() {
  const ctx = await requireShellContext();
  const [agentsRes, tasksRes] = await Promise.all([
    query<{ code: string; name: string; department: string; description: string; is_enabled: boolean }>(
      'SELECT code, name, department, description, is_enabled FROM agent_profiles WHERE owner_user_id = $1 ORDER BY department',
      [ctx.user.id],
    ),
    query<{ id: string; category: string; title: string; status: string; current_step: string | null; created_at: string }>(
      'SELECT id, category, title, status, current_step, created_at FROM tasks WHERE owner_user_id = $1 ORDER BY created_at DESC LIMIT 15',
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
        <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>AI Assistant & Central Orchestration</h1>
        <p style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--text-secondary)' }}>
          Natural-language command routing across all six departments (Phase 1 durable queue active; Phase 2 AI orchestration next).
        </p>
      </div>

      <VoiceCommandBar />

      <section className="cc-card">
        <h2 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 700 }}>Registered Department Agents</h2>
        <div className="cc-grid-2">
          {agentsRes.rows.map((agent) => (
            <div key={agent.code} className="cc-card-elevated">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 13.5 }}>{agent.name}</strong>
                <span className="cc-pill cc-pill-ok">{agent.is_enabled ? 'Ready' : 'Paused'}</span>
              </div>
              <p style={{ margin: '6px 0 0', fontSize: 12.5, color: 'var(--text-secondary)' }}>
                {agent.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section className="cc-card">
        <h2 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 700 }}>Command Queue History</h2>
        {tasksRes.rows.length === 0 ? (
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
            No commands queued yet.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {tasksRes.rows.map((t) => (
              <div key={t.id} className="cc-card-elevated" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13.5 }}>{t.title}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t.category} · {t.current_step}</div>
                </div>
                <span className="cc-pill mono">{t.status}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </CommandShell>
  );
}
