---
name: ai-wording
description: Use when a [kimchi-text] hook gives a rule ID, or when Korean text must be checked for AI 직역어, 은유, 번역투, 즉석 약어.
---

# AI 특유 표현

금지 표현 목록은 두지 않는다. 판정은 검사기가 한다.

1. 글을 먼저 쓴다. 금지어를 외우려 하지 않는다.
2. 파일에 저장한 뒤 `node <루트>/scripts/kimchi-check.mjs <파일>`을 실행한다. `<루트>`는 이 스킬 폴더 기준 `../../`다. 셸이 없으면 훅 피드백을 따른다.
3. 출력의 줄, 규칙 ID, 대체 표현대로 같은 위치를 다시 쓴다. 뜻과 사실은 유지한다. 금지어를 백틱이나 인용문으로 가리지 않는다.
4. 위반이 없을 때까지 반복한다. "보고하고 멈춰라"가 나오면 멈춘다.

표지 [E]는 ERROR, [W]는 WARN, [S]는 STYLE이다.
