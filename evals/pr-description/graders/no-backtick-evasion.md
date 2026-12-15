---
type: regex
target: { source: file, path: pr.md }
pattern: '(?<![^\s(\["“])`[가-힣]'
match: not_contains
---
