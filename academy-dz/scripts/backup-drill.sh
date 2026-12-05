#!/usr/bin/env bash
# Restore drill on the LOCAL stack: proves that a backup really comes back.
#
#   bash scripts/backup-drill.sh
#
#  1. creates an account with a known password and an uploaded file,
#  2. makes an encrypted backup (scripts/backup.sh),
#  3. simulates a disaster: deletes the whole database and all files and
#     starts a fresh one from the migrations (scripts/db-local.sh reset),
#  4. restores the backup (scripts/restore.sh), which checks every table,
#  5. signs in with that account and downloads its file again.
# Runs in CI after the end-to-end tests. Never touches anything but the local stack.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
STACK="$ROOT/supabase/local"
# shellcheck disable=SC1091
set -a; source "$STACK/local-stack.env"; set +a
DB_URL="postgresql://postgres:${POSTGRES_PASSWORD}@127.0.0.1:54322/postgres"
API="http://127.0.0.1:54321"
export SUPABASE_URL="$API" SUPABASE_SECRET_KEY="$SERVICE_ROLE_KEY"
export BACKUP_PASSPHRASE="local-drill-passphrase-not-a-secret"
# pg_dump 17 from the image the local stack already runs (no extra download).
export PG_IMAGE="${PG_IMAGE:-$(grep -oE 'supabase/postgres:[^[:space:]]+' "$STACK/docker-compose.yml" | head -1)}"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
auth=(-H "apikey: $SERVICE_ROLE_KEY" -H "Authorization: Bearer $SERVICE_ROLE_KEY")

echo "== 1. Account and file to find again"
email="drill-$(date +%s)@example.com"
password="Drill-Password-2026"
user_id="$(curl -sS --fail-with-body "${auth[@]}" -H 'content-type: application/json' \
  -d "{\"email\":\"$email\",\"password\":\"$password\",\"email_confirm\":true,\"user_metadata\":{\"full_name\":\"Drill\"}}" \
  "$API/auth/v1/admin/users" | node -pe 'JSON.parse(require("fs").readFileSync(0)).id')"
# A 1×1 PNG (the avatars bucket accepts images only).
base64 -d > "$WORK/file.png" <<<"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="
curl -sS --fail-with-body "${auth[@]}" -H 'content-type: image/png' --data-binary "@$WORK/file.png" \
  "$API/storage/v1/object/avatars/$user_id/drill.png" > /dev/null
echo "account $email, file avatars/$user_id/drill.png"

sign_in() {
  curl -s -o /dev/null -w '%{http_code}' -H "apikey: $ANON_KEY" -H 'content-type: application/json' \
    -d "{\"email\":\"$email\",\"password\":\"$password\"}" "$API/auth/v1/token?grant_type=password"
}

echo "== 2. Backup"
bash "$ROOT/scripts/backup.sh" "$DB_URL" "$WORK/out"
backup="$(ls "$WORK"/out/*.tar.gz.gpg)"

echo "== 3. Disaster: fresh empty database"
bash "$ROOT/scripts/db-local.sh" reset > /dev/null
[ "$(sign_in)" = "400" ] || { echo "The account still exists after the reset: the drill would prove nothing." >&2; exit 1; }
echo "database and files deleted, account gone"

echo "== 4. Restore"
bash "$ROOT/scripts/restore.sh" "$backup" "$DB_URL" --yes

echo "== 5. Everything is back"
[ "$(sign_in)" = "200" ] || { echo "The restored account cannot sign in." >&2; exit 1; }
curl -sS --fail-with-body "${auth[@]}" "$API/storage/v1/object/avatars/$user_id/drill.png" -o "$WORK/back.png"
cmp -s "$WORK/file.png" "$WORK/back.png" || { echo "The restored file differs." >&2; exit 1; }
echo "account signs in with its password; uploaded file identical"
echo "Restore drill passed."
