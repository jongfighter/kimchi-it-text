import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { checkText } from '../lib/check.mjs';
import { isTransliteration } from '../lib/gloss.mjs';
import { rewriteParas } from '../lib/score.mjs';

const fx = (n) => fs.readFileSync(new URL(`./fixtures/corpus/${n}`, import.meta.url), 'utf8');
const ids = (t, o) => checkText(t, o).map((v) => v.id);
const count = (t, o) => checkText(t, o).length;

test('오탐 묶음: 정상 IT·데이터 문단은 ERROR 0건', () => {
  const v = checkText(fx('normal.md')).filter((x) => x.severity === 'ERROR');
  assert.deepEqual(v.map((x) => `${x.line} ${x.id} ${x.text}`), []);
});

test('정탐 샘플: AI식 보고서에서 기대 규칙이 의도한 줄에 나온다', () => {
  const found = checkText(fx('ai-report.md'));
  const expected = JSON.parse(fx('ai-report.expected.json'));
  const sev = expected._severity;
  for (const [id, at] of Object.entries(expected)) {
    if (id === '_severity') continue;
    for (const line of [].concat(at)) assert.ok(found.some((v) => v.id === id && v.line === line && v.severity === sev[id]), `${id} @${line} ${sev[id]}`);
  }
});

test('활용형·띄어쓰기', () => {
  const rows = [
    ['LIT_BANGJEUNG', '이는 역량을 방증했다.'], ['LIT_GUIGYEOL', '논의가 하나로 귀결된다.'], ['LIT_READS_AS', '값이 오류로 읽힌다.'],
    ['LIT_GALLAE', '문제가 두갈래로 나뉜다.'], ['LIT_DOUBLE_EDGE', '자동화는 양날의검이다.'], ['BIZ_GRAND_ERR', '성장의 지렛대로 삼는다.'], ['BIZ_JOURNEY', '고객 여정을 혁신합니다.'], ['LIT_NEW_HORIZON', '조직이 새로운지평을 연다.'], ['BIZ_GRAND_ERR', '업계 지형도를 바꾼다.'], ['BIZ_FRICTION', '도입 과정의 마찰을 줄인다.'], ['GEN_NOT_JUST_BUT', '단순한 도구가 아닌 플랫폼이다.'],
  ];
  for (const [id, t] of rows) assert.equal(ids(t).filter((x) => x === id).length, 1, t);
  assert.equal(count('결과를 잘 읽는다. 로그가 잘 읽힌다.'), 0);
});

test('등급·밀도: WARN은 1건부터 보인다', () => {
  assert.equal(count('고도화를 했다. 극대화도 했다.'), 2);
  assert.equal(checkText('고도화를 했다.')[0].severity, 'WARN');
});

test('STE_LENGTH: 산문 32·목록 26어절 초과만 WARN, ERROR 등급은 없다', () => {
  const s = (n) => Array.from({ length: n }, (_, i) => `단어${i}`).join(' ') + '다.';
  assert.equal(count(s(32)), 0);
  assert.equal(checkText(s(33))[0].severity, 'WARN');
  assert.equal(count(`- ${s(26)}`), 0);
  assert.equal(checkText(`- ${s(27)}`)[0].id, 'STE_LENGTH');
  assert.equal(count(`${s(26)} ${s(26)} ${s(5)}`), 1); // 3문장 이상 문단에서 25어절 초과가 2개
  assert.equal(count(`${s(26)} ${s(5)} ${s(5)}`), 0);
});

test('억제: 도메인 문맥이면 WARN을 버리고, ERROR는 바로 붙은 복합어일 때만 버린다', () => {
  const warn = (w) => `${w}. ${w}. ${w}.`;
  assert.equal(count(warn('검정 결과 유의미한 차이가 있다(p<0.05)')), 0);
  assert.equal(count(warn('인프라 병목이 있다')), 0);
  assert.equal(count(warn('유의미한 차이가 있다')), 3);
  assert.equal(count('CI 파이프라인을 고쳤다. 네트워크 병목을 풀었다. 처리 레이어를 나눴다.'), 0);
  assert.equal(count('테스트 하네스를 만든다.'), 0);
  assert.equal(count('이 하네스는 테스트를 돌린다.'), 1);
  assert.equal(count('LLM 가드레일을 둔다.'), 0);
  assert.equal(count('CI 게이트를 둔다.'), 0);
  assert.equal(count('배포 게이트를 둔다. 배포 게이트를 닫는다. 배포 게이트를 연다.'), 3); // 같은 규칙 3건
  assert.equal(count('레이어드 구조를 쓴다.'), 0);
});

test('마스킹: 인용문·코드는 0건, 줄 번호 유지, 강조 블록은 검사', () => {
  assert.equal(count('> 하네스와 청사진\n'), 0);
  assert.equal(count('```\n하네스\n```\n'), 0);
  const v = checkText('첫 줄이다.\n\n> [!NOTE]\n> 청사진을 그린다.\n');
  assert.deepEqual(v.map((x) => [x.id, x.line]), [['LIT_BLUEPRINT', 4]]);
  assert.deepEqual(checkText('가\n\n> 인용\n\n나 청사진\n').map((x) => x.line), [5]);
});

test('영문 병기: 목록은 ERROR, 음역·약어·버전은 통과, 기타는 1회부터 WARN', () => {
  assert.deepEqual(ids('정렬(Alignment)을 맞춘다.'), ['GLOSS_AI']);
  assert.equal(count('쿠버네티스(Kubernetes)와 API(SLA)와 버전(v2.1)과 응답(ms)을 쓴다.'), 0);
  assert.equal(count('경험(Experience)과 효율(Efficiency)을 본다.'), 2);
  assert.deepEqual(ids('경험(Experience)과 효율(Efficiency)과 측정(Measurement)을 본다.'), ['GLOSS_OTHER', 'GLOSS_OTHER', 'GLOSS_OTHER']);
});

test('엠 대시: 본문은 위반, 표의 빈 칸 표시는 통과', () => {
  assert.deepEqual(ids('성과는 컸다 — 비용은 줄었다.'), ['EM_DASH']);
  assert.equal(count('| 항목 | 값 |\n|---|---|\n| 오류율 | — |\n'), 0);
  assert.equal(count('| 항목 | 값 |\n|---|---|\n| 오류율 | 0.2% — 낮음 |\n'), 1);
});

test('STYLE: 구조 규칙과 끄기 옵션', () => {
  const p = (s) => `${s}\n\n`;
  assert.ok(ids(p('또한 서버를 고쳤다.') + p('더불어 쿼리도 고쳤다.')).includes('STYLE_OPENER'));
  assert.ok(ids('이번 개편은 매우 크게 바뀌었다.').includes('STYLE_FILLER'));
  assert.ok(ids('자동화를 넘어 지능화로 나아갔다.').includes('STYLE_CONTRAST'));
  assert.equal(count('자동화를 넘어 지능화로 나아갔다.', { style: false }), 0);
  assert.equal(count('# A\n\n또한 서버를 고쳤다.\n\n# B\n\n더불어 쿼리도 고쳤다.\n'), 0);
});

test('병합 사전: 억제어, 활용형, 같은 자리 한 번만', () => {
  const rows = [
    ['마찰열이 생긴다.', 0], ['표면 마찰력을 잰다.', 0], ['팀 간 마찰을 줄였다.', 1], ['무역 마찰을 줄인다.', 0], ['여행 일정을 짠다.', 0], ['고객 여정을 그린다.', 1],
    ['도로가 두 갈래로 나뉜다.', 0], ['분기 대출 레버리지를 본다.', 0], ['주파수 스펙트럼을 본다.', 0], ['블랙박스 테스트를 한다.', 0],
    ['이 결과는 여러 요인에 기인한다.', 1], ['수요 둔화로 읽히는 신호다.', 1], ['이 일은 서버 CPU 병목이다.', 0],
  ];
  for (const [text, n] of rows) assert.equal(count(text), n, text);
  assert.deepEqual(ids('오류가 조용히 쌓였다.'), ['ASSERT_SILENT']);
  assert.equal(ids('은탄환은 없다.').join(), 'LIT_DOUBLE_EDGE');
});

test('문단 점수 8점 이상은 재작성 권고', () => {
  const text = fs.readFileSync(new URL('./fixtures/corpus/ai-report.md', import.meta.url), 'utf8');
  const rw = rewriteParas(text, checkText(text));
  assert.ok(rw.length > 0 && rw.every((p) => p.score >= 8));
  assert.equal(rewriteParas('오류가 났다.', []).length, 0);
});

test('근접 억제: 앞 두 어절의 도메인어는 통과, "-의" 비유와 먼 도메인어는 ERROR', () => {
  assert.equal(count('pytest 기반 하네스로 돌린다.'), 0);
  assert.equal(count('pytest 기반\n하네스로 돌린다.'), 0);
  assert.deepEqual(ids('AI 도입의 가드레일을 세워야 한다.'), ['IDIOM_GUARDRAIL']);
  assert.deepEqual(ids('우리는 LLM을 쓴다. 가드레일을 둔다.'), ['IDIOM_GUARDRAIL']);
  assert.equal(count('AI 에이전트의 가드레일을 둔다.'), 0);
});
