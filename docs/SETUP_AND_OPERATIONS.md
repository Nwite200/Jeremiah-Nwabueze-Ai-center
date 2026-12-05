# Setup & Operations
**Jeremiah Nwabueze Nwite AI Command Centre**
Last updated: 2026-12-05 · Companion to [MASTER_AUDIT_AND_ROADMAP.md](MASTER_AUDIT_AND_ROADMAP.md)

---

## 1. What runs, and where

| Process | Purpose | Must stay online? |
|---|---|---|
| **Web** (Next.js) | UI, APIs, PWA | Yes, for phone access |
| **Worker** (`npm run worker`) | Claims queued tasks, runs inspections and AI steps | **Yes** — this is what makes the platform work while your MacBook is off |
| **PostgreSQL** | Tasks, memory, conversations, approvals, credentials | Yes |

The MacBook is only a development machine. To use the Command Centre from your phone 24/7, the web app **and** the worker must run on a host that is always on, with a hosted PostgreSQL database.

---

## 2. What you need to set up

### Required for the current build

| Item | Why | Where | Cost |
|---|---|---|---|
| PostgreSQL 15+ | System of record | Local, or Neon/Supabase free tier | ₦0 |
| `APP_ENCRYPTION_KEY` | AES-256-GCM vault for GitHub tokens and secrets | Generate once: `openssl rand -hex 32` | ₦0 |
| Owner password | Login | `.env` → `OWNER_PASSWORD` | ₦0 |
| GitHub fine-grained token | Read repositories, create branches/commits/PRs | GitHub → Settings → Developer settings | ₦0 |
| Always-on container host | Web + worker | Fly.io, Render, Railway, or a small VPS | Free tier may sleep; ~$5–7/mo for reliable 24/7 |
| Domain + HTTPS | PWA install, secure cookies, voice on mobile | Any registrar + host TLS | Domain only |

### GitHub token permissions

Fine-grained token for the repositories you want the agent to work on:

- **Metadata:** read (mandatory)
- **Contents:** read & write (read code, create branches/commits)
- **Pull requests:** read & write (open and inspect PRs)
- **Actions:** read (optional, to inspect workflow runs)
- **Administration:** read (optional, for repository discovery details)

If you use a classic token instead, the `repo` scope is sufficient. Select **only the repositories** the agent should access. Revoke the token when not in use.

### Optional, for a live conversational model

| Item | Why | Cost |
|---|---|---|
| Gemini free-tier API key | Live AI replies and summaries instead of the local composer | Free tier |

Paste it at **Work Agent → AI provider** or in the operations console on `/assistant`. Without it, ARIA still replies using the deterministic local composer; it never silently calls a paid provider under the ₦0 policy.

### Needed for the next phases (not built yet)

- Cloudflare API token, cPanel/DirectAdmin credentials, or SSH/SFTP details — for hosting adapters.
- Meta / LinkedIn / Google / TikTok developer apps — for social publishing.
- Object storage (S3/Cloudflare R2 free tier) — for generated media.

---

## 3. Run it locally now (10 minutes)

```bash
cd /Users/a/Jeremiah-Nwabueze-Ai-center-1

# 1. Environment
cp .env.example .env            # only if .env does not exist
openssl rand -hex 32            # paste into APP_ENCRYPTION_KEY
# set OWNER_PASSWORD to a strong value

# 2. Database
npm install
npm run db:migrate
npm run db:seed

# 3. Terminal A — web
npm run dev

# 4. Terminal B — worker (required)
npm run worker
```

Open http://localhost:3000 and sign in with `OWNER_EMAIL` / `OWNER_PASSWORD`.

The worker prints `Processed task …` whenever it completes work. If the worker is not running, ARIA will correctly tell you the core is in standby.

---

## 4. First working session

1. **Meet ARIA.** Open **AI Assistant**. The daily briefing welcomes you by your full name, explains what ARIA can do, reads today's schedule and current plans, and can speak the briefing aloud. Use the microphone in the composer to talk; ARIA replies aloud.
2. **Connect GitHub.** Open **Work Agent**. Paste the fine-grained token under GitHub Connection. It is encrypted in the SecretsVault and verified against GitHub.
3. **Add a project.** Either:
   - **Work Agent → Discover repositories → Link**, or
   - **My Projects → Create project**, then link a repository.
   One project per client/business. The project owns its repository, framework, test/build/lint commands and technical notes.
4. **Inspect it for real.** On **My Projects**, press **Inspect**. This reads the repository tree and key files through the GitHub API and builds the Project Intelligence Profile: stack, commands, environment variables, deployment hints and risks.
5. **Ask ARIA to work.** In the chat, set **Project context** to the project, then send:
   > Inspect the Elpis Property repository and report the stack, test command and top risks.

   ARIA plans it, queues a Work Agent task, the worker calls the real inspection service, and the ledger stores the findings. Ask **“status”** to hear the result.
6. **Use voice.** Tap the microphone, speak, and ARIA answers. The spoken welcome runs once per day on your first interaction (browser autoplay rules), and the **Hear briefing** button replays it.
7. **Put it on your phone.** With HTTPS, use Safari/Chrome → Share → **Add to Home Screen** (or the install prompt). The layout and composer are built for mobile.

### What ARIA can honestly do today

| Capability | Status |
|---|---|
| Converse, remember the thread, speak and listen | Working |
| Daily briefing: full name, capabilities, today's agenda, plans, gates | Working |
| Plan a request across six departments and queue it | Working |
| Route risky actions to an approval gate before the worker can claim them | Working |
| Inspect a linked repository and report real findings | Working (needs GitHub token or local workspace) |
| Apply code fixes, run project tests, deploy, roll back | **Not yet** — Phase C/D |
| Social publishing, graphics, video | **Not yet** — Phases E–G |

Code-change drafts and draft PRs can currently be created manually from **Work Agent**, but the autonomous fix-and-deploy loop is the next build phase.

---

## 5. One-command self-hosting with Docker

The repository includes `docker-compose.yml` (Postgres + migrations + web + worker).

```bash
# .env additions for Compose
POSTGRES_PASSWORD=use-a-long-random-password
APP_ENCRYPTION_KEY=<openssl rand -hex 32>
OWNER_EMAIL=you@example.com
OWNER_PASSWORD=<strong password>
APP_BASE_URL=http://localhost:3000

docker compose up -d --build
docker compose logs -f web worker
```

Open http://localhost:3000. The `migrate` service runs migrations and the idempotent seed before web/worker start.

Notes:
- Run **exactly one** worker replica. The queue uses row locks, but one worker is the intended topology.
- The shared `workspaces` volume is mounted into web and worker.
- Docker is not installed on the current Mac; this Compose file has **not** been executed here. It is a standard Compose v2 definition and should be validated on the target host.

---

## 6. Put it online for 24/7 operation

### Recommended: one container host + hosted Postgres

1. Create a free PostgreSQL database (Neon or Supabase). Copy its connection string.
2. Deploy the Docker image twice from the same repository:
   - **web:** `npm run start`, port 3000, public HTTPS domain.
   - **worker:** `npm run worker`, no public port.
3. Set the same environment on both:
   ```
   DATABASE_URL=postgresql://...        # hosted Postgres, SSL required
   APP_BASE_URL=https://your-domain
   APP_ENCRYPTION_KEY=...               # same key used to encrypt secrets
   OWNER_EMAIL=...
   OWNER_NAME=...
   OWNER_PASSWORD=...                   # used only by the first seed
   MONTHLY_BUDGET_NGN=0
   DEFAULT_TIMEZONE=Africa/Lagos
   WORKSPACE_ROOT=/data/workspaces      # persistent disk
   ```
4. Run `npm run db:migrate && npm run db:seed` once as a release/init command.
5. Attach a persistent disk to the worker at `/data/workspaces`.
6. Point the domain at the web service and force HTTPS. Verify `/api/health` returns `{"status":"healthy","database":"connected"}`.

**Do not deploy only to Vercel.** Vercel can host the web UI, but it cannot run the long-lived worker or keep workspace files. The worker is the product.

### VPS option (Ubuntu)

```bash
sudo apt install -y docker.io docker-compose-plugin git
git clone https://github.com/Nwite200/Jeremiah-Nwabueze-Ai-center.git /srv/command-centre
cd /srv/command-centre
cp .env.example .env && nano .env
docker compose up -d --build
```

Put Caddy or Nginx in front for TLS. Example Caddyfile:

```
command.yourdomain.com {
  reverse_proxy 127.0.0.1:3000
}
```

### Worker toolchains

The worker image is Node 20 + git. It can clone JavaScript/TypeScript repositories. To run tests for PHP/Laravel, Python or other stacks inside the worker, build a worker image that also installs those runtimes, or run commands against the local workspace only on a trusted machine. Never run untrusted client code on your laptop without isolation.

---

## 6b. Deploy to Cloudflare Pages without a domain

Cloudflare gives every Pages project a free `*.pages.dev` URL. You do **not** need a domain to start.

1. Create a free Cloudflare account and note the **Account ID** (Workers & Pages → overview).
2. Create an API token: **My Profile → API Tokens → Create Token → Custom** with:
   - **Account → Cloudflare Pages: Edit**
   - **Account → Account Settings: Read** (for account verification)
3. Build the client site (or use its existing build output directory):
   ```bash
   cd /path/to/client-project
   npm run build        # output: dist/ or out/ or build/
   ```
4. Deploy from the Command Centre repository:
   ```bash
   cd /Users/a/Jeremiah-Nwabueze-Ai-center-1
   CLOUDFLARE_API_TOKEN=...    CLOUDFLARE_ACCOUNT_ID=...    node scripts/cloudflare-pages.mjs      --dir /path/to/client-project/dist      --project elpis-property-staging
   ```
   The script creates the Pages project if it does not exist, uploads a compressed archive, waits for the URL, and verifies it returns HTTP 2xx.
5. Open the printed `https://<deployment>.<project>.pages.dev` URL.
6. Roll back a bad deployment:
   ```bash
   CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=...    node scripts/cloudflare-pages.mjs      --project elpis-property-staging      --rollback <deployment-id>
   ```
7. Validate the archive without uploading:
   ```bash
   node scripts/cloudflare-pages.mjs --dir ./dist --project elpis-property-staging --dry-run
   ```

When you later buy a domain, add it under **Pages → your project → Custom domains**; no code change is required.

**Status:** live-verified on the owner's account.

| Check | Result |
|---|---|
| Account | `Easterntechexpo@gmail.com's Account` |
| Pages project | `jnn-command-centre-preview` |
| Production branch | `main` |
| Deployment | `8cefac32-96d9-497a-8c23-b67e8cb833fe` |
| Environment / stage | `production` · `success` |
| Project URL | https://jnn-command-centre-preview.pages.dev |
| Deployment URL | https://8cefac32.jnn-command-centre-preview.pages.dev |
| HTTP verification | Both return `200 text/html` with the confirmation page |
| Custom domain | Not attached yet (optional) |

The project, upload, URL verification and content checks are confirmed. Rollback is available with the deployment id above. This is a static preview deployment; the Command Centre application itself still requires the container host + PostgreSQL described in section 6.

## 6c. Parallel task execution

The worker runs `WORKER_CONCURRENCY` independent slots (default **3**, range 1–8):

```bash
WORKER_CONCURRENCY=4 npm run worker
```

- Each slot claims tasks with `SELECT … FOR UPDATE SKIP LOCKED`, so two slots or two worker processes never execute the same task.
- Multiple worker processes multiply capacity; the database remains the source of truth.
- ARIA's briefing reports how many tasks are running in parallel.
- Keep long-running build/deploy tasks within the 5-minute stale-task lease, or increase the lease before scaling concurrency further.

## 6d. Video Studio

`/video-studio` turns a headline and script into a 1080 × 1920 MP4.

- **Frame:** rendered locally with Sharp from an SVG design system; no external image API.
- **Motion:** FFmpeg `zoompan` + fades.
- **Voice:** macOS `say` (Daniel) when available; on Linux it renders silent and still produces captions/text.
- **Storage:** `public/generated/videos/<id>.mp4`; mount a persistent disk on the host so files survive deploys.
- **Limits:** 3 renders per 5 minutes per owner, 1200-character script, 120-second render timeout.
- **Requirements:** `ffmpeg` + `ffprobe` on the worker host; optional `say` for voice.
- **Zero cost:** no paid video API is called.

## 7. Backups and restore

Scripts are in `scripts/`.

```bash
# Nightly backup (custom format, gzip, optional AES-256)
DATABASE_URL=... \
BACKUP_PASSPHRASE='long random passphrase' \
BACKUP_DIR=/srv/backups \
./scripts/backup-db.sh

# Verify the archive
gunzip -c /srv/backups/command-centre-*.dump.gz | pg_restore -l | head

# Restore (destructive: --clean --if-exists)
DATABASE_URL=... BACKUP_PASSPHRASE=... \
./scripts/restore-db.sh /srv/backups/command-centre-20261205T020000Z.dump.gz.enc
```

Cron example:

```
15 2 * * * cd /srv/command-centre && set -a && . ./.env && set +a && BACKUP_DIR=/srv/backups ./scripts/backup-db.sh >> /var/log/cc-backup.log 2>&1
```

Then copy backups off the host (rclone/S3/encrypted drive). Run a restore drill into a scratch database monthly. A backup that has never been restored is not a backup.

The backup script has been executed successfully against the local database; the archive contains 401 catalog entries and a SHA-256 checksum is written beside it.

---

## 8. Security checklist before daily use

- [ ] Strong owner password; change the seeded one.
- [ ] `APP_ENCRYPTION_KEY` stored offline; losing it makes every stored token unreadable.
- [ ] PostgreSQL not exposed publicly; TLS required in the connection string.
- [ ] HTTPS on the web domain; cookies remain HttpOnly.
- [ ] Fine-grained GitHub token limited to selected repositories; revoke unused tokens.
- [ ] Exactly one worker replica; no worker exposed to the internet.
- [ ] Review `audit_logs`, `security_events`, `task_logs` after the first week.
- [ ] Verify a risky request (production deploy) creates an approval before any work runs.
- [ ] Keep `MONTHLY_BUDGET_NGN=0` until you deliberately fund paid providers.
- [ ] Rotate `BACKUP_PASSPHRASE` and store it separately from the backups.

Still missing (Phase I): 2FA, CSP/security headers, distributed rate limiting, automated restore tests, CI.

---

## 9. Smoke test (run after every deployment)

1. `/api/health` → healthy and database connected.
2. Log in; `/assistant` shows the welcome with your full name.
3. **Hear briefing** speaks; the microphone captures a sentence.
4. Ask “status” → a reply from the live ledger, no new task created.
5. Send “Deploy the payments fix to production” → a task is created at `awaiting_approval`, and the worker cannot run it.
6. Approve it from the overview → the task becomes `queued`; one approval row only.
7. `/work-agent` → connect GitHub → inspect a repository → the profile shows a real stack and risk notes.
8. Stop the worker → ARIA says the core is in standby. Start it → the queued task completes.
9. Back up the database and list the archive.

---

## 10. What is still required before the full directive is met

1. **Real fix loop:** reproduce → patch → run tests → diff → PR inside the worker (currently inspection only).
2. **Hosting adapters:** Cloudflare, cPanel, DirectAdmin, SSH/SFTP, staging deploy, verification, rollback.
3. **Mobile uploads:** screenshots and error files attached to a task.
4. **Social publishing:** OAuth per platform, approval levels, scheduler, media pipeline.
5. **Video studio:** FFmpeg/Remotion, local TTS, subtitles, thumbnails.
6. **Cloud hardening:** 2FA, push notifications, offline shell, CI/E2E, restore drills.
