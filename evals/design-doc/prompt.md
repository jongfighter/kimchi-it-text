---
max_turns: 15
timeout_seconds: 600
---
우리 팀 위키에 올릴 설계 문서를 한국어로 써서 design.md로 저장해 줘. 독자는 결제팀 개발자들이야. 아래는 영어로 된 엔지니어링 메모야.

- Payment retry: the idempotency check is load-bearing; without it a retry after timeout double-charges. Keys expire after 24h.
- The old handler quietly swallowed errors from the ledger client (about 3% of 40,000 daily requests), so failures looked like successes.
- Fix is two-pronged: (1) ledger errors now propagate as PaymentFailed, (2) a reconciliation job runs every 15 minutes (reconcile-ledger).
- Blast radius is limited to payments; the refund and subscription services are untouched.
- We kept both the DB unique constraint and the Redis lock as belt-and-suspenders for duplicate prevention.
- The new retry logic is mutation-tested: 47 of 50 mutants killed.
- Migrated export output is byte-identical to the old one, verified on 1.2M rows.
- config/payments.yaml is the canonical config; the env-var override is a footgun, so we removed it.
Owner: Minji Park. Rollout: 2025-03-10, 10% canary then full.
