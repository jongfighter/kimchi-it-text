---
name: confluence-writer
description: Use when writing a Korean page for Confluence or a team wiki (설계 제안서, design.md for the wiki, 공지, 회의록) or a Jira issue or comment (버그 리포트, 재현 절차), including adding a diagram or image to them. Not for proofreading an existing file, and not for agent instruction files (CLAUDE.md, AGENTS.md, GEMINI.md, PROGRESS.md, plan files).
---

# Confluence·Jira 문서 쓰기

`<루트>`는 이 스킬 폴더 기준 `../../`다. 쓰기 전에 `reference/style.md`와 `reference/visuals.md`를 읽는다. 유형별 뼈대는 `reference/templates.md`, 문법은 `reference/format.md`, Jira는 `reference/jira.md`를 필요할 때만 읽는다.

## 출력

- 설계 제안서처럼 긴 문서(2천 자 이상)는 맨 위에 메타 블록(상태, 담당자, 날짜)과 목차(제목 목록)를 둔다. 담당자와 날짜는 지어내지 않는다. 메타 블록은 맨줄을 잇지 말고 목록이나 작은 표로 쓴다(맨줄은 한 문단으로 합쳐진다).
- 공지처럼 짧은 글(1천 자 미만)에는 메타 블록과 목차를 붙이지 않는다. 독자에게 필요한 영향 범위, 할 일, 문의처는 남기고, 표는 필요할 때만 쓴다. 빈 칸이 생기는 표는 군더더기다.
- 파일로 먼저 쓸 때는 `.md`로 쓴다. 이 파일은 MCP로 올릴 마크다운 본문이다.
- 제목은 3단계까지만 쓴다. 한 문단에는 주장 하나만 담는다.

## 시각화

| 필요 | 쓸 것 |
|---|---|
| 비교 | 마크다운 표 |
| 흐름·구조 | 코드 블록 안 ASCII(본문과 같은 한글 용어, 박스 없이 화살표) |
| 순서 | 번호 목록 |
| 알림·결정 | `> 참고:` / `> 주의:` 인용 |

mermaid는 쓰지 않는다. Confluence 본문은 mermaid를 그리지 않고 코드로만 보여 주며, 게시 hook이 ERROR로 막는다. 이모지도 ERROR다. 굵은 글씨는 1천 자당 5개 이하이고, 구분은 제목으로 한다.

본문이 마크다운(MCP 기본)이면 storage 형식 XML(`<ac:structured-macro>`, `<ac:parameter>`)과 위키 마크업을 넣지 않는다. 패널 대신 인용을, 목차 매크로 대신 제목 목록을 쓴다. 본문 전체가 storage 형식일 때만 XML을 쓴다.

예: 요청 흐름은 코드 블록 안에서 `요청 -> 인증 -> 저장소`로 그린다.

## 주의

- MCP로 페이지를 수정하면 상태(status) 표시가 일반 텍스트로 바뀐다. 수정한 뒤 상태를 다시 확인하라고 사용자에게 알린다.
- 이미지 파일은 만들기 전에 사용자에게 먼저 묻는다(`visuals.md`).
- 한 페이지가 1만 5천 자를 넘으면 하위 페이지로 나눈다.

## 절차

1. 요청에서 명시한 요구(대안, 비교 기준, 흐름, 제약, 숫자)를 짧은 점검표로 뽑는다. 비교 기준은 표의 열로, 흐름은 코드 블록 ASCII나 번호 목록으로 만든다. 간결은 문장에만 적용하고 내용 항목은 줄이지 않는다.
2. 유형을 고르고 뼈대에 맞춰 쓴다.
3. 저장 전에 점검표를 하나씩 확인한다. 대안마다 흐름, 정책·제약, 장애 시 대체 동작, 위험, 요청한 규모 산정을 보고 빠진 것은 다른 내용을 지우지 말고 추가한다. 길이가 넘으면 문서를 나눈다.
4. 파일로 썼다면 `node <루트>/scripts/kimchi-check.mjs <파일>`을 실행한다.
5. 출력대로 고친다. "멈춰라"가 나오면 멈추고 남은 위반을 알린다.
