# Likely — Architecture Overview (Phase 1 Foundation)

**Tagline:** *Your next opportunity, found.*

Likely is an Indian internship and fresher-job discovery platform built around transparent academic eligibility, resume-to-role matching, timely alerts, and **assisted applications** (where students review every requirement and submit applications themselves).

## Monorepo Layout

```text
likely/
  client/       # React + TypeScript + Vite + Tailwind CSS v4 frontend
  server/       # Express + TypeScript + Prisma + PostgreSQL + Redis/BullMQ + Socket.IO API
  ingestion/    # Python foundation for future opportunity connectors, parsers, and normalizers
  shared/       # Shared TypeScript domain and API response contracts (@likely/shared)
  docs/         # Architecture, API conventions, and database docs
```

## Phase 1 Foundation Scope

- **Frontend (`client/`):** Design system tokens, wordmark, reusable UI components (`Navbar`, `Sidebar`, `Button`, `Input`, `Card`, `Badge`, `Modal`, `LoadingState`, `EmptyState`, `Toast`), public landing page, and an interactive Workspace Preview (`/workspace`) wired to live backend endpoints.
- **Backend (`server/`):** Express 5 server with Zod-validated environment config, structured Pino logging, request ID correlation, Zod request validation middleware, centralized error handling, CORS, Socket.IO real-time foundation, BullMQ/Redis queue scaffolding, `/api/health`, and versioned `/api/v1/*` routes.
- **Database (`server/prisma/`):** PostgreSQL schema modeled with Prisma covering all 13 core domain entities, auth/onboarding metadata, source health, and job change/closure history.
- **Ingestion (`ingestion/`):** Modular Python adapters (`greenhouse`, `lever`, `ashby`, `generic_careers` with BeautifulSoup & optional Playwright), `robots.txt` + rate-limit + retry HTTP client, configurable source registry (`ingestion/config/sources.json`), normalization into the canonical `Job` schema, and integration with Express `/api/v1/ingestion/*` endpoints.

## Assisted Application Philosophy

Likely intentionally avoids automated bulk-applying. Instead, every application record tracks a student's own readiness checklist (`assistedChecklist`), selected resume (`resumeId`), and direct employer URL (`externalApplyUrl`) so students stay in complete control of submissions.
