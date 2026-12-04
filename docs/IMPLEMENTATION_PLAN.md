# Implementation Plan — Phases 0 to 13

This plan follows Part 13 of the Unified Master Specification (`v2.0`) strictly phase by phase.

## Phase 0 — Repository and Environment Audit (Complete)
- Document repository state, runtime versions, target cloud-independent architecture, and security/budget risks in `docs/PHASE_0_AUDIT.md`.

## Phase 1 — Foundation (Complete)
- **Scaffold:** Next.js 15 + TypeScript + Tailwind CSS / CSS design tokens, mobile-first PWA (`manifest.webmanifest`, service worker, responsive mobile drawer + bottom bar + desktop sidebar).
- **Database & Migrations:** PostgreSQL migration runner (`src/db/migrate.ts`) + initial SQL migrations covering all core domain tables (`001_identity_and_security.sql`, `002_orchestration_and_budget.sql`, `003_departments_core.sql`) with UUID PKs, indexes, UTC timestamps, and ownership/permission constraints.
- **Security Foundation:**
  - Owner authentication (`scrypt` password hashing, TOTP/MFA-ready user security record, `user_sessions` with SHA-256 hashed tokens, `HttpOnly` cookie sessions).
  - Server-side RBAC (`roles`, `permissions`), rate limiter, CSRF origin validation, security headers, and `audit_logs` / `security_events`.
  - AES-256-GCM `SecretsVault` abstraction for encrypted credential storage.
- **Zero-Budget Controller:** Central `BudgetController` tracking monthly cap (`₦0` default), provider quotas, X API lock, paid AI/video/hosting lock, and graceful degradation.
- **User Settings & Shell:** Timezone (`Africa/Lagos`), theme (dark/light), notification preferences, and full 17-route navigation shell with live Overview dashboard backed by PostgreSQL.
- **Verification:** Database migration test, security & budget unit/integration tests, Next.js production build.

## Phase 2 — AI Orchestration & Durable Background Worker (Complete)
- Interchangeable `AIProvider` interface (`GeminiAdapter`, `OpenAIAdapter`, `AnthropicAdapter`) gated by `BudgetController`.
- Natural-language command router, task planner, agent manager, persistent memory (`agent_memory`), and standalone `worker` process recovering `running`/`retrying` jobs across restarts.

## Phase 3 — AI Work & Software Development Department (Complete)
- Encrypted GitHub connection and repository discovery, project linking, and Project Intelligence Profiles (stack, commands, databases, deployment targets, risks, env names).
- Isolated workspace provisioning under `WORKSPACE_ROOT`, safe allowlisted build/test/lint execution with output capture, code-change drafts, and draft pull requests.
- Detail: [PHASE_3_WORK_DEPARTMENT.md](PHASE_3_WORK_DEPARTMENT.md).

## Phase 4 — Hosting-Independent Deployment Adapters (Next)
- Common `DeploymentAdapter` (`detectCapabilities`, `validateConnection`, `inspectDeployment`, `prepareDeployment`, `backup`, `deploy`, `verifyDeployment`, `rollback`) for Cloudflare, cPanel, DirectAdmin, and VPS (SSH/SFTP/Git). Approval gate for production deploys.

## Phase 5 — Personal Brand Knowledge Library & Content Studio
- Verified Brand Knowledge Base with evidence/source links, research engine, content calendar, FFmpeg media preparation, script/storyboard generator.

## Phase 6 — Social Publishing Adapters
- Official OAuth adapters for Facebook, Instagram, LinkedIn, YouTube, TikTok (and X locked under `₦0` budget policy), idempotency keys, Level 1/2/3 publishing policy enforcement.

## Phase 7 — Personal Productivity & Engagement Manager
- Email & Calendar OAuth, Engagement Manager (speaking, GDG, mentorship, workshops), reminders, Web Push + SMTP notifications, Daily/Weekly/Monthly Intelligence Reports.

## Phase 8 — Meeting Intelligence
- Calendar discovery, pre-meeting briefing generator, conference records, transcript ingestion, executive summaries, decisions, action items, privacy/retention enforcement.

## Phase 9 — Meeting Representative (Zoom & Google Meet)
- Mode A (Observer) & Mode B (Authorised Representative) adapters, transparent AI identity, meeting organiser & recording consent checks, escalation rules.

## Phase 10 — AI Academy & Mentorship Management
- Programmes, courses, modules, lessons, students, approved curriculum RAG library, assignments, quizzes, rubrics, student progress.

## Phase 11 — AI Teaching Assistant (Mode A)
- Live class assistant Q&A, code explanation, hints-first coaching, exercise generation, rubric-based feedback, class report.

## Phase 12 — Independent AI Instructor & Virtual Classroom (Mode B)
- WebRTC virtual classroom (audio/video/screen share/chat/code/quizzes), independent AI-led lesson delivery, attendance, assessment, escalation rules.

## Phase 13 — Production Hardening
- Security & prompt-injection testing, backup/restore verification, worker crash-recovery tests, performance & quota stress tests, deployment documentation.
