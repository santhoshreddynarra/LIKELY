# Likely — Database Backup & Disaster Recovery Strategy

## Objectives

- **RPO (Recovery Point Objective):** ≤ 5 minutes via Managed PostgreSQL Point-in-Time Recovery (PITR) + ≤ 24 hours via daily logical snapshots.
- **RTO (Recovery Time Objective):** ≤ 30 minutes for production PostgreSQL restoration.

## Layer 1 — Managed PostgreSQL Continuous Backups (Primary)

On Render Managed PostgreSQL (`likely-postgres` in `render.yaml`) or equivalent managed provider:
1. Enable **automatic daily snapshots** and **Point-in-Time Recovery (PITR / WAL archiving)** with minimum 7–14 days retention for Beta.
2. Restrict database ingress to internal private networking (`likely-api`) + TLS (`?sslmode=require`) for admin maintenance.

## Layer 2 — Automated Offsite Logical Backups (`scripts/backup-db.sh`)

Run `scripts/backup-db.sh` nightly via CI/Render Cron against a read-only or primary connection string:
- Exports a compressed PostgreSQL custom archive (`pg_dump --format=custom --compress=9 --no-owner --no-acl`).
- Verifies archive readability immediately with `pg_restore --list`.
- Encrypts and uploads dumps to a separate private S3 bucket using `--sse AES256` (`BACKUP_S3_BUCKET`).
- Prunes local temporary archives older than `BACKUP_RETENTION_DAYS` (default: 14 days).

## Layer 3 — Resume Binary Backups

Private student resumes stored in S3 (`STORAGE_PROVIDER=s3`) must have:
- **Public Access Block:** All 4 AWS S3 / R2 public access blocks enabled.
- **Bucket Versioning:** Enabled so accidental deletions remain recoverable for 30 days.
- **Server-Side Encryption:** Default bucket encryption (`SSE-S3` / `AES256` or KMS).

## Restore Verification Drill (`scripts/restore-db.sh`)

Verify backups weekly into a disposable staging database:

```bash
export TARGET_DATABASE_URL="postgresql://user:pass@staging-host:5432/likely_staging?sslmode=require"
./scripts/restore-db.sh ./.backups/likely_20261218T180000Z.dump

cd server
DATABASE_URL="$TARGET_DATABASE_URL" npx prisma migrate status
```
