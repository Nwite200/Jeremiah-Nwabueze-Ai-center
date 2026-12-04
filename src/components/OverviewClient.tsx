'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Code2,
  FileBarChart2,
  GraduationCap,
  Mail,
  PenTool,
  ShieldAlert,
  Video,
} from 'lucide-react';
import type { OverviewSnapshot } from '@/lib/dashboard/service';
import { AgentInterconnectionMap } from './AgentInterconnectionMap';
import { VoiceCommandBar } from './VoiceCommandBar';

const QUICK_AI_TOOLS = [
  {
    label: 'Fix code',
    agentCode: 'work-agent',
    agentName: 'AI Work & Software Engineering Agent',
    prompt: 'Inspect active project repository, run tests, and prepare a fix PR.',
    icon: 'code',
  },
  {
    label: 'Draft content',
    agentCode: 'brand-agent',
    agentName: 'AI Personal Brand & Social Media Agent',
    prompt: 'Prepare LinkedIn and Instagram thought-leadership posts from verified brand memory.',
    icon: 'pen',
  },
  {
    label: 'Brief a meeting',
    agentCode: 'meeting-agent',
    agentName: 'AI Meeting & Virtual Representation Agent',
    prompt: 'Prepare pre-meeting briefing notes and talking points for my next scheduled meeting.',
    icon: 'video',
  },
  {
    label: 'Teach a lesson',
    agentCode: 'academy-agent',
    agentName: 'AI Academy & Mentorship Agent',
    prompt: 'Prepare today’s approved mentorship lesson plan, exercises, and quiz.',
    icon: 'academy',
  },
  {
    label: 'Triage inbox',
    agentCode: 'assistant-agent',
    agentName: 'AI Personal Assistant Agent',
    prompt: 'Review priority action items, upcoming engagements, and schedule reminders.',
    icon: 'mail',
  },
  {
    label: 'Daily audit',
    agentCode: 'intelligence-agent',
    agentName: 'AI Intelligence, Monitoring & Reporting Agent',
    prompt: 'Compile today’s executive summary, quota telemetry, and completed work report.',
    icon: 'report',
  },
] as const;

function ToolIcon({ icon }: { icon: string }) {
  const props = { size: 14, strokeWidth: 1.4, color: 'currentColor' };
  switch (icon) {
    case 'code':
      return <Code2 {...props} />;
    case 'pen':
      return <PenTool {...props} />;
    case 'video':
      return <Video {...props} />;
    case 'academy':
      return <GraduationCap {...props} />;
    case 'mail':
      return <Mail {...props} />;
    default:
      return <FileBarChart2 {...props} />;
  }
}

function taskTone(status: string): 'completed' | 'active' | 'failed' {
  if (status === 'completed') return 'completed';
  if (status === 'failed' || status === 'cancelled') return 'failed';
  return 'active';
}

function formatTime(value: string): string {
  return new Intl.DateTimeFormat('en-NG', {
    timeZone: 'Africa/Lagos',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(value));
}

export function OverviewClient({
  initialSnapshot,
  ownerFirstName,
  greeting,
  todayLabel,
}: {
  initialSnapshot: OverviewSnapshot;
  ownerFirstName: string;
  greeting: string;
  todayLabel: string;
}) {
  const router = useRouter();
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const [busyApprovalId, setBusyApprovalId] = useState<string | null>(null);
  const [targetAgent, setTargetAgent] = useState<{ code: string; name: string } | null>(null);
  const [commandSeed, setCommandSeed] = useState<{ text: string; nonce: number } | null>(null);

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

  const totalTasks =
    snapshot.tasks.active + snapshot.tasks.completed + snapshot.tasks.failed + snapshot.tasks.awaitingApproval;
  const completionPct = totalTasks > 0 ? Math.round((snapshot.tasks.completed / totalTasks) * 100) : 0;
  const budgetPct =
    snapshot.budget.monthlyLimitNgn > 0
      ? Math.min(100, Math.round((snapshot.budget.currentMonthSpendNgn / snapshot.budget.monthlyLimitNgn) * 100))
      : 0;

  const cadenceMax = Math.max(1, ...snapshot.activity7d.flatMap((day) => [day.created, day.completed]));
  const cadenceCreated = snapshot.activity7d.reduce((sum, day) => sum + day.created, 0);
  const cadenceCompleted = snapshot.activity7d.reduce((sum, day) => sum + day.completed, 0);

  const todayItems = [
    ...snapshot.meetings.upcomingItems.map((meeting) => ({
      id: `meeting-${meeting.id}`,
      time: formatTime(meeting.startsAt),
      title: meeting.title,
      sub: `${meeting.platform.replace(/_/g, ' ')} · ${meeting.mode}`,
      tone: 'meeting' as const,
    })),
    ...snapshot.academy.upcomingClasses.map((session) => ({
      id: `class-${session.id}`,
      time: formatTime(session.scheduledAt),
      title: session.courseTitle,
      sub: `Academy · ${session.mode.replace(/_/g, ' ')}`,
      tone: 'academy' as const,
    })),
  ].sort((a, b) => a.time.localeCompare(b.time));

  return (
    <div className="cc-dash">
      <section className="cc-dash-hero cc-rise">
        <div className="cc-dash-hero-main">
          <p className="cc-eyebrow">
            <span className="cc-live-dot" />
            {todayLabel} · Lagos · {snapshot.workerStatus.online ? 'Worker online' : 'Worker standby'}
          </p>
          <h1 className="cc-dash-title">
            {greeting}, {ownerFirstName}.
            <em>Here is the state of the work.</em>
          </h1>
          <p className="cc-dash-lede">
            Six departments share one verified memory, one budget, and one approval gate. Choose a
            department below or dispatch a command — every operation is planned, logged, and
            executed by the durable worker.
          </p>

          <div className="cc-dash-quick" aria-label="Quick department commands">
            {QUICK_AI_TOOLS.map((tool) => (
              <button
                key={tool.label}
                type="button"
                className="cc-quick-action"
                onClick={() => {
                  setTargetAgent({ code: tool.agentCode, name: tool.agentName });
                  setCommandSeed({ text: tool.prompt, nonce: Date.now() });
                }}
              >
                <ToolIcon icon={tool.icon} />
                <span>{tool.label}</span>
              </button>
            ))}
          </div>
        </div>

        <aside className="cc-dash-rail" aria-label="Operating summary">
          <div className="cc-rail-stat">
            <span className="cc-rail-label">
              Open operations
              <CheckCircle2 size={12} strokeWidth={1.4} color="var(--ok)" />
            </span>
            <div className="cc-rail-value">
              {snapshot.tasks.active}
              <small>{snapshot.tasks.completed} completed</small>
            </div>
            <div className="cc-rail-sub">{snapshot.tasks.failed} failed attempts on record</div>
          </div>
          <div className="cc-rail-stat">
            <span className="cc-rail-label">Approval gate</span>
            <div className="cc-rail-value">
              {snapshot.approvals.pendingCount}
              <small>{snapshot.tasks.awaitingApproval} tasks paused</small>
            </div>
            <div className="cc-rail-sub">Financial, production, and Level 2 actions</div>
          </div>
          <div className="cc-rail-stat">
            <span className="cc-rail-label">Monthly spend · NGN</span>
            <div className="cc-rail-value">
              {snapshot.budget.currentMonthSpendNgn.toLocaleString('en-NG')}
              <small>cap {snapshot.budget.monthlyLimitNgn.toLocaleString('en-NG')}</small>
            </div>
            <div className="cc-rail-sub">No silent charges permitted</div>
          </div>
        </aside>
      </section>

      <div id="command">
        <VoiceCommandBar
          onTaskQueued={refreshOverview}
          targetAgent={targetAgent}
          onClearTargetAgent={() => setTargetAgent(null)}
          externalCommandSeed={commandSeed}
          welcomeMessage={`${greeting}, ${ownerFirstName}. I am ARIA, your command presence. Speak or type, and I will route the work across the six departments.`}
        />
      </div>

      <section className="cc-metric-band cc-rise" aria-label="Key metrics">
        <div className="cc-metric">
          <div className="cc-metric-label">Completed operations</div>
          <div className="cc-metric-value">{snapshot.tasks.completed}</div>
          <div className="cc-metric-sub">{completionPct}% of all recorded work</div>
        </div>
        <div className="cc-metric">
          <div className="cc-metric-label">AI requests today</div>
          <div className="cc-metric-value">{snapshot.aiUsage.requestsToday}</div>
          <div className="cc-metric-sub">
            {snapshot.aiUsage.tokensToday.toLocaleString('en-NG')} tokens processed
          </div>
        </div>
        <div className="cc-metric">
          <div className="cc-metric-label">Scheduled content</div>
          <div className="cc-metric-value">{snapshot.social.scheduledPostsCount}</div>
          <div className="cc-metric-sub">
            {snapshot.social.publishedPostsCount} published · {snapshot.social.connectedAccountsCount} channels
          </div>
        </div>
        <div className="cc-metric">
          <div className="cc-metric-label">Active projects</div>
          <div className="cc-metric-value">{snapshot.projects.totalCount}</div>
          <div className="cc-metric-sub">
            {snapshot.projects.activeDeploymentsCount} deployments · {snapshot.projects.pendingProdApprovalsCount} prod gates
          </div>
        </div>
      </section>

      <section className="cc-cadence-panel cc-rise" aria-label="Seven-day operating cadence">
        <div className="cc-cadence-head">
          <div>
            <p className="cc-panel-eyebrow">Operating cadence</p>
            <h2 className="cc-panel-title">Seven-day throughput</h2>
          </div>
          <p className="cc-panel-note">
            {cadenceCreated} created · {cadenceCompleted} completed · Africa/Lagos
          </p>
        </div>

        <div className="cc-cadence-grid">
          {snapshot.activity7d.map((day) => (
            <div key={day.date} className="cc-cadence-day">
              <div className="cc-cadence-count">
                <span>{day.created}</span>
                <span>{day.completed}</span>
              </div>
              <div className="cc-cadence-bars">
                <span
                  className="cc-cadence-bar"
                  data-kind="created"
                  style={{ height: `${Math.max(4, Math.round((day.created / cadenceMax) * 100))}%` }}
                  title={`${day.created} created`}
                />
                <span
                  className="cc-cadence-bar"
                  data-kind="completed"
                  style={{ height: `${Math.max(4, Math.round((day.completed / cadenceMax) * 100))}%` }}
                  title={`${day.completed} completed`}
                />
              </div>
              <div className="cc-cadence-label">{day.label}</div>
            </div>
          ))}
        </div>

        <div className="cc-cadence-legend">
          <span><i data-kind="created" /> Created</span>
          <span><i data-kind="completed" /> Completed</span>
        </div>
      </section>

      <div className="cc-dash-grid">
        <div className="cc-dash-col">
          <section className="cc-panel cc-rise" aria-label="Recent operations">
            <div className="cc-panel-head">
              <div>
                <p className="cc-panel-eyebrow">Operations ledger</p>
                <h2 className="cc-panel-title">What the departments are doing</h2>
              </div>
              <Link className="cc-panel-link" href="/assistant">
                Full execution log <ArrowUpRight size={12} strokeWidth={1.5} />
              </Link>
            </div>

            {snapshot.recentTasks.length === 0 ? (
              <p className="cc-empty">
                No operations recorded yet. Dispatch a command above or route work from a department
                below. The worker will pick it up from the PostgreSQL queue.
              </p>
            ) : (
              <div className="cc-task-list">
                {snapshot.recentTasks.map((task) => (
                  <div key={task.id} className="cc-task-row">
                    <span className="cc-status-dot" data-status={taskTone(task.status)} />
                    <div style={{ minWidth: 0 }}>
                      <div className="cc-task-title">{task.title}</div>
                      <div className="cc-task-sub">
                        {task.category.replace(/_/g, ' ')} · {task.currentStep ?? 'Queued for the worker'}
                      </div>
                    </div>
                    <span className="cc-task-state">{task.status.replace(/_/g, ' ')}</span>
                  </div>
                ))}
              </div>
            )}

            <div style={{ marginTop: 18 }}>
              <div className="cc-progress">
                <span style={{ width: `${completionPct}%` }} />
              </div>
              <div className="cc-progress-legend">
                <span>{snapshot.tasks.completed} completed</span>
                <span>{snapshot.tasks.active} active</span>
                <span>{snapshot.tasks.failed} failed</span>
              </div>
            </div>
          </section>

          <AgentInterconnectionMap
            nodes={snapshot.agentNetwork.nodes}
            edges={snapshot.agentNetwork.edges}
            activeTasksTotal={snapshot.tasks.active}
            monthlyBudgetNgn={snapshot.budget.monthlyLimitNgn}
            workerOnline={snapshot.workerStatus.online}
            pendingApprovalsTotal={snapshot.approvals.pendingCount}
            onSelectAgentForCommand={(code, name) => setTargetAgent({ code, name })}
          />
        </div>

        <aside className="cc-dash-col">
          <section className="cc-panel cc-rise" aria-label="Approval gate">
            <div className="cc-panel-head">
              <div>
                <p className="cc-panel-eyebrow">Approval gate</p>
                <h2 className="cc-panel-title">Decisions waiting for you</h2>
              </div>
              <ShieldAlert size={15} strokeWidth={1.4} color="var(--warn)" />
            </div>

            {snapshot.approvals.items.length === 0 ? (
              <p className="cc-empty" style={{ paddingTop: 4 }}>
                Nothing is waiting. Production deployments, financial commitments, and Level 2
                announcements will pause here before execution.
              </p>
            ) : (
              <div className="cc-approval-list">
                {snapshot.approvals.items.map((item) => (
                  <div key={item.id} className="cc-approval-item">
                    <div className="cc-approval-head">
                      <div>
                        <div className="cc-approval-title">{item.title}</div>
                        <div className="cc-task-sub">
                          {item.department.replace(/_/g, ' ')} · {item.riskLevel} risk
                        </div>
                      </div>
                    </div>
                    <p className="cc-approval-copy">{item.summary}</p>
                    <div className="cc-approval-actions">
                      <button
                        type="button"
                        className="cc-btn cc-btn-primary"
                        style={{ minHeight: 31, fontSize: 11.5 }}
                        disabled={busyApprovalId === item.id}
                        onClick={() => decideApproval(item.id, 'approved')}
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        className="cc-btn"
                        style={{ minHeight: 31, fontSize: 11.5 }}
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

          <section className="cc-panel cc-rise" aria-label="Today and alerts">
            <div className="cc-panel-head">
              <div>
                <p className="cc-panel-eyebrow">Today</p>
                <h2 className="cc-panel-title">Schedule and alerts</h2>
              </div>
              <CalendarClock size={15} strokeWidth={1.4} color="var(--accent-indigo)" />
            </div>

            <div className="cc-timeline">
              {todayItems.map((item) => (
                <div key={item.id} className="cc-timeline-item">
                  <span className="cc-time">{item.time}</span>
                  <div>
                    <div className="cc-timeline-title">{item.title}</div>
                    <div className="cc-timeline-sub">{item.sub}</div>
                  </div>
                </div>
              ))}

              {snapshot.notifications.slice(0, 4).map((notification) => (
                <div key={notification.id} className="cc-timeline-item">
                  <span className="cc-time">
                    <span
                      className="cc-status-dot"
                      data-status={notification.severity === 'urgent' ? 'failed' : 'active'}
                      style={{ display: 'inline-block', marginRight: 6 }}
                    />
                    Alert
                  </span>
                  <div>
                    <div className="cc-timeline-title">{notification.title}</div>
                    <div className="cc-timeline-sub">{notification.body}</div>
                  </div>
                </div>
              ))}

              {todayItems.length === 0 && snapshot.notifications.length === 0 && (
                <p className="cc-empty" style={{ paddingTop: 4 }}>
                  No meetings, classes, or alerts on the schedule. The assistant is holding the day
                  clear.
                </p>
              )}
            </div>
          </section>

          <section className="cc-panel cc-rise" aria-label="System telemetry">
            <div className="cc-panel-head">
              <div>
                <p className="cc-panel-eyebrow">System</p>
                <h2 className="cc-panel-title">Infrastructure and policy</h2>
              </div>
              <span className="cc-panel-note">{snapshot.aiProviders.length} AI adapters</span>
            </div>

            <div className="cc-telemetry">
              <div className="cc-telemetry-row">
                <span className="cc-telemetry-label">Zero-budget controller</span>
                <span className="cc-telemetry-value" data-tone={budgetPct > 80 ? 'warn' : 'ok'}>
                  {snapshot.budget.currentMonthSpendNgn} / {snapshot.budget.monthlyLimitNgn} NGN
                </span>
              </div>
              <div className="cc-telemetry-row">
                <span className="cc-telemetry-label">Durable worker</span>
                <span className="cc-telemetry-value" data-tone={snapshot.workerStatus.online ? 'ok' : 'warn'}>
                  {snapshot.workerStatus.online ? 'Online' : 'Standby'}
                </span>
              </div>
              <div className="cc-telemetry-row">
                <span className="cc-telemetry-label">PostgreSQL core</span>
                <span className="cc-telemetry-value" data-tone="ok">
                  Connected
                </span>
              </div>
              {snapshot.aiProviders.map((provider) => (
                <div key={provider.slug} className="cc-telemetry-row">
                  <span className="cc-telemetry-label">
                    {provider.slug.charAt(0).toUpperCase() + provider.slug.slice(1)} adapter
                  </span>
                  <span
                    className="cc-telemetry-value"
                    data-tone={provider.isEnabled ? 'ok' : undefined}
                  >
                    {provider.isEnabled
                      ? 'Enabled'
                      : provider.isFreeTierEligible
                        ? 'Free slot ready'
                        : 'Blocked at ₦0'}
                  </span>
                </div>
              ))}
              <div className="cc-telemetry-row">
                <span className="cc-telemetry-label">Paid AI fallback</span>
                <span className="cc-telemetry-value" data-tone={snapshot.budget.blockPaidAiFallbacks ? 'ok' : 'warn'}>
                  {snapshot.budget.blockPaidAiFallbacks ? 'Locked' : 'Open'}
                </span>
              </div>
              <div className="cc-telemetry-row">
                <span className="cc-telemetry-label">Paid video generation</span>
                <span className="cc-telemetry-value" data-tone={snapshot.budget.blockPaidVideoGeneration ? 'ok' : 'warn'}>
                  {snapshot.budget.blockPaidVideoGeneration ? 'Locked' : 'Open'}
                </span>
              </div>
              <div className="cc-telemetry-row">
                <span className="cc-telemetry-label">Hosting upgrades</span>
                <span className="cc-telemetry-value" data-tone={snapshot.budget.blockPaidHostingUpgrades ? 'ok' : 'warn'}>
                  {snapshot.budget.blockPaidHostingUpgrades ? 'Locked' : 'Open'}
                </span>
              </div>
              <div className="cc-telemetry-row">
                <span className="cc-telemetry-label">X API publishing</span>
                <span className="cc-telemetry-value" data-tone={snapshot.budget.blockXApiPublishing ? 'ok' : 'warn'}>
                  {snapshot.budget.blockXApiPublishing ? 'Disabled' : 'Enabled'}
                </span>
              </div>
            </div>

            {snapshot.budget.monthlyLimitNgn > 0 ? (
              <>
                <div className="cc-progress">
                  <span style={{ width: `${budgetPct}%` }} />
                </div>
                <div className="cc-progress-legend">
                  <span>{budgetPct}% of monthly cap</span>
                  <span>No silent spend</span>
                </div>
              </>
            ) : (
              <p className="cc-empty" style={{ paddingBottom: 0 }}>
                Zero-budget policy is active. Paid AI fallbacks, paid video generation, hosting
                upgrades, and X API publishing remain blocked until the owner changes the cap.
              </p>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
