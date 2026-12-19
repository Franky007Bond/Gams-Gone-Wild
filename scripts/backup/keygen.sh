#!/usr/bin/env bash
# One-time setup of the backup key pair (SC-015). Run once:  bash scripts/backup/keygen.sh
#   - the PUBLIC key goes to scripts/backup/recipient.txt (safe to commit; it can only encrypt)
#   - the PRIVATE key goes to a file you then move into your password manager
# Anyone holding the private key can read every backup, and without it no backup can be restored.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
recipient_file="$here/recipient.txt"
key_file="${1:-$HOME/gams-backup-key.txt}"

command -v age-keygen >/dev/null || {
  echo "age is not installed. In PowerShell run: winget install FiloSottile.age (then open a new terminal)." >&2
  exit 1
}
[ ! -e "$key_file" ] || { echo "Refusing to overwrite $key_file" >&2; exit 1; }
[ ! -s "$recipient_file" ] || { echo "Refusing to overwrite $recipient_file (a key is already set up)." >&2; exit 1; }

age-keygen -o "$key_file" 2>/dev/null
public="$(grep -o 'age1[a-z0-9]*' "$key_file" | head -n 1)"
[ -n "$public" ] || { echo "Could not read the public key from $key_file" >&2; exit 1; }
printf '%s\n' "$public" >"$recipient_file"

cat <<EOF

Done.
  Public key  (committed):  $recipient_file
  Private key (SECRET):     $key_file

Next:
  1. Copy the whole content of $key_file into your password manager (secure note).
  2. Delete $key_file, or keep it only on a disk that is not synced to OneDrive.
     You need it again only for scripts/backup/restore-test.sh and a real restore.
  3. Commit scripts/backup/recipient.txt in a PR.
EOF
