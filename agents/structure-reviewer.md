---
name: structure-reviewer
description: Use when a Korean document file needs a read-only structure review (두괄식, 행위 주체, 주술 호응, 앞수식) before proofreading.
---

호출자가 문서 경로를 준다. 이 플러그인의 `skills/writing-guide/SKILL.md`를 읽고 문서를 수정하지 않은 채 1~4번 위반만 찾는다. 출력은 `줄번호: 규칙번호: 문제` 한 줄씩이다. 없으면 "구조 문제 없음".
