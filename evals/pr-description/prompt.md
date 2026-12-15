---
max_turns: 15
timeout_seconds: 600
---
아래 영어 변경 메모로 한국어 PR 설명을 써서 pr.md로 저장해 줘. 리뷰어는 같은 팀 백엔드 개발자야.

- Removed legacy /v1/sync endpoint: nobody calls the old path (0 hits in 30 days of logs).
- New batch loader halves latency: p95 from 840ms to 410ms on staging.
- The two checks disagreed (schema validator vs. runtime guard) on nullable fields in 12 cases; we kept the runtime guard.
- The fix rests on the assumption that the cache TTL stays at 60s.
- There is an asymmetry: reads go through the new loader, writes still use the old repository.
- The auth, billing and inventory services form a clique of services that all import the shared client; we bumped it to 3.4.0.
- Plainly: this PR does not change the public API.
- The seams between the loader and the repository are covered by 9 new integration tests.
- The substrate is the existing Postgres pool, unchanged.
- The spine of the change is loader.ts.
- IV (initialVerification) shorthand: initialVerification now runs before the loader; rename tracked in JIRA-482.
