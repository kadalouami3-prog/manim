#!/usr/bin/env bash
# Restores a backup made by scripts/backup.sh.
#
#   BACKUP_PASSPHRASE=… scripts/restore.sh <backup.tar.gz.gpg> <target-database-url> [--yes]
#
# The target must already have the tables: a new Supabase project gets them
# from supabase/setup/all-migrations.sql (or the "deploy database migrations"
# workflow). The target must be at the backup's migration or newer.
#
# REPLACES every row of the public and private schemas and the accounts
# (auth.users, auth.identities) of the target, in one transaction: if any step
# fails, nothing changes. Then checks the row count of every table against the
# backup and exits 1 on any difference.
# Uploaded files are put back when SUPABASE_URL and SUPABASE_SECRET_KEY of the
# target project are set.
# Without --yes it asks you to type RESTORE first.
set -euo pipefail

usage() { sed -n '2,17p' "$0" | sed 's/^# \{0,1\}//'; exit 2; }
[ $# -ge 2 ] || usage
FILE="$1"
DB_URL="$2"
YES="${3:-}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
[ -f "$FILE" ] || { echo "No such file: $FILE" >&2; exit 2; }
[ -n "${BACKUP_PASSPHRASE:-}" ] || { echo "BACKUP_PASSPHRASE is not set." >&2; exit 2; }

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

echo "Decrypting…"
if ! gpg --batch --quiet --pinentry-mode loopback --passphrase-fd 3 --decrypt "$FILE" 3<<<"$BACKUP_PASSPHRASE" | tar -C "$WORK" -xzf -; then
  echo "Could not decrypt: wrong passphrase or damaged file." >&2
  exit 1
fi
B="$WORK/backup"
cat "$B/manifest.txt"

backup_version="$(sed -n 's/^last_migration=//p' "$B/manifest.txt")"
target_version="$(psql "$DB_URL" -Atqc "select coalesce(max(version), '') from supabase_migrations.schema_migrations" 2>/dev/null || true)"
if [ -z "$target_version" ]; then
  echo "The target has no migrations: create the tables first (supabase/setup/all-migrations.sql)." >&2
  exit 1
fi
if [[ "$target_version" < "$backup_version" ]]; then
  echo "The target is at migration $target_version but the backup needs $backup_version: apply the newer migrations first." >&2
  exit 1
fi

host="$(sed -E 's#^[a-z]+://([^:@/]+(:[^@/]*)?@)?([^/:?]+).*#\3#' <<<"$DB_URL")"
if [ "$YES" != "--yes" ]; then
  echo "This REPLACES all data in the database on $host."
  read -r -p "Type RESTORE to continue: " answer
  [ "$answer" = "RESTORE" ] || { echo "Cancelled."; exit 1; }
fi

cat > "$WORK/restore.sql" <<SQL
\\set ON_ERROR_STOP on
begin;
-- Load rows as they were: no triggers (sign-up, points, audit…) and no
-- foreign-key checks while tables are filled in dump order.
set local session_replication_role = replica;
do \$\$ begin
  execute (
    select 'truncate table ' || string_agg(format('%I.%I', schemaname, tablename), ', ') || ' cascade'
      from pg_tables where schemaname in ('public', 'private')
  );
  begin
    truncate table auth.users, auth.identities cascade;
  exception when insufficient_privilege then
    -- Hosted projects may refuse TRUNCATE on auth tables: delete instead,
    -- with foreign keys active so sessions and identities go too.
    set local session_replication_role = origin;
    delete from auth.users;
    set local session_replication_role = replica;
  end;
end \$\$;
\\i $B/auth.sql
\\i $B/data.sql
commit;
SQL

echo "Restoring into $host…"
psql "$DB_URL" -q -X -f "$WORK/restore.sql" > "$WORK/restore.log" 2>&1 || { tail -20 "$WORK/restore.log" >&2; exit 1; }

echo "Checking row counts…"
query="$(awk '{printf "%sselect %s as t, count(*) as n from %s", (NR>1 ? " union all " : ""), "'"'"'" $1 "'"'"'", $1}' "$B/counts.txt")"
psql "$DB_URL" -Atq -F ' ' -c "$query" | sort > "$WORK/after.txt"
sort "$B/counts.txt" > "$WORK/before.txt"
if ! diff -u "$WORK/before.txt" "$WORK/after.txt" > "$WORK/diff.txt"; then
  echo "Row counts differ from the backup (- backup, + restored):" >&2
  grep '^[-+][a-z]' "$WORK/diff.txt" >&2
  exit 1
fi
echo "All $(wc -l < "$WORK/before.txt") tables match the backup ($(awk '{s+=$2} END {print s}' "$WORK/before.txt") rows)."

if [ -d "$B/storage" ]; then
  if [ -n "${SUPABASE_URL:-}" ] && [ -n "${SUPABASE_SECRET_KEY:-}" ]; then
    node "$ROOT/scripts/storage-backup.mjs" upload "$B/storage"
  else
    echo "The backup has uploaded files: set SUPABASE_URL and SUPABASE_SECRET_KEY of the target to restore them."
  fi
fi
psql "$DB_URL" -q -c "notify pgrst, 'reload schema'"
echo "Restore complete. Everyone must sign in again."
