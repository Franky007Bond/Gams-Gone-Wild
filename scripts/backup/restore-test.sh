#!/usr/bin/env bash
# Proves a backup can be restored (SC-015). Restores into a throw-away local Postgres container,
# prints the row counts, and deletes the container. It never touches the production database.
#   bash scripts/backup/restore-test.sh <private-key-file> [backup-file]
# Without a backup file it takes the newest one in BACKUP_DIR (default: OneDrive/Backups/gams-gone-wild).
#
# The restored data is plain text inside the container until it is removed. Run it on your own machine.
set -euo pipefail
export MSYS_NO_PATHCONV=1

fail() { echo "ERROR: $*" >&2; exit 1; }

key_file="${1:-}"
backup="${2:-}"
[ -n "$key_file" ] && [ -f "$key_file" ] || fail "Usage: bash scripts/backup/restore-test.sh <private-key-file> [backup-file]"
command -v age >/dev/null || fail "age is not installed."
docker info >/dev/null 2>&1 || fail "Docker is not running."

if [ -z "$backup" ]; then
  dir="${BACKUP_DIR:-${OneDrive:-}/Backups/gams-gone-wild}"
  backup="$(ls -1 "$dir"/gams-backup-*.dump.age 2>/dev/null | sort -r | head -n 1 || true)"
fi
[ -n "$backup" ] && [ -f "$backup" ] || fail "No backup file found."
echo "Restoring: $backup"

name="gams-restore-test-$$"
log="$(mktemp)"
trap 'docker rm -f "$name" >/dev/null 2>&1 || true; rm -f "$log"' EXIT

docker run -d --name "$name" -e POSTGRES_PASSWORD=scratch postgres:17 >/dev/null
echo -n "Waiting for the scratch database "
for _ in $(seq 1 60); do
  # The image starts Postgres twice while it initialises: wait for the second start.
  if [ "$(docker logs "$name" 2>&1 | grep -c 'ready to accept connections')" -ge 2 ]; then break; fi
  echo -n "."
  sleep 1
done
echo

psql() { docker exec -i "$name" psql -U postgres -v ON_ERROR_STOP=1 "$@"; }

# What Supabase provides and the dump refers to: the three API roles and the extensions schema.
psql -q <<'SQL'
create role anon nologin;
create role authenticated nologin;
create role service_role nologin;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists "uuid-ossp" with schema extensions;
SQL

# Errors such as "schema public already exists" are normal here; the row counts below are the proof.
age --decrypt --identity "$key_file" "$backup" \
  | docker exec -i "$name" pg_restore -U postgres --dbname=postgres --no-owner --no-privileges 2>"$log" || true
echo "pg_restore messages (last 15 lines):"
tail -n 15 "$log" || true
echo

tables="$(psql -At -F ' ' <<'SQL'
select table_name,
       (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name), false, true, '')))[1]::text::int
from information_schema.tables
where table_schema = 'public' and table_type = 'BASE TABLE'
order by 1;
SQL
)"
users="$(psql -At -c 'select count(*) from auth.users' 2>/dev/null || echo missing)"

echo "Rows per table in the restored copy:"
echo "$tables" | sed 's/^/  /'
echo "  auth.users $users"
echo

[ -n "$tables" ] || fail "No tables were restored."
[ "$users" != "missing" ] || fail "auth.users was not restored."
echo "RESTORE TEST PASSED (container removed)."
echo "Now compare the counts with the app: members = auth.users, plus a few tables you know."
