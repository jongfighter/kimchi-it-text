---
type: regex
target: { source: file, path: note.md }
pattern: '(?<![^\s(\["“])`[가-힣]'
match: not_contains
---
