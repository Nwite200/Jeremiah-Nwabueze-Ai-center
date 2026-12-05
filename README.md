# Jeremiah Nwabueze Nwite AI Command Centre

Cloud-first, hosting-independent, mobile-first Progressive Web Application (PWA) personal AI operations platform.

## Implemented Phases

- **Phase 0 — Repository & Environment Audit:** [docs/PHASE_0_AUDIT.md](docs/PHASE_0_AUDIT.md) and [docs/IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md)
- **Phase 1 — Foundation (Complete):**
  - PostgreSQL schema & idempotent SQL migrations (`migrations/001_identity_and_security.sql`, `002_orchestration_and_budget.sql`, `003_departments_core.sql`)
  - Owner authentication (`scrypt`, opaque SHA-256 hashed sessions in `HttpOnly` cookies, active session revocation)
  - AES-256-GCM `SecretsVault`, CSRF origin checks, rate limiting, audit logging, and untrusted-input prompt-injection guards
  - Central Zero-Budget Controller (`₦0` initial monthly cap, paid AI/video/hosting blocks, X API publishing lock, quota warnings)
  - Mobile-first PWA executive shell across all 17 primary navigation views, `Africa/Lagos` timezone defaults, dark/light themes, and persistent voice/text command queuing
- **Phase 2 — AI Orchestration & Durable Worker (Complete):**
  - Interchangeable Gemini/OpenAI/Anthropic adapters gated by the Zero-Budget Controller
  - Natural-language planning, persistent `agent_memory`, approval gates, and a standalone PostgreSQL-backed worker with crash recovery
- **Phase 3 — AI Work & Software Development (Complete):** [docs/PHASE_3_WORK_DEPARTMENT.md](docs/PHASE_3_WORK_DEPARTMENT.md)
  - Encrypted GitHub connections, repository discovery, Project Intelligence Profiles, isolated workspaces, safe build/test/lint execution, reviewable code-change drafts, and draft PR creation
  - Live dashboards at `/work-agent` and `/projects`
- **Phase A — ARIA Executive Agent (implemented):** [docs/MASTER_AUDIT_AND_ROADMAP.md](docs/MASTER_AUDIT_AND_ROADMAP.md)
  - Persistent conversation threads (`agent_threads`, `agent_messages`), owner portrait identity, thinking states and quick prompts
  - Daily spoken briefing with the owner's full name, what ARIA can do, today's agenda, upcoming days and current plans
  - Voice input and spoken replies, always-reply fallback when the core is degraded
  - Explicit project context in chat; work tasks pause honestly when no repository is linked
  - Real repository inspection in the worker (Project Intelligence Profile from GitHub or a local workspace)
  - Every request is routed through the shared command planner and task queue
  - Risk gating at enqueue: production deploys, destructive data, DNS and credential changes create the approval row immediately and cannot be claimed by the worker before approval
  - Parallel worker execution (`WORKER_CONCURRENCY`, default 3) with row-locked task claiming
  - Cloudflare Pages deploy/rollback tool for `*.pages.dev` staging without a domain (`scripts/cloudflare-pages.mjs`)
  - Video Studio: local 1080×1920 MP4 rendering with FFmpeg, branded motion frames and a local voiceover (`/video-studio`)

## Operations

- **[Setup & Operations runbook](docs/SETUP_AND_OPERATIONS.md)** — accounts and keys, local run, Docker Compose, 24/7 hosting, GitHub token scopes, backups and restore.
- **[Master audit & roadmap](docs/MASTER_AUDIT_AND_ROADMAP.md)** — verified feature matrix, critical findings, security/cost assessment and phased plan.

## Quick Start

```bash
cp .env.example .env
npm install
npm run db:migrate
npm run db:seed
npm run dev
```

Run the standalone durable background worker (for cloud execution independent of your laptop):

```bash
npm run worker
```

Run verification checks:

```bash
npm run typecheck
npm test
npm run build
```
