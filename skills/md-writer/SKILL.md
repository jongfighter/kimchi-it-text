---
name: md-writer
description: Use when writing a Korean Markdown file that lives in a repository (README, CHANGELOG, design.md, .mdx) or a pull request description, including adding a diagram, 구조도, or PNG image to such a file. Not for pages that go to Confluence, Jira, or Notion, not for commit messages or plain .txt files, not for proofreading an existing file, and not for agent instruction files (CLAUDE.md, AGENTS.md, GEMINI.md, PROGRESS.md, plan files).
---

# 마크다운 문서와 PR 설명 쓰기

`<루트>`는 이 스킬 폴더 기준 `../../`다. 쓰기 전에 `reference/style.md`와 `reference/visuals.md`를 읽는다. 유형별 뼈대는 `reference/templates.md`, 문법은 `reference/format.md`를 필요할 때만 읽는다.

## 출력

- PR 설명은 이 스킬이 맡는다. 변경 요약을 첫 문장에, 그다음 이유, 확인한 방법 순서로 쓴다.
- README는 개요와 링크 위주로 쓰고 5,000자를 넘기지 않는다. 상세는 `docs/`로 나눈다.
- 구조도나 이미지 요청은 PNG 파일을 만들기 전에 먼저 묻는다. 요청이 있어도 묻는다(`visuals.md`의 이미지 파일 절).
- 제목 단계를 건너뛰지 않는다(`##` 다음에 `####`를 쓰지 않는다).

## 시각화

| 필요 | 쓸 것 |
|---|---|
| 비교 | 마크다운 표. 머리 행, 구분 행, 본문 행의 칸 수를 맞춘다 |
| 흐름·구조 | ` ```mermaid ` 블록(주제마다 하나) |
| 주의·경고 | `> [!NOTE]`, `> [!WARNING]` |
| 디렉터리 구조 | ``` 코드 블록 |

mermaid 첫 줄은 `graph TD`, `sequenceDiagram` 같은 종류다. 박스 대신 화살표 줄을 코드 블록 안에 두고 본문과 같은 한글 용어를 쓴다(한글은 폭이 달라 테두리가 어긋난다). 그림 위치를 어긴 경우 검사기가 WARN으로 알린다.

## 서식을 아끼는 이유

이모지는 ERROR다. 굵은 글씨는 1천 자당 5개를 넘으면 ERROR이므로 구분은 제목으로 한다. 짧은 글(1천 자 미만)은 굵은 글씨가 몇 개 있어도 걸리지 않지만 쓰지 않는 편이 낫다.

예: 라벨 목록 대신 `## 변경`, `## 확인` 제목을 쓴다. 변경 내역이 3개 이하면 목록 대신 문장으로 쓴다.

## 절차

1. 요청에서 명시한 요구(대안, 비교 기준, 흐름, 제약, 숫자)를 짧은 점검표로 뽑는다. 비교 기준은 표의 열로, 흐름은 mermaid나 번호 목록으로 만든다. 간결은 문장에만 적용하고 내용 항목은 줄이지 않는다.
2. 유형을 고르고 뼈대에 맞춰 쓴다.
3. 저장 전에 점검표를 하나씩 확인한다. 대안마다 흐름, 정책·제약, 장애 시 대체 동작, 위험, 요청한 규모 산정을 보고 빠진 것은 다른 내용을 지우지 말고 추가한다. 길이가 넘으면 문서를 나눈다.
4. 파일이면 `node <루트>/scripts/kimchi-check.mjs <파일>`을 실행한다. PR 설명은 `gh pr create` 직전에 hook이 검사한다.
5. 출력대로 고친다. "멈춰라"가 나오면 멈추고 남은 위반을 알린다.
6. 이미지 파일은 만들기 전에 사용자에게 먼저 묻는다.
