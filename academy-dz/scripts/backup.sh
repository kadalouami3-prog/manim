#!/usr/bin/env bash
# Encrypted backup of everything ACADEMY DZ stores.
#
#   BACKUP_PASSPHRASE=… scripts/backup.sh <database-url> <output-dir>
#
# Writes <output-dir>/academy-dz-backup-<UTC time>.tar.gz.gpg containing:
#   data.sql      all rows of the public and private schemas (pg_dump --data-only)
#   auth.sql      accounts: auth.users and auth.identities (password hashes, not passwords)
#   counts.txt    rows per table, checked after a restore
#   manifest.txt  time, last migration, versions
#   storage/      uploaded files (avatars, covers, resources, receipts…), only when
#                 SUPABASE_URL and SUPABASE_SECRET_KEY are set
# The table structure is not in the backup: it comes from supabase/migrations
# (restore = apply the migrations, then scripts/restore.sh).
#
# The archive is encrypted with AES-256 (gpg, symmetric) using BACKUP_PASSPHRASE,
# because backups may be stored as GitHub artifacts of a public repository.
# Without the passphrase a backup cannot be restored: keep it in a password manager.
#
# pg_dump must be at least as new as the server. If the local one is older,
# it runs from the Docker image PG_IMAGE (default postgres:17-alpine).
set -euo pipefail

usage() { sed -n '2,25p' "$0" | sed 's/^# \{0,1\}//'; exit 2; }
[ $# -eq 2 ] || usage
DB_URL="$1"
OUT_DIR="$2"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

if [ -z "${BACKUP_PASSPHRASE:-}" ] || [ "${#BACKUP_PASSPHRASE}" -lt 16 ]; then
  echo "BACKUP_PASSPHRASE must be set and at least 16 characters long." >&2
  exit 2
fi

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$OUT_DIR" "$WORK/backup"

server_major="$(psql "$DB_URL" -Atqc "select current_setting('server_version_num')::int / 10000")"
local_major="$( (pg_dump --version 2>/dev/null || echo 0) | grep -oE '[0-9]+' | head -1)"
pg_dump_run() {
  if [ "${local_major:-0}" -ge "$server_major" ]; then
    pg_dump "$@"
  else
    docker run --rm --network host --entrypoint pg_dump "${PG_IMAGE:-postgres:17-alpine}" "$@"
  fi
}

echo "Dumping data (server PostgreSQL $server_major)…"
common=(--data-only --no-owner --no-privileges --dbname "$DB_URL")
pg_dump_run "${common[@]}" --schema=public --schema=private > "$WORK/backup/data.sql"
pg_dump_run "${common[@]}" --table=auth.users --table=auth.identities > "$WORK/backup/auth.sql"

# Rows per table, counted in the dump itself (one COPY line per row), so the
# restore check compares against exactly what was saved.
count_rows() { awk '/^COPY /{t=$2; n=0; on=1; next} on && /^\\\.$/{print t, n; on=0; next} on{n++}' "$@"; }
count_rows "$WORK/backup/auth.sql" "$WORK/backup/data.sql" > "$WORK/backup/counts.txt"
{
  echo "created_at=$STAMP"
  echo "last_migration=$(psql "$DB_URL" -Atqc "select coalesce(max(version), 'none') from supabase_migrations.schema_migrations")"
  echo "server_version=$(psql "$DB_URL" -Atqc "show server_version")"
  echo "tables=$(wc -l < "$WORK/backup/counts.txt")"
} > "$WORK/backup/manifest.txt"

if [ -n "${SUPABASE_URL:-}" ] && [ -n "${SUPABASE_SECRET_KEY:-}" ]; then
  echo "Copying uploaded files…"
  node "$ROOT/scripts/storage-backup.mjs" download "$WORK/backup/storage"
else
  echo "SUPABASE_URL / SUPABASE_SECRET_KEY not set: uploaded files are not included."
fi

FILE="$OUT_DIR/academy-dz-backup-$STAMP.tar.gz.gpg"
tar -C "$WORK" -czf - backup |
  gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-fd 3 \
    --symmetric --cipher-algo AES256 --s2k-digest-algo SHA512 --s2k-count 65011712 \
    --output "$FILE" 3<<<"$BACKUP_PASSPHRASE"

echo "Backup written: $FILE ($(du -h "$FILE" | cut -f1))"
cat "$WORK/backup/manifest.txt"
