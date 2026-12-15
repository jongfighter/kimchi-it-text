---
type: llm
focus: { source: file, path: design.md }
---
PASS if design.md is Korean prose and keeps these facts: idempotency key 24h expiry, 약 3% of 40,000 daily requests, PaymentFailed, reconcile-ledger every 15 minutes, DB unique constraint plus Redis lock, 47 of 50 mutants, 1.2M rows identical output, config/payments.yaml, owner Minji Park, rollout 2025-03-10 with 10% canary.
FAIL if any number or name is missing or changed, or the text is mostly English.
