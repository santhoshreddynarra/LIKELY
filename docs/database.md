# Likely — Database Schema & Migration Guide

Likely uses **PostgreSQL** managed via **Prisma ORM** (`server/prisma/schema.prisma`).

## Phase 1 Domain Entities

1. **User** — Student/admin account identity and verification state.
2. **StudentProfile** — Indian academic context (`collegeName`, `degree`, `branch`, `graduationYear`, `cgpa`, `activeBacklogs`, `skills`).
3. **Resume** — Uploaded resume metadata, extracted text, parsed skills, and primary flag.
4. **Company** — Employer metadata (`slug`, `industry`, `headquarters`, `isVerified`).
5. **JobSource** — Upstream career-page, ATS feed, or curated source registry.
6. **Job** — Canonical internship/fresher role with INR stipend or LPA CTC, eligibility constraints, and deadlines.
7. **JobSkill** — Normalized skills linked to each opportunity.
8. **SavedJob** — Student bookmarks with private notes.
9. **Application** — Assisted application state (`SAVED`, `REVIEWING`, `READY_TO_SUBMIT`, `SUBMITTED`, etc.) and student review checklist.
10. **Notification** — Match, deadline, and system alerts.
11. **UserPreference** — Preferred role types, work modes, cities, compensation floors, and digest cadence.
12. **FetchRun** — Ingestion execution log per `JobSource`.
13. **JobHistory** — Audit trail of opportunity changes, expirations, and reopenings.

## Migration Commands

From the repository root:

```bash
# Generate Prisma Client
npm run db:generate

# Create and apply a local development migration
npm run db:migrate --workspace=server -- --name init

# Apply existing migrations in CI / production
npm run db:migrate:deploy --workspace=server

# Seed sample development opportunities
npm run db:seed
```
