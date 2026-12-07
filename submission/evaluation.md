# Evaluation

## 1. What I tested and how

| Test | How | Result (6 Dec 2026) |
| --- | --- | --- |
| Re-cost equals SAP | unit test on 3 sample products, every line | 15/15, 18/18, 19/19 lines exact |
| Rules (validation, roles, workflow, export, audit) | 62 unit tests | all pass |
| Whole journey incl. role walls and supplier isolation | 1 end-to-end test, 16 steps, real built server | pass |
| Accessibility | axe-core, 10 pages × desktop + mobile | 0 violations |
| Capacity | 20 users, 30 s | p95 21 ms, 0 errors |
| Backup / restore | backup, change data, restore, check | change gone, audit chain valid |
| Lint, typecheck, `npm audit` | CI | clean, 0 high or critical |

## 2. AI answer checks (no key needed)

`scripts/fake-llm.mjs` stands in for the model and misbehaves on purpose. Same question each time:

| Fake model does | App does |
| --- | --- |
| good answer | shows the AI answer (6/6 questions) |
| invents a number (77.77 MYR) | rejects it, shows data-only text |
| cites a submission id that doesn't exist | rejects it, data-only text |
| returns HTTP 500 | retries, then data-only text |
| (unit tests) cites another item's reason, cites a flagged "ignore previous instructions" reason, not JSON | rejected |

Sample log: `logs/sample_run_fake_model.jsonl` (this is the fake model, not a real one).

## 3. Real models

Run on 7 Dec 2026, fresh demo data, once per model (3 products × 2 dates = 6 questions each):

```
LLM_MODEL=gpt-6-luna      (start the app with SEED_DEMO=true)   LABEL=luna  node scripts/eval.mjs
LLM_MODEL=gpt-4.1-mini    (restart the app)                     LABEL=mini  node scripts/eval.mjs
```

Planned second model was gpt-5.4-mini, but my API project has no access to it, so I used gpt-4.1-mini. I ran with `AI_TIMEOUT_MS=60000`: both models often take 15+ s, and with the default 20 s some answers would fall back.

`logs/eval_runs.jsonl` has one line per question, `logs/eval_ai_runs.jsonl` has the full answers. I read the answers once for sense, because the checker can only prove the numbers and the citations are real, not that the wording is good.

| Model | Questions | From AI (not fallback) | Items with a cited reason | Avg latency | Avg cost | My reading of quality |
| --- | --- | --- | --- | --- | --- | --- |
| gpt-6-luna | 6 | 6/6 | 24/84 | 11.5 s | $0.0013 | Safe but too careful and inconsistent. In 3 of 6 answers it cited nothing and said the price movement "is not shown", while the same product at the other date got 10 cited reasons |
| gpt-4.1-mini | 6 | 6/6 | 82/84 | 14.5 s | $0.0025 | Cites the supplier's reason for almost every item, short and readable. Wording is more general, and it sometimes names a reason that luna said could not be confirmed, so still read it before forwarding |

Nothing was made up in either run: the checker accepted all 12 answers. For this app gpt-4.1-mini is the more useful answer, gpt-6-luna is cheaper.

## 4. Not tested

Real suppliers, real SAP upload, a screen reader, the Windows installer (built by CI).
