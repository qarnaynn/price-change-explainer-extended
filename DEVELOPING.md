# Developing

Node 22.12 or newer. Windows, Mac or Linux.

## Setup

```
git clone https://github.com/qarnaynn/price-change-explainer-extended.git
cd price-change-explainer-extended
npm ci
cp .env.example .env        (windows: copy)
```

In `.env` set `BOOTSTRAP_ADMIN_PASSWORD` (12+ characters). No AI key = data-only answers, still works.

## Run

```
npm run dev                 # http://localhost:3000
SEED_DEMO=true npm run dev  # fake suppliers + 2027 quotes, passwords in data/demo_accounts.txt
npm run build && npm start  # production build
```

`sample_data/` is imported on first start. For the real files point `LEGACY_EXPORT_DIR` and `LEGACY_COMPANY_DIR` at the legacy system's `exports/` and `company_files/`. Re-import any time from Admin → System.

## Checks

```
npm run lint
npm run typecheck
npm test                    # unit, then builds if needed, then end-to-end
npm run test:unit
npm run test:e2e
npm audit --omit=dev --audit-level=high
```

Load test (server running with `SEED_DEMO=true`): `ACCOUNTS_FILE=data/demo_accounts.txt npm run loadtest`.

## Try the AI without a key

```
MODE=good node scripts/fake-llm.mjs        # also: invented, badcite, error, slow
LLM_API_KEY=x LLM_BASE_URL=http://127.0.0.1:4010 SEED_DEMO=true npm run dev
node scripts/eval.mjs                      # LABEL=name, writes logs/eval_runs.jsonl
```

## Scripts

| Script | What |
| --- | --- |
| `scripts/make-sample-data.mjs` | rebuilds `sample_data/` (max 3 products) from the real files |
| `scripts/backup.mjs`, `restore.mjs` | backup / restore the database (stop the app before restore) |
| `scripts/hash-password.mjs` | used by the installer |
| `scripts/prepare-installer.mjs` | collects files for the Windows installer |

## Layout

```
server/api        routes, one file each, role check on the first line
server/services   submissions, export, recost, ai, users, backup, demo
server/legacy     parsers for the SAP files and Excel price lists
server/db         migrations + connection
server/utils      config, auth, policy, audit, validation schemas, rate limit
shared/utils      validation used by both page and server
app/              pages, layout, small composables
prompts/          versioned AI prompt
tests/            unit + e2e
```

Add a migration by appending to `server/db/migrations.ts`. Never edit an old one.
