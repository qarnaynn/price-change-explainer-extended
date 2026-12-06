# Architecture

![architecture](docs/architecture.png)

Grey = legacy, only read. Blue = this repo.

## Pieces

| Piece | What |
| --- | --- |
| Nuxt app (SPA) + Nitro server | one Node process, pages + `/api` routes |
| SQLite (better-sqlite3, WAL) | own database, prices as exact decimal text, migrations, foreign keys |
| Import | reads the SAP exports and Excel price lists, never writes to them |
| Policy | one table of role → allowed actions, every route calls it first |
| Audit log | hash chain, triggers block edit and delete |
| AI service | server only, prompt file `prompts/explain_v1.md`, answer checked |
| Export | semicolon CSV for the SAP upload |

## Data

`suppliers`, `items`, `item_suppliers` (who sells what, `in_sap` flag), `users`, `sessions` (token stored hashed), `submissions`, `exports`, `notifications`, `audit_log`, `ai_calls`, and the imported SAP side: `products`, `bom_lines`, `sap_costed`, `sap_conditions`, `fx_rates`, old BOM tables, `import_runs`, `import_issues`.

Triggers: audit log is append only; a submission can't be deleted and its facts can't change (only status fields).

## Submission flow

1. supplier submits → checks (zod, own item, one pending, date range, currency has a rate) → flags: `large_change`, `no_baseline`, `cannot_compare`, `currency_changed`, `not_in_sap`
2. item manager decides (note needed for flagged or rejected) → supplier gets a message
3. approved prices go in an export file once, never twice
4. item manager loads the file into SAP
5. next SAP export is imported → matching conditions mark the price `sap_confirmed_at`

## Re-cost

Same rule as SAP: per supplier take the latest valid price on the date, convert `price / per × rate`, average over suppliers, round to 5 decimals; line = qty × unit rounded to 4. The first check re-costs at SAP's costing date without submissions and must equal SAP on every line. If not, submissions are not applied. Then each supplier's latest approved (optionally pending) submission with effective date on or before the date overrides its SAP price.

The rounding uses the same binary-float steps SAP shows (that is what reproduces it exactly). Stored prices stay exact decimals.

## AI

Payload = changed items + their submissions (ids S1, S2…). Reasons are untrusted: ones that look like instructions are flagged and hidden. The answer must be JSON; cited ids must belong to that item and not be flagged; every number must be in the payload. Fail any → data-only text. Timeout 25 s total, 2 tries, per-user hourly limit, daily USD cap. Every call goes to `ai_calls`, the audit log and `logs/ai_runs.jsonl`.

## Security

Login: bcrypt, lockout, same message for all failures. Session: random token, httpOnly + sameSite cookie, `secure` when `COOKIE_SECURE=true`. State-changing calls need `X-Requested-With` and a matching Origin. Body size capped, rate limits per IP and per user, security headers + CSP with hashed inline scripts.
