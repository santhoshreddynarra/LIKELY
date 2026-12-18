# Likely — API Conventions

## Versioning Convention

- **Platform health check:** `GET /api/health` (unversioned infrastructure probe)
- **Versioned domain endpoints:** `/api/v1/*`:
  - `GET /api/v1/health`
  - `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`, `GET /api/v1/auth/me`, `GET/PATCH /api/v1/auth/privacy`, `GET /api/v1/auth/account/export`, `DELETE /api/v1/auth/account`
  - `GET /api/v1/profile`, `PUT /api/v1/profile`, `PATCH /api/v1/profile`
  - `GET /api/v1/jobs` (filters: `search`, `opportunityType`, `workMode`, `gradYear`, `degree`, `branch`, `location`, `skills`, `minStipendInr`, `minCtcLpa`, `hasCompensation`, `postedWithinDays`, `savedOnly`, `sort=recent|relevance`, `page`, `limit`), `GET /api/v1/jobs/:identifier`
  - `GET /api/v1/saved-jobs`, `POST /api/v1/saved-jobs/:jobId`, `DELETE /api/v1/saved-jobs/:jobId` (session-authenticated)
  - `GET /api/v1/resumes`, `POST /api/v1/resumes` (multipart `file` `.pdf`/`.docx`, optional `title`, `isPrimary`), `GET /api/v1/resumes/:id`, `PATCH /api/v1/resumes/:id`, `GET /api/v1/resumes/:id/download`, `DELETE /api/v1/resumes/:id` (owner-scoped, session-authenticated)
  - `GET /api/v1/matches/recommended` (`limit`, `page`, `eligibility`, `includeIneligible`, `opportunityType`, `workMode`), `GET /api/v1/matches/jobs/:identifier`, `POST /api/v1/matches/recalculate` (session-authenticated, backed by PostgreSQL `JobMatch` cache)
  - `GET /api/v1/alerts/notifications` (`page`, `limit`, `unreadOnly`), `PATCH /api/v1/alerts/notifications/:id/read`, `POST /api/v1/alerts/notifications/read-all`, `GET/PATCH /api/v1/alerts/preferences`, `GET/POST/PATCH/DELETE /api/v1/alerts/saved-searches` (session-authenticated)
  - `GET /api/v1/applications` (`status`), `POST /api/v1/applications/prepare`, `GET/PATCH/DELETE /api/v1/applications/:id`, `PATCH /api/v1/applications/:id/answers`, `POST /api/v1/applications/:id/questions` (owner-scoped, session-authenticated; enforces manual confirmation before `APPLIED`)
  - `GET /api/v1/admin/overview`, `GET /api/v1/admin/sources`, `PATCH /api/v1/admin/sources/:id`, `POST /api/v1/admin/sources/:id/retry`, `GET /api/v1/admin/fetch-runs`, `GET /api/v1/admin/jobs`, `GET /api/v1/admin/jobs/:id`, `PATCH /api/v1/admin/jobs/:id/review`, `GET /api/v1/admin/audit-logs` (`ADMIN` role required; secret/credential redaction + immutable `AdminAuditLog` trail)
  - `GET /api/v1/ingestion/sources`, `GET /api/v1/ingestion/runs`, `GET /api/v1/ingestion/worker-status`
  - `POST /api/v1/ingestion/sources/sync`, `POST /api/v1/ingestion/ingest`, `POST /api/v1/ingestion/heartbeat` (service-token protected via `X-Ingestion-Token`)

New breaking API changes will be introduced under `/api/v2/*` while preserving `/api/v1/*` compatibility.

## Standard Response Envelope

All responses implement the contracts exported by `@likely/shared`:

### Success Response
```json
{
  "success": true,
  "data": {},
  "meta": {
    "page": 1,
    "limit": 12,
    "total": 4,
    "totalPages": 1
  },
  "requestId": "5d29a4f8-..."
}
```

### Error Response
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": [
      {
        "location": "query",
        "path": "limit",
        "message": "Number must be less than or equal to 50"
      }
    ]
  },
  "requestId": "5d29a4f8-..."
}
```

## Request Validation & Correlation

- Every incoming request receives an `X-Request-Id` response header (reusing an incoming `X-Request-Id` header if supplied or generating a UUID).
- Route `body`, `query`, and `params` are validated via `validateRequest` using Zod schemas prior to controller execution.

## Authentication & Sessions

- Authentication issues a signed JWT stored inside an `HttpOnly`, `SameSite=Lax` cookie (`likely_session` by default; `Secure` in production).
- Tokens and password hashes are never returned in JSON API payloads.
- Protected routes require a valid session cookie enforced by `requireAuth` middleware.
- Administrator endpoints enforce `role === "ADMIN"` via `requireAdmin` (returning `403 FORBIDDEN` for non-admin sessions) and sanitize all source configs and run metadata so secrets/credentials are never exposed.
