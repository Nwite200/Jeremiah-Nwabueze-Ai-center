-- Migration 004: AI Work & Software Development Department
-- Repository connections, Project Intelligence Profiles, isolated workspaces,
-- safe command runs, and reviewable code-change / pull-request records.

CREATE TABLE IF NOT EXISTS repository_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'github' CHECK (provider IN ('github', 'gitlab', 'bitbucket')),
  auth_type TEXT NOT NULL DEFAULT 'personal_access_token'
    CHECK (auth_type IN ('github_app', 'oauth', 'personal_access_token', 'none')),
  account_login TEXT,
  external_installation_id TEXT,
  secret_id UUID REFERENCES encrypted_secrets(id) ON DELETE SET NULL,
  scopes TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  status TEXT NOT NULL DEFAULT 'unverified'
    CHECK (status IN ('unverified', 'connected', 'invalid', 'expired', 'revoked')),
  capabilities JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (owner_user_id, provider, account_login)
);
CREATE INDEX IF NOT EXISTS idx_repository_connections_owner
  ON repository_connections(owner_user_id, provider, status);

ALTER TABLE repositories ADD COLUMN IF NOT EXISTS connection_id UUID
  REFERENCES repository_connections(id) ON DELETE SET NULL;
ALTER TABLE repositories ADD COLUMN IF NOT EXISTS external_repo_id TEXT;
ALTER TABLE repositories ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'private';
ALTER TABLE repositories ADD COLUMN IF NOT EXISTS is_private BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE repositories ADD COLUMN IF NOT EXISTS last_synced_at TIMESTAMPTZ;
ALTER TABLE repositories ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE repositories ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE UNIQUE INDEX IF NOT EXISTS idx_repositories_provider_external
  ON repositories(owner_user_id, provider, external_repo_id)
  WHERE external_repo_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_repositories_project
  ON repositories(project_id, created_at DESC);

ALTER TABLE project_profiles ADD COLUMN IF NOT EXISTS repository_id UUID
  REFERENCES repositories(id) ON DELETE SET NULL;
ALTER TABLE project_profiles ADD COLUMN IF NOT EXISTS detected_stack JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE project_profiles ADD COLUMN IF NOT EXISTS intelligence_profile JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE project_profiles ADD COLUMN IF NOT EXISTS risk_notes JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE project_profiles ADD COLUMN IF NOT EXISTS last_inspected_at TIMESTAMPTZ;

ALTER TABLE execution_workspaces ADD COLUMN IF NOT EXISTS base_branch TEXT NOT NULL DEFAULT 'main';
ALTER TABLE execution_workspaces ADD COLUMN IF NOT EXISTS commit_sha TEXT;
ALTER TABLE execution_workspaces ADD COLUMN IF NOT EXISTS workspace_type TEXT NOT NULL DEFAULT 'isolated_local';
ALTER TABLE execution_workspaces ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE execution_workspaces ADD COLUMN IF NOT EXISTS last_used_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_execution_workspaces_project
  ON execution_workspaces(project_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS workspace_command_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES execution_workspaces(id) ON DELETE CASCADE,
  task_id UUID REFERENCES tasks(id) ON DELETE SET NULL,
  command_kind TEXT NOT NULL
    CHECK (command_kind IN ('install', 'build', 'test', 'lint', 'typecheck', 'custom')),
  command_display TEXT NOT NULL,
  executable TEXT NOT NULL,
  args JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'running', 'passed', 'failed', 'timed_out', 'blocked')),
  exit_code INTEGER,
  stdout_excerpt TEXT,
  stderr_excerpt TEXT,
  duration_ms INTEGER,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_workspace_command_runs_workspace
  ON workspace_command_runs(workspace_id, created_at DESC);

CREATE TABLE IF NOT EXISTS code_change_sets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  repository_id UUID NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
  workspace_id UUID REFERENCES execution_workspaces(id) ON DELETE SET NULL,
  task_id UUID REFERENCES tasks(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  branch_name TEXT NOT NULL,
  base_branch TEXT NOT NULL DEFAULT 'main',
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'ready_for_review', 'committed', 'pull_request_opened', 'merged', 'abandoned')),
  commit_sha TEXT,
  pull_request_number INTEGER,
  pull_request_url TEXT,
  files_changed JSONB NOT NULL DEFAULT '[]'::jsonb,
  files_payload JSONB NOT NULL DEFAULT '[]'::jsonb,
  diff_text TEXT,
  approval_id UUID REFERENCES approvals(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_code_change_sets_owner
  ON code_change_sets(owner_user_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_code_change_sets_repository
  ON code_change_sets(repository_id, created_at DESC);

CREATE TABLE IF NOT EXISTS repository_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  repository_id UUID NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
  owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info'
    CHECK (severity IN ('info', 'warning', 'error')),
  summary TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_repository_events_repo
  ON repository_events(repository_id, created_at DESC);
