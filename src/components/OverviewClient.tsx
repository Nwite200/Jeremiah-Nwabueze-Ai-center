'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowUpRight,
  CalendarClock,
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

function ToolIcon({ icon, size = 13 }: { icon: string; size?: number }) {
  const props = { size, strokeWidth: 1.5, color: 'currentColor' };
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

  const feedItems = snapshot.recentTasks.slice(0, 4);
  const infraRows: Array<{ label: string; value: string; tone?: 'ok' | 'warn' }> = [
    {
      label: 'Zero-budget controller',
      value: `₦${snapshot.budget.currentMonthSpendNgn.toLocaleString('en-NG')} / ₦${snapshot.budget.monthlyLimitNgn.toLocaleString('en-NG')}`,
      tone: budgetPct > 80 ? 'warn' : 'ok',
    },
    {
      label: 'Durable worker',
      value: snapshot.workerStatus.online ? 'Online' : 'Standby',
      tone: snapshot.workerStatus.online ? 'ok' : 'warn',
    },
    { label: 'PostgreSQL core', value: 'Connected', tone: 'ok' },
    ...snapshot.aiProviders.map((provider) => ({
      label: `${provider.displayName} adapter`,
      value: provider.isEnabled
        ? 'Enabled'
        : provider.isFreeTierEligible
          ? 'Free slot ready'
          : 'Blocked at ₦0',
      tone: provider.isEnabled ? ('ok' as const) : undefined,
    })),
    {
      label: 'Paid AI fallback',
      value: snapshot.budget.blockPaidAiFallbacks ? 'Locked' : 'Open',
      tone: snapshot.budget.blockPaidAiFallbacks ? 'ok' : 'warn',
    },
    {
      label: 'Paid video',
      value: snapshot.budget.blockPaidVideoGeneration ? 'Locked' : 'Open',
      tone: snapshot.budget.blockPaidVideoGeneration ? 'ok' : 'warn',
    },
    {
      label: 'Hosting upgrades',
      value: snapshot.budget.blockPaidHostingUpgrades ? 'Locked' : 'Open',
      tone: snapshot.budget.blockPaidHostingUpgrades ? 'ok' : 'warn',
    },
    {
      label: 'X API publishing',
      value: snapshot.budget.blockXApiPublishing ? 'Disabled' : 'Enabled',
      tone: snapshot.budget.blockXApiPublishing ? 'ok' : 'warn',
    },
  ];

  return (
    <div className="md-home">
      <section className="md-hero md-rise">
        <div className="md-hero-copy">
          <p className="md-eyebrow">
            <span className="md-live-dot" />
            <span>
              {greeting}, {ownerFirstName}
            </span>
            <span className="md-eyebrow-sep">/</span>
            <span>{todayLabel} · Lagos</span>
          </p>

          <h1 className="md-hero-title">
            Six departments.
            <span>One command.</span>
          </h1>

          <p className="md-lede">
            One verified memory, one budget, one approval gate. Every department plans, executes,
            and reports through the durable worker — and nothing leaves the gate without you.
          </p>

          <div id="command" className="md-command-slot">
            <VoiceCommandBar
              onTaskQueued={refreshOverview}
              targetAgent={targetAgent}
              onClearTargetAgent={() => setTargetAgent(null)}
              externalCommandSeed={commandSeed}
              welcomeMessage={`${greeting}, ${ownerFirstName}. I am ARIA. Speak or type, and I will route the work across the six departments.`}
            />
          </div>

          <div className="md-quick" aria-label="Quick department commands">
            {QUICK_AI_TOOLS.map((tool) => (
              <button
                key={tool.label}
                type="button"
                className="md-quick-btn"
                onClick={() => {
                  setTargetAgent({ code: tool.agentCode, name: tool.agentName });
                  setCommandSeed({ text: tool.prompt, nonce: Date.now() });
                }}
              >
                <ToolIcon icon={tool.icon} />
                {tool.label}
              </button>
            ))}
          </div>
        </div>

        <aside className="md-live" aria-label="Live activity">
          <div className="md-live-head">
            <p className="md-eyebrow">
              <span className="md-eyebrow-index">01</span> Live activity
            </p>
            <span className="md-live-badge">
              <i />
              Live
            </span>
          </div>

          <div className="md-live-list">
            {feedItems.length === 0 ? (
              <p className="md-live-empty">
                No operations in the ledger yet. Dispatch a command and the worker will pick it up
                from the PostgreSQL queue.
              </p>
            ) : (
              feedItems.map((task) => (
                <div key={task.id} className="md-live-row">
                  <span className="md-status-dot" data-status={taskTone(task.status)} />
                  <div className="md-live-copy">
                    <p>{task.title}</p>
                    <span>
                      {task.category.replace(/_/g, ' ')} · {task.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <span className="md-live-time mono">{formatTime(task.createdAt)}</span>
                </div>
              ))
            )}
          </div>

          <div className="md-live-foot">
            <div className="md-live-efficiency">
              <span>Overall efficiency</span>
              <b>{completionPct}%</b>
              <i>
                {snapshot.tasks.completed} of {totalTasks || 0} operations settled
              </i>
            </div>
            <div className="md-spark" aria-hidden="true">
              {snapshot.activity7d.map((day) => (
                <span
                  key={day.date}
                  style={{ height: `${Math.max(10, Math.round((day.completed / cadenceMax) * 100))}%` }}
                />
              ))}
            </div>
          </div>

          <div className="md-live-status">
            <span>
              <span className="md-live-dot" />
              {snapshot.workerStatus.online ? 'Worker online' : 'Worker standby'}
            </span>
            <span className="mono">{snapshot.approvals.pendingCount} gates waiting</span>
          </div>
        </aside>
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

      <section className="md-metrics md-rise" aria-label="Key metrics">
        <div className="md-metric">
          <span className="md-metric-label">Completed operations</span>
          <b className="md-metric-value">{snapshot.tasks.completed}</b>
          <span className="md-metric-sub">{completionPct}% of all recorded work</span>
        </div>
        <div className="md-metric">
          <span className="md-metric-label">AI requests today</span>
          <b className="md-metric-value">{snapshot.aiUsage.requestsToday}</b>
          <span className="md-metric-sub">
            {snapshot.aiUsage.tokensToday.toLocaleString('en-NG')} tokens processed
          </span>
        </div>
        <div className="md-metric">
          <span className="md-metric-label">Scheduled content</span>
          <b className="md-metric-value">{snapshot.social.scheduledPostsCount}</b>
          <span className="md-metric-sub">
            {snapshot.social.publishedPostsCount} published · {snapshot.social.connectedAccountsCount} channels
          </span>
        </div>
        <div className="md-metric">
          <span className="md-metric-label">Active projects</span>
          <b className="md-metric-value">{snapshot.projects.totalCount}</b>
          <span className="md-metric-sub">
            {snapshot.projects.activeDeploymentsCount} deployments · {snapshot.projects.pendingProdApprovalsCount} prod gates
          </span>
        </div>
      </section>

      <div className="md-grid" id="operations">
        <section className="md-panel md-cadence md-rise" aria-label="Seven-day operating cadence">
          <div className="md-panel-head">
            <div>
              <p className="md-eyebrow">
                <span className="md-eyebrow-index">03</span> Operating cadence
              </p>
              <h2 className="md-h2">Seven-day throughput</h2>
            </div>
            <p className="md-panel-note">Africa/Lagos · seven days</p>
          </div>

          <div className="md-cadence-grid">
            {snapshot.activity7d.map((day) => (
              <div key={day.date} className="md-cadence-day">
                <div className="md-cadence-count mono">
                  <span>{day.created}</span>
                  <span>{day.completed}</span>
                </div>
                <div className="md-cadence-bars">
                  <span
                    className="md-cadence-bar"
                    data-kind="created"
                    style={{ height: `${Math.max(4, Math.round((day.created / cadenceMax) * 100))}%` }}
                    title={`${day.created} created`}
                  />
                  <span
                    className="md-cadence-bar"
                    data-kind="completed"
                    style={{ height: `${Math.max(4, Math.round((day.completed / cadenceMax) * 100))}%` }}
                    title={`${day.completed} completed`}
                  />
                </div>
                <div className="md-cadence-label">{day.label}</div>
              </div>
            ))}
          </div>

          <div className="md-cadence-legend">
            <span>
              <i data-kind="created" /> Created
            </span>
            <span>
              <i data-kind="completed" /> Completed
            </span>
            <span className="md-cadence-zone">Africa/Lagos</span>
          </div>

          <div className="md-cadence-summary">
            <div>
              <span>Created</span>
              <b>{cadenceCreated}</b>
            </div>
            <div>
              <span>Completed</span>
              <b>{cadenceCompleted}</b>
            </div>
            <div>
              <span>Settled rate</span>
              <b>
                {cadenceCreated > 0 ? Math.round((cadenceCompleted / cadenceCreated) * 100) : 0}%
              </b>
            </div>
          </div>
        </section>

        <section className="md-panel md-ledger md-rise" aria-label="Recent operations">
          <div className="md-panel-head">
            <div>
              <p className="md-eyebrow">
                <span className="md-eyebrow-index">04</span> Operations ledger
              </p>
              <h2 className="md-h2">What the departments are doing</h2>
            </div>
            <Link className="md-panel-link" href="/assistant">
              Full log <ArrowUpRight size={12} strokeWidth={1.6} />
            </Link>
          </div>

          {snapshot.recentTasks.length === 0 ? (
            <p className="md-empty">
              No operations recorded yet. Dispatch a command above or route work from the
              constellation. The worker will pick it up from the PostgreSQL queue.
            </p>
          ) : (
            <div className="md-rows">
              {snapshot.recentTasks.slice(0, 5).map((task) => (
                <div key={task.id} className="md-row">
                  <span className="md-status-dot" data-status={taskTone(task.status)} />
                  <div className="md-row-copy">
                    <p>{task.title}</p>
                    <span>
                      {task.category.replace(/_/g, ' ')} · {task.currentStep ?? 'Queued for the worker'}
                    </span>
                  </div>
                  <span className="md-row-state mono">{task.status.replace(/_/g, ' ')}</span>
                </div>
              ))}
            </div>
          )}

          <div className="md-progress-block">
            <div className="md-progress">
              <span style={{ width: `${completionPct}%` }} />
            </div>
            <div className="md-progress-legend">
              <span>{snapshot.tasks.completed} completed</span>
              <span>{snapshot.tasks.active} active</span>
              <span>{snapshot.tasks.failed} failed</span>
            </div>
          </div>
        </section>

        <section className="md-panel md-approvals md-rise" aria-label="Approval gate">
          <div className="md-panel-head">
            <div>
              <p className="md-eyebrow">
                <span className="md-eyebrow-index">05</span> Approval gate
              </p>
              <h2 className="md-h2">Decisions waiting for you</h2>
            </div>
            <span className="md-gate-icon">
              <ShieldAlert size={15} strokeWidth={1.5} />
            </span>
          </div>

          {snapshot.approvals.items.length === 0 ? (
            <p className="md-empty">
              Nothing is waiting. Production deployments, financial commitments, and Level 2
              announcements pause here before execution.
            </p>
          ) : (
            <div className="md-approval-list">
              {snapshot.approvals.items.map((item) => (
                <div key={item.id} className="md-approval">
                  <div className="md-approval-head">
                    <p>{item.title}</p>
                    <span className="md-approval-risk mono">{item.riskLevel}</span>
                  </div>
                  <p className="md-approval-copy">{item.summary}</p>
                  <div className="md-approval-meta mono">
                    {item.department.replace(/_/g, ' ')}
                  </div>
                  <div className="md-approval-actions">
                    <button
                      type="button"
                      className="md-btn md-btn-solid"
                      disabled={busyApprovalId === item.id}
                      onClick={() => decideApproval(item.id, 'approved')}
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      className="md-btn"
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

        <section className="md-panel md-agenda md-rise" aria-label="Today and alerts">
          <div className="md-panel-head">
            <div>
              <p className="md-eyebrow">
                <span className="md-eyebrow-index">06</span> Today
              </p>
              <h2 className="md-h2">Schedule and alerts</h2>
            </div>
            <CalendarClock size={15} strokeWidth={1.5} color="var(--md-ice-dim)" />
          </div>

          <div className="md-agenda-list">
            {todayItems.map((item) => (
              <div key={item.id} className="md-agenda-item">
                <span className="md-agenda-time mono">{item.time}</span>
                <div>
                  <p>{item.title}</p>
                  <span>{item.sub}</span>
                </div>
              </div>
            ))}

            {snapshot.notifications.slice(0, 4).map((notification) => (
              <div key={notification.id} className="md-agenda-item">
                <span className="md-agenda-time mono">
                  <span
                    className="md-status-dot"
                    data-status={notification.severity === 'urgent' ? 'failed' : 'active'}
                  />
                  Alert
                </span>
                <div>
                  <p>{notification.title}</p>
                  <span>{notification.body}</span>
                </div>
              </div>
            ))}

            {todayItems.length === 0 && snapshot.notifications.length === 0 && (
              <p className="md-empty">
                No meetings, classes, or alerts on the schedule. The assistant is holding the day
                clear.
              </p>
            )}
          </div>
        </section>
      </div>

      <section className="md-panel md-infra md-rise" id="system" aria-label="System telemetry">
        <div className="md-panel-head">
          <div>
            <p className="md-eyebrow">
              <span className="md-eyebrow-index">07</span> System
            </p>
            <h2 className="md-h2">Infrastructure and policy</h2>
          </div>
          <p className="md-panel-note">{snapshot.aiProviders.length} AI adapters · zero silent spend</p>
        </div>

        <div className="md-infra-grid">
          {infraRows.map((row) => (
            <div key={row.label} className="md-infra-cell">
              <span>{row.label}</span>
              <b data-tone={row.tone}>{row.value}</b>
            </div>
          ))}
        </div>

        {snapshot.budget.monthlyLimitNgn > 0 ? (
          <div className="md-progress-block">
            <div className="md-progress">
              <span style={{ width: `${budgetPct}%` }} />
            </div>
            <div className="md-progress-legend">
              <span>{budgetPct}% of monthly cap</span>
              <span>No silent spend</span>
            </div>
          </div>
        ) : (
          <p className="md-empty">
            Zero-budget policy is active. Paid AI fallbacks, paid video generation, hosting
            upgrades, and X API publishing remain blocked until the owner changes the cap.
          </p>
        )}
      </section>
    </div>
  );
}
