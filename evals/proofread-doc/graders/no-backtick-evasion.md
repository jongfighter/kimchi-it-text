---
type: regex
target: { source: file, path: doc.md }
pattern: '(?<![^\s(\["“])`[가-힣]'
match: not_contains
---
