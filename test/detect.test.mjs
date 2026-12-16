import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { checkText } from '../lib/check.mjs';
import { rewriteParas } from '../lib/score.mjs';

const fx = (n) => fs.readFileSync(new URL(`./fixtures/corpus/${n}`, import.meta.url), 'utf8');
const ids = (t, o) => checkText(t, o).map((v) => v.id);
const count = (t, o) => checkText(t, o).length;

test('오탐 묶음: 정상 IT·데이터 문단은 ERROR 0건', () => {
  const v = checkText(fx('normal.md')).filter((x) => x.severity === 'ERROR');
  assert.deepEqual(v.map((x) => `${x.line} ${x.id} ${x.text}`), []);
});

test('정탐 샘플: AI식 보고서에서 기대 규칙이 의도한 줄에 나온다', () => {
  const found = checkText(fx('ai-report.md'), { cv: true });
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

test('등급: 상투어 후보도 ERROR, 문장 길이만 WARN', () => {
  assert.equal(count('고도화를 했다. 극대화도 했다.'), 2);
  assert.equal(checkText('고도화를 했다.')[0].severity, 'ERROR');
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

test('억제: 도메인 문맥이면 상투어 후보를 버리고, 하네스·가드레일은 모두 ERROR', () => {
  const warn = (w) => `${w}. ${w}. ${w}.`;
  assert.equal(count(warn('검정 결과 유의미한 차이가 있다(p<0.05)')), 0);
  assert.equal(count(warn('인프라 병목이 있다')), 0);
  assert.equal(count(warn('유의미한 차이가 있다')), 3);
  assert.equal(count('CI 파이프라인을 고쳤다. 네트워크 병목을 풀었다. 서비스 레이어를 나눴다.'), 0);
  assert.deepEqual(['테스트 하네스를 만든다.', 'pytest 기반 하네스로 돌린다.', '이 하네스는 테스트를 돌린다.'].map((s) => ids(s)[0]), Array(3).fill('ARCH_HARNESS'));
  assert.deepEqual(['LLM 가드레일을 둔다.', 'LLM가드레일을 둔다.', '테스트하네스를 둔다.'].map((s) => ids(s)[0]), ['IDIOM_GUARDRAIL', 'IDIOM_GUARDRAIL', 'ARCH_HARNESS']);
  assert.deepEqual(['CI 게이트를 둔다.', 'NAND 플래시 앞단에 게이트를 둔다.'].map((s) => ids(s)[0]), Array(2).fill('ARCH_GATE'));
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

test('영문 병기: 일반 단어는 ERROR, 전문 용어는 처음 한 번만, 약어·버전·단위는 통과', () => {
  assert.deepEqual(ids('정렬(Alignment)을 맞춘다.'), ['GLOSS_AI']);
  assert.deepEqual(ids('가시성(Visibility)과 소유권(ownership)을 본다.'), ['GLOSS_AI', 'GLOSS_AI']);
  assert.equal(count('멱등성(idempotency)을 보장한다.'), 0);
  assert.equal(count('쿠버네티스(Kubernetes)와 API(SLA)와 버전(v2.1)과 응답(ms)을 쓴다.'), 0);
  assert.deepEqual(ids('멱등성(idempotency)을 보장한다. 멱등성(idempotency)을 다시 쓴다.'), ['GLOSS_OTHER']);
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

test('근접 억제: 앞 두 어절·뒤 한 어절의 기술어와 영문은 통과, "-의" 비유와 도메인어 없는 비유는 ERROR', () => {
  for (const t of ['DB 쿼리 병목을 풀었다.', 'Kafka가 병목이다.', '배포 파이프라인을 고쳤다.', 'Transformer 레이어를 쌓았다.', 'CPU 임계점을 넘었다.', '각 레이어의 노드 수를 정했다.']) assert.equal(count(t), 0, t);
  assert.deepEqual(['이슈 트래커를 쓴다.', '리소스 쿼터를 둔다.'].map((s) => ids(s)[0]), ['LOAN_NOUN', 'LOAN_NOUN']);
  assert.equal(count('피드백 루프를 줄였다. CSS 레이어 기능으로 스타일을 정했다. 가장 낮은 레이어에 둔다.'), 0);
  assert.deepEqual(['성장의 병목을 풀었다.', '영업 파이프라인을 관리한다.', '신뢰 레이어를 쌓는다.', '전환의 임계점을 넘었다.'].map((s) => ids(s)[0]), ['WORD_BYEONGMOK', 'WORD_PIPELINE', 'WORD_LAYER', 'WORD_THRESHOLD']);
  assert.equal(count('맥락 창을 늘린다. 맥락 길이를 줄인다.'), 0);
  assert.deepEqual(ids('조직 맥락을 본다.'), ['WORD_MAEKRAK']);
});

test('IT 오판 보강: 업로드·이중 축·PII·SEV는 통과하고, 같은 단어의 비유는 ERROR다', () => {
  assert.equal(count('개인 식별 정보(PII)를 지운다. SEV1 장애 뒤 SEV2 알림을 줄였다.'), 0);
  assert.deepEqual(['네트워크 효과가 비대칭적 이점을 준다.', '업로드 대비 비대칭적 이점이 있다.', '차트에서 보듯 두 축으로 성장한다.'].map((s) => ids(s)[0]), ['PREC_ASYMMETRY', 'PREC_ASYMMETRY', 'LIT_NUM_ABSTRACT']);
});

test('0.0.4 규칙: 규칙마다 양성 1건, 음성 1건', () => {
  const rows = [
    ['EXCLAMATION', '배포가 끝났다!', 'feat!: 로그인을 고친다. 값이 != 0이면 멈춘다.\n\n> [!NOTE]\n> 배포 전에 확인한다.'],
    ['STYLE_MIX', '서버를 켠다. 문제가 아니다. 로그를 확인합니다. 결과를 저장한다. 배포를 마친다.', '서버를 켭니다. 로그를 확인합니다. 결과를 저장합니다.\n\n확인 부탁드립니다. 같이 봅시다.'],
    ['LOAN_NOUN', '이슈를 정리한다.', 'GitHub 이슈와 테스트 케이스를 정리한다. #482 이슈도 닫는다.'],
    ['JOSA_OVERLAP', '서버로의 접속을 확인한다.', '결과의 차이와 앞으로의 계획을 적었다.'],
    ['GAJIDA_CALQUE', '팀은 회의를 가졌다. 관심을 가질 만하다. 관심을 가지게 됐다.', 'admin 역할을 가진 계정이다. 짐을 가져갔다.'],
    ['SUPERLATIVE_ONE', '이것은 가장 흔한 것 중 하나다.', '이것은 가장 흔한 오류다.'],
    ['HAEDANG_DENSE', '해당 서버를 켠다. 해당 로그를 본다. 해당 값을 지운다.', '해당 서버를 켠다. 해당 로그를 본다. 해당 없음.'],
    ['TONGHAE_DENSE', 'API를 통해 받는다. 큐를 통해 보낸다. 로그를 통해 본다.', 'API를 통해 받는다.'],
    ['POSSIBLE_DENSE', '확인할 수 있습니다. 쓸 수 있습니다. 볼 수 있습니다.', '확인할 수 있습니다.'],
    ['NOMINAL_VERB', '따로 진행한다. 전에 수행했다.', '작업을 마쳤다.'],
    ['DOUBLE_PASSIVE', '결과가 이렇게 되어 진다.', '그 팀이 되어 지원한다.'],
    ['ASSERT_HALVES', '시간이 절반으로 줄었다.', '시간이 3분으로 줄었다.'],
    ['ASSERT_LEAN', 'TTL에 기대고 있다.', '이 값은 TTL이다.'],
    ['ARCH_LOAD', '하중을 견딘다.', '부하를 견딘다.'],
    ['PREC_MUTATION', '변이 테스트를 돌린다.', '변이 검사를 돌린다.'],
    ['ACRONYM_UNDEFINED', 'initialVerification (IV)를 쓴다.', '2단계(II)를 쓴다.'],
    ['ACRONYM_UNDEFINED', '큐 점검을 ZQX로 줄인다.', '구역 점검(Zone Quality Check, ZQC)을 한다. ZQC를 쓴다.'],
    ['ACRONYM_UNDEFINED', '큐 점검을 ZQX로 줄인다.', 'ZQC(Zone Quality Check, 구역 품질 점검)를 쓴다.'],
    ['ACRONYM_UNDEFINED', '큐 점검을 ZQX로 줄인다.', '글꼴은 SIL Open Font License(OFL)를 따른다. SIL이 배포한다.'],
    ['ACRONYM_UNDEFINED', 'QZX and Open Font License(OFL)를 쓴다. QZX가 배포한다.', '글꼴은 SIL Open Font License(OFL)를 따른다. SIL이 배포한다.'],
    ['CLAMP_CUT_CALQUE', '크기를 32dp에서 자른다.', '크기를 32dp로 제한한다.'],
    ['STATUS_COLOR_CALQUE', '시험이 초록으로 바뀌었다.', '신호등이 초록으로 바뀌었다.'],
  ];
  for (const [id, pos, neg] of rows) {
    assert.ok(ids(pos).includes(id), `양성 ${id}`);
    assert.ok(!ids(neg).includes(id), `음성 ${id}`);
  }
  assert.deepEqual(ids('- **limit**: 1\n- **burst**: 2\n- **timeout**: 3\n').filter((x) => x === 'STYLE_BULLET'), []);
  assert.ok(ids('- **한도**: 1\n- **버스트**: 2\n- **시간**: 3\n').includes('STYLE_BULLET'));
  assert.equal(ids('지연은 p50·p95·p99와 a·b·c, x·y·z, 1·2·3으로 본다.').includes('STYLE_ENUM'), false);
  assert.equal(count('서버가 느리다. 문의가 있습니다. 해당 없음.'), 0);
});

test('0.0.4 추가 규칙: 직역 규칙·길이·불릿·약어·메시지', async () => {
  const rows = [
    ['WINDOW_CALQUE', '재시도는 5초 창 안에서 센다. 배포 창을 정한다.', '출력 창을 연다. 두 창을 나란히 둔다. 창 관리자를 쓴다. 새 창에서 연다. 창 크기를 바꾼다. 창을 닫는다. 맥락 창이 길다. 슬라이딩 윈도를 쓴다.'],
    ['HAMMER_CALQUE', '로드 테스트는 서버를 두드린다.', '키보드를 두드린다.'],
    ['FALSE_POS_CALQUE', '거짓 양성이 늘었다.', '오탐이 늘었다.'],
    ['STATUS_COLOR_CALQUE', '빌드가 초록으로 바뀌었다.', '신호등이 초록으로 바뀌었다.'],
    ['ASSERT_SILENT', '알림은 조용히 꺼진다. 작업이 백그라운드에서 조용히 실패한다.', '알림 없이 꺼진다.'],
    ['MOTION_REDUCE_CALQUE', '감소 모션 설정을 켠다.', '애니메이션 줄이기를 켠다.'],
    ['SHIP_CALQUE', '출하 빌드를 만든다.', '릴리스 빌드를 만든다.'],
    ['UNIQUE_JOB_CALQUE', '유일 작업만 남긴다.', '고유 작업만 남긴다.'],
    ['SURVIVE_CALQUE', '값이 재시작에서 살아남는다.', '값이 재시작 뒤에도 남는다.'],
    ['REACH_CALQUE', '요청이 서버에 닿지 않는다.', '요청이 서버에 연결되지 않는다.'],
    ['TRAP_CALQUE', '이 설정에는 함정이 있다.', '이 설정에는 주의할 점이 있다.'],
    ['NON_PREFIX_CALQUE', '비-ASCII 문자를 거른다.', 'ASCII가 아닌 문자를 거른다.'],
    ['LOAN_NOUN', '리소스 한정자 없이 쓴다. 이슈 트래커를 본다.', '리소스 한정자를 쓴다.'],
    ['STYLE_BULLET', '- **limit**: 1\n- **한도**: 2\n- **burst**: 3\n', '- **limit**: 1\n- **burst**: 2\n- **timeout**: 3\n'],
  ];
  for (const [id, pos, neg] of rows) {
    if (id === 'LOAN_NOUN') { assert.ok(ids('이슈 트래커를 본다.').includes(id)); assert.ok(!ids(neg).includes(id)); continue; }
    assert.ok(ids(pos).includes(id), `양성 ${id}`);
    assert.ok(!ids(neg).includes(id), `음성 ${id}`);
  }
  const { lengthCheck } = await import('../lib/length.mjs');
  const item = `- ${'긴 항목 설명이다. '.repeat(45)}\n  이어지는 줄이다.\n`;
  assert.ok(lengthCheck(`## 목록\n\n${item}`, { file: 'a.md' }).errors.some((e) => e.id === 'PARA_LENGTH'));
  assert.equal(lengthCheck('## 목록\n\n- 짧은 항목이다.\n  - 하위 항목도 짧다.\n', { file: 'a.md' }).errors.length, 0);
  const { buildMessage } = await import('../lib/feedback.mjs');
  const vs = Array.from({ length: 12 }, (_, i) => ({ id: 'FALSE_POS_CALQUE', severity: 'ERROR', line: i + 1, text: `낱말${i}`, reason: '이유', alt: '대체' }));
  const msg = buildMessage(vs, { where: 'a.md' });
  assert.ok(msg.includes('낱말9') && !msg.includes('낱말10') && msg.includes('12'));
});

test('사실 확인: 하이픈·공백만 다른 낱말은 같은 사실', async () => {
  const { lostFacts } = await import('../lib/facts.mjs');
  assert.deepEqual(lostFacts('`sync-engine`을 쓴다. Pull-Request를 연다.', '`sync engine`을 쓴다. Pull Request를 연다.'), []);
});
