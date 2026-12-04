'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  FolderGit2,
  Github,
  GitBranch,
  Plus,
  RefreshCw,
  Save,
  ShieldAlert,
} from 'lucide-react';
import type { WorkSnapshot } from './WorkAgentClient';

interface IntelligenceProfile {
  summary?: string;
  commands?: {
    install?: string;
    build?: string;
    test?: string;
    lint?: string;
    typecheck?: string;
  };
  riskNotes?: string[];
  detectedStack?: {
    frameworks?: string[];
    languages?: string[];
    databases?: string[];
    deploymentTargets?: string[];
  };
  environmentVariables?: string[];
}

export function ProjectsClient({ initialSnapshot }: { initialSnapshot: WorkSnapshot }) {
  const router = useRouter();
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [projectName, setProjectName] = useState('');
  const [projectDescription, setProjectDescription] = useState('');

  const [connectionId, setConnectionId] = useState(snapshot.connections[0]?.id ?? '');
  const [repoReference, setRepoReference] = useState('');
  const [targetProjectId, setTargetProjectId] = useState('');

  const [workspaceProjectId, setWorkspaceProjectId] = useState('');
  const [branchName, setBranchName] = useState('ai/work-review');
  const [initialize, setInitialize] = useState<'empty' | 'clone'>('empty');

  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [commandDraft, setCommandDraft] = useState({ build: '', test: '', lint: '' });

  async function refresh() {
    const res = await fetch('/api/work/snapshot', { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as { snapshot: WorkSnapshot };
      setSnapshot(data.snapshot);
      if (!connectionId && data.snapshot.connections[0]) setConnectionId(data.snapshot.connections[0].id);
    }
    router.refresh();
  }

  async function request(url: string, method: 'POST' | 'PATCH', payload: unknown, key: string) {
    setBusy(key);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Request failed.');
        return false;
      }
      await refresh();
      return true;
    } catch {
      setError('Network request failed.');
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function addProject(e: React.FormEvent) {
    e.preventDefault();
    const ok = await request(
      '/api/projects',
      'POST',
      { name: projectName, description: projectDescription || undefined },
      'project',
    );
    if (ok) {
      setProjectName('');
      setProjectDescription('');
      setMessage('Project created.');
    }
  }

  async function linkRepository(e: React.FormEvent) {
    e.preventDefault();
    const ok = await request(
      '/api/repositories',
      'POST',
      {
        repository: repoReference,
        connectionId: connectionId || undefined,
        projectId: targetProjectId || undefined,
      },
      'link',
    );
    if (ok) {
      setRepoReference('');
      setMessage('Repository linked. Inspect it to build the intelligence profile.');
    }
  }

  async function inspect(repositoryId: string) {
    const ok = await request(`/api/repositories/${repositoryId}/inspect`, 'POST', {}, `inspect-${repositoryId}`);
    if (ok) setMessage('Project Intelligence Profile refreshed.');
  }

  async function createWorkspace(projectId: string) {
    const repository = snapshot.repositories.find((repo) => repo.project_id === projectId);
    const ok = await request(
      '/api/work/workspaces',
      'POST',
      {
        projectId,
        repositoryId: repository?.id,
        branchName,
        initialize,
      },
      `workspace-${projectId}`,
    );
    if (ok) setMessage(`Workspace ${branchName} provisioned.`);
  }

  function startEditing(projectId: string, profile: IntelligenceProfile | null, testCommand: string | null, buildCommand: string | null, lintCommand: string | null) {
    setEditingProjectId(projectId);
    setCommandDraft({
      build: profile?.commands?.build ?? buildCommand ?? '',
      test: profile?.commands?.test ?? testCommand ?? '',
      lint: profile?.commands?.lint ?? lintCommand ?? '',
    });
  }

  async function saveCommands(projectId: string) {
    const ok = await request(
      `/api/projects/${projectId}`,
      'PATCH',
      {
        buildCommand: commandDraft.build || null,
        testCommand: commandDraft.test || null,
        lintCommand: commandDraft.lint || null,
      },
      `save-${projectId}`,
    );
    if (ok) {
      setEditingProjectId(null);
      setMessage('Project verification commands saved.');
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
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

      <div className="cc-grid-2">
        <section className="cc-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <Plus size={17} color="var(--accent)" />
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Create Project</h2>
          </div>
          <form onSubmit={addProject} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <input
              className="cc-input"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              placeholder="Project name (e.g. Elpis Property)"
              required
              minLength={2}
            />
            <input
              className="cc-input"
              value={projectDescription}
              onChange={(e) => setProjectDescription(e.target.value)}
              placeholder="Short description or business context"
            />
            <button type="submit" className="cc-btn cc-btn-primary" disabled={busy === 'project'}>
              <Plus size={14} />
              {busy === 'project' ? 'Creating…' : 'Create Project'}
            </button>
          </form>
        </section>

        <section className="cc-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <Github size={17} color="var(--accent-violet)" />
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Link Repository</h2>
          </div>
          <form onSubmit={linkRepository} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="cc-grid-2">
              <select
                className="cc-select"
                value={connectionId}
                onChange={(e) => setConnectionId(e.target.value)}
              >
                <option value="">Manual registration (no GitHub API)</option>
                {snapshot.connections.map((connection) => (
                  <option key={connection.id} value={connection.id}>
                    @{connection.account_login ?? 'github'} · {connection.status}
                  </option>
                ))}
              </select>
              <select
                className="cc-select"
                value={targetProjectId}
                onChange={(e) => setTargetProjectId(e.target.value)}
              >
                <option value="">Auto-create project from repository</option>
                {snapshot.projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </div>
            <input
              className="cc-input mono"
              value={repoReference}
              onChange={(e) => setRepoReference(e.target.value)}
              placeholder="owner/repository or https://github.com/owner/repository"
              required
            />
            <button type="submit" className="cc-btn cc-btn-primary" disabled={busy === 'link'}>
              <GitBranch size={14} />
              {busy === 'link' ? 'Linking…' : 'Link Repository'}
            </button>
          </form>
          <p style={{ margin: '8px 0 0', fontSize: 11.5, color: 'var(--text-muted)' }}>
            Connect GitHub from the Work Agent page first to use live discovery and pull requests.
          </p>
        </section>
      </div>

      {snapshot.projects.length === 0 ? (
        <section className="cc-card">
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
            No projects yet. Create one, then link a repository to build a Project Intelligence Profile.
          </p>
        </section>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {snapshot.projects.map((project) => {
            const profile = project.intelligence_profile as IntelligenceProfile | null;
            const isEditing = editingProjectId === project.id;
            return (
              <section key={project.id} className="cc-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <FolderGit2 size={17} color="var(--accent)" />
                      <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{project.name}</h2>
                      <span className={`cc-pill ${project.status === 'active' ? 'cc-pill-ok' : ''}`}>{project.status}</span>
                    </div>
                    <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
                      {project.repo_owner ? `${project.repo_owner}/${project.repo_name}` : 'No repository linked'} ·{' '}
                      {project.last_inspected_at
                        ? `inspected ${new Date(project.last_inspected_at).toLocaleString('en-NG', { timeZone: 'Africa/Lagos' })}`
                        : 'not inspected'}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {project.repository_id && (
                      <button
                        type="button"
                        className="cc-btn"
                        style={{ minHeight: 32, fontSize: 12 }}
                        onClick={() => inspect(project.repository_id as string)}
                        disabled={busy === `inspect-${project.repository_id}`}
                      >
                        <RefreshCw size={13} />
                        {busy === `inspect-${project.repository_id}` ? 'Inspecting…' : 'Inspect'}
                      </button>
                    )}
                    <button
                      type="button"
                      className="cc-btn"
                      style={{ minHeight: 32, fontSize: 12 }}
                      onClick={() => startEditing(project.id, profile, project.test_command, project.build_command, project.lint_command)}
                    >
                      Edit Commands
                    </button>
                  </div>
                </div>

                <p style={{ margin: '10px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
                  {profile?.summary ?? project.description ?? 'No intelligence profile stored yet.'}
                </p>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
                  {(profile?.detectedStack?.frameworks ?? (project.framework ? [project.framework] : [])).map((item) => (
                    <span key={`framework-${item}`} className="cc-pill cc-pill-accent">{item}</span>
                  ))}
                  {(profile?.detectedStack?.languages ?? (project.language ? [project.language] : [])).map((item) => (
                    <span key={`language-${item}`} className="cc-pill">{item}</span>
                  ))}
                  {(profile?.detectedStack?.databases ?? (project.database_engine ? [project.database_engine] : [])).map((item) => (
                    <span key={`db-${item}`} className="cc-pill cc-pill-violet">{item}</span>
                  ))}
                  {(profile?.detectedStack?.deploymentTargets ?? (project.deployment_method ? [project.deployment_method] : [])).map((item) => (
                    <span key={`deploy-${item}`} className="cc-pill">{item}</span>
                  ))}
                </div>

                <div className="cc-grid-2" style={{ marginTop: 12 }}>
                  <div className="cc-card-elevated">
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--accent)' }}>Verification Commands</div>
                    <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <span>test: {profile?.commands?.test ?? project.test_command ?? 'not configured'}</span>
                      <span>build: {profile?.commands?.build ?? project.build_command ?? 'not configured'}</span>
                      <span>lint: {profile?.commands?.lint ?? project.lint_command ?? 'not configured'}</span>
                      <span>install: {profile?.commands?.install ?? 'not configured'}</span>
                    </div>
                  </div>

                  <div className="cc-card-elevated">
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--warn)' }}>Governance Notes</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6 }}>
                      {(profile?.riskNotes ?? ['Inspect this repository to generate risk notes.']).slice(0, 4).map((note) => (
                        <div key={note} style={{ display: 'flex', gap: 6, fontSize: 11.5, color: 'var(--text-secondary)' }}>
                          <ShieldAlert size={12} style={{ flexShrink: 0, marginTop: 2, color: 'var(--warn)' }} />
                          <span>{note}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {(profile?.environmentVariables?.length ?? 0) > 0 && (
                  <div style={{ marginTop: 10, fontSize: 11.5, color: 'var(--text-muted)' }}>
                    Env keys detected: {profile?.environmentVariables?.slice(0, 12).join(', ')}
                    {(profile?.environmentVariables?.length ?? 0) > 12 ? '…' : ''}
                  </div>
                )}

                {isEditing && (
                  <div className="cc-card-elevated" style={{ marginTop: 12 }}>
                    <div className="cc-grid-2">
                      <input
                        className="cc-input mono"
                        value={commandDraft.test}
                        onChange={(e) => setCommandDraft({ ...commandDraft, test: e.target.value })}
                        placeholder="test command"
                      />
                      <input
                        className="cc-input mono"
                        value={commandDraft.build}
                        onChange={(e) => setCommandDraft({ ...commandDraft, build: e.target.value })}
                        placeholder="build command"
                      />
                    </div>
                    <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                      <input
                        className="cc-input mono"
                        value={commandDraft.lint}
                        onChange={(e) => setCommandDraft({ ...commandDraft, lint: e.target.value })}
                        placeholder="lint command"
                      />
                      <button
                        type="button"
                        className="cc-btn cc-btn-primary"
                        onClick={() => saveCommands(project.id)}
                        disabled={busy === `save-${project.id}`}
                      >
                        <Save size={14} />
                        Save
                      </button>
                    </div>
                  </div>
                )}

                <div style={{ marginTop: 12, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <input
                    className="cc-input mono"
                    style={{ maxWidth: 220 }}
                    value={workspaceProjectId === project.id ? branchName : ''}
                    onFocus={() => {
                      setWorkspaceProjectId(project.id);
                      if (!branchName) setBranchName('ai/work-review');
                    }}
                    onChange={(e) => {
                      setWorkspaceProjectId(project.id);
                      setBranchName(e.target.value);
                    }}
                    placeholder="ai/work-branch"
                  />
                  <select
                    className="cc-select"
                    style={{ maxWidth: 190 }}
                    value={initialize}
                    onChange={(e) => setInitialize(e.target.value as 'empty' | 'clone')}
                  >
                    <option value="empty">Empty workspace</option>
                    <option value="clone">Clone repository</option>
                  </select>
                  <button
                    type="button"
                    className="cc-btn"
                    onClick={() => createWorkspace(project.id)}
                    disabled={!project.repository_id || busy === `workspace-${project.id}`}
                  >
                    <GitBranch size={14} />
                    {busy === `workspace-${project.id}` ? 'Provisioning…' : 'New Workspace'}
                  </button>
                  {!project.repository_id && (
                    <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Link a repository first.</span>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
