---
name: proofread
description: Use when the user asks to proofread or polish an existing Korean document that reads like AI wrote it (번역투, 명사화, 이중 피동).
---

# 한국어 문서 교정

플러그인 루트는 이 스킬 폴더 기준 `../../`다. 규칙은 `<루트>/skills/writing-guide/SKILL.md`, 금지어는 `<루트>/skills/ai-wording/SKILL.md`, 검사기는 `<루트>/scripts/kimchi-check.mjs`다. 서브에이전트에는 문서 경로와 이 파일들의 절대 경로만 넘기고 본문을 붙이지 않는다.

1. 대상 파일을 읽고 원본 사본을 OS 임시 폴더에 둔다. 저장소 안에는 두지 않는다.
2. 60줄 이상이면 `structure-reviewer`에게 경로를 주고 줄 번호 목록을 받는다. 60줄 미만이면 건너뛰고 3단계에서 `proofreader`가 구조 점검(두괄식, 행위 주체, 주술 호응, 앞수식)까지 한다.
3. `proofreader`에게 경로(와 2단계 목록)를 주어 파일을 직접 고치게 한다.
4. `meaning-checker`에게 원본 사본과 교정본 경로를 준다. 항상 실행한다.
5. 빠지거나 바뀐 사실은 `proofreader`로 원본대로 되살린다.
6. 셸이 있으면 `node <루트>/scripts/kimchi-check.mjs <파일>`을 실행한다. 스킬 폴더 기준 `../../`가 루트다.
7. 위반이 0건이 될 때까지 3단계부터 반복한다. 훅이 "보고하고 멈춰라"고 하면 멈추고 남은 위반을 알린다.

최종 답변은 교정했다는 한 문장이다. 변경 목록, 표, 전후 비교는 쓰지 않는다.

이름으로 서브에이전트를 부를 수 없으면(Codex) `agents/<이름>.md`를 일반 서브에이전트에 넘기고, 없으면 직접 수행한다.
