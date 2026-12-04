'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Activity,
  Bot,
  CalendarClock,
  CheckCircle2,
  Code2,
  FileBarChart2,
  GraduationCap,
  Mail,
  PenTool,
  ShieldAlert,
  Sparkles,
  Video,
} from 'lucide-react';
import type { OverviewSnapshot } from '@/lib/dashboard/service';
import { AgentInterconnectionMap } from './AgentInterconnectionMap';
import { VoiceCommandBar } from './VoiceCommandBar';

const QUICK_AI_TOOLS = [
  {
    label: 'Code Fix',
    agentCode: 'work-agent',
    agentName: 'AI Work & Software Engineering Agent',
    prompt: 'Inspect active project repository, run tests, and prepare a fix PR.',
    icon: 'code',
  },
  {
    label: 'Draft Post',
    agentCode: 'brand-agent',
    agentName: 'AI Personal Brand & Social Media Agent',
    prompt: 'Prepare LinkedIn and Instagram thought-leadership posts from verified brand memory.',
    icon: 'pen',
  },
  {
    label: 'Meet Brief',
    agentCode: 'meeting-agent',
    agentName: 'AI Meeting & Virtual Representation Agent',
    prompt: 'Prepare pre-meeting briefing notes and talking points for my next scheduled meeting.',
    icon: 'video',
  },
  {
    label: 'Teach Lesson',
    agentCode: 'academy-agent',
    agentName: 'AI Academy & Mentorship Agent',
    prompt: 'Prepare today’s approved mentorship lesson plan, exercises, and quiz.',
    icon: 'academy',
  },
  {
    label: 'Triage Inbox',
    agentCode: 'assistant-agent',
    agentName: 'AI Personal Assistant Agent',
    prompt: 'Review priority action items, upcoming engagements, and schedule reminders.',
    icon: 'mail',
  },
  {
    label: 'Daily Audit',
    agentCode: 'intelligence-agent',
    agentName: 'AI Intelligence, Monitoring & Reporting Agent',
    prompt: 'Compile today’s executive summary, quota telemetry, and completed work report.',
    icon: 'report',
  },
] as const;

function ToolIcon({ icon }: { icon: string }) {
  const sw = 1.4;
  switch (icon) {
    case 'code':
      return <Code2 size={16} strokeWidth={sw} color="#38BDF8" />;
    case 'pen':
      return <PenTool size={16} strokeWidth={sw} color="#A855F7" />;
    case 'video':
      return <Video size={16} strokeWidth={sw} color="#38BDF8" />;
    case 'academy':
      return <GraduationCap size={16} strokeWidth={sw} color="#34D399" />;
    case 'mail':
      return <Mail size={16} strokeWidth={sw} color="#FBBF24" />;
    default:
      return <FileBarChart2 size={16} strokeWidth={sw} color="#818CF8" />;
  }
}

export function OverviewClient({
  initialSnapshot,
  ownerFirstName,
}: {
  initialSnapshot: OverviewSnapshot;
  ownerFirstName: string;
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
  const completionPct =
    totalTasks > 0 ? Math.round((snapshot.tasks.completed / totalTasks) * 100) : 100;
  const ringCircumference = 2 * Math.PI * 26;
  const ringOffset = ringCircumference * (1 - completionPct / 100);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* 3-Column Luxury Blended Cockpit */}
      <div className="cc-cockpit-grid">
        {/* LEFT COLUMN (Image 1 Personal Context, AI Tools, Shortcuts & Connected Infra) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <section className="cc-bezel">
            <div className="cc-bezel-inner">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                <span className="cc-pill cc-pill-accent" style={{ fontSize: 10 }}>
                  EXECUTIVE DESK
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 3, height: 20 }} aria-hidden="true">
                  {[0, 0.2, 0.4, 0.15, 0.35].map((delay, i) => (
                    <span
                      key={i}
                      className="cc-wave-bar"
                      style={{ animationDelay: `${delay}s` }}
                    />
                  ))}
                </div>
              </div>
              <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em' }}>
                Hello, {ownerFirstName}
              </h1>
              <p style={{ margin: '4px 0 14px', fontSize: 13, color: 'var(--text-secondary)' }}>
                What would you like your six interconnected AI departments to accomplish today?
              </p>

              <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.09em', color: 'var(--text-muted)', marginBottom: 8 }}>
                Quick AI Tools
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                {QUICK_AI_TOOLS.map((tool) => (
                  <button
                    key={tool.label}
                    type="button"
                    onClick={() => {
                      setTargetAgent({ code: tool.agentCode, name: tool.agentName });
                      setCommandSeed({ text: tool.prompt, nonce: Date.now() });
                    }}
                    className="cc-card-elevated"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '10px 10px',
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <ToolIcon icon={tool.icon} />
                    <span style={{ fontSize: 12.5, fontWeight: 600 }}>{tool.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </section>

          <section className="cc-card">
            <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.09em', color: 'var(--text-muted)', marginBottom: 10 }}>
              Smart Shortcuts
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {[
                { label: 'My Projects & Repos', meta: `${snapshot.projects.totalCount} active · ${snapshot.projects.activeDeploymentsCount} deploys`, href: '/projects' },
                { label: 'Content & Social Studio', meta: `${snapshot.social.scheduledPostsCount} scheduled · ${snapshot.social.publishedPostsCount} published`, href: '/content-studio' },
                { label: 'AI Academy & Classroom', meta: `${snapshot.academy.upcomingClassesCount} upcoming · ${snapshot.academy.studentProgressAlertsCount} alerts`, href: '/academy' },
                { label: 'Executive Daily Reports', meta: 'Work, brand, meetings & budget', href: '/reports' },
              ].map((sc) => (
                <Link
                  key={sc.href}
                  href={sc.href}
                  className="cc-card-elevated"
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px' }}
                >
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{sc.label}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{sc.meta}</div>
                  </div>
                  <Sparkles size={14} strokeWidth={1.4} color="#38BDF8" />
                </Link>
              ))}
            </div>
          </section>

          <section className="cc-card">
            <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.09em', color: 'var(--text-muted)', marginBottom: 10 }}>
              Connected Infrastructure
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12.5 }}>
                <span>PostgreSQL 16 Core</span>
                <span className="cc-pill cc-pill-ok">Connected</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12.5 }}>
                <span>Cloud Worker</span>
                <span className={`cc-pill ${snapshot.workerStatus.online ? 'cc-pill-ok' : 'cc-pill-warn'}`}>
                  {snapshot.workerStatus.online ? 'Online' : 'Standby'}
                </span>
              </div>
              {snapshot.aiProviders.map((prov) => (
                <div key={prov.slug} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12.5 }}>
                  <span>{prov.slug.toUpperCase()} Adapter</span>
                  <span className={`cc-pill ${prov.isEnabled ? 'cc-pill-ok' : ''}`}>
                    {prov.isEnabled ? 'Active' : prov.isFreeTierEligible ? 'Free Slot' : 'Blocked ₦0'}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* CENTER HERO STAGE (Image 2 Orbital Agent Interconnection + Image 1 Voice Core) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18, minWidth: 0 }}>
          <AgentInterconnectionMap
            nodes={snapshot.agentNetwork.nodes}
            edges={snapshot.agentNetwork.edges}
            activeTasksTotal={snapshot.tasks.active}
            monthlyBudgetNgn={snapshot.budget.monthlyLimitNgn}
            workerOnline={snapshot.workerStatus.online}
            pendingApprovalsTotal={snapshot.approvals.pendingCount}
            onSelectAgentForCommand={(code, name) => setTargetAgent({ code, name })}
          />

          <VoiceCommandBar
            onTaskQueued={refreshOverview}
            targetAgent={targetAgent}
            onClearTargetAgent={() => setTargetAgent(null)}
            externalCommandSeed={commandSeed}
          />

          <section className="cc-card" aria-label="Durable Background Tasks">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Bot size={16} strokeWidth={1.4} color="#38BDF8" />
                <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
                  Live Interconnected Task Stream
                </h2>
              </div>
              <span className="cc-pill mono">{snapshot.recentTasks.length} recent</span>
            </div>

            {snapshot.recentTasks.length === 0 ? (
              <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
                No tasks queued yet. Select any department node in the Orbital Constellation or speak/type a command above.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {snapshot.recentTasks.map((task) => (
                  <div
                    key={task.id}
                    className="cc-card-elevated"
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 12,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ minWidth: 180 }}>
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

        {/* RIGHT COLUMN (Image 1 AI Insights, Budget Telemetry, Schedule & Approvals) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <section className="cc-bezel">
            <div className="cc-bezel-inner">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <span className="cc-pill cc-pill-ok mono" style={{ fontSize: 10.5 }}>
                  ZERO-BUDGET SHIELD
                </span>
                <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  WAT · UTC+1
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
                <div>
                  <div className="mono" style={{ fontSize: 28, fontWeight: 800 }}>
                    ₦{snapshot.budget.currentMonthSpendNgn}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    Monthly Cap ₦{snapshot.budget.monthlyLimitNgn} · No silent spend
                  </div>
                </div>
                <CheckCircle2 size={26} strokeWidth={1.3} color="#34D399" />
              </div>
            </div>
          </section>

          <section className="cc-card" aria-label="AI Insights">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Activity size={15} strokeWidth={1.5} color="#38BDF8" />
                <h2 style={{ margin: 0, fontSize: 14.5, fontWeight: 700 }}>AI Insights</h2>
              </div>
              <span className="cc-pill mono" style={{ fontSize: 10.5 }}>
                {snapshot.aiUsage.requestsToday} req today
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <div style={{ flex: 1 }}>
                <svg viewBox="0 0 180 54" style={{ width: '100%', height: 54 }} aria-hidden="true">
                  <defs>
                    <linearGradient id="sparkFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.45" />
                      <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M 4 44 C 30 38, 45 22, 72 28 C 98 34, 118 14, 142 18 C 158 20, 168 10, 176 8 L 176 52 L 4 52 Z"
                    fill="url(#sparkFill)"
                  />
                  <path
                    d="M 4 44 C 30 38, 45 22, 72 28 C 98 34, 118 14, 142 18 C 158 20, 168 10, 176 8"
                    fill="none"
                    stroke="#38BDF8"
                    strokeWidth="2"
                  />
                </svg>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  <strong className="mono">{snapshot.tasks.active}</strong> active ·{' '}
                  <strong className="mono">{snapshot.tasks.completed}</strong> done ·{' '}
                  <strong className="mono">{snapshot.tasks.failed}</strong> failed
                </div>
              </div>

              <div style={{ position: 'relative', width: 64, height: 64, flexShrink: 0 }}>
                <svg viewBox="0 0 64 64" width="64" height="64">
                  <circle cx="32" cy="32" r="26" fill="none" stroke="rgba(148,163,184,0.2)" strokeWidth="5" />
                  <circle
                    cx="32"
                    cy="32"
                    r="26"
                    fill="none"
                    stroke="#A855F7"
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                    transform="rotate(-90 32 32)"
                  />
                </svg>
                <div
                  className="mono"
                  style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'grid',
                    placeItems: 'center',
                    fontSize: 12,
                    fontWeight: 700,
                  }}
                >
                  {completionPct}%
                </div>
              </div>
            </div>
          </section>

          <section className="cc-card" aria-label="Pending Approvals">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <ShieldAlert size={15} strokeWidth={1.5} color="#FBBF24" />
                <h2 style={{ margin: 0, fontSize: 14.5, fontWeight: 700 }}>Approval Gate</h2>
              </div>
              <span className={`cc-pill ${snapshot.approvals.pendingCount > 0 ? 'cc-pill-warn' : 'cc-pill-ok'}`}>
                {snapshot.approvals.pendingCount} pending
              </span>
            </div>

            {snapshot.approvals.items.length === 0 ? (
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)' }}>
                No high-risk approvals waiting. Production deployments, Level 2 posts, and financial decisions pause here.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {snapshot.approvals.items.map((item) => (
                  <div key={item.id} className="cc-card-elevated">
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                      <strong style={{ fontSize: 13 }}>{item.title}</strong>
                      <span className="cc-pill cc-pill-warn">{item.riskLevel}</span>
                    </div>
                    <p style={{ margin: '4px 0 8px', fontSize: 12, color: 'var(--text-secondary)' }}>
                      {item.summary}
                    </p>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="cc-btn cc-btn-primary"
                        style={{ minHeight: 32, fontSize: 12 }}
                        disabled={busyApprovalId === item.id}
                        onClick={() => decideApproval(item.id, 'approved')}
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        className="cc-btn"
                        style={{ minHeight: 32, fontSize: 12 }}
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

          <section className="cc-card" aria-label="Schedule and Notifications">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <CalendarClock size={15} strokeWidth={1.5} color="#A855F7" />
                <h2 style={{ margin: 0, fontSize: 14.5, fontWeight: 700 }}>Schedule &amp; Alerts</h2>
              </div>
              <span className="cc-pill">{snapshot.notifications.length} unread</span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {snapshot.meetings.upcomingItems.map((m) => (
                <div key={m.id} className="cc-card-elevated" style={{ padding: '9px 11px' }}>
                  <div style={{ fontSize: 12.5, fontWeight: 600 }}>{m.title}</div>
                  <div className="mono" style={{ fontSize: 11, color: 'var(--accent)' }}>
                    {m.platform} · {m.mode} · {new Date(m.startsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </div>
                </div>
              ))}

              {snapshot.academy.upcomingClasses.map((c) => (
                <div key={c.id} className="cc-card-elevated" style={{ padding: '9px 11px' }}>
                  <div style={{ fontSize: 12.5, fontWeight: 600 }}>{c.courseTitle}</div>
                  <div className="mono" style={{ fontSize: 11, color: 'var(--ok)' }}>
                    Academy · {c.mode}
                  </div>
                </div>
              ))}

              {snapshot.notifications.map((n) => (
                <div key={n.id} className="cc-card-elevated" style={{ padding: '9px 11px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                    <strong style={{ fontSize: 12.5 }}>{n.title}</strong>
                    <span className={`cc-pill ${n.severity === 'urgent' ? 'cc-pill-danger' : 'cc-pill-warn'}`}>
                      {n.severity}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 3 }}>
                    {n.body}
                  </div>
                </div>
              ))}

              {snapshot.meetings.upcomingItems.length === 0 &&
                snapshot.academy.upcomingClasses.length === 0 &&
                snapshot.notifications.length === 0 && (
                  <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    Schedule clear · {snapshot.meetings.aiAttendedCount} AI-attended meetings · {snapshot.social.connectedAccountsCount} connected social channels.
                  </p>
                )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
