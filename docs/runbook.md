# Runbook

For whoever keeps the system running. Short version of every task.

## Install

- **Windows:** run `SupplierPriceSetup.exe`, enter the first admin + password, finish. Start from Start menu → "Start Supplier Price". It opens `http://localhost:3000`.
- **Docker:** `cp .env.example .env`, set `BOOTSTRAP_ADMIN_PASSWORD`, `docker compose up -d`.
- **Behind a web server (HTTPS):** put nginx or IIS in front, then set `COOKIE_SECURE=true` and `TRUST_PROXY=true`.

## Config

Settings are environment variables, see `.env.example`. Windows keeps them in `C:\ProgramData\SupplierPrice\settings.env`. Restart after changing.

## Start / stop

Stop with Ctrl+C or `docker compose stop`. It closes the database cleanly and logs `stopped cleanly`.

## Check it's alive

`GET /api/health` → `{"status":"ok"}`. `starting` or 503 = still booting or database down. Admin → System shows import result, AI cost today, backups, audit chain.

## Accounts

Admin → Users. A new account gets a random temporary password shown **once**; the user must change it at first sign-in. Reset password the same way. Disable instead of delete. Accounts disabled for more than 365 days lose their email and are renamed (see data-protection.md).

Lost the only admin password: stop the app, run `node scripts/hash-password.mjs <file-with-new-password>`, put the result in `BOOTSTRAP_ADMIN_PASSWORD_HASH` with a **new** `BOOTSTRAP_ADMIN_USERNAME`, start. A new admin is created; disable the old one.

## Backup and restore

- Backup: Admin → System → Backup now, or `node scripts/backup.mjs`. Files go to `DATA_DIR/backups`. Copy them off the machine (daily). Keep the last 14.
- Restore: stop the app, `node scripts/restore.mjs <backup-file>`, start. It checks the file first, keeps the old database as `app.db.before-restore-<time>`.
- Test it every quarter. Tested on 6 Dec 2026: backup, create an account, restore, account gone, audit chain still valid (181 entries checked).

## Secrets

AI key and passwords only in `settings.env` / `.env` / the container environment. Never in git. To rotate the AI key: make a new one at the provider, change `LLM_API_KEY`, restart, delete the old one. If a key was ever pasted in chat or committed, treat it as leaked and rotate it.

## Logs

Process logs are JSON lines on stdout (Docker: `docker compose logs app`). Each request has an id, also kept in the audit log. AI calls: `DATA_DIR/logs/ai_runs.jsonl`. Secrets and passwords are never written.

## When things break

| Problem | What to do |
| --- | --- |
| AI down, slow, or key missing | nothing. Answers fall back to data-only text with a notice |
| AI cost cap reached | same fallback. Raise `AI_DAILY_CAP_USD` if you want, resets next day |
| Database file damaged | stop, restore latest backup, tell suppliers anything after the backup time needs re-submitting |
| Audit chain "broken" | someone changed the database file outside the app. Keep the file as evidence, restore the last good backup |
| SAP numbers don't match the re-cost | the page says submissions were not applied. Re-import fresh exports (Admin → System) |
| Supplier locked out | wait 15 min, or reset the password |

## Time zone

Calendar dates (effective dates, "today") use Asia/Kuala_Lumpur. Timestamps are stored in UTC and shown in local time.
