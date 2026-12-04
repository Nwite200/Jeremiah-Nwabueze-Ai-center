import { query } from '@/db/pool';
import { getBudgetPolicy, type BudgetPolicyState } from '@/lib/budget/controller';

export interface AgentNodeTelemetry {
  id: string;
  code: string;
  name: string;
  department: string;
  description: string;
  isEnabled: boolean;
  authorityPolicy: Record<string, unknown>;
  activeTasks: number;
  completedTasks: number;
  pendingApprovals: number;
  interconnectsWith: string[];
  handoffLabel: string;
}

export interface AgentNetworkEdge {
  from: string;
  to: string;
  protocol: string;
}

export interface OverviewSnapshot {
  tasks: {
    active: number;
    completed: number;
    failed: number;
    awaitingApproval: number;
  };
  approvals: {
    pendingCount: number;
    items: Array<{
      id: string;
      department: string;
      title: string;
      summary: string;
      riskLevel: string;
      createdAt: string;
    }>;
  };
  meetings: {
    upcomingCount: number;
    aiAttendedCount: number;
    upcomingItems: Array<{
      id: string;
      title: string;
      platform: string;
      mode: string;
      startsAt: string;
    }>;
  };
  academy: {
    upcomingClassesCount: number;
    studentProgressAlertsCount: number;
    upcomingClasses: Array<{
      id: string;
      courseTitle: string;
      mode: string;
      scheduledAt: string;
    }>;
  };
  social: {
    scheduledPostsCount: number;
    publishedPostsCount: number;
    connectedAccountsCount: number;
  };
  projects: {
    totalCount: number;
    activeDeploymentsCount: number;
    pendingProdApprovalsCount: number;
  };
  aiUsage: {
    requestsToday: number;
    tokensToday: number;
  };
  budget: BudgetPolicyState;
  workerStatus: {
    online: boolean;
    lastHeartbeat: string | null;
  };
  aiProviders: Array<{
    slug: string;
    displayName: string;
    isFreeTierEligible: boolean;
    isEnabled: boolean;
  }>;
  agentNetwork: {
    nodes: AgentNodeTelemetry[];
    edges: AgentNetworkEdge[];
  };
  notifications: Array<{
    id: string;
    department: string;
    severity: string;
    title: string;
    body: string;
    actionUrl: string | null;
    createdAt: string;
  }>;
  recentTasks: Array<{
    id: string;
    category: string;
    title: string;
    status: string;
    currentStep: string | null;
    createdAt: string;
  }>;
  activity7d: Array<{
    date: string;
    label: string;
    created: number;
    completed: number;
  }>;
}

const INTERCONNECTION_GRAPH: Record<
  string,
  { connectsTo: string[]; handoffLabel: string }
> = {
  'work-agent': {
    connectsTo: ['meeting-agent', 'intelligence-agent'],
    handoffLabel: 'Receives bug/feature actions from Meetings; emits deploy telemetry to Intelligence.',
  },
  'brand-agent': {
    connectsTo: ['assistant-agent', 'intelligence-agent'],
    handoffLabel: 'Turns verified Engagements into posts; reports campaign metrics to Intelligence.',
  },
  'meeting-agent': {
    connectsTo: ['work-agent', 'assistant-agent', 'intelligence-agent'],
    handoffLabel: 'Routes engineering actions to Work Agent and follow-ups to Personal Assistant.',
  },
  'academy-agent': {
    connectsTo: ['brand-agent', 'intelligence-agent'],
    handoffLabel: 'Shares mentorship highlights with Brand Agent and progress analytics with Intelligence.',
  },
  'assistant-agent': {
    connectsTo: ['meeting-agent', 'brand-agent', 'academy-agent'],
    handoffLabel: 'Syncs calendar & engagements into Meeting prep, Brand announcements, and Class schedules.',
  },
  'intelligence-agent': {
    connectsTo: ['work-agent', 'brand-agent', 'meeting-agent', 'academy-agent', 'assistant-agent'],
    handoffLabel: 'Aggregates cross-department outcomes, budget quotas, and daily executive reports.',
  },
};

const NETWORK_EDGES: AgentNetworkEdge[] = [
  { from: 'meeting-agent', to: 'work-agent', protocol: 'Action Items -> Engineering Tasks' },
  { from: 'assistant-agent', to: 'brand-agent', protocol: 'Verified Engagements -> Content' },
  { from: 'assistant-agent', to: 'meeting-agent', protocol: 'Calendar Context -> Briefings' },
  { from: 'academy-agent', to: 'intelligence-agent', protocol: 'Class Reports -> Executive Digest' },
  { from: 'work-agent', to: 'intelligence-agent', protocol: 'Build & Deploy Telemetry' },
  { from: 'brand-agent', to: 'intelligence-agent', protocol: 'Publishing & Reach Analytics' },
];

export async function getOverviewSnapshot(ownerUserId: string): Promise<OverviewSnapshot> {
  const [
    taskCountsRes,
    approvalsRes,
    meetingsRes,
    upcomingMeetingsRes,
    academyRes,
    upcomingClassesRes,
    socialRes,
    projectsRes,
    aiUsageRes,
    budget,
    workerRes,
    providersRes,
    agentsRes,
    agentTaskStatsRes,
    deptApprovalStatsRes,
    notificationsRes,
    recentTasksRes,
    activityRes,
  ] = await Promise.all([
    query<{
      active_count: string;
      completed_count: string;
      failed_count: string;
      approval_count: string;
    }>(
      `SELECT
         COUNT(*) FILTER (WHERE status IN ('queued', 'planning', 'running', 'retrying'))::text AS active_count,
         COUNT(*) FILTER (WHERE status = 'completed')::text AS completed_count,
         COUNT(*) FILTER (WHERE status = 'failed')::text AS failed_count,
         COUNT(*) FILTER (WHERE status = 'awaiting_approval')::text AS approval_count
       FROM tasks WHERE owner_user_id = $1`,
      [ownerUserId],
    ),
    query<{
      id: string;
      department: string;
      title: string;
      summary: string;
      risk_level: string;
      created_at: string;
    }>(
      `SELECT id, department, title, summary, risk_level, created_at
       FROM approvals
       WHERE owner_user_id = $1 AND status = 'pending'
       ORDER BY created_at DESC LIMIT 6`,
      [ownerUserId],
    ),
    query<{ upcoming_count: string; ai_attended_count: string }>(
      `SELECT
         COUNT(*) FILTER (WHERE starts_at >= NOW() AND status = 'scheduled')::text AS upcoming_count,
         (SELECT COUNT(*)::text FROM meeting_sessions ms
          JOIN meetings m2 ON m2.id = ms.meeting_id
          WHERE m2.owner_user_id = $1 AND ms.ai_identity_announced = TRUE) AS ai_attended_count
       FROM meetings WHERE owner_user_id = $1`,
      [ownerUserId],
    ),
    query<{ id: string; title: string; platform: string; mode: string; starts_at: string }>(
      `SELECT id, title, platform, mode, starts_at
       FROM meetings
       WHERE owner_user_id = $1 AND starts_at >= NOW() AND status = 'scheduled'
       ORDER BY starts_at ASC LIMIT 4`,
      [ownerUserId],
    ),
    query<{ upcoming_classes: string; student_alerts: string }>(
      `SELECT
         (SELECT COUNT(*)::text FROM instructor_sessions s
          JOIN courses c ON c.id = s.course_id
          JOIN mentorship_programmes p ON p.id = c.programme_id
          WHERE p.owner_user_id = $1 AND s.scheduled_at >= NOW() AND s.status = 'scheduled') AS upcoming_classes,
         (SELECT COUNT(*)::text FROM student_progress sp
          JOIN mentorship_students st ON st.id = sp.student_id
          WHERE st.owner_user_id = $1 AND sp.needs_attention = TRUE) AS student_alerts`,
      [ownerUserId],
    ),
    query<{ id: string; course_title: string; mode: string; scheduled_at: string }>(
      `SELECT s.id, c.title AS course_title, s.mode, s.scheduled_at
       FROM instructor_sessions s
       JOIN courses c ON c.id = s.course_id
       JOIN mentorship_programmes p ON p.id = c.programme_id
       WHERE p.owner_user_id = $1 AND s.scheduled_at >= NOW() AND s.status = 'scheduled'
       ORDER BY s.scheduled_at ASC LIMIT 4`,
      [ownerUserId],
    ),
    query<{ scheduled_posts: string; published_posts: string; connected_accounts: string }>(
      `SELECT
         (SELECT COUNT(*)::text FROM publishing_schedules WHERE owner_user_id = $1 AND status = 'scheduled') AS scheduled_posts,
         (SELECT COUNT(*)::text FROM published_posts pp
          JOIN social_accounts sa ON sa.id = pp.social_account_id
          WHERE sa.owner_user_id = $1) AS published_posts,
         (SELECT COUNT(*)::text FROM social_accounts WHERE owner_user_id = $1 AND connection_status = 'connected') AS connected_accounts`,
      [ownerUserId],
    ),
    query<{ total_projects: string; active_deploys: string; pending_prod: string }>(
      `SELECT
         (SELECT COUNT(*)::text FROM projects WHERE owner_user_id = $1 AND status = 'active') AS total_projects,
         (SELECT COUNT(*)::text FROM deployment_jobs dj
          JOIN projects p ON p.id = dj.project_id
          WHERE p.owner_user_id = $1 AND dj.status IN ('running', 'verifying')) AS active_deploys,
         (SELECT COUNT(*)::text FROM deployment_jobs dj
          JOIN projects p ON p.id = dj.project_id
          WHERE p.owner_user_id = $1 AND dj.environment = 'production' AND dj.status = 'awaiting_approval') AS pending_prod`,
      [ownerUserId],
    ),
    query<{ requests_today: string; tokens_today: string }>(
      `SELECT
         COUNT(*)::text AS requests_today,
         COALESCE(SUM(input_tokens + output_tokens), 0)::text AS tokens_today
       FROM ai_usage
       WHERE owner_user_id = $1 AND created_at >= date_trunc('day', NOW() AT TIME ZONE 'Africa/Lagos')`,
      [ownerUserId],
    ),
    getBudgetPolicy(ownerUserId),
    query<{ created_at: string }>(
      `SELECT created_at FROM infrastructure_events
       WHERE component = 'worker' AND event_type = 'worker_heartbeat'
       ORDER BY created_at DESC LIMIT 1`,
    ),
    query<{
      slug: string;
      display_name: string;
      is_free_tier_eligible: boolean;
      is_enabled: boolean;
    }>(
      `SELECT slug, display_name, is_free_tier_eligible, is_enabled
       FROM ai_providers WHERE owner_user_id = $1 ORDER BY slug`,
      [ownerUserId],
    ),
    query<{
      id: string;
      code: string;
      name: string;
      department: string;
      description: string;
      is_enabled: boolean;
      authority_policy: Record<string, unknown>;
    }>(
      `SELECT id, code, name, department, description, is_enabled, authority_policy
       FROM agent_profiles WHERE owner_user_id = $1 ORDER BY code`,
      [ownerUserId],
    ),
    query<{
      agent_profile_id: string | null;
      active_count: string;
      completed_count: string;
    }>(
      `SELECT agent_profile_id,
              COUNT(*) FILTER (WHERE status IN ('queued', 'planning', 'running', 'retrying'))::text AS active_count,
              COUNT(*) FILTER (WHERE status = 'completed')::text AS completed_count
       FROM tasks
       WHERE owner_user_id = $1 AND agent_profile_id IS NOT NULL
       GROUP BY agent_profile_id`,
      [ownerUserId],
    ),
    query<{ department: string; pending_count: string }>(
      `SELECT department, COUNT(*)::text AS pending_count
       FROM approvals
       WHERE owner_user_id = $1 AND status = 'pending'
       GROUP BY department`,
      [ownerUserId],
    ),
    query<{
      id: string;
      department: string;
      severity: string;
      title: string;
      body: string;
      action_url: string | null;
      created_at: string;
    }>(
      `SELECT id, department, severity, title, body, action_url, created_at
       FROM notifications
       WHERE owner_user_id = $1 AND read_at IS NULL
       ORDER BY created_at DESC LIMIT 8`,
      [ownerUserId],
    ),
    query<{
      id: string;
      category: string;
      title: string;
      status: string;
      current_step: string | null;
      created_at: string;
    }>(
      `SELECT id, category, title, status, current_step, created_at
       FROM tasks
       WHERE owner_user_id = $1
       ORDER BY created_at DESC LIMIT 8`,
      [ownerUserId],
    ),
    query<{ date: string; label: string; created: string; completed: string }>(
      `WITH days AS (
         SELECT generate_series(
           date_trunc('day', NOW() AT TIME ZONE 'Africa/Lagos') - INTERVAL '6 days',
           date_trunc('day', NOW() AT TIME ZONE 'Africa/Lagos'),
           INTERVAL '1 day'
         ) AS day
       )
       SELECT to_char(day, 'YYYY-MM-DD') AS date,
              to_char(day, 'Dy') AS label,
              (SELECT COUNT(*)::text FROM tasks t
               WHERE t.owner_user_id = $1
                 AND (t.created_at AT TIME ZONE 'Africa/Lagos')::date = day::date) AS created,
              (SELECT COUNT(*)::text FROM tasks t
               WHERE t.owner_user_id = $1
                 AND t.completed_at IS NOT NULL
                 AND (t.completed_at AT TIME ZONE 'Africa/Lagos')::date = day::date) AS completed
       FROM days
       ORDER BY day`,
      [ownerUserId],
    ),
  ]);

  const tc = taskCountsRes.rows[0];
  const mt = meetingsRes.rows[0];
  const ac = academyRes.rows[0];
  const sc = socialRes.rows[0];
  const pr = projectsRes.rows[0];
  const au = aiUsageRes.rows[0];

  const lastHeartbeat = workerRes.rows[0]?.created_at ?? null;
  const workerOnline =
    lastHeartbeat !== null && Date.now() - new Date(lastHeartbeat).getTime() < 90_000;

  const taskStatsByAgent = new Map(
    agentTaskStatsRes.rows.map((r) => [
      r.agent_profile_id,
      { active: Number(r.active_count), completed: Number(r.completed_count) },
    ]),
  );
  const approvalStatsByDept = new Map(
    deptApprovalStatsRes.rows.map((r) => [r.department, Number(r.pending_count)]),
  );

  const agentNodes: AgentNodeTelemetry[] = agentsRes.rows.map((a) => {
    const taskStats = taskStatsByAgent.get(a.id) ?? { active: 0, completed: 0 };
    const graphMeta = INTERCONNECTION_GRAPH[a.code] ?? {
      connectsTo: ['intelligence-agent'],
      handoffLabel: 'Connected to Central Orchestrator.',
    };
    return {
      id: a.id,
      code: a.code,
      name: a.name,
      department: a.department,
      description: a.description,
      isEnabled: a.is_enabled,
      authorityPolicy: a.authority_policy ?? {},
      activeTasks: taskStats.active,
      completedTasks: taskStats.completed,
      pendingApprovals: approvalStatsByDept.get(a.department) ?? 0,
      interconnectsWith: graphMeta.connectsTo,
      handoffLabel: graphMeta.handoffLabel,
    };
  });

  return {
    tasks: {
      active: Number(tc?.active_count ?? 0),
      completed: Number(tc?.completed_count ?? 0),
      failed: Number(tc?.failed_count ?? 0),
      awaitingApproval: Number(tc?.approval_count ?? 0),
    },
    approvals: {
      pendingCount: approvalsRes.rows.length,
      items: approvalsRes.rows.map((r) => ({
        id: r.id,
        department: r.department,
        title: r.title,
        summary: r.summary,
        riskLevel: r.risk_level,
        createdAt: r.created_at,
      })),
    },
    meetings: {
      upcomingCount: Number(mt?.upcoming_count ?? 0),
      aiAttendedCount: Number(mt?.ai_attended_count ?? 0),
      upcomingItems: upcomingMeetingsRes.rows.map((m) => ({
        id: m.id,
        title: m.title,
        platform: m.platform,
        mode: m.mode,
        startsAt: m.starts_at,
      })),
    },
    academy: {
      upcomingClassesCount: Number(ac?.upcoming_classes ?? 0),
      studentProgressAlertsCount: Number(ac?.student_alerts ?? 0),
      upcomingClasses: upcomingClassesRes.rows.map((c) => ({
        id: c.id,
        courseTitle: c.course_title,
        mode: c.mode,
        scheduledAt: c.scheduled_at,
      })),
    },
    social: {
      scheduledPostsCount: Number(sc?.scheduled_posts ?? 0),
      publishedPostsCount: Number(sc?.published_posts ?? 0),
      connectedAccountsCount: Number(sc?.connected_accounts ?? 0),
    },
    projects: {
      totalCount: Number(pr?.total_projects ?? 0),
      activeDeploymentsCount: Number(pr?.active_deploys ?? 0),
      pendingProdApprovalsCount: Number(pr?.pending_prod ?? 0),
    },
    aiUsage: {
      requestsToday: Number(au?.requests_today ?? 0),
      tokensToday: Number(au?.tokens_today ?? 0),
    },
    budget,
    workerStatus: {
      online: workerOnline,
      lastHeartbeat,
    },
    aiProviders: providersRes.rows.map((p) => ({
      slug: p.slug,
      displayName: p.display_name,
      isFreeTierEligible: p.is_free_tier_eligible,
      isEnabled: p.is_enabled,
    })),
    agentNetwork: {
      nodes: agentNodes,
      edges: NETWORK_EDGES,
    },
    notifications: notificationsRes.rows.map((n) => ({
      id: n.id,
      department: n.department,
      severity: n.severity,
      title: n.title,
      body: n.body,
      actionUrl: n.action_url,
      createdAt: n.created_at,
    })),
    recentTasks: recentTasksRes.rows.map((t) => ({
      id: t.id,
      category: t.category,
      title: t.title,
      status: t.status,
      currentStep: t.current_step,
      createdAt: t.created_at,
    })),
    activity7d: activityRes.rows.map((row) => ({
      date: row.date,
      label: row.label,
      created: Number(row.created),
      completed: Number(row.completed),
    })),
  };
}
