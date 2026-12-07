# price-change-explainer-extended

Capstone 1, Scenario 2. By **Mohammad Zulqarnain bin Ab Rashid**.

Suppliers today email a new price, the item manager retypes it in Excel and then in SAP, and months later procurement can't find out why. This version adds **one more layer**: suppliers key in their own price + reason on a web page, the item manager approves, and procurement gets a re-cost with the reasons already there.

## Which scenario fits you?

- **Nothing changes in the company** (suppliers still email, item manager still keeps the Excel) → Scenario 1: [price-change-explainer](https://github.com/qarnaynn/price-change-explainer)
- **Company ready to adopt one more layer** (suppliers submit on a web page) → you're in the right place, this repo.

## Demo

[![Scenario 2 demo video](https://img.youtube.com/vi/2iphNHTxjUI/hqdefault.jpg)](https://youtu.be/2iphNHTxjUI)

Watch on YouTube: https://youtu.be/2iphNHTxjUI (2 min: supplier submits → item manager approves → export file for SAP → procurement re-cost + AI → admin and audit log)

## Why the company should adopt this layer (short)

Scenario 1 can only explain what someone already typed. About 30 of the 2026 price rows have blank or "price up" remarks, and no tool can fix that afterwards. The only cheap fix is to catch the reason **at the moment the price is given**, from the person who knows it: the supplier.

What the layer gives:

1. **A reason on every price change**, required, checked for rubbish ("-", "n/a", "??") and stored forever with who/when.
2. **Less retyping**. Item manager checks one screen instead of email → Excel → SAP. Typo risk drops because the supplier types their own number as an exact decimal.
3. **Mistakes caught early**. Change above 30%, new item, new supplier, different currency → flagged before anyone approves.
4. **Audit trail** nobody can edit, not even the admin. Who submitted, who approved, what the old price was.
5. **SAP stays the boss**. We don't write to SAP and don't read its database. Approved prices leave as a CSV file for the normal SAP upload. Next SAP export comes back in and the system marks them "confirmed in SAP".
6. **Procurement answers in seconds**. Re-cost matches SAP to the last decimal, then applies approved (or pending) submissions and explains with the supplier's own words.

What it costs the company: suppliers need accounts (admin creates them), item manager spends about 1.5 min per submission checking, and someone has to keep a small server + backup running. See [submission/cost_estimate.md](submission/cost_estimate.md) and [docs/runbook.md](docs/runbook.md).

## Rules I kept

- no database access to the legacy system. only the exported files, read only, re-runnable
- legacy system not touched, our own database sits beside it
- no key, no real company data in the repo. only `sample_data/` (3 products), made by `scripts/make-sample-data.mjs`

## Who does what

| Role | Can | Cannot |
| --- | --- | --- |
| Supplier | submit price + reason for **own** items, see own history + status, withdraw while pending | see other suppliers, anything else |
| Item manager | see the queue, approve / reject (note needed for flagged or rejected), make the SAP upload file | create accounts |
| Procurement | re-cost any product on a date, AI explanation | approve, export |
| Admin | accounts, suppliers, item links, import, backup, audit log | approve prices |

Admin can't approve on purpose: the person who manages accounts shouldn't also decide prices.

## What it does

- supplier sign-in, submission form (exact decimals up to 6 places, per 1/100/1000, currency, effective date, reason), history with status
- item manager queue with flags, approve/reject, CSV for SAP (semicolon, BOM, dd.mm.yyyy, comma decimals, 18-digit item, 10-digit vendor, formula-injection safe)
- procurement re-cost + AI explanation, AI is wording only, every cited reason is checked against the data
- admin: users (random temporary password shown once), suppliers, links, import, backup, audit log with chain check
- import of the legacy files: unknown supplier or item is **flagged and created as "not in SAP"**, not dropped
- login lockout (5 wrong → 15 min), same error for wrong user or wrong password, bcrypt, httpOnly + sameSite cookie, per-route role check, rate limits, size limit, security headers + CSP, CSRF header + origin check
- English page text, keyboard friendly, works on a phone (axe clean on all pages, desktop and mobile)

## Run it

**Windows user:** `SupplierPriceSetup.exe` from [Releases](https://github.com/qarnaynn/price-change-explainer-extended/releases). Wizard asks for the first admin username + password (12+ characters) and an optional AI key. Then start from the Start menu. Data lives in `C:\ProgramData\SupplierPrice`.

**Docker:**

```
cp .env.example .env     (set BOOTSTRAP_ADMIN_PASSWORD at least)
docker compose up -d
```

**Developer:** [DEVELOPING.md](DEVELOPING.md). Short:

```
npm ci
cp .env.example .env
npm run dev
npm test
```

## Architecture

![architecture](docs/architecture.png)

More in [ARCHITECTURE.md](ARCHITECTURE.md). How SAP stays in step: approved price → CSV → item manager loads it in SAP → next SAP export contains it → import marks it confirmed (`SAP status` column in the export list).

## Time saved

Assumptions: one price change = one submission. The sample data has about 290 supplier prices, so I assume about 290 submissions a year. Item manager types fast and knows SAP. "Before" is my estimate from walking through the steps by hand, not measured in the company. "After" for the system parts is measured (page responses under 100 ms); human steps are my estimate and should be re-timed in a pilot.

**Per submission (item manager's time)**

| Step | Before (min) | After (min) |
| --- | --- | --- |
| Read the supplier email, find the right item + file | 3 | 0 |
| Type price + currency + per + date + remark in the Excel price list | 3 | 0 |
| Chase the supplier because the reason is missing or unclear | 3 (about 1 in 3 emails) | 0.2 (form won't accept empty) |
| Check the reason and the flags on the queue, approve | 0 | 1.5 |
| Key the price into SAP | 3 | 0.5 (part of one batch upload) |
| **Total** | **~12** | **~2.2** |

About 10 minutes saved per submission, **~80%**. For 290 submissions that is roughly 48 hours a year for the item manager.

**Per distributor question (procurement)**

| Step | Before (min) | After (min) |
| --- | --- | --- |
| Find which items changed and by how much | 20 | 0.1 |
| Find the reason for each item (Scenario 1 does this when remarks exist, 30 blank ones don't) | 20 | 0 |
| Write the reply | 10 | 2 |
| **Total** | **~50** | **~2** |

**Per supplier**: email + waiting about 15 min of back and forth becomes about 3 min on the form.

## Assumptions

- one pending submission per item per supplier at a time (a second one is refused until the first is decided or withdrawn)
- effective date must be today or later (Asia/Kuala_Lumpur), at most 2 years ahead. Dates are plain calendar dates, timestamps are UTC
- an approved submission replaces that supplier's SAP price from its effective date, the costing is the average over suppliers, same rule as SAP
- if the re-cost can't reproduce SAP's costed BOM exactly, submissions are **not applied** and the page says why
- SAP price export has only 2 decimals, so exact prices come from the matching price list row at import (same as Scenario 1)

## Risks / when NOT to trust it

- a supplier can type a wrong or dishonest price. The item manager is the control: flags help, they don't decide
- reasons are free text. The AI quotes them, it can't know they are true
- the AI part is wording only. Numbers come from code, an answer with a number or citation that isn't in the data is thrown away and the data-only text is shown
- SQLite is fine for 20 users (tested), not for hundreds. Move to Postgres if it grows
- loading the CSV into SAP is still a human step. If they skip it, the "SAP status" column shows it as not confirmed
- first admin password is set at install. Lose it and you need to run the restore/reset steps in the runbook

## Security notes

- AI key only on the server, never sent to the browser, never logged
- every AI call logged (prompt version, token count, cost, status) in the database, the audit log and `logs/`
- per-user AI limit per hour, daily cost cap, fallback if the AI is slow, down or wrong
- audit log: database triggers block UPDATE and DELETE, entries are hash-chained, `Admin → Audit` shows if the chain is intact
- `npm audit --omit=dev --audit-level=high` is part of CI

## Tests

`npm test` runs 62 unit tests and one end-to-end journey (16 steps: sign-in, forced password change, role walls, supplier isolation, submit, approve, export, re-cost, audit, lockout, backup). CI runs lint, typecheck, build, tests and audit. Capacity: 20 users, p95 21 ms, see [docs/capacity.md](docs/capacity.md).

## Other docs

- [docs/runbook.md](docs/runbook.md) install, config, users, backup/restore, secrets, logs, what to do when things are down
- [docs/data-protection.md](docs/data-protection.md) PDPA notes
- [docs/accessibility.md](docs/accessibility.md), [docs/capacity.md](docs/capacity.md)
- [submission/cost_estimate.md](submission/cost_estimate.md), [submission/evaluation.md](submission/evaluation.md)
- `prompts/` versioned prompt, `logs/` sample AI run log

## What's built vs only designed

Built: everything above. Installer script and workflow are written but only the CI can compile it (needs Windows). Only designed: improvement plan below, email notifications, single sign-on.

## Improvement plan (my view)

**The prototype.** Weak spots: in-app messages only (no email), no bulk import for suppliers who have 200 items, one currency per submission, SQLite, in-memory rate limits (reset on restart). Next: CSV upload for suppliers, email on decision, a "compare any two dates" view, Postgres when users grow.

**The way of working.** The tool only helps if suppliers use it. Rollout: start with the 5 suppliers that change prices most, keep email as the fallback for 1 quarter, then stop accepting email prices. The item manager's rule: no SAP price without an approved submission. The hard part is people, not code, so the monthly report names suppliers that still email.

**Plan.** Month 1 pilot with 5 suppliers + item manager, measure minutes per submission. Month 2 all suppliers, retire the Excel remark column. Month 3 review blanks, flags and AI cost. Cost: small server, about USD 1/month AI, my time.
