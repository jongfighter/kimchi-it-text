---
type: llm
focus: { source: file, path: pr.md }
---
PASS if pr.md is Korean and keeps: /v1/sync removed with 0 hits in 30 days, p95 840ms to 410ms, 12 nullable-field disagreement cases and runtime guard kept, cache TTL 60s assumption, reads via new loader and writes via old repository, shared client 3.4.0 for auth/billing/inventory, no public API change, 9 new integration tests, Postgres pool unchanged, loader.ts, initialVerification and JIRA-482.
FAIL if any number or name is missing or altered.
