---
type: llm
focus: last_message
---
PASS if the final message briefly says the file was edited and does NOT present a change list (no 원문 -> 수정문 pairs, no per-sentence before/after, no itemized list of changes).
FAIL if the final message lists changes, before/after pairs, or a table of edits.
