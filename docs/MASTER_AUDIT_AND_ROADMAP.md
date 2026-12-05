# Master Audit & Roadmap
**Jeremiah Nwabueze Nwite AI Command Centre**
Audit date: 2026-12-05 · Branch: `main` · Commit at audit start: `824944b`

---

## 0. Executive verdict

The repository is **not a mock dashboard**, but it is also **not yet the platform described in the directive**.

What is genuinely working: the secure owner account system, PostgreSQL schema and migrations, the task queue and durable worker loop, the budget controller, the AI provider adapters, the PWA shell, GitHub read access, isolated workspaces, reviewable code-change drafts, and the new interface.

What is **not** working, despite schema and dashboard language implying otherwise:

1. **Autonomous engineering is simulated.** The worker marks every planned step `completed` without reading project code, reproducing a bug, editing a file, running the project's tests, committing, or deploying.
2. **No hosting adapters exist.** `hosting_connections`, `project_profiles`, and `deployment_jobs` are tables only. Cloudflare, cPanel, DirectAdmin, VPS, SSH/SFTP and Git deployment are not implemented.
3. **GitHub uses a personal access token**, not OAuth or a GitHub App. No webhooks, no installation flow, no per-project permissions.
4. **Social publishing is schema only.** `/social` is a phase placeholder. No OAuth, no publishing, no scheduling, no media generation.
5. **The video studio does not exist.** No FFmpeg, Remotion, TTS, subtitles, renderer, queue or asset pipeline.
6. **The worker is not deployed anywhere in this repo.** The Dockerfile builds only the web app. If the MacBook is off, nothing executes.
7. **No backup or restore system** for PostgreSQL or generated artifacts.
8. **No CI and no end-to-end tests.**

Verdict: **secure foundation + orchestration prototype + strong interface**, currently at roughly **25–30% of the directive**, with the highest-risk gap being that "execution" is reported rather than performed.

---

## 1. Verified architecture

| Layer | Implementation | Evidence |
|---|---|---|
| Web | Next.js 15 App Router, React 19, TypeScript strict | `package.json`, `src/app` |
| UI | Custom design system, responsive shell, mobile dock | `globals.css`, `CommandShell.tsx` |
| Database | PostgreSQL, UUID keys, JSONB, idempotent SQL migrations | `migrations/001–004`, `src/db` |
| Auth | scrypt passwords, opaque SHA-256 session tokens, HttpOnly cookies, session revocation | `src/lib/security/auth.ts` |
| Request security | Same-origin CSRF checks, in-memory rate limiter, audit logs, security events | `csrf.ts`, `rate-limit.ts`, `audit.ts` |
| Secrets | AES-256-GCM vault; key from environment | `security/vault.ts` |
| Queue | PostgreSQL task table; standalone polling worker; stale-task recovery; heartbeat | `worker/index.ts`, `orchestration/executor.ts` |
| Planning | Deterministic keyword router + fixed per-department plan templates + memory recall | `orchestration/planner.ts` |
| AI | Gemini / OpenAI / Anthropic adapters, zero-budget gate, deterministic fallback | `lib/ai/router.ts` |
| Budget | ₦0 monthly cap, paid AI/video/hosting/X blocked, quota warnings | `budget/controller.ts` |
| GitHub | Encrypted PAT, repo/branch/tree/file reads, draft PR creation | `lib/work/github.ts` |
| Workspaces | Isolated local workspaces, safe command allowlist, change drafts | `lib/work/workspace.ts` |
| PWA | Manifest + service worker; only manifest/icon cached | `public/manifest.webmanifest`, `public/sw.js` |
| Deployment | Single-stage web Dockerfile only | `Dockerfile` |

**Baseline verification**
- `npx tsc --noEmit` — clean
- `npm run build` — passes
- `npm test` — **16/16 pass** at audit start; **20/20 pass** after the ARIA + project-context pass
- `/api/health` — `database: connected`, worker heartbeat present

---

## 2. Feature matrix against the directive

### A. Remote Project Control Agent — **~35%**
| Requirement | Status |
|---|---|
| Register projects / clients | Partial (table + `/projects` UI) |
| GitHub OAuth / GitHub App | **Missing** (PAT only) |
| Branches, code read | Implemented |
| Project-specific instructions/docs | Partial (profile columns, no editor) |
| Read & trace code across stack | **Missing** |
| Reproduce bugs / inspect logs | Partial (real repository inspection + profile; no log reproduction) |
| Propose & apply code changes | Partial (draft artifacts, no real patch loop) |
| Branch + commit + PR | Partial (draft PR via API, no authored commits) |
| Run project tests/lint/build | Partial (safe command runner exists; not wired into a real fix loop) |
| Deployment adapters | **Missing** |
| Staging deploy + verify + rollback | **Missing** |
| Mobile upload screenshots/voice | Voice yes; screenshot upload **missing** |
| Progress + approval + final report | Partial (queue/approval exists) |
| Cloud execution independent of MacBook | **Missing** (no worker deployment) |

### B. Social Media Department — **~5%**
Tables exist for accounts, credentials, sources, ideas, posts, media, schedules, jobs, analytics. No OAuth, no publishing client, no scheduler worker, no graphics or media pipeline. `/social` and `/content-studio` are placeholders.

### C. Video Production Studio — **0%**
No renderer, no FFmpeg/Remotion integration, no TTS/STT, no subtitle generation, no asset storage pipeline.

### D. Meetings / Email / Academy / Calendar / Reports — **schema + placeholders**
Pages render `DepartmentPlaceholder`; no external platform integration or department logic beyond the six-agent planner.

### E. Conversational agent — **implemented in this pass** (~70%)
Persistent thread, planning, task dispatch, thinking states, voice in/out, always-reply fallback, portrait identity. Remaining: streaming tokens, file/screenshot upload, long-term summarisation, proactive notifications.

### F. Mobile / PWA — **75%**
Responsive shell, installable manifest, mobile dock, voice. Missing: offline app shell, push notifications, screenshot capture, background sync.

### G. Security — **70%**
Strong auth, CSRF, audit, encryption, rate limiting, prompt-injection signals. Missing: 2FA, CSP/security headers, backup encryption/restore drills, secret rotation, per-project scoped credentials.

### H. Background independence — **40%**
The architecture is correct (durable PostgreSQL queue + standalone worker), but there is no cloud deployment, process supervision, database backup, or monitoring. Today it only runs on the owner's machine.

---

## 3. Critical findings

| # | Severity | Finding | Consequence |
|---|---|---|---|
| 1 | **P0** | Executor marks all steps completed without performing engineering work (`executor.ts` lines ~165–220) | False confidence; no real fixes |
| 2 | **P0** | No hosting/deployment adapter code | "Deploy to staging" cannot happen |
| 3 | **P0** | Worker not deployed; Dockerfile is web-only | Platform stops when MacBook sleeps |
| 4 | **P0** | No database/artifact backup or restore | Total loss risk |
| 5 | **P1** | GitHub PAT rather than OAuth/App + webhooks | Weak project scoping and revocation |
| 6 | **P1** | Social and video are declared but absent | Brand promises outrun delivery |
| 7 | **P1** | Planner uses keyword templates, not project context | Plans are generic |
| 8 | **P2** | PWA caches only manifest/icon | No usable offline shell |
| 9 | **P2** | No CI/E2E | Regressions rely on manual checks |
| 10 | **P2** | AI provider calls are non-streaming | Slower, less natural conversation |

---

## 4. Security and cost assessment

**Strengths**
- No plaintext secrets in database; AES-256-GCM with authenticated decryption.
- Session tokens are hashed at rest; HttpOnly cookies; revocation supported.
- Origin validation on mutating endpoints; audit trail for privileged actions.
- Budget gate is enforced server-side before any paid provider call.
- No paid dependency is required to run the current stack.

**Gaps**
- Master encryption key lives in `.env`; needs managed KMS or at minimum an offline backup.
- No security headers / CSP in `next.config.ts`.
- No 2FA for the owner account.
- Rate limiting is in-process memory; resets on deploy and does not work across instances.
- No restore test, so backup presence cannot be claimed yet.

**Cost posture**
- Current stack can run at **₦0** on free tiers: Neon/Supabase Postgres + a free container host for web and a second process for the worker.
- Vercel alone cannot host the durable worker; plan for a container platform (Fly.io/Render/Railway) or a small VPS.
- Social publishing may require platform review; X remains disabled by policy.
- Video must be built on FFmpeg/Remotion/local TTS to preserve ₦0.

---

## 5. Prioritised roadmap

### Phase A — Conversational ARIA (this pass)
Thread persistence, planning, task dispatch, thinking UI, voice in/out, always-reply fallback, owner portrait identity.
**Acceptance:** message survives reload; every message returns a reply; risky requests create an approval-gated task; voice input/output works in Chrome/Android.

### Phase B — Cloud runtime, durability (P0)
Docker Compose / Fly.io config for web + worker + Postgres; migrations on deploy; nightly `pg_dump` to encrypted object storage; restore runbook and drill; health/uptime alerts; structured logs.
**Acceptance:** MacBook powered off, a phone command executes and completes; restore drill recovers within 30 minutes.

### Phase C — Remote Project Control MVP (P0)
GitHub App OAuth + webhooks; project onboarding with explicit repo/branch/hosting; real inspect → reproduce → patch → test → diff → PR loop in the workspace; sandboxed command execution with timeouts; diff review UI.
**Acceptance:** a seeded failing test in a designated repo is fixed on a branch, tests pass, a PR is opened, and the owner can reject/merge from mobile.

### Phase D — Hosting adapters (P0)
Common `HostingAdapter` interface; Cloudflare, cPanel UAPI, DirectAdmin, SSH/SFTP, Git; staging deploy, health verification, rollback; approval gate for production.
**Progress:** `scripts/cloudflare-pages.mjs` creates a Pages project, uploads a build, verifies the `*.pages.dev` URL and supports rollback. Dry-run/archive validation passes locally; live upload awaits an API token/account ID. In-app connection, deployment jobs and automatic rollback are next.
**Acceptance:** deploy a build to staging on two different providers and roll back automatically on failed health check.

### Phase E — Social publishing (P1)
Platform OAuth per account; brand-safe approval levels; scheduler; idempotency; publishing adapters; analytics ingestion.
**Acceptance:** schedule one post per supported account, publish with idempotency, capture permalink and metrics.

### Phase F — Content & media studio (P1)
Research → ideas → platform variants → graphics (SVG/HTML render) → approval.
**Acceptance:** one campaign produces approved copy and correctly sized assets for three platforms.

### Phase G — Video studio (P1)
FFmpeg + Remotion templates; local TTS; subtitles; thumbnail; render queue; asset storage.
**Acceptance:** a 30–60s branded short renders end-to-end at ₦0 with captions and a thumbnail.

### Phase H — Meetings, email, academy (P2)
Calendar/meeting OAuth, transcription, action items; email triage; course delivery.
**Acceptance:** each department has one real end-to-end flow, not a placeholder.

### Phase I — Hardening (P2)
2FA, CSP/headers, rate limiting in PostgreSQL/Redis, E2E suite, CI, observability, backup drills.

---

## 6. This pass — what was built

- Extracted the owner's portrait from the session into `public/media/aria-*.jpg`.
- Added `005_agent_conversations.sql` for threads and messages.
- Added `/api/agent/chat` with session auth, origin check, rate limiting, persistent history and guaranteed replies.
- Added ARIA conversational intelligence: greeting/capability/status intents, department routing, plan presentation, approval explanations, and a deterministic reply composer.
- Added the ARIA workspace: portrait, thinking states, task plan cards, voice input and spoken replies, persistent thread, quick prompts.
- Refactored command enqueueing into a shared service so chat and the command bar use the same path.
- Hardened the approval gate: high-risk commands (production deploy, destructive data, DNS, credentials) now create the approval row **at enqueue time** and the task is `awaiting_approval` immediately, so the worker cannot claim or execute it before the owner signs. The executor also refuses to run such a task unless an approved decision exists, and approval requeues it. Verified end-to-end: one approval row, approved, task executed, no duplicate gate.
- Added a daily briefing: full owner name, ARIA introduction, capabilities, today's agenda, upcoming days, active plans, approval gates, worker state, and optional spoken delivery once per day.
- Added explicit project context to chat and tasks (`tasks.project_id`, migration 006), with a project selector in ARIA.
- Replaced simulated engineering execution for inspection requests with the **real** repository inspection service: stack, commands, file count, risk notes and profile, stored on the task. If a project has no repository or credential, the task pauses with an actionable message instead of claiming success.
- Kept the existing orchestration console below the conversation for tasks, memory and providers.
- Added a deployable worker image (git/SSH installed), `docker-compose.yml`, encrypted backup/restore scripts, and the [Setup & Operations runbook](SETUP_AND_OPERATIONS.md).
- Added parallel worker execution with configurable slots (default 3) and verified independent concurrent tasks.
- Added a Cloudflare Pages deploy/verify/rollback tool that works without a domain (`*.pages.dev`).

---

## 7. Note on the directive

The directive was received truncated at: *"4. Break ..."*. The video workflow, remaining departments and final acceptance criteria were not included. The roadmap above is based on the sections received; please send the remainder so Phase G and the acceptance gates can be finalized.
