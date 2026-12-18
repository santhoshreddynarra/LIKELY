#!/usr/bin/env bash
set -euo pipefail

# Restore and verify a PostgreSQL custom backup archive into a target database
: "${TARGET_DATABASE_URL:?TARGET_DATABASE_URL must point to the restore target database}"
DUMP_FILE="${1:-}"

if [[ -z "${DUMP_FILE}" || ! -f "${DUMP_FILE}" ]]; then
  echo "Usage: TARGET_DATABASE_URL=<postgres-url> $0 <path-to-dump-file>" >&2
  exit 1
fi

echo "Verifying archive readability: ${DUMP_FILE}"
pg_restore --list "${DUMP_FILE}" >/dev/null

echo "Restoring dump into target database..."
pg_restore \
  --dbname="${TARGET_DATABASE_URL}" \
  --clean \
  --if-exists \
  --no-owner \
  --no-acl \
  --single-transaction \
  "${DUMP_FILE}"

echo "Restore completed. Run 'DATABASE_URL=\"$TARGET_DATABASE_URL\" npx prisma migrate status' to confirm schema parity."
