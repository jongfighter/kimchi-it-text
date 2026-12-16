---
name: notion-writer
description: Use when writing a new Korean Notion page or Notion-flavored Markdown (온보딩 안내, 설계 제안서, 회고, 공지, 위키 페이지), including adding a diagram or image to them. Not for proofreading an existing file, and not for agent instruction files (CLAUDE.md, AGENTS.md, GEMINI.md, PROGRESS.md, plan files).
---

# Notion 문서 쓰기

`<루트>`는 이 스킬 폴더 기준 `../../`다. 쓰기 전에 `reference/style.md`와 `reference/visuals.md`를 읽는다. 문서 유형별 뼈대는 `reference/templates.md`, 문법은 `reference/format.md`를 필요할 때만 읽는다.

## 출력

- 전달 경로로 형식을 고른다. 파일로 써서 사용자가 Notion 앱에 붙여넣는다면 표준 마크다운(제목, 목록, 표, mermaid 코드 블록, `>` 인용, `---`)으로 쓴다. `<callout>`, `<toggle>`, `<table-of-contents />`, `<columns>`는 붙여넣으면 글자 그대로 보인다. 본문이 Notion API나 MCP(notion-create-pages 등)로 가면 Notion 마크다운(v2) 태그를 쓴다. 불분명하면 붙여넣기용으로 쓴다.
- 첫 줄 제목은 페이지 제목이 따로 있으면 쓰지 않는다. 본문은 `##`부터 시작한다.
- 긴 문서(2천 자 이상)의 목차는 API 경로에서만 `<table-of-contents />`를 맨 위에 둔다.

## 시각화

| 필요 | 쓸 것 |
|---|---|
| 비교 | 마크다운 표(표 안에는 인라인만) |
| 흐름·구조 | `mermaid` 코드 블록. 노드 9개 이하, 넘으면 나눈다 |
| 핵심 한 줄·주의 | API 경로는 callout 하나, 붙여넣기는 `>` 인용 |
| 부가 설명·긴 로그 | API 경로는 toggle, 붙여넣기는 소제목 아래 문단 |

HTML은 위 태그 말고는 쓰지 않는다. `<div>`, `<b>`, `<mark>`는 글자 그대로 보이거나 저장이 거부되고, 게시 hook이 ERROR로 막는다. 글자 그대로 `<`를 쓸 때는 `\<`로 이스케이프한다.

## 서식을 아끼는 이유

이모지는 API 경로 callout의 `icon` 속성에만 쓴다. 제목, 본문, 목록에 쓰면 ERROR다. 굵은 글씨는 1천 자당 5개를 넘으면 ERROR이므로, 구분은 제목과 callout으로 한다.

예: 짧은 공지는 callout(붙여넣기는 `>` 인용) 하나에 "월요일부터 인수인계가 10:30에 시작한다"와 영향 범위, 할 일, 문의처를 쓴다. 이모지와 굵은 글씨는 넣지 않는다.

## 절차

1. 요청에서 명시한 요구(대안, 비교 기준, 흐름, 제약, 숫자)를 짧은 점검표로 뽑는다. 비교 기준은 표의 열로, 흐름은 mermaid나 번호 목록으로 만든다. 간결은 문장에만 적용하고 내용 항목은 줄이지 않는다.
2. 유형을 고르고 뼈대에 맞춰 쓴다.
3. 저장 전에 점검표를 하나씩 확인한다. 대안마다 흐름, 정책·제약, 장애 시 대체 동작, 위험, 요청한 규모 산정을 보고 빠진 것은 다른 내용을 지우지 말고 추가한다. 길이가 넘으면 문서를 나눈다.
4. 파일로 썼다면 `node <루트>/scripts/kimchi-check.mjs <파일>`을 실행한다.
5. 출력대로 고친다. "멈춰라"가 나오면 멈추고 남은 위반을 알린다.
6. 이미지 파일은 만들기 전에 사용자에게 먼저 묻는다.
