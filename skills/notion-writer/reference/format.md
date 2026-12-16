# Notion 마크다운 문법

공식 명세(Notion 마크다운 v2)를 바탕으로 했다. 화면에서 mermaid 블록이 그림으로 그려지는지는 확인하지 못했다. 코드 블록으로 저장되는 것까지만 확인한 사실이다.

## 전달 경로

- 붙여넣기: 파일을 열어 복사해 붙이면 Notion이 표준 마크다운을 변환한다(제목, 목록, 표, 코드 블록과 mermaid, `>` 인용, `---`). 아래 태그는 변환되지 않고 글자로 보이므로 쓰지 않는다.
- API·MCP(notion-create-pages 등): 아래 Notion 마크다운(v2) 태그를 쓴다.
- 불분명하면 붙여넣기용 표준 마크다운으로 쓴다.

## 블록(API·MCP 경로)

```
<callout icon="💡" color="yellow_bg">
핵심 한 줄
</callout>

<toggle>
부가 설명
</toggle>

<table-of-contents />
```

- callout의 `icon`만 이모지를 쓸 수 있다(API 경로). 붙여넣기 문서에는 이모지를 쓰지 않는다.
- 제목은 `#`~`####`다. 코드는 들여쓰지 않고 울타리로 감싼다.
- 표는 마크다운 표나 `<table>` 중 하나만 쓰고 섞지 않는다. 셀에는 인라인만 넣는다.
- 한 요청에 블록은 5,000개까지다. 문단 중간의 이미지는 입력 오류가 난다.

## 쓰지 않는 것

`<div>`, `<p>`, `<b>`, `<img>`, `<mark>` 같은 HTML은 허용 목록 밖이다. 게시 hook은 Notion 명세의 태그(callout, toggle, table-of-contents, 표, mention, page, span 등)만 통과시킨다. 허용 목록은 `lib/format.json`이고, 연결된 Notion MCP의 도구 설명과 다르면 도구 설명을 따른다.
