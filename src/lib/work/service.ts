import { query } from '@/db/pool';
import { readEncryptedSecret, storeEncryptedSecret } from '@/lib/security/vault';
import { buildProjectIntelligenceProfile } from './profile';
import {
  commitFilesToGitHub,
  getGitHubRepository,
  getRepositorySnapshot,
  listGitHubRepositories,
  openGitHubPullRequest,
  parseRepositoryReference,
  validateBranchName,
  validateRepositoryPath,
  verifyGitHubConnection,
  type GitHubCommitFile,
  type GitHubRepository,
} from './github';
import { getWorkspaceRoot, cloneRepositoryIntoWorkspace, ensureWorkspaceDirectory, scanWorkspace } from './workspace';
import { runWorkspaceCommand } from './command';
import type { CommandKind, ProjectIntelligenceProfile } from './types';

export class WorkDepartmentError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = 'WorkDepartmentError';
    this.status = status;
  }
}

interface ConnectionRow {
  id: string;
  provider: string;
  account_login: string | null;
  secret_id: string | null;
  status: string;
}

interface RepositoryRow {
  id: string;
  owner_user_id: string;
  project_id: string;
  provider: string;
  repo_owner: string;
  repo_name: string;
  repo_url: string;
  default_branch: string;
  connection_id: string | null;
  external_repo_id: string | null;
  metadata: Record<string, unknown>;
  project_name: string;
  connection_secret_id: string | null;
}

export interface WorkspaceRecord {
  id: string;
  project_id: string;
  task_id: string | null;
  branch_name: string;
  base_branch: string;
  workspace_path: string;
  workspace_type: string;
  status: string;
  commit_sha: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  last_used_at: string | null;
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'project'
  );
}

async function assertProjectOwned(projectId: string, ownerUserId: string): Promise<{ id: string; name: string }> {
  const res = await query<{ id: string; name: string }>(
    'SELECT id, name FROM projects WHERE id = $1 AND owner_user_id = $2',
    [projectId, ownerUserId],
  );
  const project = res.rows[0];
  if (!project) throw new WorkDepartmentError('Project not found.', 404);
  return project;
}

export async function listRepositoryConnections(ownerUserId: string) {
  const res = await query<{
    id: string;
    provider: string;
    auth_type: string;
    account_login: string | null;
    status: string;
    scopes: string[];
    capabilities: Record<string, unknown>;
    has_secret: boolean;
    last_verified_at: string | null;
    created_at: string;
  }>(
    `SELECT id, provider, auth_type, account_login, status, scopes, capabilities,
            (secret_id IS NOT NULL) AS has_secret, last_verified_at, created_at
     FROM repository_connections
     WHERE owner_user_id = $1
     ORDER BY created_at DESC`,
    [ownerUserId],
  );
  return res.rows;
}

export async function connectGitHubToken(params: {
  ownerUserId: string;
  token: string;
  accountLogin?: string;
}): Promise<{ id: string; accountLogin: string; status: string }> {
  const token = params.token.trim();
  if (token.length < 20) {
    throw new WorkDepartmentError('GitHub token must be at least 20 characters.');
  }

  const verified = await verifyGitHubConnection(token).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'GitHub token validation failed.';
    throw new WorkDepartmentError(`GitHub rejected the token: ${message}`, 400);
  });

  const login = params.accountLogin?.trim() || verified.login;
  const secretId = await storeEncryptedSecret({
    ownerUserId: params.ownerUserId,
    scope: 'repository:github',
    label: `GitHub token (${login})`,
    plaintext: token,
    metadata: { provider: 'github', accountLogin: login },
  });

  const res = await query<{ id: string }>(
    `INSERT INTO repository_connections (
       owner_user_id, provider, auth_type, account_login, secret_id, scopes, status,
       capabilities, last_verified_at, updated_at
     ) VALUES ($1, 'github', 'personal_access_token', $2, $3, $4::text[], 'connected', $5::jsonb, NOW(), NOW())
     ON CONFLICT (owner_user_id, provider, account_login) DO UPDATE SET
       secret_id = EXCLUDED.secret_id,
       status = 'connected',
       capabilities = EXCLUDED.capabilities,
       last_verified_at = NOW(),
       updated_at = NOW()
     RETURNING id`,
    [
      params.ownerUserId,
      login,
      secretId,
      [],
      JSON.stringify({
        discoverRepositories: true,
        readRepository: true,
        createBranch: true,
        commitFiles: true,
        openPullRequests: true,
      }),
    ],
  );

  return { id: res.rows[0]!.id, accountLogin: login, status: 'connected' };
}

async function readConnectionToken(connectionId: string, ownerUserId: string): Promise<string> {
  const res = await query<ConnectionRow>(
    `SELECT id, provider, account_login, secret_id, status
     FROM repository_connections
     WHERE id = $1 AND owner_user_id = $2`,
    [connectionId, ownerUserId],
  );
  const connection = res.rows[0];
  if (!connection) throw new WorkDepartmentError('Repository connection not found.', 404);
  if (connection.status !== 'connected') {
    throw new WorkDepartmentError('Repository connection is not active. Reconnect the provider.', 409);
  }
  if (!connection.secret_id) {
    throw new WorkDepartmentError('Repository connection has no stored credential.', 409);
  }
  const secret = await readEncryptedSecret({
    secretId: connection.secret_id,
    ownerUserId,
  });
  return secret.plaintext;
}

export async function discoverRepositories(params: {
  ownerUserId: string;
  connectionId: string;
}) {
  const token = await readConnectionToken(params.connectionId, params.ownerUserId);
  const repositories = await listGitHubRepositories(token).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Repository discovery failed.';
    throw new WorkDepartmentError(message, 502);
  });

  const existingRes = await query<{ repo_url: string; external_repo_id: string | null; project_id: string }>(
    `SELECT repo_url, external_repo_id, project_id
     FROM repositories WHERE owner_user_id = $1 AND provider = 'github'`,
    [params.ownerUserId],
  );
  const existingKeys = new Set<string>();
  for (const row of existingRes.rows) {
    existingKeys.add(row.repo_url.toLowerCase());
    if (row.external_repo_id) existingKeys.add(row.external_repo_id);
  }

  return repositories.map((repo) => ({
    ...repo,
    alreadyLinked: existingKeys.has(repo.url.toLowerCase()) || existingKeys.has(repo.id),
  }));
}

async function ensureProjectForRepository(params: {
  ownerUserId: string;
  repository: GitHubRepository;
  projectId?: string;
}): Promise<{ id: string; name: string }> {
  if (params.projectId) {
    return assertProjectOwned(params.projectId, params.ownerUserId);
  }

  const baseSlug = slugify(params.repository.name || params.repository.fullName);
  const inserted = await query<{ id: string; name: string }>(
    `INSERT INTO projects (owner_user_id, name, slug, description, status)
     VALUES ($1, $2, $3, $4, 'active')
     ON CONFLICT (owner_user_id, slug) DO UPDATE SET updated_at = NOW()
     RETURNING id, name`,
    [
      params.ownerUserId,
      params.repository.name || params.repository.fullName,
      baseSlug,
      params.repository.description ?? `GitHub repository ${params.repository.fullName}`,
    ],
  );
  return inserted.rows[0]!;
}

export async function registerRepository(params: {
  ownerUserId: string;
  connectionId?: string;
  projectId?: string;
  repository: string;
  defaultBranch?: string;
}): Promise<{ repositoryId: string; projectId: string; repository: GitHubRepository }> {
  let repo: GitHubRepository;
  let connectionId: string | null = null;

  if (params.connectionId) {
    const token = await readConnectionToken(params.connectionId, params.ownerUserId);
    const ref = parseRepositoryReference(params.repository);
    repo = await getGitHubRepository(token, ref.owner, ref.name).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : 'Could not read repository.';
      throw new WorkDepartmentError(message, 502);
    });
    connectionId = params.connectionId;
  } else {
    const ref = parseRepositoryReference(params.repository);
    const fullName = `${ref.owner}/${ref.name}`;
    repo = {
      id: fullName,
      owner: ref.owner,
      name: ref.name,
      fullName,
      url: `https://github.com/${fullName}`,
      cloneUrl: `https://github.com/${fullName}.git`,
      defaultBranch: params.defaultBranch ?? 'main',
      isPrivate: true,
      visibility: 'private',
      description: null,
      language: null,
      updatedAt: null,
    };
  }

  const project = await ensureProjectForRepository({
    ownerUserId: params.ownerUserId,
    repository: repo,
    projectId: params.projectId,
  });

  const existing = await query<{ id: string }>(
    `SELECT id FROM repositories
     WHERE owner_user_id = $1 AND provider = 'github'
       AND (external_repo_id = $2 OR LOWER(repo_url) = LOWER($3))
     LIMIT 1`,
    [params.ownerUserId, repo.id, repo.url],
  );

  let repositoryId: string;
  if (existing.rows[0]) {
    repositoryId = existing.rows[0].id;
    await query(
      `UPDATE repositories
       SET project_id = $2, repo_owner = $3, repo_name = $4, repo_url = $5,
           default_branch = $6, connection_id = $7, external_repo_id = $8,
           visibility = $9, is_private = $10, metadata = $11::jsonb,
           last_synced_at = NOW(), updated_at = NOW()
       WHERE id = $1`,
      [
        repositoryId,
        project.id,
        repo.owner,
        repo.name,
        repo.url,
        params.defaultBranch ?? repo.defaultBranch,
        connectionId,
        repo.id,
        repo.visibility,
        repo.isPrivate,
        JSON.stringify({ language: repo.language, description: repo.description }),
      ],
    );
  } else {
    const inserted = await query<{ id: string }>(
      `INSERT INTO repositories (
         project_id, owner_user_id, provider, repo_owner, repo_name, repo_url,
         default_branch, connection_id, external_repo_id, visibility, is_private,
         last_synced_at, metadata
       ) VALUES ($1, $2, 'github', $3, $4, $5, $6, $7, $8, $9, $10, NOW(), $11::jsonb)
       RETURNING id`,
      [
        project.id,
        params.ownerUserId,
        repo.owner,
        repo.name,
        repo.url,
        params.defaultBranch ?? repo.defaultBranch,
        connectionId,
        repo.id,
        repo.visibility,
        repo.isPrivate,
        JSON.stringify({ language: repo.language, description: repo.description }),
      ],
    );
    repositoryId = inserted.rows[0]!.id;
  }

  await recordRepositoryEvent({
    repositoryId,
    ownerUserId: params.ownerUserId,
    eventType: 'repository.linked',
    summary: `Repository ${repo.fullName} linked to project ${project.name}.`,
    metadata: { connectionId, defaultBranch: params.defaultBranch ?? repo.defaultBranch },
  });

  return { repositoryId, projectId: project.id, repository: repo };
}

async function loadRepositoryForOwner(repositoryId: string, ownerUserId: string): Promise<RepositoryRow> {
  const res = await query<RepositoryRow>(
    `SELECT r.id, r.owner_user_id, r.project_id, r.provider, r.repo_owner, r.repo_name,
            r.repo_url, r.default_branch, r.connection_id, r.external_repo_id, r.metadata,
            p.name AS project_name, c.secret_id AS connection_secret_id
     FROM repositories r
     JOIN projects p ON p.id = r.project_id
     LEFT JOIN repository_connections c ON c.id = r.connection_id
     WHERE r.id = $1 AND r.owner_user_id = $2`,
    [repositoryId, ownerUserId],
  );
  const repository = res.rows[0];
  if (!repository) throw new WorkDepartmentError('Repository not found.', 404);
  return repository;
}

async function readRepositoryToken(repository: RepositoryRow, ownerUserId: string): Promise<string | null> {
  if (!repository.connection_secret_id) return null;
  const secret = await readEncryptedSecret({
    secretId: repository.connection_secret_id,
    ownerUserId,
  });
  return secret.plaintext;
}

async function upsertProjectProfile(params: {
  projectId: string;
  repositoryId: string;
  profile: ProjectIntelligenceProfile;
}): Promise<void> {
  const stack = params.profile.detectedStack;
  await query(
    `INSERT INTO project_profiles (
       project_id, repository_id, framework, language, build_command, test_command,
       lint_command, database_engine, deployment_method, environment_refs,
       detected_stack, intelligence_profile, risk_notes, instructions,
       last_inspected_at, updated_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb,
               $12::jsonb, $13::jsonb, $14, NOW(), NOW())
     ON CONFLICT (project_id) DO UPDATE SET
       repository_id = EXCLUDED.repository_id,
       framework = EXCLUDED.framework,
       language = EXCLUDED.language,
       build_command = EXCLUDED.build_command,
       test_command = EXCLUDED.test_command,
       lint_command = EXCLUDED.lint_command,
       database_engine = EXCLUDED.database_engine,
       deployment_method = EXCLUDED.deployment_method,
       environment_refs = EXCLUDED.environment_refs,
       detected_stack = EXCLUDED.detected_stack,
       intelligence_profile = EXCLUDED.intelligence_profile,
       risk_notes = EXCLUDED.risk_notes,
       instructions = EXCLUDED.instructions,
       last_inspected_at = NOW(),
       updated_at = NOW()`,
    [
      params.projectId,
      params.repositoryId,
      stack.frameworks.join(', ') || null,
      stack.languages.join(', ') || null,
      params.profile.commands.build ?? null,
      params.profile.commands.test ?? null,
      params.profile.commands.lint ?? null,
      stack.databases.join(', ') || null,
      stack.deploymentTargets.join(' | ') || null,
      JSON.stringify({ variables: params.profile.environmentVariables }),
      JSON.stringify(stack),
      JSON.stringify(params.profile),
      JSON.stringify(params.profile.riskNotes),
      params.profile.summary,
    ],
  );
}

export async function inspectRepository(params: {
  repositoryId: string;
  ownerUserId: string;
  useWorkspaceFallback?: boolean;
}): Promise<ProjectIntelligenceProfile> {
  const repository = await loadRepositoryForOwner(params.repositoryId, params.ownerUserId);
  const token = await readRepositoryToken(repository, params.ownerUserId);

  let files: Array<{ path: string }> = [];
  let fileContents: Record<string, string> = {};
  let source = 'github';

  if (token) {
    const snapshot = await getRepositorySnapshot(
      token,
      repository.repo_owner,
      repository.repo_name,
      repository.default_branch,
    ).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : 'Repository inspection failed.';
      throw new WorkDepartmentError(message, 502);
    });
    files = snapshot.tree.entries;
    fileContents = snapshot.fileContents;
  } else if (params.useWorkspaceFallback !== false) {
    const workspaceRes = await query<{ workspace_path: string }>(
      `SELECT workspace_path FROM execution_workspaces
       WHERE project_id = $1 AND status IN ('ready', 'failed')
       ORDER BY created_at DESC LIMIT 1`,
      [repository.project_id],
    );
    const workspacePath = workspaceRes.rows[0]?.workspace_path;
    if (!workspacePath) {
      throw new WorkDepartmentError(
        'No GitHub credential or local workspace is available for this repository. Connect GitHub or clone a workspace first.',
        409,
      );
    }
    const scan = await scanWorkspace(workspacePath);
    files = scan.files;
    fileContents = scan.fileContents;
    source = 'local_workspace';
  } else {
    throw new WorkDepartmentError('Repository has no active credential.', 409);
  }

  const profile = buildProjectIntelligenceProfile({
    repositoryFullName: `${repository.repo_owner}/${repository.repo_name}`,
    defaultBranch: repository.default_branch,
    files,
    fileContents,
  });

  await upsertProjectProfile({
    projectId: repository.project_id,
    repositoryId: repository.id,
    profile,
  });

  await query(
    `UPDATE repositories
     SET last_synced_at = NOW(), updated_at = NOW(),
         metadata = metadata || $2::jsonb
     WHERE id = $1`,
    [repository.id, JSON.stringify({ lastInspectionSource: source, profileSummary: profile.summary })],
  );

  await recordRepositoryEvent({
    repositoryId: repository.id,
    ownerUserId: params.ownerUserId,
    eventType: 'repository.inspected',
    summary: `Project Intelligence Profile refreshed from ${source}.`,
    metadata: {
      source,
      fileCount: profile.fileCount,
      frameworks: profile.detectedStack.frameworks,
      riskCount: profile.riskNotes.length,
    },
  });

  return profile;
}

export async function createWorkspace(params: {
  ownerUserId: string;
  projectId: string;
  repositoryId?: string;
  branchName: string;
  baseBranch?: string;
  initialize?: 'empty' | 'clone';
  taskId?: string;
  workspaceRoot?: string;
}): Promise<WorkspaceRecord> {
  const project = await assertProjectOwned(params.projectId, params.ownerUserId);
  const branch = validateBranchName(params.branchName);
  const workspaceRoot = params.workspaceRoot ?? getWorkspaceRoot();

  let repo: RepositoryRow | null = null;
  if (params.repositoryId) {
    repo = await loadRepositoryForOwner(params.repositoryId, params.ownerUserId);
    if (repo.project_id !== project.id) {
      throw new WorkDepartmentError('Repository does not belong to the selected project.');
    }
  } else {
    const repoRes = await query<{ id: string }>(
      `SELECT id FROM repositories WHERE project_id = $1 AND owner_user_id = $2
       ORDER BY created_at ASC LIMIT 1`,
      [project.id, params.ownerUserId],
    );
    if (repoRes.rows[0]) {
      repo = await loadRepositoryForOwner(repoRes.rows[0].id, params.ownerUserId);
    }
  }

  const baseBranch = validateBranchName(
    params.baseBranch ?? repo?.default_branch ?? 'main',
  );
  const workspacePath = await ensureWorkspaceDirectory({
    ownerUserId: params.ownerUserId,
    projectId: project.id,
    branchName: branch,
    workspaceRoot,
  });

  let cloneStatus: string | null = null;
  let cloneOutput: string | null = null;

  if (params.initialize === 'clone') {
    if (!repo) {
      throw new WorkDepartmentError('A linked repository is required to clone a workspace.');
    }
    const token = await readRepositoryToken(repo, params.ownerUserId);
    const clone = await cloneRepositoryIntoWorkspace({
      cloneUrl: repo.repo_url,
      branchName: baseBranch,
      workingDirectory: workspacePath,
      token,
    });
    cloneStatus = clone.status;
    cloneOutput = clone.output.slice(0, 4_000);
    if (clone.status !== 'cloned') {
      throw new WorkDepartmentError(
        `Workspace clone failed: ${cloneOutput.slice(0, 500) || clone.status}`,
        409,
      );
    }

    const scan = await scanWorkspace(workspacePath);
    const profile = buildProjectIntelligenceProfile({
      repositoryFullName: `${repo.repo_owner}/${repo.repo_name}`,
      defaultBranch: baseBranch,
      files: scan.files,
      fileContents: scan.fileContents,
    });
    await upsertProjectProfile({
      projectId: project.id,
      repositoryId: repo.id,
      profile,
    });
  }

  const inserted = await query<WorkspaceRecord>(
    `INSERT INTO execution_workspaces (
       project_id, task_id, branch_name, workspace_path, status,
       base_branch, workspace_type, metadata, last_used_at
     ) VALUES ($1, $2, $3, $4, 'ready', $5, $6, $7::jsonb, NOW())
     RETURNING id, project_id, task_id, branch_name, base_branch, workspace_path,
               workspace_type, status, commit_sha, metadata, created_at, last_used_at`,
    [
      project.id,
      params.taskId ?? null,
      branch,
      workspacePath,
      baseBranch,
      params.initialize === 'clone' ? 'isolated_git_clone' : 'isolated_local',
      JSON.stringify({ cloneStatus, cloneOutput }),
    ],
  );

  return inserted.rows[0]!;
}

export interface WorkspaceRunRecord {
  id: string;
  workspace_id: string;
  command_kind: string;
  command_display: string;
  executable: string;
  args: string[];
  status: string;
  exit_code: number | null;
  stdout_excerpt: string | null;
  stderr_excerpt: string | null;
  duration_ms: number | null;
  created_at: string;
}

export async function runWorkspaceCommandByKind(params: {
  ownerUserId: string;
  workspaceId: string;
  commandKind: CommandKind;
  workspaceRoot?: string;
  timeoutMs?: number;
}): Promise<{ run: WorkspaceRunRecord; skippedReason?: string }> {
  if (params.commandKind === 'custom') {
    throw new WorkDepartmentError('Custom commands are not exposed through the workspace API.', 403);
  }

  const workspaceRes = await query<{
    id: string;
    project_id: string;
    workspace_path: string;
    status: string;
    profile: { commands?: Record<string, string> } | null;
  }>(
    `SELECT w.id, w.project_id, w.workspace_path, w.status,
            pp.intelligence_profile AS profile
     FROM execution_workspaces w
     JOIN projects p ON p.id = w.project_id
     LEFT JOIN project_profiles pp ON pp.project_id = w.project_id
     WHERE w.id = $1 AND p.owner_user_id = $2`,
    [params.workspaceId, params.ownerUserId],
  );

  const workspace = workspaceRes.rows[0];
  if (!workspace) throw new WorkDepartmentError('Workspace not found.', 404);
  if (workspace.status !== 'ready') {
    throw new WorkDepartmentError('Workspace is not ready for command execution.', 409);
  }

  const command = workspace.profile?.commands?.[params.commandKind];
  if (!command) {
    const inserted = await query<WorkspaceRunRecord>(
      `INSERT INTO workspace_command_runs (
         workspace_id, command_kind, command_display, executable, args, status,
         exit_code, stderr_excerpt, started_at, completed_at
       ) VALUES ($1, $2, 'not configured', 'none', '[]'::jsonb, 'blocked', NULL, $3, NOW(), NOW())
       RETURNING id, workspace_id, command_kind, command_display, executable, args, status,
                 exit_code, stdout_excerpt, stderr_excerpt, duration_ms, created_at`,
      [
        workspace.id,
        params.commandKind,
        `No ${params.commandKind} command is configured in the Project Intelligence Profile.`,
      ],
    );
    return {
      run: inserted.rows[0]!,
      skippedReason: `No ${params.commandKind} command is configured.`,
    };
  }

  const root = params.workspaceRoot ?? getWorkspaceRoot();
  const queued = await query<{ id: string }>(
    `INSERT INTO workspace_command_runs (
       workspace_id, command_kind, command_display, executable, args, status, started_at
     ) VALUES ($1, $2, $3, 'pending', '[]'::jsonb, 'running', NOW())
     RETURNING id`,
    [workspace.id, params.commandKind, command],
  );
  const runId = queued.rows[0]!.id;

  const result = await runWorkspaceCommand({
    workspaceRoot: root,
    workingDirectory: workspace.workspace_path,
    command,
    timeoutMs: params.timeoutMs,
  });

  const updated = await query<WorkspaceRunRecord>(
    `UPDATE workspace_command_runs
     SET executable = $2, args = $3::jsonb, status = $4, exit_code = $5,
         stdout_excerpt = $6, stderr_excerpt = $7, duration_ms = $8, completed_at = NOW()
     WHERE id = $1
     RETURNING id, workspace_id, command_kind, command_display, executable, args, status,
               exit_code, stdout_excerpt, stderr_excerpt, duration_ms, created_at`,
    [
      runId,
      result.executable,
      JSON.stringify(result.args),
      result.status,
      result.exitCode,
      result.stdout,
      result.stderr,
      result.durationMs,
    ],
  );

  await query('UPDATE execution_workspaces SET last_used_at = NOW() WHERE id = $1', [workspace.id]);
  return { run: updated.rows[0]! };
}

export async function listWorkspaceRuns(ownerUserId: string, limit = 20) {
  const res = await query<{
    id: string;
    workspace_id: string;
    command_kind: string;
    command_display: string;
    status: string;
    exit_code: number | null;
    duration_ms: number | null;
    created_at: string;
    project_name: string;
    branch_name: string;
  }>(
    `SELECT r.id, r.workspace_id, r.command_kind, r.command_display, r.status,
            r.exit_code, r.duration_ms, r.created_at, p.name AS project_name,
            w.branch_name
     FROM workspace_command_runs r
     JOIN execution_workspaces w ON w.id = r.workspace_id
     JOIN projects p ON p.id = w.project_id
     WHERE p.owner_user_id = $1
     ORDER BY r.created_at DESC LIMIT $2`,
    [ownerUserId, limit],
  );
  return res.rows;
}

export async function listWorkspaces(ownerUserId: string, limit = 20) {
  const res = await query<WorkspaceRecord & { project_name: string; repository_name: string | null }>(
    `SELECT w.id, w.project_id, w.task_id, w.branch_name, w.base_branch, w.workspace_path,
            w.workspace_type, w.status, w.commit_sha, w.metadata, w.created_at, w.last_used_at,
            p.name AS project_name,
            (r.repo_owner || '/' || r.repo_name) AS repository_name
     FROM execution_workspaces w
     JOIN projects p ON p.id = w.project_id
     LEFT JOIN LATERAL (
       SELECT repo_owner, repo_name
       FROM repositories
       WHERE project_id = p.id
       ORDER BY created_at ASC
       LIMIT 1
     ) r ON TRUE
     WHERE p.owner_user_id = $1
     ORDER BY w.created_at DESC LIMIT $2`,
    [ownerUserId, limit],
  );
  return res.rows;
}

export interface CodeChangeDraft {
  projectId: string;
  repositoryId: string;
  workspaceId?: string;
  title: string;
  summary: string;
  branchName: string;
  baseBranch?: string;
  files: Array<{ path: string; content: string }>;
}

export async function createCodeChangeDraft(params: CodeChangeDraft & { ownerUserId: string }) {
  const repository = await loadRepositoryForOwner(params.repositoryId, params.ownerUserId);
  if (repository.project_id !== params.projectId) {
    throw new WorkDepartmentError('Repository does not belong to the selected project.');
  }
  const branch = validateBranchName(params.branchName);
  if (branch === repository.default_branch) {
    throw new WorkDepartmentError('Code changes must use a branch other than the default branch.');
  }

  const files = (params.files ?? []).slice(0, 25).map((file) => ({
    path: validateRepositoryPath(file.path),
    content: file.content.slice(0, 200_000),
  }));
  if (files.length === 0) {
    throw new WorkDepartmentError('At least one changed file is required.');
  }
  if (files.reduce((sum, file) => sum + Buffer.byteLength(file.content, 'utf8'), 0) > 600_000) {
    throw new WorkDepartmentError('Change set exceeds the 600KB local payload limit.');
  }

  if (params.workspaceId) {
    const ws = await query<{ id: string }>(
      `SELECT w.id FROM execution_workspaces w
       JOIN projects p ON p.id = w.project_id
       WHERE w.id = $1 AND p.owner_user_id = $2`,
      [params.workspaceId, params.ownerUserId],
    );
    if (!ws.rows[0]) throw new WorkDepartmentError('Workspace not found.', 404);
  }

  const res = await query<{
    id: string;
    title: string;
    status: string;
    branch_name: string;
    created_at: string;
  }>(
    `INSERT INTO code_change_sets (
       owner_user_id, project_id, repository_id, workspace_id, title, summary,
       branch_name, base_branch, status, files_changed, files_payload
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'ready_for_review', $9::jsonb, $10::jsonb)
     RETURNING id, title, status, branch_name, created_at`,
    [
      params.ownerUserId,
      params.projectId,
      params.repositoryId,
      params.workspaceId ?? null,
      params.title.slice(0, 240),
      params.summary.slice(0, 4_000),
      branch,
      params.baseBranch ?? repository.default_branch,
      JSON.stringify(files.map((file) => file.path)),
      JSON.stringify(files),
    ],
  );
  return res.rows[0]!;
}

export async function listCodeChanges(ownerUserId: string, limit = 20) {
  const res = await query<{
    id: string;
    title: string;
    summary: string;
    status: string;
    branch_name: string;
    base_branch: string;
    commit_sha: string | null;
    pull_request_number: number | null;
    pull_request_url: string | null;
    files_changed: string[];
    created_at: string;
    project_name: string;
    repository_name: string;
  }>(
    `SELECT c.id, c.title, c.summary, c.status, c.branch_name, c.base_branch, c.commit_sha,
            c.pull_request_number, c.pull_request_url, c.files_changed, c.created_at,
            p.name AS project_name, (r.repo_owner || '/' || r.repo_name) AS repository_name
     FROM code_change_sets c
     JOIN projects p ON p.id = c.project_id
     JOIN repositories r ON r.id = c.repository_id
     WHERE c.owner_user_id = $1
     ORDER BY c.created_at DESC LIMIT $2`,
    [ownerUserId, limit],
  );
  return res.rows;
}

export async function openPullRequestForChangeSet(params: {
  ownerUserId: string;
  changeSetId: string;
}): Promise<{ number: number; url: string; commitSha: string | null }> {
  const res = await query<{
    id: string;
    project_id: string;
    repository_id: string;
    title: string;
    summary: string;
    status: string;
    branch_name: string;
    base_branch: string;
    files_payload: Array<{ path: string; content: string }>;
    commit_sha: string | null;
    pull_request_url: string | null;
  }>(
    `SELECT id, project_id, repository_id, title, summary, status, branch_name,
            base_branch, files_payload, commit_sha, pull_request_url
     FROM code_change_sets
     WHERE id = $1 AND owner_user_id = $2`,
    [params.changeSetId, params.ownerUserId],
  );

  const change = res.rows[0];
  if (!change) throw new WorkDepartmentError('Code change set not found.', 404);
  if (change.status === 'merged' || change.status === 'abandoned') {
    throw new WorkDepartmentError('This code change set can no longer be submitted.', 409);
  }
  if (change.pull_request_url) {
    throw new WorkDepartmentError('A pull request has already been opened for this change set.', 409);
  }

  const repository = await loadRepositoryForOwner(change.repository_id, params.ownerUserId);
  const token = await readRepositoryToken(repository, params.ownerUserId);
  if (!token) {
    throw new WorkDepartmentError(
      'A GitHub connection is required to commit files and open a pull request.',
      409,
    );
  }

  const files: GitHubCommitFile[] = (change.files_payload ?? []).map((file) => ({
    path: validateRepositoryPath(file.path),
    content: file.content,
  }));
  if (files.length === 0) {
    throw new WorkDepartmentError('The change set has no file payload.', 409);
  }

  const commit = change.commit_sha
    ? { commitSha: change.commit_sha, branch: change.branch_name, files: files.map((file) => file.path) }
    : await commitFilesToGitHub({
        token,
        owner: repository.repo_owner,
        name: repository.repo_name,
        branch: change.branch_name,
        baseBranch: change.base_branch,
        message: `[AI Command Centre] ${change.title}`.slice(0, 200),
        files,
      }).catch((error: unknown) => {
        const message = error instanceof Error ? error.message : 'Git commit failed.';
        throw new WorkDepartmentError(`GitHub commit failed: ${message}`, 502);
      });

  await query(
    `UPDATE code_change_sets
     SET status = 'committed', commit_sha = $2, updated_at = NOW()
     WHERE id = $1`,
    [change.id, commit.commitSha],
  );

  const pullRequest = await openGitHubPullRequest({
    token,
    owner: repository.repo_owner,
    name: repository.repo_name,
    title: change.title,
    body: [
      change.summary,
      '',
      '---',
      'Prepared by the Jeremiah Nwabueze Nwite AI Command Centre Work Agent.',
      'Owner review is required before merge and production deployment.',
    ].join('\n'),
    headBranch: change.branch_name,
    baseBranch: change.base_branch,
    draft: true,
  }).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Pull request creation failed.';
    throw new WorkDepartmentError(`GitHub pull request failed: ${message}`, 502);
  });

  await query(
    `UPDATE code_change_sets
     SET status = 'pull_request_opened', commit_sha = $2,
         pull_request_number = $3, pull_request_url = $4, updated_at = NOW()
     WHERE id = $1`,
    [change.id, commit.commitSha, pullRequest.number, pullRequest.url],
  );

  await recordRepositoryEvent({
    repositoryId: repository.id,
    ownerUserId: params.ownerUserId,
    eventType: 'pull_request.opened',
    summary: `Draft pull request #${pullRequest.number} opened for ${repository.repo_owner}/${repository.repo_name}.`,
    metadata: { changeSetId: change.id, pullRequestUrl: pullRequest.url, commitSha: commit.commitSha },
  });

  return { number: pullRequest.number, url: pullRequest.url, commitSha: commit.commitSha };
}

export async function recordRepositoryEvent(params: {
  repositoryId: string;
  ownerUserId: string;
  eventType: string;
  summary: string;
  severity?: 'info' | 'warning' | 'error';
  metadata?: Record<string, unknown>;
}): Promise<void> {
  await query(
    `INSERT INTO repository_events (repository_id, owner_user_id, event_type, severity, summary, metadata)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [
      params.repositoryId,
      params.ownerUserId,
      params.eventType,
      params.severity ?? 'info',
      params.summary,
      JSON.stringify(params.metadata ?? {}),
    ],
  );
}

export async function getWorkDepartmentSnapshot(ownerUserId: string) {
  const [connections, projectsRes, repositoriesRes, workspaces, runs, changes, tasksRes, eventsRes] =
    await Promise.all([
      listRepositoryConnections(ownerUserId),
      query<{
        id: string;
        name: string;
        slug: string;
        description: string | null;
        status: string;
        framework: string | null;
        language: string | null;
        build_command: string | null;
        test_command: string | null;
        lint_command: string | null;
        database_engine: string | null;
        deployment_method: string | null;
        intelligence_profile: ProjectIntelligenceProfile | null;
        last_inspected_at: string | null;
        repo_owner: string | null;
        repo_name: string | null;
        repository_id: string | null;
      }>(
        `SELECT p.id, p.name, p.slug, p.description, p.status,
                pp.framework, pp.language, pp.build_command, pp.test_command, pp.lint_command,
                pp.database_engine, pp.deployment_method, pp.intelligence_profile,
                pp.last_inspected_at, r.repo_owner, r.repo_name, r.id AS repository_id
         FROM projects p
         LEFT JOIN project_profiles pp ON pp.project_id = p.id
         LEFT JOIN LATERAL (
           SELECT id, repo_owner, repo_name
           FROM repositories
           WHERE project_id = p.id
           ORDER BY created_at ASC
           LIMIT 1
         ) r ON TRUE
         WHERE p.owner_user_id = $1
         ORDER BY p.updated_at DESC`,
        [ownerUserId],
      ),
      query<{
        id: string;
        project_id: string;
        repo_owner: string;
        repo_name: string;
        repo_url: string;
        default_branch: string;
        is_private: boolean;
        last_synced_at: string | null;
        connection_id: string | null;
      }>(
        `SELECT r.id, r.project_id, r.repo_owner, r.repo_name, r.repo_url,
                r.default_branch, r.is_private, r.last_synced_at, r.connection_id
         FROM repositories r
         WHERE r.owner_user_id = $1 ORDER BY r.created_at DESC`,
        [ownerUserId],
      ),
      listWorkspaces(ownerUserId, 15),
      listWorkspaceRuns(ownerUserId, 15),
      listCodeChanges(ownerUserId, 15),
      query<{
        id: string;
        title: string;
        status: string;
        current_step: string | null;
        created_at: string;
      }>(
        `SELECT t.id, t.title, t.status, t.current_step, t.created_at
         FROM tasks t
         LEFT JOIN agent_profiles a ON a.id = t.agent_profile_id
         WHERE t.owner_user_id = $1
           AND (a.code = 'work-agent' OR t.category = 'software_engineering')
         ORDER BY t.created_at DESC LIMIT 12`,
        [ownerUserId],
      ),
      query<{
        id: string;
        event_type: string;
        severity: string;
        summary: string;
        metadata: Record<string, unknown>;
        created_at: string;
        repo_owner: string;
        repo_name: string;
      }>(
        `SELECT e.id, e.event_type, e.severity, e.summary, e.metadata, e.created_at,
                r.repo_owner, r.repo_name
         FROM repository_events e
         JOIN repositories r ON r.id = e.repository_id
         WHERE e.owner_user_id = $1
         ORDER BY e.created_at DESC LIMIT 12`,
        [ownerUserId],
      ),
    ]);

  return {
    connections,
    projects: projectsRes.rows,
    repositories: repositoriesRes.rows,
    workspaces,
    runs,
    changes,
    tasks: tasksRes.rows,
    events: eventsRes.rows,
  };
}

export async function updateProjectProfileCommands(params: {
  ownerUserId: string;
  projectId: string;
  buildCommand?: string | null;
  testCommand?: string | null;
  lintCommand?: string | null;
  instructions?: string | null;
}): Promise<boolean> {
  await assertProjectOwned(params.projectId, params.ownerUserId);

  const existingRes = await query<{
    build_command: string | null;
    test_command: string | null;
    lint_command: string | null;
    instructions: string | null;
    intelligence_profile: Record<string, unknown> | null;
  }>(
    `SELECT build_command, test_command, lint_command, instructions, intelligence_profile
     FROM project_profiles WHERE project_id = $1`,
    [params.projectId],
  );
  const existing = existingRes.rows[0];

  const normalize = (value: string | null | undefined, fallback: string | null): string | null =>
    value === undefined ? fallback : value && value.trim() ? value.trim() : null;

  const buildCommand = normalize(params.buildCommand, existing?.build_command ?? null);
  const testCommand = normalize(params.testCommand, existing?.test_command ?? null);
  const lintCommand = normalize(params.lintCommand, existing?.lint_command ?? null);
  const instructions = normalize(params.instructions, existing?.instructions ?? null);

  const currentProfile = existing?.intelligence_profile ?? {};
  const currentCommands =
    currentProfile.commands && typeof currentProfile.commands === 'object'
      ? { ...(currentProfile.commands as Record<string, string>) }
      : {};
  const nextCommands = { ...currentCommands };
  for (const [key, value] of [
    ['build', buildCommand],
    ['test', testCommand],
    ['lint', lintCommand],
  ] as const) {
    if (value) nextCommands[key] = value;
    else delete nextCommands[key];
  }
  const nextProfile = { ...currentProfile, commands: nextCommands };

  await query(
    `INSERT INTO project_profiles (
       project_id, build_command, test_command, lint_command, instructions,
       intelligence_profile, updated_at
     ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, NOW())
     ON CONFLICT (project_id) DO UPDATE SET
       build_command = EXCLUDED.build_command,
       test_command = EXCLUDED.test_command,
       lint_command = EXCLUDED.lint_command,
       instructions = EXCLUDED.instructions,
       intelligence_profile = EXCLUDED.intelligence_profile,
       updated_at = NOW()`,
    [
      params.projectId,
      buildCommand,
      testCommand,
      lintCommand,
      instructions,
      JSON.stringify(nextProfile),
    ],
  );
  return true;
}

export async function createProject(params: {
  ownerUserId: string;
  name: string;
  description?: string | null;
  slug?: string;
}): Promise<{ id: string; name: string; slug: string; status: string }> {
  const name = params.name.trim();
  const slug = slugify(params.slug?.trim() || name);
  const existing = await query<{ id: string; name: string; slug: string; status: string }>(
    'SELECT id, name, slug, status FROM projects WHERE owner_user_id = $1 AND slug = $2',
    [params.ownerUserId, slug],
  );
  if (existing.rows[0]) return existing.rows[0];

  const res = await query<{ id: string; name: string; slug: string; status: string }>(
    `INSERT INTO projects (owner_user_id, name, slug, description, status)
     VALUES ($1, $2, $3, $4, 'active')
     RETURNING id, name, slug, status`,
    [params.ownerUserId, name, slug, params.description ?? null],
  );
  return res.rows[0]!;
}

export async function deleteWorkspaceRecord(workspaceId: string, ownerUserId: string): Promise<boolean> {
  const res = await query(
    `DELETE FROM execution_workspaces w
     USING projects p
     WHERE w.id = $1 AND w.project_id = p.id AND p.owner_user_id = $2`,
    [workspaceId, ownerUserId],
  );
  return (res.rowCount ?? 0) > 0;
}
