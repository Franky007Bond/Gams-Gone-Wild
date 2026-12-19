#!/usr/bin/env bash
# Weekly encrypted database backup (SC-015). Run by the project owner:  bash scripts/backup/backup.sh
#
# Dumps the database (schemas public and auth), encrypts it with the public key in recipient.txt, and
# writes only the encrypted file to the backup folder. The unencrypted dump is never written to disk.
# Keeps the newest BACKUP_KEEP files (default 4) so deleted members age out of the backups.
#
# Needs: Docker running, and age (winget install FiloSottile.age).
# Settings (environment variables):
#   SUPABASE_DB_URL  Session pooler connection string of the production project (asked for if unset;
#                    use the pooler URL, port 5432: the direct host is IPv6-only and fails in Docker).
#   BACKUP_DIR       Target folder. Default: Backups/gams-gone-wild inside your OneDrive folder.
#   BACKUP_KEEP      How many backups to keep. Default 4.
set -euo pipefail
export MSYS_NO_PATHCONV=1 # Git Bash must not rewrite Docker arguments that look like paths

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
recipient_file="$here/recipient.txt"
keep="${BACKUP_KEEP:-4}"
dir="${BACKUP_DIR:-}"
if [ -z "$dir" ] && [ -n "${OneDrive:-}" ]; then dir="$OneDrive/Backups/gams-gone-wild"; fi

fail() { echo "ERROR: $*" >&2; exit 1; }

command -v age >/dev/null || fail "age is not installed (winget install FiloSottile.age, then open a new terminal)."
command -v docker >/dev/null || fail "Docker is not installed."
docker info >/dev/null 2>&1 || fail "Docker is not running. Start Docker Desktop and retry."
[ -n "$dir" ] || fail "Set BACKUP_DIR (no OneDrive folder found)."
[ -s "$recipient_file" ] || fail "No public key. Run: bash scripts/backup/keygen.sh"
recipient="$(grep -E '^age1[a-z0-9]+$' "$recipient_file" | head -n 1 || true)"
[ -n "$recipient" ] || fail "$recipient_file does not contain an age public key."

if [ -z "${SUPABASE_DB_URL:-}" ]; then
  read -rsp "Supabase session pooler URL (input hidden): " SUPABASE_DB_URL
  echo
fi
case "$SUPABASE_DB_URL" in
  postgres://* | postgresql://*) ;;
  *) fail "SUPABASE_DB_URL must start with postgres:// or postgresql://" ;;
esac
export SUPABASE_DB_URL

mkdir -p "$dir"
out="$dir/gams-backup-$(date -u +%Y-%m-%d).dump.age"
partial="$out.partial"
trap 'rm -f "$partial"' EXIT

echo "Dumping and encrypting to $out ..."
# Sessions and tokens are not worth keeping: restored members simply sign in again by magic link.
# The URL goes in through the environment so it never shows up in a process list.
docker run --rm -e SUPABASE_DB_URL postgres:17 sh -c '
  pg_dump --format=custom --no-owner --no-privileges \
    --schema=public --schema=auth \
    --exclude-table-data="auth.sessions" \
    --exclude-table-data="auth.refresh_tokens" \
    --exclude-table-data="auth.one_time_tokens" \
    --exclude-table-data="auth.flow_state" \
    "$SUPABASE_DB_URL"
' | age --recipient "$recipient" --output "$partial"

size="$(wc -c <"$partial" | tr -d ' ')"
[ "$size" -gt 10000 ] || fail "The backup is only $size bytes: something went wrong. Nothing was kept."
mv -f "$partial" "$out"
echo "OK: $out ($size bytes, encrypted)"

# Retention: delete everything but the newest $keep backups.
count=0
while IFS= read -r file; do
  count=$((count + 1))
  if [ "$count" -gt "$keep" ]; then
    rm -f -- "$file"
    echo "Removed old backup: $(basename "$file")"
  fi
done < <(ls -1 "$dir"/gams-backup-*.dump.age 2>/dev/null | sort -r)

echo
echo "Reminder: OneDrive keeps deleted files in its recycle bin for a while. Check the restore"
echo "works at least once before launch:  bash scripts/backup/restore-test.sh <private-key-file>"
