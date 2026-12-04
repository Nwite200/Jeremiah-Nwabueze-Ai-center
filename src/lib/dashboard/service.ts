import { query } from '@/db/pool';
import { getBudgetPolicy, type BudgetPolicyState } from '@/lib/budget/controller';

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
  };
  academy: {
    upcomingClassesCount: number;
    studentProgressAlertsCount: number;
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
}

export async function getOverviewSnapshot(ownerUserId: string): Promise<OverviewSnapshot> {
  const [
    taskCountsRes,
    approvalsRes,
    meetingsRes,
    academyRes,
    socialRes,
    projectsRes,
    aiUsageRes,
    budget,
    notificationsRes,
    recentTasksRes,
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
  ]);

  const tc = taskCountsRes.rows[0];
  const mt = meetingsRes.rows[0];
  const ac = academyRes.rows[0];
  const sc = socialRes.rows[0];
  const pr = projectsRes.rows[0];
  const au = aiUsageRes.rows[0];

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
    },
    academy: {
      upcomingClassesCount: Number(ac?.upcoming_classes ?? 0),
      studentProgressAlertsCount: Number(ac?.student_alerts ?? 0),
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
  };
}
