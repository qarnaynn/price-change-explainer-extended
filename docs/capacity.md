# Capacity

Target: 20 users, p95 under 1 second.

## How it was measured

`scripts/loadtest.mjs`: 20 virtual users (16 suppliers, 1 item manager, 1 procurement mix, from the demo accounts) signed in and looping their normal read pages with 0.15-0.5 s think time, 30 seconds. Production build, SQLite on local disk, demo data (about 70 submissions), one machine doing both server and test client, no AI calls.

| Run | Users | Seconds | Requests | Errors | p50 | p95 | p99 | Req/s |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 6 Dec 2026 | 20 | 30 | 1709 | 0 | 3 ms | 16 ms | 31 ms | 57 |
| 7 Dec 2026 (MacBook Air, production build, Chrome demo data) | 20 | 30 | 1743 | 0 | 3 ms | **21 ms** | 26 ms | 58 |

Passed. Latest run (7 Dec 2026): p95 21 ms against a limit of 1000 ms, 0 errors. One request took 1.3 s (max 1310 ms); it does not move the p95.

## Where it would hurt first

- login is deliberately slow (bcrypt) and rate limited; 20 people signing in at the same second is fine
- AI answers take as long as the AI provider (seconds). They are limited per user per hour so they can't pile up
- SQLite writes are one at a time. Submissions are tiny so this is fine for hundreds of writes a minute
- re-cost walks one product's BOM, still milliseconds

The load test skips the supplier account whose password was changed during the demo, because the script logs in with the passwords in `demo_accounts.txt`.

Not tested: a real network, the Windows installer machine. Re-run the script on the real server after install.
