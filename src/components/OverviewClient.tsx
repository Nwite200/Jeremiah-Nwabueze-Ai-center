'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { OverviewSnapshot } from '@/lib/dashboard/service';
import { VoiceCommandBar } from './VoiceCommandBar';

export function OverviewClient({ initialSnapshot }: { initialSnapshot: OverviewSnapshot }) {
  const router = useRouter();
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const [busyApprovalId, setBusyApprovalId] = useState<string | null>(null);

  async function refreshOverview() {
    const res = await fetch('/api/overview');
    if (res.ok) {
      setSnapshot(await res.json());
    }
    router.refresh();
  }

  async function decideApproval(id: string, decision: 'approved' | 'rejected') {
    setBusyApprovalId(id);
    try {
      const res = await fetch(`/api/approvals/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision }),
      });
      if (res.ok) {
        await refreshOverview();
      }
    } finally {
      setBusyApprovalId(null);
    }
  }

  const kpis = [
    { label: 'Active Tasks', value: snapshot.tasks.active, meta: `${snapshot.tasks.awaitingApproval} awaiting approval` },
    { label: 'Completed Tasks', value: snapshot.tasks.completed, meta: `${snapshot.tasks.failed} failed` },
    { label: 'Pending Approvals', value: snapshot.approvals.pendingCount, meta: 'Human escalation gate' },
    { label: 'Monthly Spend', value: `₦${snapshot.budget.currentMonthSpendNgn}`, meta: `Cap ₦${snapshot.budget.monthlyLimitNgn}` },
    { label: 'Upcoming Meetings', value: snapshot.meetings.upcomingCount, meta: `${snapshot.meetings.aiAttendedCount} AI attended` },
    { label: 'Upcoming Classes', value: snapshot.academy.upcomingClassesCount, meta: `${snapshot.academy.studentProgressAlertsCount} student alerts` },
    { label: 'Social Publishing', value: snapshot.social.scheduledPostsCount, meta: `${snapshot.social.publishedPostsCount} published · ${snapshot.social.connectedAccountsCount} connected` },
    { label: 'Projects & AI Usage', value: snapshot.projects.totalCount, meta: `${snapshot.projects.activeDeploymentsCount} deploys · ${snapshot.aiUsage.requestsToday} AI req today` },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <VoiceCommandBar onTaskQueued={refreshOverview} />

      <section aria-label="Operational Telemetry">
        <div className="cc-grid-kpi">
          {kpis.map((kpi) => (
            <div key={kpi.label} className="cc-card">
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 500 }}>
                {kpi.label}
              </div>
              <div className="mono" style={{ fontSize: 24, fontWeight: 700, marginTop: 4 }}>
                {kpi.value}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
                {kpi.meta}
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="cc-grid-2">
        <section className="cc-card" aria-label="Pending Approvals">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Pending Approvals</h2>
            <span className={`cc-pill ${snapshot.approvals.pendingCount > 0 ? 'cc-pill-warn' : 'cc-pill-ok'}`}>
              {snapshot.approvals.pendingCount} open
            </span>
          </div>

          {snapshot.approvals.items.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
              No sensitive operations awaiting approval. Production deploys, Level 2 announcements, and financial/legal decisions escalate here.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {snapshot.approvals.items.map((item) => (
                <div key={item.id} className="cc-card-elevated">
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <strong style={{ fontSize: 13.5 }}>{item.title}</strong>
                    <span className="cc-pill cc-pill-warn">{item.riskLevel}</span>
                  </div>
                  <p style={{ margin: '6px 0 10px', fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    {item.summary}
                  </p>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="cc-btn cc-btn-primary"
                      disabled={busyApprovalId === item.id}
                      onClick={() => decideApproval(item.id, 'approved')}
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      className="cc-btn"
                      disabled={busyApprovalId === item.id}
                      onClick={() => decideApproval(item.id, 'rejected')}
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="cc-card" aria-label="Important Notifications">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Important Notifications</h2>
            <span className="cc-pill">{snapshot.notifications.length} unread</span>
          </div>

          {snapshot.notifications.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
              All systems nominal. Budget guard active at ₦{snapshot.budget.monthlyLimitNgn}/month.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {snapshot.notifications.map((n) => (
                <div key={n.id} className="cc-card-elevated">
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <strong style={{ fontSize: 13 }}>{n.title}</strong>
                    <span className={`cc-pill ${n.severity === 'urgent' ? 'cc-pill-danger' : 'cc-pill-warn'}`}>
                      {n.severity}
                    </span>
                  </div>
                  <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    {n.body}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="cc-card" aria-label="Durable Background Tasks">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Recent Durable Tasks</h2>
          <span className="cc-pill">PostgreSQL Backed</span>
        </div>

        {snapshot.recentTasks.length === 0 ? (
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
            No tasks queued yet. Issue a command above to queue a persistent background job.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {snapshot.recentTasks.map((task) => (
              <div
                key={task.id}
                className="cc-card-elevated"
                style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}
              >
                <div style={{ minWidth: 200 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>{task.title}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {task.category} · {task.currentStep ?? 'Queued'}
                  </div>
                </div>
                <span className="cc-pill mono">{task.status}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
