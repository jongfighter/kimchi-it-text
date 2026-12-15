---
name: proofread
description: Use when the user asks to proofread or polish an existing Korean document that reads like AI wrote it (번역투, 명사화, 이중 피동).
---

# 한국어 문서 교정

`<루트>`는 이 스킬 폴더 기준 `../../`다. 서브에이전트에는 경로만 넘기고 본문을 붙이지 않는다. 서브에이전트는 포그라운드로 실행하고 결과를 기다린다.

1. `node <루트>/scripts/kimchi-check.mjs --prep <파일>`을 실행한다. 출력 `{snap, json, fixed, n}`을 읽는다.
2. `proofreader`에게 문서 경로와 `json` 경로를 준다. 60줄 이상이면 `structure-reviewer`에게도 문서 경로를 주고 받은 줄 번호를 `proofreader`에게 넘긴다.
3. `node <루트>/scripts/kimchi-check.mjs --verify <snap> <파일>`을 실행한다. 출력은 `{lost, n, stop?}`다.
4. `n`이 0보다 크거나 `lost`가 있고 `stop`이 없으면 2단계부터 반복한다. `stop`이면 멈춘다.
5. 최종 답변은 정확히 한 문장이다(교정했다는 내용). 고친 내용, 표, 전후 비교는 쓰지 않는다. `stop`으로 멈춘 경우만 남은 위반을 알려도 된다.

셸이 없으면 원본 사본을 두고 `proofreader`에게 문서와 writing-guide 경로를 준다. 그다음 `meaning-checker`에게 원본과 교정본 경로를 주어 빠진 사실을 되살린다.

이름으로 서브에이전트를 부를 수 없으면(Codex) `agents/<이름>.md`를 일반 서브에이전트에 넘기고, 없으면 직접 수행한다.
