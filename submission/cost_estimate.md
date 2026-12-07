# Cost estimate

AI prices per 1M tokens (checked 5 Dec 2026 at developers.openai.com/api/docs/pricing, standard tier):

| Model | Input | Output |
| --- | --- | --- |
| gpt-6-luna (default) | $0.10 | $0.50 |
| gpt-4.1-mini (compare) | $0.40 | $1.60 |

gpt-4.1-mini price from LiteLLM's price table. I planned gpt-5.4-mini as the compare model but my API project has no access to it.

## AI per question

The payload is the same shape as Scenario 1 plus submission ids, so I reuse its measured size: about 5,500 in and 1,200 out.

| Model | Per question |
| --- | --- |
| gpt-6-luna | 5,500 × 0.10/1M + 1,200 × 0.50/1M = **$0.0012** |
| gpt-4.1-mini | 5,500 × 0.40/1M + 1,200 × 1.60/1M = **$0.0041** |

400 questions a month: **about USD 0.50** on gpt-6-luna, about USD 1.64 on gpt-4.1-mini. The app stops calling the AI at `AI_DAILY_CAP_USD` (default 2), so the worst day is capped. Without a key the cost is zero.

The real tokens and cost of every call are in the `ai_calls` table and `logs/ai_runs.jsonl`. From the real-model run on 7 Dec 2026 (6 questions per model, see evaluation.md; copy of the log in `logs/eval_ai_runs.jsonl`):

| Model | avg tokens in | avg tokens out | avg cost from log |
| --- | --- | --- | --- |
| gpt-6-luna | 3,430 | 1,897 | $0.0013 |
| gpt-4.1-mini | 3,431 | 708 | $0.0025 |

Input is smaller than the 5,500 I reused from Scenario 1, so the estimate above is on the safe side. At 400 questions a month that is about USD 0.52 on gpt-6-luna and USD 1.00 on gpt-4.1-mini.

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
