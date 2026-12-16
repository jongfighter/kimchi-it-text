# Confluence 문법

MCP에 넘기는 본문 형식은 도구마다 다르다(마크다운, storage 형식, Atlassian 문서 형식인 JSON). 도구 설명에서 형식을 확인하고 그 형식으로 쓴다. 아래 매크로 문법은 공식 문서로 확인하지 못했다. 형식이 맞지 않으면 표준 마크다운으로 쓴다.

## 마크다운

- 제목은 `#`~`###`, 표는 마크다운 표, 코드는 ``` 울타리다.
- 표는 머리 행, 구분 행, 본문 행의 `|` 개수를 맞춘다.

- 알림은 `> 참고:` / `> 주의:` 인용, 목차는 제목 목록으로 쓴다. 본문이 마크다운이면 아래 XML과 위키 마크업을 넣지 않는다.

## storage 형식 매크로(본문 전체가 storage 형식일 때만)

- 목차: `<ac:structured-macro ac:name="toc" />`
- 정보 패널: `ac:name="info"`(주의는 `note`, 경고는 `warning`) 안에 `<ac:rich-text-body>`를 둔다.
- 펼침: `ac:name="expand"`와 `<ac:parameter ac:name="title">`
- 코드: `ac:name="code"`와 `<ac:parameter ac:name="language">`. 언어에 mermaid를 쓰면 hook이 막는다.

## 깨지는 것

| 쓰면 | 결과 |
|---|---|
| mermaid(울타리, `{code:mermaid}`, JSON 코드 블록의 `language`) | 그림이 아니라 코드로 보인다. hook이 ERROR로 막는다 |
| 이모지 | ERROR |
| 수정 호출 | status 표시가 일반 텍스트로 바뀐다 |
