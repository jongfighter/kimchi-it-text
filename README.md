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
| skill | ai-wording | 금지 표현과 대체어 표 |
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

- 두괄식, 한 문장 75자 이내, 앞수식 15자 이내
- 동사 중심 서술, 능동태와 행위 주체 명시
- 조사 `의`와 접속 어미 반복 제한
- 즉석 약어와 이상한 글자 금지
- 직역어와 은유 금지. 전체 표는 `skills/ai-wording/SKILL.md`에 있다.

## 검사하지 않는 것

코드 블록, 인라인 코드, URL, HTML 태그, 프론트매터는 검사하지 않는다. 셸 리다이렉션으로 쓴 문서도 검사하지 못한다.

## 반복 방지

같은 위반이 연속으로 두 번 남으면 훅이 안내를 바꾼다. 그때부터 더 고치지 않고 사용자에게 위반 목록을 알리고 멈춘다. 멈춘 뒤에도 위반이 남아 있는 동안 커밋과 게시는 계속 차단된다.

## pre-commit 사용

```
node scripts/kimchi-check.mjs docs/guide.md
```

위반이 있으면 종료 코드 1을 돌려준다. Git pre-commit 훅에서 변경된 문서 경로를 인자로 넘기면 된다.

## 테스트와 평가

```
npm test
claude plugin eval . --no-publish
```

평가 사례는 `evals/`에 있고 결과는 `evals/results/`에 쌓인다. 이 폴더는 추적하지 않는다.

`skills/ai-wording/SKILL.md`는 `node scripts/gen-ai-wording.mjs`로 만든다. 규칙을 바꾸면 다시 생성한다.
