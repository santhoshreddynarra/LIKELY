# Likely — Production Deployment Checklist (Controlled India Beta)

## Target Architecture

- **Frontend:** Vercel (`client/vercel.json`)
- **Node API + Real-Time + Queue Worker:** Render Web Service (`render.yaml` → `likely-api`)
- **Python Ingestion Background Worker:** Render Worker Service (`render.yaml` → `likely-ingestion-worker`)
- **PostgreSQL:** Managed PostgreSQL (Render `likely-postgres`, SSL enabled, PITR enabled)
- **Redis:** Managed Redis (Render `likely-redis`, `noeviction` policy for BullMQ)
- **Private Resume Object Storage:** Private S3-compatible bucket (AWS S3 `ap-south-1` or Cloudflare R2)

---

## Pre-Deployment Checklist

- [ ] **1. DNS & Origins**
  - Configure custom domains under a shared root where possible (recommended: `https://likely.in` on Vercel and `https://api.likely.in` on Render) to avoid strict third-party cookie restrictions.
  - Set `CORS_ORIGINS` and `SOCKET_CORS_ORIGIN` on `likely-api` to exact frontend origins (no wildcard `*`).
- [ ] **2. Secret Management**
  - Generate cryptographically random `JWT_SECRET` (≥ 64 chars) and `INGESTION_API_KEY` (≥ 32 chars).
  - Never commit `.env` files; verify `.gitignore` excludes `.env*` and `.storage/`.
  - Set `COOKIE_SECURE=true`, `COOKIE_SAME_SITE=none` (or `lax` + `COOKIE_DOMAIN=.likely.in` if sharing custom parent domain), and `TRUST_PROXY=1`.
- [ ] **3. Database & Migrations**
  - Verify `DATABASE_URL` includes `?sslmode=require`.
  - Confirm `preDeployCommand` executes `npm run db:migrate:deploy --workspace=server`.
  - Run initial backup verification test (`./scripts/backup-db.sh`) and confirm PITR is active.
- [ ] **4. Private S3 Resume Storage**
  - Provision private S3 bucket (`S3_BUCKET`, `S3_REGION=ap-south-1`) with **Block All Public Access = ON**, **Bucket Versioning = ON**, and **Default Encryption = AES256**.
  - Set `STORAGE_PROVIDER=s3` and least-privilege IAM credentials (`s3:PutObject`, `s3:GetObject`, `s3:DeleteObject` scoped strictly to `resumes/*`).
- [ ] **5. Redis, Alerts & Error Tracking**
  - Connect managed `REDIS_URL` to `likely-api`.
  - Configure `SENTRY_DSN` (backend) and `VITE_SENTRY_DSN` (Vercel) for production exception telemetry.
  - Configure verified transactional `SMTP_*` domain (SPF/DKIM/DMARC) and `TELEGRAM_BOT_TOKEN` for opt-in alerts.
- [ ] **6. Python Ingestion Worker (`likely-ingestion-worker`)**
  - Deploy background worker running `python -m ingestion.worker --interval-minutes 360`.
  - Set `LIKELY_API_URL=https://<api-host>/api` and shared `INGESTION_API_KEY`.
- [ ] **7. Admin Account Provisioning**
  - Register initial operator account cleanly, promote via controlled SQL (`UPDATE "User" SET role='ADMIN' WHERE email='...'`), and verify `/admin` renders metrics & redacted configs.
- [ ] **8. Post-Deploy Smoke Checks**
  - [ ] `GET /api/health` returns `200`, `database: "up"`, `redis: "up"`, `ingestionWorker: "up"`, `monitoring.rateLimitingEnabled: true`.
  - [ ] Registration enforces privacy consent checkbox and sets `HttpOnly` + `Secure` session cookie.
  - [ ] Private resume upload, preview, review, download, and account deletion succeed and delete S3 objects.
  - [ ] End-to-end ingestion cycle posts a test listing, computes match score, delivers real-time alert, and supports assisted application tracking.
