import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { checkText } from '../lib/check.mjs';
import { decodeBuffer } from '../lib/text.mjs';
import { lostFacts } from '../lib/facts.mjs';
import { fixText } from '../lib/fixes.mjs';

const ids = (t, o) => checkText(t, o).map((v) => v.id);
const count = (t) => checkText(t).length;

test('규칙 양성: 분류마다 1건 이상', () => {
  const rows = [
    ['ARCH_HARNESS', '이 하네스는 테스트를 돌린다.'],
    ['IDIOM_BLAST', '폭발 반경을 줄였다.'],
    ['LIT_GALLAE', '문제를 두 갈래로 나눈다.'],
    ['LIT_SONBOTA', '코드를 손봤다.'],
    ['LIT_READS_AS', '이 값은 오류로 읽힌다.'],
    ['PREC_MUTATION', '뮤테이션 검증을 돌린다.'],
    ['PREC_BYTE_EQUAL', '두 파일이 바이트 단위로 동일하다.'],
    ['ASSERT_DIRECT', '단도직입적으로 말하면 이렇다.'],
    ['ASSERT_SILENT', '작업이 조용히 실패한다.'],
    ['ASSERT_SILENT', '오류를 조용히 삼켰다.'],
    ['ASSERT_NOBODY', '아무도 이 함수를 호출하지 않는다.'],
    ['ASSERT_HALVES', '시간을 절반으로 줄인다.'],
    ['ASSERT_PERSONIFY', '두 검사가 의견이 달랐다.'],
    ['ASSERT_LEAN', '이 설계는 가정에 기대고 있다.'],
    ['DOUBLE_PASSIVE', '문서가 작성되어졌다.'],
    ['DOUBLE_PASSIVE', '## 값이 바뀌어진다'],
    ['NOMINAL_VERB', '| 캐시 | 코드 검토를 진행했다 |'],
    ['DOUBLE_PASSIVE', '결과가 이렇게 되어진다.'],
    ['DOUBLE_PASSIVE', '화면에 표가 보여진다.'],
    ['DOUBLE_PASSIVE', '글이 쓰여진다.'],
    ['DOUBLE_PASSIVE', '값이 바뀌어진다.'],
    ['DOUBLE_PASSIVE', '이름이 불려진다.'],
    ['DOUBLE_PASSIVE', '기억이 잊혀진다.'],
    ['DOUBLE_PASSIVE', '범인이 잡혀진다.'],
    ['DOUBLE_PASSIVE', '문제가 풀려진다.'],
    ['DOUBLE_PASSIVE', '문이 닫혀진다.'],
    ['DOUBLE_PASSIVE', '문이 열려진다.'],
    ['DOUBLE_PASSIVE', '팀이 나뉘어진다.'],
    ['DOUBLE_PASSIVE', '책이 놓여진다.'],
    ['PASSIVE_EUIHAE', '담당자에 의해 처리된다.'],
    ['POSSIBLE_GEOT', '배포하는 것이 가능하다.'],
    ['EUI_ISSEOSEO', '운영에 있어서 중요하다.'],
    ['NOMINAL_VERB', '캐시 검토를 진행하였다.'],
    ['EUI_DAEHAN', '캐시에 대한 검토가 끝났다.'],
    ['TOO_MANY_EUI', '사용자 요청의 인증 토큰의 만료 시간의 검증을 한다.'],
    ['TOO_MANY_CLAUSES', '서버가 켜지며 요청이 들어오는데 처리는 되지만 응답은 느리므로 확인한다.'],
    ['STE_LENGTH', Array.from({ length: 33 }, (_, i) => `단어${i}`).join(' ') + '다.'],
  ];
  for (const [id, text] of rows) assert.ok(ids(text).includes(id), `${id}: ${text}`);
});

test('오탐 공격: 0건', () => {
  for (const t of [
    '그 팀이 되어 지원한다.',
    '화면이 보여 줬다.',
    '수정본을 API 게이트웨이 문서와 진도표에 첨부했다.',
    'GraphQL 뮤테이션을 호출한다.',
    '테스트는 개발총괄이 맡는다.',
    '델리게이트와 어그리게이트를 구분한다.',
    '두 가지 기준으로 나눈다.',
  ]) assert.equal(count(t), 0, t);
  assert.equal(count('두 축으로 나눈다.'), 1);
});

test('축약어: 즉석·표준·정의', () => {
  const rows = [
    ['초기 검증(IV)을 한다. 중기 검증(JK)을 한다. 후기 검증(LM)을 한다.', 3],
    ['초기 검증(IV)을 한다. IV를 쓴다.', 0],
    ['정보통신기술(ICT)을 쓴다. 정보 구조(ICQ)를 쓴다. 지표(ICR)를 쓴다.', 3],
    ['SQL의 SELECT, FROM, WHERE, GROUP BY, OPEN, CLOSE를 쓴다.', 0],
    ['데이터 계층(HDFS)과 저장소(HDFS)를 쓴다. 저장 계층(HDFS)이다.', 0],
    ['API 응답이 PR #12에서 바뀌었다.', 0],
    ['Horizontal Pod Autoscaler(HPA)를 켠다. HPA가 늘었다.', 0],
    ['HPA가 늘었다. KQZ가 줄었다. PWX가 같다.', 3],
    ['WIP: [FE] 로그인 화면 수정', 0],
    ['PROJ-123 이슈를 v2.1.0에서 고쳤다.', 0],
  ];
  for (const [t, n] of rows) assert.equal(count(t), n, t);
});

test('이상한 글자', () => {
  for (const t of ['이 方法은 빠르다.', '検증한다.', '값이 ㅎ 이다.', '깨진 글자 � 가 있다.', '숨은​글자가 있다.', '이 문장은 Привет 가 섞였다.']) {
    assert.ok(ids(t).includes('WEIRD_CHAR'), t);
  }
  for (const t of ['서울ㆍ부산을 잇는다.', '👨‍👩‍👧 가족이 모였다.', '하하ㅋㅋㅋ 좋다ㅠㅠ 그렇다.', '<ㅇㅅㅇ> 행사를 연다.']) assert.equal(count(t), 0, t);
  assert.equal(count('값이 ㅈㄹ 이다.'), 1);
  assert.equal(checkText('끝에 남은 글자다.\u200B')[0].severity, 'WARN'); // 줄 끝 보이지 않는 글자는 복사 잔여물이라 WARN
});

test('괄호 한자 허용 규칙', () => {
  const rows = [['검증(檢證)을 한다.', 0], ['検증한다.', 1], ['이 方法은 빠르다.', 1], ['檢證을 한다.', 1], ['검증(檢證確認)을 한다.', 1], ['검증(検証)을 한다.', 1], ['검증(检证)을 한다.', 1]];
  for (const [t, n] of rows) assert.equal(count(t), n, t);
});

test('자형 목록: 값이 키로 다시 나오지 않는다', () => {
  const m = JSON.parse(fs.readFileSync(new URL('../lib/hanja-variants.json', import.meta.url), 'utf8'));
  for (const v of Object.values(m)) assert.ok(!(v in m), v);
});

test('--json 출력: 형식, 경로 미포함, m 20자 이하, 종료 코드', () => {
  const f = path.join(os.tmpdir(), `kimchi-json-${process.pid}.md`);
  fs.writeFileSync(f, '이 하네스는 테스트를 돌린다.\n검증(検証)을 한다.\n');
  try {
    const r = spawnSync(process.execPath, [new URL('../scripts/kimchi-check.mjs', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), '--json', f], { encoding: 'utf8' });
    assert.equal(r.status, 1);
    const j = JSON.parse(r.stdout);
    assert.equal(j.n, j.v.length);
    assert.ok(j.n >= 2);
    for (const x of j.v) { assert.ok([...x.m].length <= 20); assert.ok(x.id in j.r); }
    assert.ok(!r.stdout.includes(f) && !r.stdout.includes(os.tmpdir()));
  } finally { fs.rmSync(f, { force: true }); }
});

test('코드·frontmatter·범위 밖 제외, 표·제목 적용', () => {
  assert.equal(count('```\n// 하네스 초기화\n```\n'), 0);
  assert.equal(count('설명은 `하네스`에 있다.'), 0);
  assert.equal(count('---\ntitle: 하네스\n---\n본문이다.\n'), 0);
  assert.equal(count('---\r\ntitle: 하네스\r\n---\r\n본문이다.\r\n'), 0);
  assert.equal(count('Only English harness text here.\n'), 0);
  assert.equal(count('| 항목 | 설명 |\n|---|---|\n| 폭발 반경 | 크다 |\n'), 1);
  assert.equal(count('# 하네스 설계\n'), 1);
  const long = '이 문장은 일부러 길게 쓰고 있어서 공백을 포함해 칠십오 자를 훌쩍 넘기며 읽는 사람이 숨을 쉴 곳을 찾기 어려워진다 정말로 길다 길다 길다.';
  assert.equal(count(`| 항목 | 설명 |\n|---|---|\n| a | ${long} |\n`), 0);
  assert.equal(count('긴 문장 `' + 'x'.repeat(100) + '` 이다.'), 0);
});

test('Edit 부분 검사: 바뀐 줄 범위만 보고', () => {
  const doc = '첫 줄은 하네스를 쓴다.\n\n둘째 줄은 깨끗하다.\n';
  assert.equal(checkText(doc, { ranges: [[3, 3]] }).length, 0);
  assert.equal(checkText(doc, { ranges: [[1, 1]] }).length, 1);
  assert.equal(checkText('```\n하네스\n```\n', { ranges: [[2, 2]] }).length, 0);
});

test('인코딩: BOM과 CRLF, 깨진 바이트', () => {
  const bom = decodeBuffer(Buffer.from('\ufeff---\r\ntitle: 하네스\r\n---\r\n본문이다.\r\n', 'utf8'));
  assert.equal(count(bom), 0);
  assert.equal(decodeBuffer(Buffer.from([0xff, 0xfe, 0xff, 0xfe, 0xfd, 0xff, 0xc3, 0x28])), null);
});

test('사실 보존: 사라진 사실 수', () => {
  const rows = [
    ['2,000건을 처리했다.', '처리했다.', 1],
    ['2,000건을 처리했다.\n\n다른 절이다.', '다른 절이다.\n\n2,000건을 처리했다.', 0],
    ['2,000건이 쌓였다.', '2000건을 쌓았다.', 0],
  ];
  for (const [a, b, n] of rows) assert.equal(lostFacts(a, b).length, n, a);
});

test('기계 교정: 표', () => {
  const rows = [
    ['되어진다', '된다'], ['보여졌다', '보였다'], ['쓰여진', '쓰인'], ['나뉘어지는', '나뉘는'],
    ['처리하는 것이 가능하다', '처리할 수 있다'], ['검증(検証)을', '검증(檢證)을'],
    ['부풀려진 값', '부풀려진 값'], ['원하는 것이 가능하다', '원하는 것이 가능하다'], ['되어 진다', '되어 진다'],
    ['개발에 있어서', '개발에 있어서'], ['캐시에 있어서 응답이 빠르다', '캐시에 있어서 응답이 빠르다'], ['```\n보여졌다\n```', '```\n보여졌다\n```'], ['`보여졌다`', '`보여졌다`'],
  ];
  for (const [a, b] of rows) assert.equal(fixText(a).text, b, a);
});

test('안내 순위: lift 순, ACRONYM_*·GLOSS_OTHER와 이미 본 규칙은 뒤로, 3개만 보인다', async () => {
  const { rankIds, buildAdvisory } = await import('../lib/feedback.mjs');
  const mk = (id, n = 1) => Array.from({ length: n }, (_, i) => ({ id, severity: 'WARN', line: i + 1, text: `${id}${i}`, reason: 'r', alt: 'a' }));
  const soft = [...mk('ACRONYM_AD_HOC', 5), ...mk('GLOSS_OTHER', 4), ...mk('WORD_SEONJEOK'), ...mk('WORD_SISA'), ...mk('BIZ_EMPTY_VERBS'), ...mk('WORD_GODOHWA'), ...mk('WORD_JIKGWAN')];
  assert.deepEqual(rankIds(soft).slice(0, 3), ['WORD_SEONJEOK', 'WORD_GODOHWA', 'BIZ_EMPTY_VERBS']);
  assert.deepEqual(rankIds(soft, new Set(['WORD_SEONJEOK'])).slice(0, 3), ['WORD_GODOHWA', 'BIZ_EMPTY_VERBS', 'WORD_SISA']);
  assert.deepEqual(rankIds(soft).slice(-2), ['ACRONYM_AD_HOC', 'GLOSS_OTHER']);
  const shown = soft.filter((v) => ['WORD_SEONJEOK', 'WORD_SISA', 'WORD_JIKGWAN'].includes(v.id));
  shown.hidden = { ids: 4, items: 11 };
  const msg = buildAdvisory(shown, 'a.md');
  assert.equal(msg.split('\n').length, 5);
  assert.match(msg, /그 밖에 규칙 4개 11건/);
});
