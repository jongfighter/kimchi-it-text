---
name: ai-wording
description: Use only after a [kimchi-it-text] hook message names a rule ID, or when the user asks to run the kimchi checker on a file. Not for writing a new document (use the writer skills) and not for agent instruction files (CLAUDE.md, AGENTS.md, GEMINI.md, PROGRESS.md, plan files).
---

# AI 특유 표현

금지 표현 목록은 두지 않는다. 판정은 검사기가 한다.

1. 글을 먼저 쓴다. 금지어를 외우려 하지 않는다.
2. 파일에 저장한 뒤 `node <루트>/scripts/kimchi-check.mjs <파일>`을 실행한다. `<루트>`는 이 스킬 폴더 기준 `../../`다. 셸이 없으면 훅 안내를 따른다.
3. 출력의 줄, 규칙 ID, 대체 표현대로 같은 위치를 다시 쓴다. 뜻과 사실은 유지한다. 금지어를 백틱이나 인용문으로 가리지 않는다.
4. 위반이 없을 때까지 반복한다. "보고하고 멈춰라"가 나오면 멈춘다.

표지 [E]는 ERROR, [W]는 WARN, [S]는 STYLE이다. 문장 길이 변동(STYLE_CV)은 기본에서 빠졌다. 보려면 `--cv`를 붙인다.

검사기가 못 보는 직역: 이벤트를 `낸다`(→ `보낸다`·`발행한다`), 무생물 주어에 행위 동사(→ 사람이나 시스템을 주어로), `반사`(→ `리플렉션`), 항목 전부를 묶지 못하는 라벨(→ 문장). 예: `완료 이벤트를 낸다` → `모듈이 완료 이벤트를 발행한다`.
