# kimchi-it-text

AI가 쓴 한국어 문서를 실무자가 쓴 것처럼 읽히게 하는 플러그인이다. 오타 검수가 아니다. 대상은 IT 회사의 문서(설계 문서, 장애 보고, PR·커밋, API 문서, 기술 블로그, 기획서)다. IT 밖 분야의 문서는 단어를 글자 그대로 쓴 경우에도 오판이 날 수 있다. 직역어, 번역투, 명사화, 이중 피동, 두괄식 위반, 행위 주체 생략, 즉석 약어, 이상한 글자와 서식 오류를 잡는다.

## 구성

| 종류 | 이름 | 역할 |
|---|---|---|
| hook | 문서 저장 | 한국어 문서를 쓰거나 고친 직후 검사하고 수정을 요구한다 |
| hook | 명령 실행 | 커밋과 게시 명령에 담긴 한국어를 실행 전에 검사한다 |
| hook | 외부 도구 호출 | Notion, Jira, Confluence에 보내는 글을 보내기 전에 검사한다 |
| skill | confluence-writer | Confluence 페이지와 Jira 이슈·댓글 쓰기 |
| skill | notion-writer | Notion 페이지 쓰기 |
| skill | md-writer | README, 설계 문서, PR 설명 쓰기 |
| skill | txt-writer | .txt 문서와 커밋 메시지 쓰기 |
| skill | proofread | 기존 문서를 교정하는 절차 |
| skill | ai-wording | hook 안내를 받은 뒤 검사기로 고치는 절차 |
| agent | structure-reviewer | 구조와 시각화 점검(읽기 전용) |
| agent | proofreader | 파일 직접 교정 |
| agent | meaning-checker | 원본과 교정본의 사실 비교(읽기 전용) |

공통 지침은 `lib/guide/style.md`(문체)와 `lib/guide/visuals.md`(표·그림 선택, 이미지는 먼저 묻기)다. 이전 writing-guide skill의 내용이 `style.md`로 옮겨 갔다.

## 설치

Claude Code:

```
/plugin marketplace add jongfighter/kimchi-it-text
/plugin install kimchi-it-text@kimchi-it-text
```

Codex:

```
codex plugin marketplace add jongfighter/kimchi-it-text
codex plugin add kimchi-it-text@kimchi-it-text
```

Codex는 hook 신뢰 승인이 필요하다. Codex hook은 검증하지 못했다. Windows에서는 `${PLUGIN_ROOT}`가 풀리지 않을 수 있다.

Antigravity CLI:

```
agy plugin install jongfighter/kimchi-it-text
```

## 등급

ERROR만 차단한다. WARN과 STYLE은 차단하지 않는 참고 안내다(Codex는 안내 경로를 검증하지 못해 ERROR 차단만 한다). 표지는 `[E]`, `[W]`, `[S]`다. 규칙 판정은 `lib/*.json`에 있다. 0.0.3과 0.0.4의 상세 규칙은 `docs/history.md`에 있다.

## 0.0.5 변경: 서식 검사

- 이모지는 ERROR다(제목·본문·목록·커밋 전부). Notion callout의 `icon` 속성만 허용한다.
- 굵은 글씨(`BOLD_DENSE`): 1천 자 이상 문서에서 3개 이상이고 1천 자당 5개를 넘으면 ERROR다. 라벨(`**상태:**`)은 세지 않고, Edit는 굵은 글씨가 늘었을 때만 막는다.
- 로컬 `.md`·`.mdx`·`.txt`의 서식은 WARN이다: 표 칸 수, 울타리 밖 mermaid와 박스 그림, mermaid 종류, 박스 안 한글, .txt의 마크다운 문법과 80칸 초과(`FMT_*`).
- 발행 경로는 ERROR다. Confluence 본문에 mermaid가 있으면 막는다(마크다운 울타리, storage 형식, JSON 문서 형식의 객체와 문자열, 위키 마크업). Notion 본문에 허용 목록 밖 HTML 태그가 있어도 막는다. Jira는 막지 않는다.
- 같은 문서를 6번 막으면 위반이 번갈아 나와도 멈추라고 알린다. 사실 소실 안내도 6번까지다. Codex의 Add File도 길이를 검사한다.
- `STYLE_CV`는 기본에서 뺐다(`--cv`로 켠다). `배포창`·`20초창`은 잡고 `실시간 창`은 통과시킨다.

## 길이와 링크

한글 비중이 30% 이상인 문서가 대상이다. 문단은 400자, 문서는 15,000자, README는 5,000자를 넘으면 ERROR다(`lib/length.json`). `--links <파일...>`은 나눈 문서의 깨진 링크를 확인한다.

## 반복 방지

같은 대상에서 ERROR 서명이 직전과 같거나 6번 막히면 hook이 안내를 바꾼다. 그때부터 더 고치지 않고 사용자에게 위반 목록을 알리고 멈춘다. CLI도 같은 기준이다.

## CLI

```
node scripts/kimchi-check.mjs docs/guide.md
```

위반 줄과 등급별 건수를 stderr에 쓴다. 종료 코드는 ERROR가 있을 때만 1이다. `--json`은 짧은 JSON(`{n, c, v, r, top, rw}`)으로 쓴다. `--facts <전> <후>`는 사라진 사실, `--fix`는 기계 교정, `--prep`과 `--verify`는 proofread 절차용이다. Git pre-commit hook에서 변경된 문서 경로를 넘기면 된다.

## 검사하지 않는 것

코드 블록, 인라인 코드, URL, HTML 태그, 프론트매터, 인용문은 검사하지 않는다. 셸 리다이렉션과 복사·이동한 파일도 검사하지 못한다.

설계 문서는 플러그인 없이 쓸 때보다 짧고 세부 내용이 적을 수 있다. 요청한 비교 기준이 모두 들어갔는지 확인한다.

## 테스트

```
npm test
claude plugin eval . --no-publish
```

평가 사례는 `evals/`에 있다. 결과 폴더는 추적하지 않는다.
