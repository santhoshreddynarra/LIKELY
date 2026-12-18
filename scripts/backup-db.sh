#!/usr/bin/env bash
set -euo pipefail

# Automated PostgreSQL logical backup script for Likely (Beta/Production)
# Requires: pg_dump, awscli (optional when uploading encrypted dumps to S3)

: "${DATABASE_URL:?DATABASE_URL environment variable must be set}"

TIMESTAMP_UTC="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP_DIR="${BACKUP_DIR:-./.backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
DUMP_FILE="${BACKUP_DIR}/likely_${TIMESTAMP_UTC}.dump"

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] Starting pg_dump -> ${DUMP_FILE}"
pg_dump \
  --dbname="${DATABASE_URL}" \
  --format=custom \
  --compress=9 \
  --no-owner \
  --no-acl \
  --file="${DUMP_FILE}"

# Verify backup archive integrity cleanly before uploading
pg_restore --list "${DUMP_FILE}" >/dev/null
echo "Verified dump table-of-contents: ${DUMP_FILE}"

if [[ -n "${BACKUP_S3_BUCKET:-}" ]]; then
  S3_PREFIX="${BACKUP_S3_PREFIX:-postgres-backups}"
  TARGET_URI="s3://${BACKUP_S3_BUCKET}/${S3_PREFIX}/likely_${TIMESTAMP_UTC}.dump"
  echo "Uploading encrypted backup to ${TARGET_URI}"
  AWS_ARGS=(--sse AES256)
  if [[ -n "${BACKUP_S3_ENDPOINT:-}" ]]; then
    AWS_ARGS+=(--endpoint-url "${BACKUP_S3_ENDPOINT}")
  fi
  aws s3 cp "${DUMP_FILE}" "${TARGET_URI}" "${AWS_ARGS[@]}"
fi

find "${BACKUP_DIR}" -type f -name 'likely_*.dump' -mtime +"${RETENTION_DAYS}" -delete
echo "Backup complete (${DUMP_FILE})"
