# Likely

> **Your next opportunity, found.**

Likely is a production-oriented Indian internship and fresher-job discovery platform that helps college students and recent graduates discover relevant openings, verify academic eligibility upfront, align their resumes, receive timely alerts, and submit **assisted applications** themselves.

---

## Repository Structure

```text
likely/
  client/          # React + TypeScript + Vite + Tailwind CSS v4 frontend
  server/          # Node.js + Express + TypeScript + Prisma + BullMQ + Socket.IO API
    src/
      config/      # Zod-validated env, Pino logger, Prisma & Redis clients
      middleware/  # Request ID context, Zod validation, centralized error handling
      modules/     # Health and v1 API modules
      services/    # Socket.IO and BullMQ queue scaffolding
      utils/       # Reusable API response builders and error classes
    prisma/        # PostgreSQL schema, migrations, and dev seed script
  ingestion/       # Python foundation (sources, parsers, normalizers, pytest suite)
  shared/          # Shared TypeScript contracts (@likely/shared)
  docs/            # Architecture, API conventions, and database docs
  docker-compose.yml
  .env.example
```

---

## Prerequisites

- **Node.js** >= 20 and **npm** >= 10
- **Python** >= 3.11 (for `ingestion/`)
- **Docker & Docker Compose** (or local PostgreSQL 16 + Redis 7 instances)

---

## Local Setup

### 1. Configure Environment Variables

Copy `.env.example` to `.env` at the repository root and set a strong `JWT_SECRET` (at least 32 characters; e.g., `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`):

```bash
cp .env.example .env
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

### 2. Start PostgreSQL & Redis Infrastructure

```bash
docker compose up -d
```

Verify both services are healthy:

```bash
docker compose ps
```

### 3. Install Dependencies & Build Shared Types

```bash
npm install
npm run build --workspace=shared
```

### 4. Database Setup, Migrations & Seed

Generate the Prisma client and apply the initial PostgreSQL migration:

```bash
npm run db:generate
npm run db:migrate --workspace=server -- --name init
```

Optionally seed sample development opportunities for the discovery preview:

```bash
npm run db:seed
```

> **Note on migrations:** To apply already-committed migrations in staging/production without creating new migration files, run:
> ```bash
> npm run db:migrate:deploy --workspace=server
> ```

### 5. Run Backend & Frontend

Run both servers together from the root:

```bash
npm run dev
```

Or run them individually:

```bash
# Backend API (http://localhost:4000)
npm run dev:server

# Frontend Vite App (http://localhost:5173)
npm run dev:client
```

### 6. Verify Health Endpoint

```bash
curl http://localhost:4000/api/health
```

### 7. Run Job Discovery Ingestion (Phase 3)

Install Python dependencies (`httpx`, `beautifulsoup4`, `lxml`, `tenacity`, `playwright`, `python-dotenv`):

```bash
pip install -r ingestion/requirements.txt
```

With the backend running and `INGESTION_API_KEY` set in `.env`:

```bash
# Sync configured sources into PostgreSQL
python -m ingestion.runner --sync-only

# Dry-run fetch and normalize one source
python -m ingestion.runner --dry-run --source razorpay-greenhouse

# Fetch, normalize, deduplicate, and store active sources via the Node API
python -m ingestion.runner
```

### 8. Resume Upload, Private Storage & Parsing (Phase 5)

Python extraction dependencies (`pdfplumber`, `python-docx`, `pydantic`) are installed via `ingestion/requirements.txt` and invoked automatically by the Node backend using `PYTHON_EXECUTABLE`.

Configure private resume storage in `.env`:
- **Local private storage (default):** `STORAGE_PROVIDER=local`, `STORAGE_LOCAL_ROOT=./.storage/resumes` (gitignored, never served statically)
- **S3-compatible private bucket:** `STORAGE_PROVIDER=s3` with `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, and `S3_SECRET_ACCESS_KEY`
- **Upload limit:** `RESUME_MAX_SIZE_MB=5` (accepts text-based `.pdf` and `.docx`; rejects malformed/unsupported formats and flags scanned image PDFs as `SCANNED_PDF`)

Students can upload multiple resume versions, review and edit extracted structured JSON, sync skills/education to their profile, securely download originals via `/api/v1/resumes/:id/download`, or delete versions at `/resumes`.

### 9. Intelligent Job Matching & Caching (Phase 6)

Likely evaluates opportunities with two separate layers without invoking LLMs on page loads:
- **Hard Eligibility (`ELIGIBLE`, `POSSIBLY_ELIGIBLE`, `INELIGIBLE`, `UNKNOWN`):** Checks graduation year, degree, branch, minimum CGPA, active backlogs, stated prior experience requirements, and explicit restrictions/deadlines. Any explicit violation marks the role `INELIGIBLE`, and missing fields remain `UNKNOWN`.
- **Transparent Relevance Score (`0–100`):** Combines Skill Match (`40%`), Education & Eligibility Fit (`30%`), Role Relevance (`20%`), and Location/Work-Mode Preference (`10%`) alongside offline deterministic semantic embeddings and skill-cluster similarity.
- **PostgreSQL Caching & Auto-Recalculation:** Results are cached in `JobMatch` with student and job SHA-256 snapshot hashes and recalculated automatically whenever profile preferences, resumes, or ingested jobs change (`/api/v1/matches/recommended`, `/api/v1/matches/jobs/:identifier`, `/api/v1/matches/recalculate`).

### 10. Real-Time Opportunity Alerts (Phase 7)

When newly ingested jobs arrive, the Redis + BullMQ worker (`likely-notification-dispatch`) executes a 7-step alert pipeline:
1. Validates active, open, non-expired listings.
2. Finds matching student candidates and evaluates hard eligibility + transparent relevance scores.
3. Filters strictly by user preferences (no alerts on `INELIGIBLE`, honors graduation-year filters, `minMatchScore` threshold, and active Saved Searches).
4. Prevents duplicates (`Notification.dedupeKey`) and enforces anti-spam rate limits (`maxAlertsPerDay`, hourly burst guard, and BullMQ worker rate limiting) with automatic retries on transient errors.
5. Dispatches over authenticated **Socket.IO** rooms (`user:<userId>`), **Email** (`SMTP_*` via `nodemailer`), and **explicit opt-in Telegram** (`TELEGRAM_BOT_TOKEN`), storing notification & channel delivery history in PostgreSQL (`/alerts`).

### 11. Assisted Applications & Tracker (Phase 8)

Students prepare, review, and track applications at `/applications` (never auto-submitted; students always review and perform final submission):
- **Resume Version Recommendation:** Evaluates all uploaded resumes via the Phase 6 matching engine and selects the strongest match, while allowing manual version switching.
- **Supported Portal Question Extraction & Safe Autofill:** Extracts questions from Greenhouse public Job Board APIs, Lever public schemas, and unauthenticated public forms—strictly aborting without bypass whenever CAPTCHAs, login walls, or `401/403` restrictions appear—and allows pasting custom portal questions.
- **Fact-Grounded Drafts & Tracker:** Drafts concise answers exclusively from verified profile/resume facts (all defaulting to `approved: false`), supports inline editing, approval, clipboard copy, manual portal launch logging, and full audit history across all 8 statuses (`Interested`, `Saved`, `Applied`, `Online assessment`, `Interview`, `Selected`, `Rejected`, `Withdrawn`).

### 12. Admin & Source Monitoring (Phase 9)

Authorized `ADMIN` operators can monitor and manage platform operations at `/admin` and `/api/v1/admin/*`:
- **Role-Based Access Control:** Enforced both in the Express backend (`requireAuth` + `requireAdmin`, rejecting unauthenticated calls with `401` and non-admin `STUDENT` sessions with `403 FORBIDDEN`) and in React routing (`<ProtectedRoute requireAdmin>`).
- **Platform & Worker Telemetry:** Displays total/active/flagged jobs, jobs discovered today and over 24h, duplicate skip counters (`FetchRun.itemsSkipped`), source health breakdown, Redis + BullMQ queue depths, notification worker status, and per-channel notification delivery statistics (`IN_APP`, `EMAIL`, `TELEGRAM`).
- **Source & Job Operations:** Supports viewing failed fetch logs, toggling sources active/paused, triggering guarded manual source retries, inspecting normalized job fields, and flagging/resolving inaccurate listings (`Job.needsReview` + `JobHistory` + automatic match recalculation).
- **Secret Protection & Audit Logs:** `redactSensitiveJson` masks credentials, API keys, tokens, and URL userinfo across source configs and run metadata, while every administrative mutation writes an immutable entry to `AdminAuditLog`.

### 13. Production Hardening, Privacy & Deployment (Phase 10)

- **Security & Rate Limiting:** `helmet()` security headers, `TRUST_PROXY` support, strict CORS allowlists for Express & Socket.IO, Redis-backed + memory-fallback rate limiting (`429 RATE_LIMIT_EXCEEDED` + `RateLimit-*`/`Retry-After`), configurable cross-origin cookie attributes (`COOKIE_SAME_SITE`, `COOKIE_SECURE`), and private S3-compatible object storage (`S3PrivateObjectStorage`).
- **Monitoring, Worker Health & Error Tracking:** Structured JSON Pino logs, optional Sentry Envelope error dispatch (`SENTRY_DSN`, `VITE_SENTRY_DSN`), React `ErrorBoundary`, and Python background worker daemon (`python -m ingestion.worker`) reporting heartbeats to `/api/v1/ingestion/heartbeat` and `/api/health`.
- **Privacy, Consent & Account Erasure:** Explicit privacy/consent acceptance at signup (`/register`), JSON personal-data export (`/api/v1/auth/account/export`), and cascading account deletion including S3/local resume purge (`/api/v1/auth/account`).
- **Deployment Blueprints & Backups:** Production configurations in [client/vercel.json](./client/vercel.json), [render.yaml](./render.yaml), and backup scripts in `./scripts/backup-db.sh` & `./scripts/restore-db.sh`.

---

## Testing & Verification

```bash
# Typecheck all TypeScript workspaces
npm run typecheck

# Run backend & frontend unit/integration/E2E/performance tests
npm run test

# Build production artifacts across shared, server, and client
npm run build

# Run Python ingestion, resume parser, and worker unit tests
python -m pytest ingestion/tests -v
```

---

## Native RapidAPI Job Ingestion & Render Deployment

Likely runs a native Node.js ingestion worker (`server/src/modules/ingestion/ingestion.worker.ts`) inside the backend process using the **RapidAPI Career Site Jobs API** (`GET /api/public/v1/jobs`).

- **Schedule**: Every `INGESTION_INTERVAL_MINUTES` (default `360` minutes / 6 hours), coordinated across instances via a PostgreSQL advisory lock (`pg_try_advisory_lock`). Redis is not required.
- **Strict Official Source Policy**: Only official company career portals (including Greenhouse, Lever, Ashby, Workday) and permitted LinkedIn Jobs listings are accepted. Third-party aggregators and URL shorteners are rejected.
- **Verification**: Stores `lastVerifiedAt` and `verificationStatus` (`LIVE_VERIFIED` vs `INDEXED`) separately from `lastSeenAt`.
- **Admin Trigger**: `POST /api/v1/admin/ingestion/trigger` (ADMIN role required).

Required Render backend environment variables:
- `RAPIDAPI_KEY` (server-side secret)
- `RAPIDAPI_HOST=job-posting-feed-api.p.rapidapi.com`
- `INGESTION_ENABLED=true`
- `INGESTION_INTERVAL_MINUTES=360`

Render Build & Start commands:
- **Build Command**: `npm ci && npm run build --workspace=shared && npm run db:generate --workspace=server && npm run build --workspace=server`
- **Start Command**: `npm run start:migrate --workspace=server`

---

## Documentation

- [Architecture Overview](./docs/architecture.md)
- [API Conventions](./docs/api-conventions.md)
- [Database & Migrations](./docs/database.md)
- [Backup & Disaster Recovery](./docs/backup-and-recovery.md)
- [Deployment Checklist](./docs/deployment-checklist.md)
- [Known Limitations](./docs/known-limitations.md)
- [Beta Launch Report](./docs/beta-launch-report.md)
