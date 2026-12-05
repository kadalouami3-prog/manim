# Backups and restoring

Everything here works from a phone browser: GitHub and Supabase pages only.

## What is saved

Every night at 02:17 (Algeria time) the GitHub workflow **"ACADEMY DZ —
encrypted backup"** makes one file with:

- all the platform's data (users' profiles, courses, lessons, questions,
  exams and answers, progress, points, payments, invoices, settings…),
- the accounts (e-mail and an encrypted form of the password: nobody can read
  passwords, and after a restore everyone signs in with the same password),
- the uploaded files (avatars, course covers, lesson files, exam papers,
  payment receipts), when the Storage secrets below are set.

The file is **encrypted with your backup passphrase** (AES-256). The
repository is public, so this matters: without the passphrase the file is
useless to anyone, **including you**. Each file is kept **30 days** (on the
run's page, section *Artifacts*).

The structure of the tables is not in the file: it comes from
`supabase/migrations` in this repository, which is how a new project is
built anyway.

## Turn it on (≈ 10 min, once)

1. **Choose a backup passphrase**: at least 16 characters, for example four
   unrelated words. Save it in your password manager **now**. Never put it in
   a chat, an e-mail or the code.
2. In GitHub: repository → **Settings → Environments → production →
   Environment secrets → Add secret** (the same place as `SUPABASE_DB_URL`,
   used by the migrations workflow). Add:

   | Name | Value |
   |---|---|
   | `BACKUP_PASSPHRASE` | your passphrase |
   | `SUPABASE_DB_URL` | already there (Supabase → **Connect** → *Session pooler* URI, with your database password) |
   | `SUPABASE_URL` | Supabase → **Project Settings → Data API** → Project URL (`https://….supabase.co`) |
   | `SUPABASE_SECRET_KEY` | Supabase → **Project Settings → API Keys** → *secret* key (the same one Vercel has) |

   The last two are only needed to also copy the uploaded files.
3. The nightly run starts once this workflow is on the repository's
   **default branch** (GitHub only runs schedules from there). Test it now:
   **Actions → ACADEMY DZ — encrypted backup → Run workflow**. After 1–3
   minutes the run is green and shows a file `academy-dz-backup-<number>`
   under *Artifacts*. If the secrets are missing, the run says so in a yellow
   warning and does nothing.

## Check that backups really restore (every month, ≈ 15 min)

A backup you never restored is a hope, not a backup. Use a **second, empty
Supabase project** (the free plan is enough) as a test:

1. Supabase → **New project** (for example `academy-dz-restore-test`). Then
   **SQL Editor** → paste the whole file `supabase/setup/all-migrations.sql`
   → **Run**. This creates the empty tables.
2. In GitHub → *production* environment secrets, add once:
   `RESTORE_DB_URL` (the test project's *Session pooler* URI), and to test
   the files too `RESTORE_SUPABASE_URL` and `RESTORE_SUPABASE_SECRET_KEY`.
3. Open the last green backup run and note the **number at the end of its
   address** (`…/actions/runs/1234567890`).
4. **Actions → ACADEMY DZ — restore a backup → Run workflow**: backup run
   number, target **test-project**, confirmation `RESTORE`.
5. The run ends with **"All N tables match the backup"**: every table of the
   test project was counted against the backup. That is the proof.
6. Next month, run it again: the restore replaces everything in the test
   project. If the run says the test project *needs newer migrations*
   (production got an update since), delete the test project, create it
   again and paste the current `all-migrations.sql` (step 1).

The same drill also runs automatically in CI on every change (local copy:
backup → database and files deleted → restore → the test account signs in
and its file is identical), so a change that breaks restoring is caught
before it reaches you.

## After a real disaster (data deleted or corrupted)

1. **Stop the damage**: if someone is deleting data, suspend the account
   (Dashboard → المستخدمون) or turn off registrations (إعدادات المنصة).
2. Pick the last good backup: the runs are listed by date in **Actions → ACADEMY DZ —
   encrypted backup**. A backup from before the problem.
3. If the Supabase project itself is lost, create a new one and follow
   [SETUP.md](SETUP.md) steps 1–4 first (tables, logins, Vercel with the new
   keys), and update the `SUPABASE_*` secrets in GitHub.
4. **Actions → ACADEMY DZ — restore a backup → Run workflow**: the backup run
   number, target **production**, confirmation `RESTORE PRODUCTION`.
   Everything written since that backup is lost: the restore replaces all
   current data.
5. Check the site, then tell users to sign in again (sessions are not
   restored). Card payments made after the backup can be found in your
   Chargily dashboard and granted again by hand (manual subscription).

## From a computer (optional)

```bash
# Backup to a folder (needs psql, gpg, and Docker if your pg_dump is older than the server)
BACKUP_PASSPHRASE='…' SUPABASE_URL='https://….supabase.co' SUPABASE_SECRET_KEY='…' \
  bash scripts/backup.sh "postgresql://…session pooler URI…" ./backups

# Restore (asks you to type RESTORE)
BACKUP_PASSPHRASE='…' bash scripts/restore.sh ./backups/academy-dz-backup-….tar.gz.gpg "postgresql://…"

# The drill on the local stack
npm run db:up && bash scripts/backup-drill.sh
```

## Supabase's own backups

Paid Supabase plans also keep daily backups (Project Settings → Database →
Backups) that restore the whole project in place. They are a good second
layer; the GitHub backups above are yours, encrypted, portable to a new
project, and work on the free plan.
