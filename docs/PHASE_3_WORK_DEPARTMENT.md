# Phase 3 — AI Work & Software Development Department

**Status:** Implemented  
**Scope:** GitHub repository discovery, Project Intelligence Profiles, isolated workspace provisioning, safe verification command execution, reviewable code-change drafts, and draft pull requests.

---

## 1. Implemented Capabilities

### Repository connections

- GitHub personal access token connection stored with AES-256-GCM through `SecretsVault`.
- Tokens are verified against `GET /user` before being marked connected and are never returned to the browser.
- Repository discovery lists owner, collaborator, and organisation repositories.
- Repositories can also be registered manually without a token, allowing a project record to exist before credentials are supplied.
- Every repository is linked to a project and records default branch, visibility, connection, and last inspection metadata.

### Project Intelligence Profiles

`buildProjectIntelligenceProfile()` statically inspects a repository tree and key manifests to derive:

- Languages, frameworks, package managers, databases, runtimes, and deployment targets.
- Install, build, test, lint, typecheck, and start commands.
- Environment variable **names** from `.env.example` (never secret values).
- Governance risk notes: committed `.env`, payment integrations, migrations, Docker exposure, CI workflow risk, install hooks, and missing test/lint commands.
- A human-readable summary persisted in `project_profiles.intelligence_profile`.

Inspection sources are GitHub Git Trees API or an existing local workspace scan.

### Isolated workspaces

- Workspaces are created under `storage/workspaces/<owner>/<project>/<branch>` by default, outside the web-served source tree.
- `WORKSPACE_ROOT` can point to a dedicated volume in cloud deployments.
- “Empty” workspaces support manual file preparation; “Clone” workspaces use a shallow, single-branch `git clone` with a token passed through process-local Git config, never in the URL or command line.
- Path traversal is rejected for both file paths and workspace roots.

### Safe verification command execution

- Workspace commands are restricted to an executable allowlist.
- Shell metacharacters, command chaining, redirection, credential expansion, parent-directory traversal, and workspace-root overrides are rejected.
- Commands execute with `shell: false`, a minimal environment, a timeout, and capped stdout/stderr capture.
- Every run is recorded in `workspace_command_runs` with status, exit code, duration, and output excerpts.
- API clients can only request `install`, `build`, `test`, `lint`, or `typecheck` commands defined in the Project Intelligence Profile. Arbitrary custom commands are not exposed.

### Code changes and pull requests

- `code_change_sets` records title, summary, branch, base branch, changed files, payload, commit SHA, and PR reference.
- Changes are committed through the GitHub Git Data API (blobs → tree → commit → ref update).
- Pull requests are opened as **draft** pull requests for owner review.
- Production deployment remains out of scope until the Phase 4 deployment adapters and approval gate.

---

## 2. API Surface

| Method | Route | Purpose |
|---|---|---|
| GET/POST/DELETE | `/api/repository-connections` | List, verify/store, or revoke GitHub connections |
| GET/POST | `/api/repositories` | List or link repositories |
| POST | `/api/repositories/discover` | Discover GitHub repositories for a connection |
| POST | `/api/repositories/[id]/inspect` | Build/refresh a Project Intelligence Profile |
| GET/POST | `/api/projects` | List or create projects |
| GET/PATCH | `/api/projects/[id]` | Project detail and verification command overrides |
| GET/POST | `/api/work/workspaces` | List or provision workspaces |
| GET/POST | `/api/work/workspaces/[id]/runs` | List or execute safe verification commands |
| GET/POST | `/api/work/code-changes` | List or create reviewable code-change drafts |
| POST | `/api/work/code-changes/[id]/pull-request` | Commit files and open a draft pull request |
| GET | `/api/work/snapshot` | Work Department dashboard snapshot |

All mutating routes enforce session authentication, same-origin CSRF validation, and RBAC (`work.repo.read` / `work.code.modify`). Mutations are written to `audit_logs`; repository actions are also written to `repository_events`.

---

## 3. Database Additions

Migration `004_software_development_department.sql` adds:

- `repository_connections`
- repository external ID, visibility, connection, sync, and metadata columns
- Project Intelligence Profile columns (`detected_stack`, `intelligence_profile`, `risk_notes`, `last_inspected_at`)
- workspace lifecycle columns
- `workspace_command_runs`
- `code_change_sets`
- `repository_events`

---

## 4. UI

- `/work-agent` — GitHub connection, repository discovery, project intelligence profiles, task dispatch, workspace provisioning, verification runs, code-change drafts, queue, and repository audit trail.
- `/projects` — project creation, repository linking, profile inspection, command overrides, and workspace provisioning per project.

---

## 5. Verification

```bash
npm run typecheck
npm test
npm run build
```

`tests/phase3.test.ts` covers stack detection, Laravel/Next.js command inference, command-injection rejection, GitHub reference/path validation, and a live PostgreSQL integration flow (project → repository → workspace → profile → safe test run → code-change draft).

---

## 6. Known Boundaries

- The local workspace adapter executes on the host process. Cloud deployments should mount a dedicated volume and may replace the local runner with a container/job sandbox while keeping the `runWorkspaceCommand` contract.
- GitHub App installation tokens are modelled in the schema (`auth_type = 'github_app'`) but the current UI connects personal access tokens. The adapter boundary allows adding installation-token exchange without changing the service API.
- Live GitHub discovery, commit, and pull-request calls require a valid token and network access; they are not exercised by automated tests.
- Deployment adapters (Cloudflare, cPanel, DirectAdmin, VPS) and the production approval flow belong to Phase 4.
