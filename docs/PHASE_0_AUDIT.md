# Phase 0 — Repository & Environment Audit

**Date:** 2026-12-04  
**Project:** Jeremiah Nwabueze Nwite AI Command Centre (v2.0)  
**Repository:** `https://github.com/Nwite200/Jeremiah-Nwabueze-Ai-center.git` (`main` branch)

---

## 1. Repository State

- **Existing files:** None (freshly initialised Git repository with zero commits).
- **Existing framework:** None.
- **Existing dependencies:** None.
- **Existing features:** None to preserve; greenfield modular-monolith architecture.

## 2. Local & Build Environment Audit

| Component | Detected Version / Status | Notes |
|---|---|---|
| Node.js | `v20.19.2` (`/usr/local/bin/node`) | Pin Next.js `15.x` and dependencies compatible with Node 20. |
| npm | `10.8.2` (`/usr/local/bin/npm`) | Available for package management (`package-lock.json`). |
| PostgreSQL | `16.16` (`/opt/homebrew/bin/psql`) | Running locally on `localhost:5432`; supports UUID, JSONB, transactions. |
| FFmpeg | `9.0.2` (`/opt/homebrew/bin/ffmpeg`) | Available for future Phase 5 media preparation. |
| PHP / Composer / MySQL | Installed (`/opt/homebrew/bin`) | Available for future Phase 3/4 testing of PHP/Laravel targets. |
| Python | `3.9.6` | Available for auxiliary tooling if needed. |
| Docker | Not installed | Deployment must support standard Node.js + PostgreSQL as well as containerised targets (`Dockerfile` provided for portability). |

## 3. Target Deployment Architecture (Hosting-Independent)

- **Pattern:** Cloud-first Modular Monolith (Next.js App Router + TypeScript REST API + standalone PostgreSQL-backed durable background worker process).
- **Zero Laptop Dependency:** Web server and worker (`src/worker/index.ts`) run continuously in any cloud host (VPS, Railway, Render, Fly.io, AWS ECS, DigitalOcean App Platform, etc.). Closing the owner's MacBook does not affect scheduled jobs, monitoring, or reporting.
- **Database:** PostgreSQL 16+ using `pg` (`node-postgres`) with raw versioned SQL migrations (`migrations/*.sql`), UUID primary keys (`gen_random_uuid()`), UTC timestamps (`TIMESTAMPTZ`), and `JSONB` for validated provider metadata.
- **Object Storage Abstraction:** S3-compatible interface (`StorageAdapter`) with local filesystem fallback for development/VPS and S3/R2 driver for cloud production.
- **Time Zone Default:** `Africa/Lagos` (stored as UTC in DB, formatted/scheduled in `Africa/Lagos`).

## 4. Identified Risks & Mitigations

| Risk | Severity | Mitigation |
|---|---|---|
| **Silent API / Cloud Spend** | Critical | Enforce central `BudgetController` (₦0 initial monthly cap) before every AI, media, social, or hosting operation. Disable paid fallbacks and X API publishing by default. |
| **Credential & Secret Exposure** | Critical | Never store raw OAuth tokens or API keys in plain tables. Encrypt secrets with AES-256-GCM (`ENCRYPTION_KEY`) via `SecretsVault` abstraction; never log or expose secrets to clients. |
| **Prompt Injection via Untrusted Data** | High | Treat repo files, emails, webpages, transcripts, and student inputs as untrusted. Enforce strict system policy boundaries and tool permission checks server-side. |
| **Session / CSRF / Auth Bypass** | High | Use `scrypt` password hashing, signed/hashed opaque session tokens in `HttpOnly; SameSite=Lax; Secure` cookies, CSRF origin/token checks, rate limiting, and audit logging. |
| **Job Loss on Restart** | High | Persist all jobs, steps, logs, and schedules in PostgreSQL (`tasks`, `task_steps`, `task_logs`) with heartbeat/lease recovery and idempotency keys. |
| **Node 20 Compatibility** | Medium | Pin Next.js `15.x`, React `19.x`, TypeScript `5.x`, and `pg` `8.x` rather than Node 22-only tooling. |
| **Platform Policy & Fabrication Violations** | High | Enforce Level 1/2/3 publishing authority, transparent AI identification in meetings/academy, and verified brand knowledge base with explicit evidence fields. |
