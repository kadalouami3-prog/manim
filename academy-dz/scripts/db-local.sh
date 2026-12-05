#!/usr/bin/env bash
# Manage the local Supabase-compatible stack used for development and tests.
#   scripts/db-local.sh up       start the stack and apply all migrations
#   scripts/db-local.sh down     stop the stack and delete its data
#   scripts/db-local.sh reset    down + up (fresh database)
#   scripts/db-local.sh migrate  apply migrations that have not run yet
#   scripts/db-local.sh psql     open a psql shell as the postgres role
#   DB_SETUP=bundle scripts/db-local.sh up   apply the single-file bundle instead
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
STACK="$ROOT/supabase/local"
ENV_FILE="$STACK/local-stack.env"
# shellcheck disable=SC1090
set -a; source "$ENV_FILE"; set +a

COMPOSE=(docker compose --env-file "$ENV_FILE" -f "$STACK/docker-compose.yml")
DB_URL="postgresql://postgres:${POSTGRES_PASSWORD}@127.0.0.1:54322/postgres"

wait_for() {
  local what="$1" cmd="$2" tries=90
  until eval "$cmd" >/dev/null 2>&1; do
    tries=$((tries - 1))
    if [ "$tries" -le 0 ]; then
      echo "Timed out waiting for $what" >&2
      "${COMPOSE[@]}" logs --tail=50 >&2 || true
      exit 1
    fi
    sleep 1
  done
}

migrate() {
  psql "$DB_URL" -v ON_ERROR_STOP=1 -q <<'SQL'
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (
  version text primary key, name text, statements text[]
);
SQL
  for file in "$ROOT"/supabase/migrations/*.sql; do
    local base version name
    base="$(basename "$file" .sql)"
    version="${base%%_*}"
    name="${base#*_}"
    if [ "$(psql "$DB_URL" -tAq -c "select 1 from supabase_migrations.schema_migrations where version = '$version'")" = "1" ]; then
      continue
    fi
    echo "Applying $base"
    psql "$DB_URL" -v ON_ERROR_STOP=1 -q --single-transaction -f "$file"
    psql "$DB_URL" -q -c "insert into supabase_migrations.schema_migrations (version, name) values ('$version', '$name')"
  done
  # Ask PostgREST to reload its schema cache.
  psql "$DB_URL" -q -c "notify pgrst, 'reload schema'"
}

case "${1:-up}" in
  up)
    "${COMPOSE[@]}" up -d
    wait_for "database" "pg_isready -h 127.0.0.1 -p 54322 -U postgres"
    wait_for "auth schema" "psql '$DB_URL' -tAc \"select 1 from information_schema.columns where table_schema='auth' and table_name='users' and column_name='is_anonymous'\" | grep -q 1"
    wait_for "storage schema" "psql '$DB_URL' -tAc \"select 1 from information_schema.columns where table_schema='storage' and table_name='buckets' and column_name='allowed_mime_types'\" | grep -q 1"
    if [ "${DB_SETUP:-migrations}" = "bundle" ]; then
      # Same path as the phone setup: one paste of supabase/setup/all-migrations.sql.
      echo "Applying supabase/setup/all-migrations.sql"
      psql "$DB_URL" -v ON_ERROR_STOP=1 -q -f "$ROOT/supabase/setup/all-migrations.sql"
    else
      migrate
    fi
    wait_for "API gateway" "curl -sf http://127.0.0.1:54321/auth/v1/health"
    echo "Local stack ready:"
    echo "  API:      http://127.0.0.1:54321   (NEXT_PUBLIC_SUPABASE_URL)"
    echo "  Database: $DB_URL"
    echo "  Emails:   http://127.0.0.1:54324   (Mailpit inbox)"
    ;;
  down)
    "${COMPOSE[@]}" down -v --remove-orphans
    ;;
  reset)
    "$0" down
    "$0" up
    ;;
  migrate)
    migrate
    ;;
  psql)
    exec psql "$DB_URL"
    ;;
  *)
    echo "Usage: $0 {up|down|reset|migrate|psql}" >&2
    exit 2
    ;;
esac
