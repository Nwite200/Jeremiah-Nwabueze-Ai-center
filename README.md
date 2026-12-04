# Jeremiah Nwabueze Nwite AI Command Centre

Cloud-first, hosting-independent, mobile-first Progressive Web Application (PWA) personal AI operations platform.

## Implemented Phases

- **Phase 0 — Repository & Environment Audit:** [docs/PHASE_0_AUDIT.md](docs/PHASE_0_AUDIT.md) and [docs/IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md)
- **Phase 1 — Foundation:**
  - PostgreSQL schema & idempotent SQL migrations (`migrations/001_identity_and_security.sql`, `002_orchestration_and_budget.sql`, `003_departments_core.sql`)
  - Owner authentication (`scrypt`, opaque SHA-256 hashed sessions in `HttpOnly` cookies, active session revocation)
  - AES-256-GCM `SecretsVault`, CSRF origin checks, rate limiting, audit logging, and untrusted-input prompt-injection guards
  - Central Zero-Budget Controller (`₦0` initial monthly cap, paid AI/video/hosting blocks, X API publishing lock, quota warnings)
  - Mobile-first PWA executive shell across all 17 primary navigation views, `Africa/Lagos` timezone defaults, dark/light themes, and persistent voice/text command queuing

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
