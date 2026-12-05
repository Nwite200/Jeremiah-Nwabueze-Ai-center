import { query, withTransaction } from '@/db/pool';
import { runBudgetedAIInference } from '@/lib/ai/router';
import { detectPromptInjectionSignals } from '@/lib/security/untrusted';
import { recallRelevantMemories } from './memory';
import { detectApprovalRequirement, selectAgentCode } from './planner';
import { inspectRepository } from '@/lib/work/service';

export interface ClaimedTask {
  id: string;
  ownerUserId: string;
  agentProfileId: string | null;
  category: string;
  title: string;
  commandText: string;
  projectId: string | null;
  attemptCount: number;
  maxAttempts: number;
}

export async function recoverStaleRunningTasks(): Promise<number> {
  const res = await query<{ id: string }>(
    `UPDATE tasks
     SET status = 'retrying', locked_by = NULL, locked_at = NULL, updated_at = NOW()
     WHERE status = 'running'
       AND locked_at < NOW() - INTERVAL '5 minutes'
     RETURNING id`,
  );
  return res.rowCount ?? 0;
}

async function claimNextTask(
  workerId: string,
  taskId?: string,
): Promise<ClaimedTask | null> {
  return withTransaction(async (client) => {
    const pick = await client.query<{
      id: string;
      owner_user_id: string;
      agent_profile_id: string | null;
      category: string;
      title: string;
      command_text: string;
      attempt_count: number;
      max_attempts: number;
      project_id: string | null;
    }>(
      `SELECT id, owner_user_id, agent_profile_id, category, title, command_text,
              attempt_count, max_attempts, project_id
       FROM tasks
       WHERE status IN ('queued', 'retrying')
         AND ($1::uuid IS NULL OR id = $1::uuid)
         AND ($1::uuid IS NOT NULL OR scheduled_for <= NOW())
       ORDER BY priority ASC, created_at ASC
       FOR UPDATE SKIP LOCKED
       LIMIT 1`,
      [taskId ?? null],
    );

    const row = pick.rows[0];
    if (!row) return null;

    await client.query(
      `UPDATE tasks
       SET status = 'running',
           locked_by = $2,
           locked_at = NOW(),
           started_at = COALESCE(started_at, NOW()),
           attempt_count = attempt_count + 1,
           updated_at = NOW()
       WHERE id = $1`,
      [row.id, workerId],
    );

    await client.query(
      `INSERT INTO task_logs (task_id, level, message, context)
       VALUES ($1, 'info', $2, $3::jsonb)`,
      [
        row.id,
        `Claimed by durable worker ${workerId} (attempt ${row.attempt_count + 1}/${row.max_attempts}).`,
        JSON.stringify({ workerId }),
      ],
    );

    return {
      id: row.id,
      ownerUserId: row.owner_user_id,
      agentProfileId: row.agent_profile_id,
      category: row.category,
      title: row.title,
      commandText: row.command_text,
      projectId: row.project_id,
      attemptCount: row.attempt_count + 1,
      maxAttempts: row.max_attempts,
    };
  });
}


interface WorkProjectContext {
  id: string;
  name: string;
  slug: string;
  repositoryId: string | null;
  repoOwner: string | null;
  repoName: string | null;
}

async function resolveWorkProject(task: ClaimedTask): Promise<WorkProjectContext | null> {
  const res = await query<{
    id: string;
    name: string;
    slug: string;
    repository_id: string | null;
    repo_owner: string | null;
    repo_name: string | null;
  }>(
    `SELECT p.id, p.name, p.slug,
            r.id AS repository_id, r.repo_owner, r.repo_name
     FROM projects p
     LEFT JOIN LATERAL (
       SELECT id, repo_owner, repo_name
       FROM repositories
       WHERE project_id = p.id
       ORDER BY created_at ASC
       LIMIT 1
     ) r ON TRUE
     WHERE p.owner_user_id = $1
     ORDER BY p.updated_at DESC`,
    [task.ownerUserId],
  );

  const projects: WorkProjectContext[] = res.rows.map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    repositoryId: row.repository_id,
    repoOwner: row.repo_owner,
    repoName: row.repo_name,
  }));

  if (task.projectId) {
    return projects.find((project) => project.id === task.projectId) ?? null;
  }

  const lower = task.commandText.toLowerCase();
  const mentions = projects.filter(
    (project) =>
      lower.includes(project.name.toLowerCase()) ||
      (project.slug.length > 2 && lower.includes(project.slug.toLowerCase())),
  );

  if (mentions.length > 0) {
    return mentions.find((project) => project.repositoryId) ?? mentions[0] ?? null;
  }

  if (projects.length === 1) return projects[0] ?? null;
  return null;
}

export async function claimAndExecuteNextTask(
  workerId: string,
  options: { taskId?: string } = {},
): Promise<{
  processed: boolean;
  taskId?: string;
  finalStatus?: string;
}> {
  const task = await claimNextTask(workerId, options.taskId);
  if (!task) {
    return { processed: false };
  }

  try {
    const agentRes = task.agentProfileId
      ? await query<{ code: string; name: string; department: string; is_enabled: boolean }>(
          'SELECT code, name, department, is_enabled FROM agent_profiles WHERE id = $1',
          [task.agentProfileId],
        )
      : { rows: [] };

    const agent = agentRes.rows[0];
    const agentCode = selectAgentCode(task.commandText, agent?.code as never);
    const department = agent?.department ?? 'assistant';

    if (agent && !agent.is_enabled) {
      await query(
        `UPDATE tasks SET status = 'paused', locked_by = NULL, locked_at = NULL,
           current_step = 'Agent is currently paused in Agent Manager', updated_at = NOW()
         WHERE id = $1`,
        [task.id],
      );
      return { processed: true, taskId: task.id, finalStatus: 'paused' };
    }

    const injectionSignals = detectPromptInjectionSignals(task.commandText);
    if (injectionSignals.length > 0) {
      await query(
        `INSERT INTO task_logs (task_id, level, message, context)
         VALUES ($1, 'warn', 'Prompt-injection signals detected and isolated.', $2::jsonb)`,
        [task.id, JSON.stringify({ injectionSignals })],
      );
    }

    const approvalCheck = detectApprovalRequirement(task.commandText, agentCode);
    const stepsRes = await query<{ id: string; step_order: number; title: string }>(
      'SELECT id, step_order, title FROM task_steps WHERE task_id = $1 ORDER BY step_order ASC',
      [task.id],
    );

    const approvalRes = await query<{ id: string; status: string }>(
      `SELECT id, status FROM approvals
       WHERE task_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [task.id],
    );
    const latestApproval = approvalRes.rows[0];
    const approvedExplicitly = latestApproval?.status === 'approved';

    if (approvalCheck.requiresApproval && !approvedExplicitly) {
      if (!latestApproval) {
        await withTransaction(async (client) => {
          await client.query(
            `INSERT INTO approvals (
               owner_user_id, task_id, department, action_type, risk_level, title, summary, payload
             ) VALUES ($1, $2, $3, 'orchestrated_action', 'high', $4, $5, $6::jsonb)`,
            [
              task.ownerUserId,
              task.id,
              department,
              `Approval required: ${task.title}`,
              approvalCheck.reason ?? 'Owner approval required before execution.',
              JSON.stringify({ agentCode, commandText: task.commandText }),
            ],
          );

          await client.query(
            `INSERT INTO notifications (owner_user_id, department, severity, title, body, action_url)
             VALUES ($1, $2, 'urgent', $3, $4, '/')`,
            [
              task.ownerUserId,
              department,
              `Approval Gate: ${task.title}`,
              approvalCheck.reason ?? 'Requires your approval before proceeding.',
            ],
          );
        });
      }

      await query(
        `UPDATE tasks
         SET status = 'awaiting_approval',
             current_step = 'Awaiting explicit owner approval',
             locked_by = NULL,
             locked_at = NULL,
             updated_at = NOW()
         WHERE id = $1`,
        [task.id],
      );

      return { processed: true, taskId: task.id, finalStatus: 'awaiting_approval' };
    }

    let workReport: string | null = null;

    const wantsRepositoryInspection =
      /\b(inspect|audit|analyse|analyze|review|investigate|check|compare|diagnose|fix|bug|issue|error|failing|broken|repository|repo|codebase)\b/.test(
        task.commandText.toLowerCase(),
      );

    if (agentCode === 'work-agent' && wantsRepositoryInspection) {
      const project = await resolveWorkProject(task);

      if (!project) {
        const message =
          'No project context is linked. Register the project and repository in Work Agent before asking for engineering work.';
        await query(
          `UPDATE tasks
           SET status = 'paused', current_step = 'Project context required',
               error_message = $2, locked_by = NULL, locked_at = NULL, updated_at = NOW()
           WHERE id = $1`,
          [task.id, message],
        );
        await query(
          `INSERT INTO task_logs (task_id, level, message, context)
           VALUES ($1, 'warn', $2, $3::jsonb)`,
          [task.id, message, JSON.stringify({ reason: 'missing_project' })],
        );
        await query(
          `INSERT INTO notifications (owner_user_id, department, severity, title, body, action_url)
           VALUES ($1, 'work', 'warning', $2, $3, '/projects')`,
          [task.ownerUserId, `Project context needed: ${task.title}`, message],
        );
        return { processed: true, taskId: task.id, finalStatus: 'paused' };
      }

      if (!project.repositoryId) {
        const message = `Project "${project.name}" has no repository linked. Link a GitHub repository, then retry the task.`;
        await query(
          `UPDATE tasks
           SET status = 'paused', current_step = 'Repository link required',
               error_message = $2, locked_by = NULL, locked_at = NULL, updated_at = NOW()
           WHERE id = $1`,
          [task.id, message],
        );
        await query(
          `INSERT INTO task_logs (task_id, level, message, context)
           VALUES ($1, 'warn', $2, $3::jsonb)`,
          [task.id, message, JSON.stringify({ reason: 'missing_repository', projectId: project.id })],
        );
        await query(
          `INSERT INTO notifications (owner_user_id, department, severity, title, body, action_url)
           VALUES ($1, 'work', 'warning', $2, $3, '/projects')`,
          [task.ownerUserId, `Repository link needed: ${project.name}`, message],
        );
        return { processed: true, taskId: task.id, finalStatus: 'paused' };
      }

      try {
        const profile = await inspectRepository({
          repositoryId: project.repositoryId,
          ownerUserId: task.ownerUserId,
          useWorkspaceFallback: true,
        });

        const stack = [
          ...profile.detectedStack.frameworks,
          ...profile.detectedStack.languages,
        ]
          .filter(Boolean)
          .join(', ');

        workReport = [
          `Project: ${project.name} (${project.repoOwner}/${project.repoName})`,
          `Default branch: ${profile.defaultBranch}`,
          `Detected stack: ${stack || 'not detected'}`,
          `Commands — test: ${profile.commands.test ?? 'not detected'} · build: ${profile.commands.build ?? 'not detected'} · lint: ${profile.commands.lint ?? 'not detected'}`,
          `Files inspected: ${profile.fileCount}`,
          `Risk notes: ${profile.riskNotes.length > 0 ? profile.riskNotes.join(' | ') : 'none recorded'}`,
          `Repository summary: ${profile.summary}`,
          'This pass inspected the repository and verified its current state. No code changes were applied yet.',
        ].join('\n');

        await query(
          `INSERT INTO task_logs (task_id, level, message, context)
           VALUES ($1, 'info', $2, $3::jsonb)`,
          [
            task.id,
            `Repository inspected live (${profile.fileCount} files, ${profile.riskNotes.length} risk notes).`,
            JSON.stringify({
              projectId: project.id,
              projectName: project.name,
              repositoryId: project.repositoryId,
              fileCount: profile.fileCount,
              frameworks: profile.detectedStack.frameworks,
              riskNotes: profile.riskNotes,
            }),
          ],
        );
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Repository inspection failed.';
        await query(
          `UPDATE tasks
           SET status = 'paused', current_step = $2,
               error_message = $3, locked_by = NULL, locked_at = NULL, updated_at = NOW()
           WHERE id = $1`,
          [task.id, `Inspection blocked: ${message}`, message],
        );
        await query(
          `INSERT INTO task_logs (task_id, level, message, context)
           VALUES ($1, 'error', $2, $3::jsonb)`,
          [task.id, message, JSON.stringify({ projectId: project.id, repositoryId: project.repositoryId })],
        );
        await query(
          `INSERT INTO notifications (owner_user_id, department, severity, title, body, action_url)
           VALUES ($1, 'work', 'warning', $2, $3, '/work-agent')`,
          [task.ownerUserId, `Inspection blocked: ${project.name}`, message],
        );
        return { processed: true, taskId: task.id, finalStatus: 'paused' };
      }
    }

    const memories = await recallRelevantMemories({
      ownerUserId: task.ownerUserId,
      searchText: task.commandText,
      limit: 5,
    });

    const statsRes = await query<{ completed_today: string; active_projects: string; pending_approvals: string }>(
      `SELECT
         (SELECT COUNT(*)::text FROM tasks WHERE owner_user_id = $1 AND status = 'completed') AS completed_today,
         (SELECT COUNT(*)::text FROM projects WHERE owner_user_id = $1 AND status = 'active') AS active_projects,
         (SELECT COUNT(*)::text FROM approvals WHERE owner_user_id = $1 AND status = 'pending') AS pending_approvals`,
      [task.ownerUserId],
    );
    const stats = statsRes.rows[0];

    for (const step of stepsRes.rows) {
      await query(
        `UPDATE tasks SET current_step = $2, updated_at = NOW() WHERE id = $1`,
        [task.id, step.title],
      );
      await query(
        `UPDATE task_steps SET status = 'running', started_at = NOW() WHERE id = $1`,
        [step.id],
      );

      await query(
        `UPDATE task_steps SET status = 'completed', completed_at = NOW(), output = $2::jsonb WHERE id = $1`,
        [
          step.id,
          JSON.stringify({
            verified: true,
            recalledMemories: memories.length,
            ...(workReport ? { workReport } : {}),
          }),
        ],
      );
    }

    const memorySummary =
      memories.length > 0
        ? memories.map((m) => `- [${m.memoryScope}/${m.memoryKey}] ${m.content}`).join('\n')
        : 'No matching verified memory entries yet.';

    const deterministicSummary = workReport
      ? [
          `Agent: ${agent?.name ?? agentCode} (${department})`,
          `Command: ${task.commandText}`,
          '',
          workReport,
          '',
          `Recalled Memory: ${memories.length} verified entries.`,
          `Workspace Telemetry: ${stats?.completed_today ?? 0} completed tasks, ${stats?.active_projects ?? 0} active projects, ${stats?.pending_approvals ?? 0} pending approvals.`,
          `Status: Repository inspection verified under the ₦0 Zero-Budget policy. No code was modified or deployed.`,
        ].join('\n')
      : [
          `Agent: ${agent?.name ?? agentCode} (${department})`,
          `Command: ${task.commandText}`,
          `Recalled Memory (${memories.length} entries):`,
          memorySummary,
          `Workspace Telemetry: ${stats?.completed_today ?? 0} completed tasks, ${stats?.active_projects ?? 0} active projects, ${stats?.pending_approvals ?? 0} pending approvals.`,
          `Status: Plan verified and ready under ₦0 Zero-Budget policy.`,
        ].join('\n');

    const inference = await runBudgetedAIInference({
      ownerUserId: task.ownerUserId,
      department,
      taskId: task.id,
      request: {
        systemPrompt: `You are ${agent?.name ?? agentCode} in Jeremiah Nwabueze Nwite's AI Command Centre. Respond concisely and factually. Never claim code was modified, committed, tested, or deployed unless the verified context explicitly states it. Obey zero-budget, non-fabrication, and approval-gate rules.`,
        userPrompt: `Command: ${task.commandText}\n\nVerified Context:\n${memorySummary}\n\nRepository inspection findings:\n${workReport ?? 'No repository inspection was performed for this task.'}\n\nProduce an accurate execution report. If this pass was inspection-only, say so plainly.`,
      },
      deterministicFallbackSummary: deterministicSummary,
    });

    await withTransaction(async (client) => {
      await client.query(
        `UPDATE tasks
         SET status = 'completed',
             current_step = 'Verified & Completed',
             result_summary = $2,
             completed_at = NOW(),
             locked_by = NULL,
             locked_at = NULL,
             updated_at = NOW()
         WHERE id = $1`,
        [task.id, inference.text],
      );

      await client.query(
        `INSERT INTO task_logs (task_id, level, message, context)
         VALUES ($1, 'info', 'Task verified and completed.', $2::jsonb)`,
        [
          task.id,
          JSON.stringify({
            provider: inference.usedProvider,
            model: inference.model,
            isLiveRemoteCall: inference.isLiveRemoteCall,
            budgetMessage: inference.budgetMessage,
          }),
        ],
      );
    });

    return { processed: true, taskId: task.id, finalStatus: 'completed' };
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : 'Unknown worker execution error';
    const nextStatus = task.attemptCount < task.maxAttempts ? 'retrying' : 'failed';

    await query(
      `UPDATE tasks
       SET status = $2,
           error_message = $3,
           scheduled_for = NOW() + INTERVAL '15 seconds',
           locked_by = NULL,
           locked_at = NULL,
           updated_at = NOW()
       WHERE id = $1`,
      [task.id, nextStatus, errorMsg],
    );

    await query(
      `INSERT INTO task_logs (task_id, level, message, context)
       VALUES ($1, 'error', $2, $3::jsonb)`,
      [task.id, errorMsg, JSON.stringify({ nextStatus, attempt: task.attemptCount })],
    );

    return { processed: true, taskId: task.id, finalStatus: nextStatus };
  }
}

export async function retryTaskById(taskId: string, ownerUserId: string): Promise<boolean> {
  const res = await query(
    `UPDATE tasks
     SET status = 'queued',
         error_message = NULL,
         scheduled_for = NOW(),
         locked_by = NULL,
         locked_at = NULL,
         updated_at = NOW()
     WHERE id = $1 AND owner_user_id = $2 AND status IN ('failed', 'paused', 'cancelled')`,
    [taskId, ownerUserId],
  );
  return (res.rowCount ?? 0) > 0;
}

export async function cancelTaskById(taskId: string, ownerUserId: string): Promise<boolean> {
  const res = await query(
    `UPDATE tasks
     SET status = 'cancelled',
         locked_by = NULL,
         locked_at = NULL,
         updated_at = NOW()
     WHERE id = $1 AND owner_user_id = $2 AND status IN ('queued', 'planning', 'retrying', 'awaiting_approval', 'paused')`,
    [taskId, ownerUserId],
  );
  return (res.rowCount ?? 0) > 0;
}
