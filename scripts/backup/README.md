# Database backup (SC-015)

Manual weekly process run by the project owner. The dump is encrypted on your machine before it lands in OneDrive, so OneDrive only holds ciphertext.

| Script            | Purpose                                                                   |
| ----------------- | ------------------------------------------------------------------------- |
| `keygen.sh`       | One-time: creates the key pair, writes the public key to `recipient.txt`. |
| `backup.sh`       | Weekly: dump, encrypt, save, keep the newest 4.                           |
| `restore-test.sh` | Proves a backup restores, in a throw-away local Postgres.                 |

## One-time setup

1. Install Docker Desktop and age (`winget install FiloSottile.age`). Open a new terminal.
2. `bash scripts/backup/keygen.sh`, then move the private key into your password manager and delete the file. Commit `recipient.txt` in a PR.
3. In Supabase, copy the **session pooler** connection string (Connect, port 5432). The direct host is IPv6-only and fails in Docker.

## Every week

```bash
bash scripts/backup/backup.sh
```

It asks for the connection string (hidden input) and writes `gams-backup-YYYY-MM-DD.dump.age` to `OneDrive/Backups/gams-gone-wild`. Override with `BACKUP_DIR`. Older files beyond `BACKUP_KEEP` (default 4) are deleted.

## Before launch: prove the restore

```bash
bash scripts/backup/restore-test.sh <private-key-file>
```

Compare the printed row counts and `auth.users` with the app. Then fill the Backups row of the SC-015 record.

## What is and is not in a backup

- Included: schemas `public` (all app data) and `auth` (member accounts).
- Excluded: auth sessions and tokens. Restored members sign in again by magic link.
- Not included: Vercel and Supabase settings, secrets, content in Git.

## Limits

- A real restore into a new Supabase project needs more than this test (Supabase roles, extensions, Auth settings). Write that runbook when you first need it, or test it once on a spare free project.
- Deleted members stay in older backups until they rotate out (4 weeks by default). OneDrive's recycle bin adds more time.
