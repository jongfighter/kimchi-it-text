---
name: proofread
description: Use when the user asks to proofread, polish, or fix an existing Korean document file (교정, 윤문, 다듬기, 손질, AI가 쓴 티 빼기), for example "설치 안내 문서 교정해 줘". Not for writing a new document.
---

# 한국어 문서 교정

`<루트>`는 이 스킬 폴더 기준 `../../`다. 서브에이전트에는 경로만 넘기고 본문을 붙이지 않는다. 서브에이전트는 포그라운드로 실행하고 결과를 기다린다.

## 체크리스트

1. [ ] `node <루트>/scripts/kimchi-check.mjs --prep <파일>`을 실행하고 출력 `{snap, json, fixed, n}`을 읽는다.
2. [ ] `proofreader`에게 문서 경로와 `json` 경로를 준다. 60줄 이상이면 `structure-reviewer`에게도 문서 경로를 주고, 받은 줄 번호를 `proofreader`에게 넘긴다. `structure-reviewer`는 비교와 흐름이 글로만 쓰였는지, 표와 불릿이 남용됐는지도 본다. 판단 기준은 `<루트>/lib/guide/visuals.md`다.
3. [ ] `node <루트>/scripts/kimchi-check.mjs --verify <snap> <파일>`을 실행한다. 출력은 `{lost, n, stop?}`다.
4. [ ] `n`이 0보다 크거나 `lost`가 있고 `stop`이 없으면 2단계부터 반복한다. `stop`이면 멈춘다.
5. [ ] 최종 답변은 정확히 한 문장이다(교정했다는 내용). 고친 내용, 표, 전후 비교는 쓰지 않는다. `stop`으로 멈춘 경우만 남은 위반을 알려도 된다.

셸이 없으면 원본 사본을 두고 `proofreader`에게 문서와 `../../lib/guide/style.md`를 이 스킬 폴더 기준으로 푼 절대 경로를 준다. 그다음 `meaning-checker`에게 원본과 교정본 경로를 주어 빠진 사실을 되살린다.

이름으로 서브에이전트를 부를 수 없으면(Codex) `agents/<이름>.md`를 일반 서브에이전트에 넘기고, 없으면 직접 맡는다.

문서가 길이 기준(README 5,000자, 그 밖 15,000자, 문단 400자)을 넘으면 `DOC_LENGTH`·`PARA_LENGTH`가 ERROR로 남는다. 교정 중에 문서를 나누지 말고 `n`에 남겨 사용자에게 알린다. 나누는 일은 사용자가 요청했을 때 `../../lib/guide/style.md`의 분할 방법을 따른다.

교정 때 검사기가 못 보는 직역도 고친다. 이벤트 `낸다` → `보낸다`·`발행한다`, 무생물 주어 → 사람이나 시스템 주어, `반사` → `리플렉션`, 항목 전부를 묶지 못하는 라벨 → 문장. 예: `이 함수가 값을 낸다` → `호출한 쪽이 이 함수로 값을 얻는다`.
