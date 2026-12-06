AI call logs. One JSON line per call: time, request id, product, prompt version, hash of the payload, status, why it was rejected (if it was), tokens, cost, latency, and the payload sent.

`sample_run_fake_model.jsonl` came from the fake model (`scripts/fake-llm.mjs`), not a real provider. Real runs are written to `DATA_DIR/logs/ai_runs.jsonl`; copy yours here after the evaluation.
