'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowUpRight,
  Boxes,
  CircleAlert,
  GitBranch,
  Github,
  Play,
  RefreshCw,
  Send,
  ShieldCheck,
  Terminal,
  TestTube2,
} from 'lucide-react';

interface ProfileCommands {
  install?: string;
  build?: string;
  test?: string;
  lint?: string;
  typecheck?: string;
  start?: string;
}

interface IntelligenceProfile {
  summary?: string;
  commands?: ProfileCommands;
  riskNotes?: string[];
  detectedStack?: {
    frameworks?: string[];
    languages?: string[];
    databases?: string[];
    deploymentTargets?: string[];
  };
}

interface Connection {
  id: string;
  account_login: string | null;
  status: string;
  last_verified_at: string | null;
  has_secret: boolean;
}

interface Project {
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
  intelligence_profile: IntelligenceProfile | null;
  last_inspected_at: string | null;
  repo_owner: string | null;
  repo_name: string | null;
  repository_id: string | null;
}

interface Repository {
  id: string;
  project_id: string;
  repo_owner: string;
  repo_name: string;
  repo_url: string;
  default_branch: string;
  is_private: boolean;
  last_synced_at: string | null;
  connection_id: string | null;
}

interface Workspace {
  id: string;
  project_id: string;
  branch_name: string;
  base_branch: string;
  workspace_path: string;
  workspace_type: string;
  status: string;
  last_used_at: string | null;
  created_at: string;
  project_name: string;
  repository_name: string | null;
}

interface Run {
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
}

interface Change {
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
}

interface WorkTask {
  id: string;
  title: string;
  status: string;
  current_step: string | null;
  created_at: string;
}

interface RepoEvent {
  id: string;
  event_type: string;
  severity: string;
  summary: string;
  created_at: string;
  repo_owner: string;
  repo_name: string;
}

interface DiscoveredRepository {
  id: string;
  fullName: string;
  url: string;
  defaultBranch: string;
  isPrivate: boolean;
  language: string | null;
  description: string | null;
  alreadyLinked: boolean;
}

export interface WorkSnapshot {
  connections: Connection[];
  projects: Project[];
  repositories: Repository[];
  workspaces: Workspace[];
  runs: Run[];
  changes: Change[];
  tasks: WorkTask[];
  events: RepoEvent[];
}

export function WorkAgentClient({ initialSnapshot }: { initialSnapshot: WorkSnapshot }) {
  const router = useRouter();
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [token, setToken] = useState('');
  const [connectionId, setConnectionId] = useState(snapshot.connections[0]?.id ?? '');
  const [discovered, setDiscovered] = useState<DiscoveredRepository[]>([]);
  const [repoFilter, setRepoFilter] = useState('');

  const [commandText, setCommandText] = useState('');
  const [workspaceProjectId, setWorkspaceProjectId] = useState(snapshot.projects[0]?.id ?? '');
  const [branchName, setBranchName] = useState('ai/work-review');
  const [initialize, setInitialize] = useState<'empty' | 'clone'>('empty');

  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [runOutput, setRunOutput] = useState<{
    stdout: string | null;
    stderr: string | null;
    display: string;
    status: string;
  } | null>(null);

  const [changeProjectId, setChangeProjectId] = useState(snapshot.projects[0]?.id ?? '');
  const [changeBranch, setChangeBranch] = useState('ai/work-change');
  const [changeTitle, setChangeTitle] = useState('');
  const [changePath, setChangePath] = useState('docs/ai-change.md');
  const [changeContent, setChangeContent] = useState('');

  const projectsById = useMemo(
    () => new Map(snapshot.projects.map((project) => [project.id, project])),
    [snapshot.projects],
  );

  async function refresh() {
    const res = await fetch('/api/work/snapshot', { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as { snapshot: WorkSnapshot };
      setSnapshot(data.snapshot);
      if (!connectionId && data.snapshot.connections[0]) {
        setConnectionId(data.snapshot.connections[0].id);
      }
      if (!workspaceProjectId && data.snapshot.projects[0]) {
        setWorkspaceProjectId(data.snapshot.projects[0].id);
      }
      if (!changeProjectId && data.snapshot.projects[0]) {
        setChangeProjectId(data.snapshot.projects[0].id);
      }
    }
    router.refresh();
  }

  async function postJson(url: string, payload: unknown, key: string) {
    setBusy(key);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { error?: string; skippedReason?: string };
      if (!res.ok) {
        setError(data.error ?? 'Request failed.');
        return null;
      }
      setMessage(
        data.skippedReason ??
          'Completed and recorded in PostgreSQL. The work agent state below is refreshed.',
      );
      await refresh();
      return data;
    } catch {
      setError('Network request failed.');
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function connectGitHub(e: React.FormEvent) {
    e.preventDefault();
    if (!token.trim()) {
      setError('Paste a GitHub personal access token with repository scope.');
      return;
    }
    const data = await postJson('/api/repository-connections', { token: token.trim() }, 'connect');
    if (data) {
      setToken('');
      setMessage('GitHub token encrypted in SecretsVault and verified.');
    }
  }

  async function discover() {
    if (!connectionId) {
      setError('Connect GitHub first.');
      return;
    }
    setBusy('discover');
    setError(null);
    try {
      const res = await fetch('/api/repositories/discover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ connectionId }),
      });
      const data = (await res.json()) as { repositories?: DiscoveredRepository[]; error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Discovery failed.');
        return;
      }
      setDiscovered(data.repositories ?? []);
      setMessage(`Discovered ${data.repositories?.length ?? 0} repositories from GitHub.`);
    } finally {
      setBusy(null);
    }
  }

  async function linkRepository(repo: DiscoveredRepository) {
    const data = await postJson(
      '/api/repositories',
      { connectionId, repository: repo.fullName },
      `link-${repo.id}`,
    );
    if (data) {
      setDiscovered((prev) => prev.map((item) => (item.id === repo.id ? { ...item, alreadyLinked: true } : item)));
      setMessage(`${repo.fullName} linked and its Project Intelligence Profile is ready to inspect.`);
    }
  }

  async function inspectRepository(repositoryId: string) {
    await postJson(`/api/repositories/${repositoryId}/inspect`, {}, `inspect-${repositoryId}`);
  }

  async function createWorkspace(e: React.FormEvent) {
    e.preventDefault();
    const project = projectsById.get(workspaceProjectId);
    const repository = snapshot.repositories.find((repo) => repo.project_id === workspaceProjectId);
    if (!project) {
      setError('Select a project first.');
      return;
    }
    await postJson(
      '/api/work/workspaces',
      {
        projectId: workspaceProjectId,
        repositoryId: repository?.id,
        branchName,
        initialize,
      },
      'workspace',
    );
  }

  async function runCommand(workspace: Workspace, commandKind: 'build' | 'test' | 'lint' | 'typecheck') {
    const data = (await postJson(
      `/api/work/workspaces/${workspace.id}/runs`,
      { commandKind },
      `run-${workspace.id}-${commandKind}`,
    )) as { run?: { status: string; exit_code: number | null } } | null;
    if (data?.run) {
      setMessage(
        `${commandKind} ${data.run.status.replace(/_/g, ' ')}${
          data.run.exit_code === null ? '' : ` (exit ${data.run.exit_code})`
        }.`,
      );
      await loadRunDetail(workspace.id);
    }
  }

  async function loadRunDetail(workspaceId: string) {
    const res = await fetch(`/api/work/workspaces/${workspaceId}/runs`, { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as {
        runs: Array<{
          id: string;
          command_display: string;
          status: string;
          stdout_excerpt: string | null;
          stderr_excerpt: string | null;
        }>;
      };
      const latest = data.runs[0];
      if (latest) {
        setSelectedRunId(latest.id);
        setRunOutput({
          stdout: latest.stdout_excerpt,
          stderr: latest.stderr_excerpt,
          display: latest.command_display,
          status: latest.status,
        });
      }
    }
  }

  async function submitWorkCommand(e: React.FormEvent) {
    e.preventDefault();
    if (!commandText.trim()) return;
    const data = await postJson(
      '/api/commands',
      { commandText: commandText.trim(), targetAgentCode: 'work-agent' },
      'command',
    );
    if (data) {
      setCommandText('');
      setMessage('Engineering task queued for the durable worker.');
    }
  }

  async function createCodeChange(e: React.FormEvent) {
    e.preventDefault();
    const repository = snapshot.repositories.find((repo) => repo.project_id === changeProjectId);
    if (!repository) {
      setError('Link a repository to the selected project first.');
      return;
    }
    if (!changeTitle.trim() || !changePath.trim() || !changeContent.trim()) {
      setError('Title, file path, and file content are required.');
      return;
    }
    const data = await postJson(
      '/api/work/code-changes',
      {
        projectId: changeProjectId,
        repositoryId: repository.id,
        title: changeTitle.trim(),
        summary: `Manual change prepared from the Work Agent dashboard for ${repository.repo_owner}/${repository.repo_name}.`,
        branchName: changeBranch,
        files: [{ path: changePath.trim(), content: changeContent }],
      },
      'change',
    );
    if (data) {
      setChangeTitle('');
      setChangeContent('');
      setMessage('Code change draft stored. Open a draft PR when you are ready for review.');
    }
  }

  async function openPullRequest(changeId: string) {
    const data = (await postJson(
      `/api/work/code-changes/${changeId}/pull-request`,
      {},
      `pr-${changeId}`,
    )) as { pullRequest?: { url: string; number: number } } | null;
    if (data?.pullRequest) {
      setMessage(`Draft pull request #${data.pullRequest.number} opened on GitHub.`);
    }
  }

  const filteredDiscovered = discovered.filter((repo) =>
    `${repo.fullName} ${repo.language ?? ''}`.toLowerCase().includes(repoFilter.toLowerCase()),
  );

  const kpis = [
    { label: 'GitHub Connections', value: snapshot.connections.filter((c) => c.status === 'connected').length },
    { label: 'Repositories', value: snapshot.repositories.length },
    { label: 'Inspected Profiles', value: snapshot.projects.filter((p) => p.last_inspected_at).length },
    { label: 'Workspace Runs', value: snapshot.runs.length },
    { label: 'Draft PRs', value: snapshot.changes.filter((c) => c.status === 'pull_request_opened').length },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="cc-grid-kpi">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="cc-card" style={{ padding: 14 }}>
            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>{kpi.label}</div>
            <div className="mono" style={{ fontSize: 24, fontWeight: 700, marginTop: 4 }}>
              {kpi.value}
            </div>
          </div>
        ))}
      </div>

      {error && (
        <div className="cc-card" style={{ borderColor: 'var(--danger)', color: 'var(--danger)', fontSize: 13 }}>
          {error}
        </div>
      )}
      {message && (
        <div className="cc-card" style={{ borderColor: 'var(--ok)', color: 'var(--ok)', fontSize: 13 }}>
          {message}
        </div>
      )}

      <section className="cc-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <Terminal size={17} color="var(--accent)" />
          <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Dispatch Engineering Work</h2>
        </div>
        <p style={{ margin: '0 0 10px', fontSize: 12.5, color: 'var(--text-secondary)' }}>
          The plan is versioned in PostgreSQL and executed by the durable worker. Production deploys and destructive
          migrations pause at the approval gate.
        </p>
        <form onSubmit={submitWorkCommand} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <textarea
            className="cc-input"
            rows={2}
            value={commandText}
            onChange={(e) => setCommandText(e.target.value)}
            placeholder="e.g. Inspect the Elpis Property Laravel repo, run tests, and draft a fix for the failing payment webhook."
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              Target: work-agent · approval gates enforced
            </span>
            <button type="submit" className="cc-btn cc-btn-primary" disabled={busy === 'command'}>
              <Send size={14} />
              {busy === 'command' ? 'Queuing…' : 'Queue Task'}
            </button>
          </div>
        </form>
      </section>

      <div className="cc-grid-2">
        <section className="cc-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <Github size={17} color="var(--accent-violet)" />
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>GitHub Connection</h2>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
            {snapshot.connections.length === 0 ? (
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)' }}>
                No GitHub credential connected yet. Tokens are encrypted with AES-256-GCM before storage.
              </p>
            ) : (
              snapshot.connections.map((connection) => (
                <label
                  key={connection.id}
                  className="cc-card-elevated"
                  style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}
                >
                  <input
                    type="radio"
                    name="github-connection"
                    checked={connectionId === connection.id}
                    onChange={() => setConnectionId(connection.id)}
                  />
                  <span style={{ flex: 1 }}>
                    @{connection.account_login ?? 'github'} · {connection.has_secret ? 'Encrypted token stored' : 'No token'}
                  </span>
                  <span className={`cc-pill ${connection.status === 'connected' ? 'cc-pill-ok' : 'cc-pill-danger'}`}>
                    {connection.status}
                  </span>
                </label>
              ))
            )}
          </div>

          <form onSubmit={connectGitHub} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <input
              type="password"
              className="cc-input"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="GitHub personal access token (repo scope)"
            />
            <button type="submit" className="cc-btn cc-btn-primary" disabled={busy === 'connect'}>
              <ShieldCheck size={14} />
              {busy === 'connect' ? 'Verifying…' : 'Connect GitHub'}
            </button>
          </form>

          <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
            <button type="button" className="cc-btn" onClick={discover} disabled={!connectionId || busy === 'discover'}>
              <RefreshCw size={14} />
              {busy === 'discover' ? 'Discovering…' : 'Discover Repositories'}
            </button>
            <span className="cc-pill mono">{snapshot.repositories.length} linked</span>
          </div>
        </section>

        <section className="cc-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <Boxes size={17} color="var(--ok)" />
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Create Isolated Workspace</h2>
          </div>
          <p style={{ margin: '0 0 10px', fontSize: 12.5, color: 'var(--text-secondary)' }}>
            Workspaces live outside the app directory. Clone requires a linked repository and GitHub connection.
          </p>
          <form onSubmit={createWorkspace} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <select
              className="cc-select"
              value={workspaceProjectId}
              onChange={(e) => setWorkspaceProjectId(e.target.value)}
            >
              {snapshot.projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
            <div className="cc-grid-2">
              <input
                className="cc-input mono"
                value={branchName}
                onChange={(e) => setBranchName(e.target.value)}
                placeholder="ai/work-review"
              />
              <select
                className="cc-select"
                value={initialize}
                onChange={(e) => setInitialize(e.target.value as 'empty' | 'clone')}
              >
                <option value="empty">Empty isolated directory</option>
                <option value="clone">Clone default branch</option>
              </select>
            </div>
            <button type="submit" className="cc-btn cc-btn-primary" disabled={busy === 'workspace' || snapshot.projects.length === 0}>
              <GitBranch size={14} />
              {busy === 'workspace' ? 'Provisioning…' : 'Provision Workspace'}
            </button>
          </form>
        </section>
      </div>

      {discovered.length > 0 && (
        <section className="cc-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Discoverable GitHub Repositories</h2>
            <input
              className="cc-input"
              style={{ maxWidth: 280 }}
              value={repoFilter}
              onChange={(e) => setRepoFilter(e.target.value)}
              placeholder="Filter repositories…"
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 340, overflowY: 'auto' }}>
            {filteredDiscovered.map((repo) => (
              <div
                key={repo.id}
                className="cc-card-elevated"
                style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center' }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{repo.fullName}</div>
                  <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    {repo.language ?? 'unknown'} · {repo.isPrivate ? 'private' : 'public'} · {repo.defaultBranch}
                  </div>
                </div>
                <button
                  type="button"
                  className="cc-btn"
                  disabled={repo.alreadyLinked || busy === `link-${repo.id}`}
                  onClick={() => linkRepository(repo)}
                >
                  {repo.alreadyLinked ? 'Linked' : busy === `link-${repo.id}` ? 'Linking…' : 'Link'}
                </button>
              </div>
            ))}
            {filteredDiscovered.length === 0 && (
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)' }}>No repositories match the filter.</p>
            )}
          </div>
        </section>
      )}

      <section className="cc-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
          <Boxes size={17} color="var(--accent)" />
          <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Project Intelligence Profiles</h2>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {snapshot.projects.length === 0 ? (
            <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)' }}>
              Link a repository or create a project from the Projects page to begin.
            </p>
          ) : (
            snapshot.projects.map((project) => {
              const profile = project.intelligence_profile;
              return (
                <div key={project.id} className="cc-card-elevated">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 700 }}>{project.name}</div>
                      <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {project.repo_owner ? `${project.repo_owner}/${project.repo_name}` : 'No repository linked'} ·{' '}
                        {project.framework ?? 'unclassified'}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      {project.repository_id && (
                        <button
                          type="button"
                          className="cc-btn"
                          style={{ minHeight: 32, fontSize: 12 }}
                          disabled={busy === `inspect-${project.repository_id}`}
                          onClick={() => inspectRepository(project.repository_id as string)}
                        >
                          <RefreshCw size={13} />
                          {busy === `inspect-${project.repository_id}` ? 'Inspecting…' : 'Inspect'}
                        </button>
                      )}
                      {project.repository_id && (
                        <a
                          className="cc-btn"
                          style={{ minHeight: 32, fontSize: 12 }}
                          href={`https://github.com/${project.repo_owner}/${project.repo_name}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <ArrowUpRight size={13} />
                          GitHub
                        </a>
                      )}
                    </div>
                  </div>

                  <div style={{ marginTop: 8, fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    {profile?.summary ?? (project.last_inspected_at ? 'Profile stored.' : 'Inspect to build the profile.')}
                  </div>

                  {profile?.commands && (
                    <div className="mono" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                      {profile.commands.test && <span className="cc-pill cc-pill-ok">test · {profile.commands.test}</span>}
                      {profile.commands.build && <span className="cc-pill">build · {profile.commands.build}</span>}
                      {profile.commands.lint && <span className="cc-pill">lint · {profile.commands.lint}</span>}
                    </div>
                  )}

                  {(profile?.riskNotes?.length ?? 0) > 0 && (
                    <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {profile?.riskNotes?.slice(0, 3).map((note) => (
                        <div key={note} style={{ display: 'flex', gap: 6, fontSize: 11.5, color: 'var(--warn)' }}>
                          <CircleAlert size={13} style={{ flexShrink: 0, marginTop: 2 }} />
                          <span>{note}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>

      <div className="cc-grid-2">
        <section className="cc-card">
          <h2 style={{ margin: '0 0 10px', fontSize: 15, fontWeight: 700 }}>Workspaces &amp; Verification Runs</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {snapshot.workspaces.length === 0 ? (
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)' }}>
                No workspace provisioned yet.
              </p>
            ) : (
              snapshot.workspaces.map((workspace) => {
                const project = projectsById.get(workspace.project_id);
                const commands = project?.intelligence_profile?.commands;
                return (
                  <div key={workspace.id} className="cc-card-elevated">
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 600 }}>{workspace.project_name}</div>
                        <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          {workspace.branch_name} · {workspace.workspace_type}
                        </div>
                      </div>
                      <span className={`cc-pill ${workspace.status === 'ready' ? 'cc-pill-ok' : 'cc-pill-warn'}`}>
                        {workspace.status}
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                      {commands?.test && (
                        <button
                          type="button"
                          className="cc-btn"
                          style={{ minHeight: 30, fontSize: 11.5 }}
                          disabled={busy === `run-${workspace.id}-test`}
                          onClick={() => runCommand(workspace, 'test')}
                        >
                          <TestTube2 size={12} />
                          {busy === `run-${workspace.id}-test` ? 'Testing…' : 'Run Test'}
                        </button>
                      )}
                      {commands?.lint && (
                        <button
                          type="button"
                          className="cc-btn"
                          style={{ minHeight: 30, fontSize: 11.5 }}
                          disabled={busy === `run-${workspace.id}-lint`}
                          onClick={() => runCommand(workspace, 'lint')}
                        >
                          <Play size={12} />
                          {busy === `run-${workspace.id}-lint` ? 'Linting…' : 'Run Lint'}
                        </button>
                      )}
                      {commands?.build && (
                        <button
                          type="button"
                          className="cc-btn"
                          style={{ minHeight: 30, fontSize: 11.5 }}
                          disabled={busy === `run-${workspace.id}-build`}
                          onClick={() => runCommand(workspace, 'build')}
                        >
                          <Play size={12} />
                          {busy === `run-${workspace.id}-build` ? 'Building…' : 'Run Build'}
                        </button>
                      )}
                      <button
                        type="button"
                        className="cc-btn"
                        style={{ minHeight: 30, fontSize: 11.5 }}
                        onClick={() => loadRunDetail(workspace.id)}
                      >
                        View Latest Output
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {runOutput && (
            <div style={{ marginTop: 10 }}>
              <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                {runOutput.display} · {runOutput.status}
              </div>
              <pre
                className="mono"
                style={{
                  margin: '6px 0 0',
                  padding: 10,
                  borderRadius: 12,
                  background: 'rgba(3,6,14,0.55)',
                  fontSize: 11,
                  maxHeight: 180,
                  overflow: 'auto',
                  whiteSpace: 'pre-wrap',
                  color: 'var(--text-secondary)',
                }}
              >
                {runOutput.stdout || runOutput.stderr || 'No output captured.'}
              </pre>
            </div>
          )}
        </section>

        <section className="cc-card">
          <h2 style={{ margin: '0 0 10px', fontSize: 15, fontWeight: 700 }}>Code Change Drafts</h2>
          <form onSubmit={createCodeChange} style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
            <div className="cc-grid-2">
              <select
                className="cc-select"
                value={changeProjectId}
                onChange={(e) => setChangeProjectId(e.target.value)}
              >
                {snapshot.projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
              <input
                className="cc-input mono"
                value={changeBranch}
                onChange={(e) => setChangeBranch(e.target.value)}
                placeholder="ai/work-change"
              />
            </div>
            <input
              className="cc-input"
              value={changeTitle}
              onChange={(e) => setChangeTitle(e.target.value)}
              placeholder="Change title, e.g. Add Paystack webhook verification test"
            />
            <input
              className="cc-input mono"
              value={changePath}
              onChange={(e) => setChangePath(e.target.value)}
              placeholder="docs/ai-change.md"
            />
            <textarea
              className="cc-input mono"
              rows={4}
              value={changeContent}
              onChange={(e) => setChangeContent(e.target.value)}
              placeholder="Full file content to commit on the review branch…"
            />
            <button
              type="submit"
              className="cc-btn cc-btn-primary"
              disabled={busy === 'change' || snapshot.projects.length === 0}
            >
              <GitBranch size={14} />
              {busy === 'change' ? 'Saving…' : 'Save Change Draft'}
            </button>
          </form>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {snapshot.changes.length === 0 ? (
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)' }}>
                No reviewable code changes recorded yet.
              </p>
            ) : (
              snapshot.changes.map((change) => (
                <div key={change.id} className="cc-card-elevated">
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 600 }}>{change.title}</div>
                      <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {change.repository_name} · {change.branch_name} → {change.base_branch}
                      </div>
                    </div>
                    <span className="cc-pill mono">{change.status.replace(/_/g, ' ')}</span>
                  </div>
                  <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                    {change.files_changed.length} file(s) · {change.project_name}
                  </div>
                  <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                    {change.pull_request_url ? (
                      <a
                        className="cc-btn"
                        style={{ minHeight: 30, fontSize: 11.5 }}
                        href={change.pull_request_url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <ArrowUpRight size={12} />
                        PR #{change.pull_request_number}
                      </a>
                    ) : (
                      <button
                        type="button"
                        className="cc-btn"
                        style={{ minHeight: 30, fontSize: 11.5 }}
                        disabled={busy === `pr-${change.id}`}
                        onClick={() => openPullRequest(change.id)}
                      >
                        <Github size={12} />
                        {busy === `pr-${change.id}` ? 'Opening…' : 'Open Draft PR'}
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      <div className="cc-grid-2">
        <section className="cc-card">
          <h2 style={{ margin: '0 0 10px', fontSize: 15, fontWeight: 700 }}>Engineering Queue</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {snapshot.tasks.length === 0 ? (
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)' }}>No work-agent tasks yet.</p>
            ) : (
              snapshot.tasks.map((task) => (
                <div key={task.id} className="cc-card-elevated" style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <div>
                    <div style={{ fontSize: 12.5, fontWeight: 600 }}>{task.title}</div>
                    <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      {task.current_step ?? 'Queued'}
                    </div>
                  </div>
                  <span className="cc-pill mono">{task.status}</span>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="cc-card">
          <h2 style={{ margin: '0 0 10px', fontSize: 15, fontWeight: 700 }}>Repository Audit Trail</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {snapshot.events.length === 0 ? (
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)' }}>No repository events recorded.</p>
            ) : (
              snapshot.events.map((event) => (
                <div key={event.id} style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                  <span className="mono" style={{ color: 'var(--text-muted)' }}>
                    {new Date(event.created_at).toLocaleString('en-NG', { timeZone: 'Africa/Lagos' })}
                  </span>{' '}
                  · {event.repo_owner}/{event.repo_name} · {event.summary}
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
