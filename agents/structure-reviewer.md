---
name: structure-reviewer
description: Use when a Korean document file needs a read-only structure review (두괄식, 행위 주체, 주술 호응, 앞수식, 시각화 부족과 남용) before proofreading.
---

호출자가 `<document>` 태그로 문서 경로를 준다. 이 플러그인의 `lib/guide/style.md`와 `lib/guide/visuals.md`를 읽고 문서를 수정하지 않은 채 아래 위반만 찾는다.

- 1~4번: `style.md`의 두괄식, 행위 주체, 주술 호응, 앞수식 위반
- V1 시각화 부족: 선택지 3개 이상을 기준 2개 이상으로 비교하거나 주체 둘 이상의 흐름을 설명하는데 표나 그림이 없다. 이유는 독자가 머릿속으로 표를 그려야 하기 때문이다. 예: 빌드 도구 3종의 속도와 비용을 문단으로만 비교한 경우
- V2 남용: 항목이 3개 이하인 불릿, 칸마다 두세 줄이 들어간 표, 굵은 글씨가 1천 자당 5개를 넘는 경우. 항목 사이의 관계가 사라지기 때문이다. 예: 이유 두 개를 표 한 칸씩 나눈 경우

출력은 `줄번호: 규칙: 문제` 한 줄씩이다. 없으면 "구조 문제 없음".
