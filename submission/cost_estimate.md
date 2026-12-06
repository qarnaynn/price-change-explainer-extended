# Cost estimate

AI prices per 1M tokens (checked 5 Dec 2026 at developers.openai.com/api/docs/pricing, standard tier):

| Model | Input | Output |
| --- | --- | --- |
| gpt-6-luna (default) | $0.10 | $0.50 |
| gpt-5.4-mini (compare) | $0.75 | $4.50 |

## AI per question

The payload is the same shape as Scenario 1 plus submission ids, so I reuse its measured size: about 5,500 in and 1,200 out.

| Model | Per question |
| --- | --- |
| gpt-6-luna | 5,500 × 0.10/1M + 1,200 × 0.50/1M = **$0.0012** |
| gpt-5.4-mini | 5,500 × 0.75/1M + 1,200 × 4.50/1M = **$0.0095** |

400 questions a month: **about USD 0.50** on gpt-6-luna, about USD 3.80 on gpt-5.4-mini. The app stops calling the AI at `AI_DAILY_CAP_USD` (default 2), so the worst day is capped. Without a key the cost is zero.

The real tokens and cost of every call are in the `ai_calls` table and `logs/ai_runs.jsonl`. Fill in after the real-model run (see evaluation.md):

| Model | avg tokens in | avg tokens out | avg cost from log |
| --- | --- | --- | --- |
| gpt-6-luna | _from log_ | _from log_ | _from log_ |
| gpt-5.4-mini | _from log_ | _from log_ | _from log_ |

## Running the system

These are my assumptions, get a real quote before deciding.

| Item | Per month |
| --- | --- |
| Small server or VM (1 vCPU, 1-2 GB RAM) with HTTPS | about USD 10 (assumption) |
| Backup copy off the server | about USD 1 (assumption) |
| AI | about USD 0.50 |
| **Total** | **about USD 12 (≈ RM 55)** |

One-off: my time for the pilot and supplier onboarding.

## Worth it?

Item manager time saved is about 48 hours a year (see README), procurement about 48 minutes per distributor question. Even at a low RM 25/hour that is over RM 1,200 a year for the item manager alone, against about RM 660 a year running cost. The bigger value is the reasons that are no longer blank.
