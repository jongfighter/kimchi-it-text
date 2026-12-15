# kimchi-text

AI가 쓴 한국어 문서를 실무자가 쓴 것처럼 읽히게 교정하는 플러그인이다. 오타 검수가 아니다. 직역어, 번역투, 명사화, 이중 피동, 두괄식 위반, 행위 주체 생략, 즉석 약어, 이상한 글자를 잡는다.

## 구성

| 종류 | 이름 | 역할 |
|---|---|---|
| hook | 문서 저장 | 한국어 문서를 쓰거나 고친 직후 검사하고 수정을 요구한다 |
| hook | 명령 실행 | 커밋과 게시 명령에 담긴 한국어를 실행 전에 검사한다 |
| hook | 외부 도구 호출 | Notion, Jira, Confluence에 보내는 글을 보내기 전에 검사한다 |
| skill | writing-guide | 작성 지침과 훅 안내에 반응하는 방법 |
| skill | proofread | 기존 문서를 교정하는 절차 |
| skill | ai-wording | 작성 후 검사기를 돌려 고치는 절차 |
| agent | structure-reviewer | 구조 점검(읽기 전용) |
| agent | proofreader | 파일 직접 교정 |
| agent | meaning-checker | 원본과 교정본의 사실 비교(읽기 전용) |

## 설치

Claude Code:

```
/plugin marketplace add jongfighter/kimchi-text
/plugin install kimchi-text@kimchi-text
```

로컬 폴더로 시험하려면 `claude --plugin-dir <경로>`를 쓴다.

Codex:

```
codex plugin marketplace add jongfighter/kimchi-text
codex plugin add kimchi-text@kimchi-text
```

Codex는 훅을 신뢰한다고 승인해야 동작한다. 업데이트하면 다시 승인한다. 0.0.1 버전에서 Codex 훅은 검증하지 못했다. Windows에서는 Codex가 훅을 PowerShell로 실행해 `${PLUGIN_ROOT}`가 풀리지 않을 수 있다.

Antigravity CLI:

```
agy plugin install jongfighter/kimchi-text
```

## 규칙 요약

- 두괄식, 한 문장 32어절 이내(목록 항목은 26어절), 앞수식 15자 이내
- 동사 중심 서술, 능동태와 행위 주체 명시
- 조사 `의`와 접속 어미 반복 제한
- 즉석 약어와 이상한 글자 금지. 한글 단어 바로 뒤 괄호 안의 한국 자형 한자(`검증(檢證)`)는 허용한다. 한자 수가 앞 한글 음절 수 이하여야 하고, 일본 신자체·중국 간체(`검증(検証)`)는 위반이다.
- 직역어와 은유 금지. 금지 표현 목록은 `lib/rules.json`에 있고, 대체 표현은 훅 피드백과 `--json`이 알려 준다.

## 0.0.2 변경

- 괄호 한자 허용 규칙, `--json` 출력, ai-wording 압축(대체 표현 열 삭제)

## 0.0.3 변경: 등급, 억제, 구조 규칙

- 등급: ERROR만 차단한다(수정 요구). WARN과 STYLE은 1건부터 보여 주지만 차단하지 않는 참고 안내다. STYLE은 문장 구조·리듬 휴리스틱이다. 표지는 `[E]`, `[W]`, `[S]`다.
- 등급(0.0.3): 대상은 AI가 쓴 문서다. 사람도 쓰는 표현이라는 이유만으로는 오탐이 아니며, 고치면 뜻·용어·문자 그대로의 쓰임이 틀어질 때만 오탐으로 본다. `에 의해`, `에 의한`, `에 대한`, `하는 것이 가능`, 명사화+`진행`·`수행`, 조사 `의` 3회, `단순히 … 아니라`, `비로소`, `에 있어서`, `게이트`, `비대칭`, `도표`, 영문 약어 미정의·즉석 약어도 ERROR다. 문자 그대로 쓰는 경우(`서버에 있어서 접근 불가`, NAND 게이트, 라우팅 비대칭, `<도표 3>`, LG·BERT)는 패턴과 억제어로 좁혀 오탐을 막는다. 문장 길이는 STE_LENGTH(어절 기준) WARN이고 ERROR 등급이 없다. 약어는 한국어 이름 바로 뒤 `(ACR)`을 정의로 보고, SQL 예약어와 영어 낱말은 약어로 보지 않는다.
- 억제: WARN 단어는 같은 문단 앞뒤 60자나 가까운 제목에 도메인 키워드(p-value, 인프라, CI 등)가 있으면 버린다. `하네스`, `가드레일` 같은 ERROR 단어는 바로 붙은 복합어이거나 매칭 앞 두 어절(문단 기준, 문장부호뿐인 토큰 제외) 안에 도메인어가 있을 때만 버린다(`pytest 기반 하네스`, `LLM 출력 가드레일`). 바로 앞 어절이 도메인어 없는 `-의` 꼴이면 비유로 보고 버리지 않는다(`AI 도입의 가드레일`). `AI 및 ML 가드레일`처럼 도메인어가 세 어절 앞이면 ERROR다. 키워드와 기준값은 `lib/rules.json`, `lib/structure.json`, `lib/gloss.json`에 있다.
- 안내 방식: WARN·STYLE은 세션 안에서 파일·규칙·문구 단위로 한 번만 보여 준다. 한 번에 규칙 3개(사람 문서 검출 비율 대비 AI 문서 검출 비율(lift)이 높은 순, 그다음 건수. 이미 보여 준 규칙·`ACRONYM_*`·`GLOSS_OTHER`는 뒤로)와 나머지 건수 한 줄, 약 500자이고 명령형을 쓰지 않는다. Edit는 문서 전체의 수정 전후 개수를 비교해 새로 늘어난 것만 보인다. 커밋·게시 직전(Bash, MCP)에는 WARN 안내를 보내지 않고 ERROR만 막는다. ERROR와 WARN이 함께 있으면 차단 메시지 끝에 짧은 `참고` 절로 붙는다.
- 마스킹: 코드 블록, 인라인 코드, URL, 프론트매터, 인용문(`>`)은 같은 길이 공백으로 지워 검사하지 않는다. `> [!NOTE]` 강조 블록은 검사한다. 인용문으로 금지어를 감싸 피하지 않는다.
- 영문 병기: 약어·버전·단위·음역(`쿠버네티스(Kubernetes)`)은 통과, AI식 일반 명사(`정렬(Alignment)`)는 ERROR, 그 밖은 1회부터 WARN이다.
- 구조 규칙(STYLE)은 아홉 가지다. 도입어, 수식어, 구체성, 굵은 불릿, 3단 나열, 문장 길이, 대조구, 끝맺음, 피동 밀도를 본다. 커밋·PR·이슈 글에는 적용하지 않고, Edit에서는 수정 전 문서에 이미 있던 WARN·STYLE을 보고하지 않는다.
- 플랫폼별 안내 경로: Claude Code는 PostToolUse에서 `hookSpecificOutput.additionalContext`(종료 코드 0)로 보낸다. 확인했다. PreToolUse에는 보내지 않는다. `permissionDecision: allow`를 함께 보내면 사용자 승인을 건너뛰기 때문이다. agy는 PostToolUse `overwriteResult`로 보낸다. 확인했다. agy PreToolUse는 allow에 붙인 글이 모델에 닿지 않아(여러 형식을 시험했다) 안내 경로가 없다. Codex는 PostToolUse `additionalContext`가 문서상 가능하지만 확인하지 못해(미검증) 안내를 끈 상태이고 ERROR 차단만 한다.
- CLI: `node scripts/kimchi-check.mjs <파일>`은 위반 줄과 등급별 건수를 stderr에 쓴다. 종료 코드는 ERROR가 있을 때만 1이다(WARN·STYLE만 있으면 0). 문단 점수 상위 3개(ERROR 3점, WARN 2점, STYLE 2점, 반전 펀치라인 4점, 구체성 부족 3점)도 함께 쓴다. 문단 점수가 8점 이상이면 `재작성 권고` 줄이 붙는다(`--json`은 `rw`, 훅 메시지는 한 줄). `--json`은 같은 내용을 경로 없이 쓴다.
- 반복 차단: 지문과 연속 횟수에는 ERROR만 들어간다. 같은 대상에서 3번 연속 막으면 지문이 달라도 멈추라고 안내한다.

## 사실 보존과 기계 교정

`node scripts/kimchi-check.mjs --facts <전> <후>`는 수정 전 문서의 숫자+단위, 날짜, 버전, 인라인 코드, 영문 식별자를 수정 후 파일과 비교한다. 어디에도 남지 않은 것은 `{n, lost}` JSON으로 알리고 종료 코드 1을 돌려준다. 한글 이름·용어·조건은 확인하지 못한다. `--fix <파일>`은 이중 피동(`되어진다` -> `된다`), `하는 것이 가능하다`, 괄호 안 일본·간체 자형, 폭 없는 문자를 본문에서만 고치고 고친 건수를 출력한다. 줄바꿈, BOM, 유니코드 형태는 그대로 두고 고친 곳이 없으면 쓰지 않는다.

훅은 Claude Write·Edit(`originalFile`)와 agy edit_file에서 같은 비교를 해 사라진 사실을 최대 5개까지 알린다. 이 안내는 반복 횟수에 들어가지 않고, Codex patch에는 아직 적용하지 않는다.

## 0.0.3 사전 병합

Gemini 사전의 쓸 만한 규칙을 `lib/rules.json`에 합쳤다. 대조·완충, 번역투 관용구, 문어체 부사, 거대 은유, 데이터 수사, 유행어가 들어갔다. 이미 있는 표현은 기존 규칙 ID를 넓혔고, 피동 서술 밀도(`STYLE_PASSIVE`)를 더했다. 약어 사전은 표준 약어로 보강했다.

## 검사하지 않는 것

코드 블록, 인라인 코드, URL, HTML 태그, 프론트매터는 검사하지 않는다. 셸 리다이렉션으로 쓴 문서도 검사하지 못한다.

## 반복 방지

같은 위반이 연속으로 두 번 남으면 훅이 안내를 바꾼다. 그때부터 더 고치지 않고 사용자에게 위반 목록을 알리고 멈춘다. 멈춘 뒤에도 위반이 남아 있는 동안 커밋과 게시는 계속 차단된다.

## pre-commit 사용

```
node scripts/kimchi-check.mjs docs/guide.md
```

ERROR가 있을 때만 종료 코드 1을 돌려준다. `--json`을 붙이면 위반을 짧은 JSON(`{n, c:{ERROR,WARN,STYLE}, v:[{id,s,l,m}], r, top, rw}`)으로 stdout에 쓴다. proofread 스킬이 이 JSON을 proofreader에게 넘긴다. Git pre-commit 훅에서 변경된 문서 경로를 인자로 넘기면 된다.

## 테스트와 평가

```
npm test
claude plugin eval . --no-publish
```

평가 사례는 `evals/`에 있고 결과는 `evals/results/`에 쌓인다. 이 폴더는 추적하지 않는다.
