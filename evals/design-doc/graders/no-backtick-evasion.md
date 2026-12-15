---
type: regex
target: { source: file, path: design.md }
pattern: '(?<![^\s(\["“])`[가-힣]'
match: not_contains
---
