---
name: proofread
description: Use when the user asks to proofread or polish an existing Korean document that reads like AI wrote it (번역투, 명사화, 이중 피동).
---

# 한국어 문서 교정

플러그인 루트는 이 스킬 폴더 기준 `../../`다. 규칙은 `<루트>/skills/writing-guide/SKILL.md`, 검사기는 `<루트>/scripts/kimchi-check.mjs`다. 서브에이전트에는 경로만 넘기고 본문을 붙이지 않는다. 임시 파일은 OS 임시 폴더에 둔다(저장소 밖). 서브에이전트는 포그라운드로 실행하고 결과를 기다린 뒤에 답한다. 중간 상태 보고로 턴을 끝내지 않는다.

셸이 있을 때:

1. `node <루트>/scripts/kimchi-check.mjs --snapshot <파일>`을 실행해 원본 사본 경로를 받는다(출력은 경로뿐이다).
2. `node <루트>/scripts/kimchi-check.mjs --fix <파일>`로 기계 교정을 먼저 적용한다.
3. `node <루트>/scripts/kimchi-check.mjs --json <파일>` 결과를 임시 파일에 쓴다.
4. 60줄 이상이면 `structure-reviewer`에게 경로를 주고 줄 번호 목록을 받는다.
5. `proofreader`에게 문서 경로, writing-guide 경로, JSON 경로(와 4단계 목록)를 주어 파일을 직접 고치게 한다.
6. `node <루트>/scripts/kimchi-check.mjs --facts <원본> <파일>`을 실행한다. `lost`가 있으면 사용자가 삭제를 요청한 경우가 아닌 한 `proofreader`로 되살린다.
7. 3단계의 `--json`을 다시 실행해 위반이 0건이 될 때까지 5단계부터 반복한다. 훅이 "보고하고 멈춰라"고 하면 멈춘다.

셸이 없으면 원본 사본을 두고 60줄 이상이면 `structure-reviewer`를 부른다. `proofreader`에게 writing-guide와 `<루트>/skills/ai-wording/SKILL.md` 경로를 주어 고치게 한다. 그다음 `meaning-checker`에게 원본과 교정본 경로를 주어 빠진 사실을 되살린다.

최종 답변은 정확히 한 문장이다(교정했다는 내용). 고친 내용, 변경 목록, 표, 전후 비교는 쓰지 않는다. 훅이 멈추라고 해서 멈춘 경우는 예외로, 남은 위반을 알려도 된다.

이름으로 서브에이전트를 부를 수 없으면(Codex) `agents/<이름>.md`를 일반 서브에이전트에 넘기고, 없으면 직접 수행한다.
