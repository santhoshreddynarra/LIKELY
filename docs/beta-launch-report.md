# Likely — Controlled India Beta Launch Report

**Date:** 2026-12-18  
**Platform Tagline:** *Your next opportunity, found.*  
**Scope:** End-to-end validation of Phases 1–10 prior to controlled beta rollout on Vercel (frontend), Render (Node API + Python ingestion worker), Managed PostgreSQL, Managed Redis, and Private S3 Storage.

---

## 1. Executive Summary & Readiness Status

**Status:** **Ready for Controlled India Beta** (subject to completing external service credential provisioning listed in [Deployment Checklist](./deployment-checklist.md)).

All core platform domains—student onboarding, privacy consent & deletion, automated Indian ATS/career-page ingestion, normalized opportunity discovery, PDF/DOCX resume intelligence, deterministic eligibility + match scoring, real-time Redis/BullMQ/Socket.IO alerts, human-in-the-loop assisted application tracking, admin RBAC console, security controls, and performance benchmarks—have been implemented and verified.

---

## 2. Automated Verification Summary

| Suite / Layer | Command | Result | Scope Verified |
| :--- | :--- | :--- | :--- |
| TypeScript Workspace Check | `npm run typecheck` | **Passed** | Strict `tsc` across `@likely/shared`, `@likely/server`, and `@likely/client` |
| Backend Unit, Security, Integration, E2E & Performance | `npm run test --workspace=server` | **19 files / 59 tests passed** | Auth & onboarding, RBAC & secret sanitization, ingestion sync & dedup, discovery filters, PDF/DOCX resume upload/parse/delete, matching & cache invalidation, BullMQ + Socket.IO alerts, assisted applications, rate limiting, CORS, cookie hardening, private S3 storage abstraction, worker heartbeat monitor, privacy export/deletion, live Python-to-Application E2E journey, and concurrent P95 latency checks |
| Frontend Component & UI Tests | `npm run test --workspace=client` | **12 files / 26 tests passed** | Landing page, auth & consent checkbox validation, onboarding wizard, jobs discovery & detail views, resume upload/review, AI match breakdown UI, alerts & Telegram opt-in, assisted applications workspace, admin console RBAC & actions, privacy export & account deletion modal, and `ErrorBoundary` |
| Python Ingestion, Resume & Worker Tests | `python -m pytest ingestion/tests -v` | **18 tests passed** | Greenhouse, Lever, Ashby, and generic HTML/Playwright adapters, `robots.txt` + retry compliance, Indian stipend/LPA/eligibility normalizer, PDF/DOCX parser (including scanned/malformed/prompt-injection guards), and Render worker heartbeat daemon (`worker.py`) |
| Database Migrations & Schema Validation | `node server/scripts/run-prisma.mjs validate` & `migrate status` | **Up to date (10 migrations)** | Verified all 10 sequential Prisma migrations deploy cleanly with no schema drift |
| Production Bundle Build | `npm run build` | **Passed** | Compiled `@likely/shared`, `@likely/server`, and Vite production bundle for `@likely/client` |

---

## 3. Verified End-to-End Beta User Journey

Tested cleanly in `server/src/__tests__/e2e.journey.test.ts` using live PostgreSQL, Redis/BullMQ worker (`likely-notification-dispatch`), Express + Socket.IO HTTP server, a local simulated Greenhouse board HTTP server, and the real `python -m ingestion.worker --once` subprocess:

1. **Registration & Consent:** Student registers with explicit privacy policy acceptance (`privacyPolicyVersion: "2026-12-18"`) and AI processing consent, receiving an `HttpOnly` signed JWT cookie.
2. **Profile & Resume Intelligence:** Student completes onboarding and uploads a binary PDF resume, parsed via Python `pdfplumber` into skills/education metadata and stored privately.
3. **Live ATS Publication & Python Discovery:** Company publishes a new Bengaluru Hybrid SDE internship (₹55,000/month, 2027 Batch B.Tech CSE/IT); Python ingestion runner fetches `robots.txt`, scrapes and normalizes fields, deduplicates, syncs sources, and posts to `/api/v1/ingestion/ingest` + reports worker heartbeat to `/api/v1/ingestion/heartbeat`.
4. **Matching & Real-Time Socket.IO Alert:** BullMQ evaluates the student against the new listing (`ELIGIBLE`), persists the match & unread notification, and pushes `"notification:new"` over authenticated Socket.IO.
5. **Job Review & Assisted Application:** Student inspects the listing and match breakdown (`GET /api/v1/jobs/:slug`, `GET /api/v1/matches/jobs/:slug`), prepares an assisted application (recommending uploaded resume and generating fact-grounded drafts), verifies the `400 MANUAL_CONFIRMATION_REQUIRED` guard against unapproved auto-submission, edits and approves all drafts, records external portal launch, confirms manual submission (`APPLIED`), and tracks progression through `ONLINE_ASSESSMENT` and `INTERVIEW` with immutable `ApplicationHistory`.

---

## 4. Concurrency & Performance Benchmark Results

Measured in `server/src/__tests__/performance.test.ts` against live local PostgreSQL + Redis (`likely_dev`):

| Endpoint | Requests / Concurrency | Failures | P50 Latency | P95 Latency | Max Latency | Throughput (RPS) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `GET /api/health` | 40 / 8 | 0 | 18.02 ms | 42.07 ms | 49.29 ms | 370.0 req/s |
| `GET /api/v1/jobs?limit=12&opportunityType=INTERNSHIP` | 40 / 8 | 0 | 31.26 ms | 105.02 ms | 106.16 ms | 173.3 req/s |
| `GET /api/v1/matches/recommended?limit=12` | 24 / 4 | 0 | 22.09 ms | 40.68 ms | 41.43 ms | 158.8 req/s |
| `GET /api/v1/applications` | 30 / 6 | 0 | 17.39 ms | 22.48 ms | 22.83 ms | 329.1 req/s |

*Note: Benchmarks reflect local single-node containerized PostgreSQL/Redis performance; production latencies will additionally incorporate regional network RTT between Vercel CDN, Render Singapore services, managed Postgres, and managed Redis.*

---

## 5. Security, Privacy & Operational Controls Verified

- **Authentication & RBAC:** bcrypt password hashing, JWT `HttpOnly` cookies supporting configurable `SameSite` (`none`/`lax`/`strict`), `Secure`, and `COOKIE_DOMAIN`, plus `requireAuth` and `requireAdmin` (`403 FORBIDDEN` on `STUDENT` sessions).
- **Rate Limiting & Abuse Protection:** Configurable Redis + memory fallback limiter enforcing `RateLimit-*`, `Retry-After`, and `429 RATE_LIMIT_EXCEEDED` on `/api/v1/*`, stricter auth limits (`/register`, `/login`, `DELETE /account`), and upload limits (`POST /resumes`), while exempting `/api/health`.
- **CORS, Headers & SSRF Guard:** Dynamic CORS origin allowlist rejecting untrusted origins with `403 CORS_FORBIDDEN`, `helmet()` CSP/HSTS/no-sniff headers, `trust proxy` configuration for Render TLS proxies, secret redaction (`redactSensitiveJson`) on all admin endpoints, and loopback SSRF blocking inside portal form inspection.
- **Private Resume Storage:** Private S3-compatible object storage (`S3PrivateObjectStorage` + key traversal prevention + `private, no-store` cache headers) paired with owner-scoped access control.
- **DPDP / Privacy Controls:** Explicit policy & AI consent tracking, secret-free JSON personal data export (`GET /api/v1/auth/account/export`), and full cascading account deletion (`DELETE /api/v1/auth/account`) that verifies password credentials and purges physical resume objects from S3/local storage.
- **Monitoring & Backups:** Structured JSON Pino logs, optional Sentry Envelope reporting (`SENTRY_DSN`, `VITE_SENTRY_DSN`), React `ErrorBoundary`, ingestion worker heartbeat monitoring (`/api/health`), and automated encrypted `pg_dump` backup/restore scripts (`scripts/backup-db.sh`, `scripts/restore-db.sh`).

---

## 6. Known Limitations & Go-Live Preconditions

Review [Known Limitations](./known-limitations.md) and complete every item in [Deployment Checklist](./deployment-checklist.md) prior to inviting external beta students.
