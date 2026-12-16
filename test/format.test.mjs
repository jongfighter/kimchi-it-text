import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { checkText } from '../lib/check.mjs';
import { classify } from '../lib/text.mjs';

const root = path.resolve(import.meta.dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kt-fmt-'));
const env = { ...process.env, TMPDIR: tmp, TEMP: tmp, TMP: tmp };
const ids = (t, file = 'a.md') => checkText(t, { file }).map((v) => v.id);
const fence = (s) => `설명이다.\n\n\`\`\`\n${s}\n\`\`\`\n`;
const bolds = (n) => `${'가'.repeat(100)}${Array.from({ length: n }, (_, i) => ` **항목${i}**`).join('')}\n\n`.repeat(1);

test('서식 규칙: 규칙마다 양성 1행과 음성 1행', () => {
  const rows = [
    ['FMT_TABLE_COLS', '| 가 | 나 |\n|---|\n| 1 | 2 |\n', '| 가 | 나 |\n|---|---|\n| 1 | 2 |\n'],
    ['FMT_MERMAID_UNFENCED', '설명이다.\n\ngraph TD\n  A --> B\n', '설명이다.\n\n```mermaid\ngraph TD\n  A --> B\n```\n'],
    ['FMT_MERMAID_TYPE', '```mermaid\nA --> B\n```\n한글\n', '```mermaid\n---\ntitle: 흐름\n---\nflowchart-v2 TD\n  A --> B\n```\n한글\n'],
    ['FMT_ASCII_UNFENCED', '설명이다.\n┌─────┐\n│ api │\n└─────┘\n', '설명이다.\n└ 하위 항목\n→ 다음 단계\n'],
    ['FMT_ASCII_HANGUL', fence('┌─ 입력 ─┐\n│ api │\n└────────┘'), fence('┌─ in ─┐\n│ api │\n└──────┘')],
    ['EMOJI', '배포를 끝냈다 ✅\n', '배포를 끝냈다 ✓ © ™ ▶\n'],
    ['BOLD_DENSE', bolds(8).repeat(9), `${'가'.repeat(1100)}\n\n**상태:** 완료\n**담당:** 팀\n**기한:** 내일\n`],
  ];
  for (const [id, pos, neg] of rows) {
    assert.ok(ids(pos).includes(id), `양성 ${id}`);
    assert.ok(!ids(neg).includes(id), `음성 ${id}`);
  }
  // .txt 규칙
  const w = '┌' + '─'.repeat(90) + '┐';
  assert.ok(ids('# 제목\n한글\n', 'a.txt').includes('FMT_TXT_MARKUP'));
  assert.ok(!ids('# 제목\n한글\n', 'requirements.txt').includes('FMT_TXT_MARKUP'));
  assert.ok(ids(`한글\n${w}\n`, 'a.txt').includes('FMT_TXT_WIDTH'));
  assert.ok(!ids('한글\n┌────┐\n│ 영 │\n└────┘\n', 'a.txt').includes('FMT_TXT_WIDTH'));
});

test('이모지·굵은 글씨: 경계 입력', () => {
  assert.ok(ids('경고 ⚠️ 주의\n').includes('EMOJI') && !ids('경고 ⚠ 주의\n').includes('EMOJI'));
  assert.ok(!ids('명령은 `✅` 이다.\n').includes('EMOJI'));
  // 1천 자 미만은 굵은 글씨가 많아도 걸지 않는다
  assert.ok(!ids('짧다 **a** **b** **c** **d**\n').includes('BOLD_DENSE'));
});

test('classify: 목록 안 들여쓴 울타리는 코드, 들여쓴 코드 블록 속 울타리는 코드가 아니다', () => {
  const nested = classify('- 항목\n    ```mermaid\n    graph TD\n    ```\n뒤');
  assert.deepEqual(nested.map((c) => c.kind), ['list', 'code', 'code', 'code', 'prose']);
  assert.equal(nested[1].lang, 'mermaid');
  const indented = classify('문단\n\n    ```\n    x\n');
  assert.equal(indented[2].kind, 'prose');
});

test('붙여 쓴 배포창은 잡고 실시간 창은 통과시킨다', () => {
  assert.ok(ids('배포창에 맞춘다.\n').includes('WINDOW_CALQUE'));
  assert.ok(ids('20초창을 쓴다.\n').includes('WINDOW_CALQUE'));
  assert.ok(!ids('실시간 창이 열린다.\n').includes('WINDOW_CALQUE'));
});

const pre = (tool, input, session) => ({ hook_event_name: 'PreToolUse', session_id: session, tool_name: tool, tool_input: input, cwd: tmp });
const runHook = (payload) => { const r = spawnSync('node', [path.join(root, 'hooks/run.mjs'), 'claude'], { input: JSON.stringify(payload), encoding: 'utf8', env }); return { code: r.status, err: r.stderr }; };

test('발행 경로: Confluence mermaid(마크다운·ADF 객체·ADF 문자열·위키 마크업)와 Notion HTML', () => {
  const adf = { type: 'doc', version: 1, content: [{ type: 'codeBlock', attrs: { language: 'mermaid' }, content: [{ type: 'text', text: 'graph TD' }] }] };
  const conf = 'mcp__atlassian__createConfluencePage';
  for (const [i, body] of [{ content: '설명이다.\n\n```mermaid\ngraph TD\n```\n' }, { body: adf }, { body: JSON.stringify(adf) }, { content: '{code:language=mermaid}\ngraph TD\n{code}\n설명이다.' }].entries()) {
    const r = runHook(pre(conf, body, `s-conf-${i}`));
    assert.equal(r.code, 2, `confluence ${i}`);
    assert.ok(r.err.includes('PUB_CONFLUENCE_MERMAID'));
  }
  assert.equal(runHook(pre('mcp__atlassian__createJiraIssue', { description: '{code:mermaid}\ngraph\n{code}\n설명이다.' }, 's-jira')).code, 0); // Jira는 막지 않는다
  const notion = 'mcp__notion__notion-create-pages';
  assert.equal(runHook(pre(notion, { content: '안내다.\n<div>상자</div>\n' }, 's-n1')).code, 2);
  assert.equal(runHook(pre(notion, { icon: '💡', content: '안내다.\n<callout icon="💡">참고다</callout>\n<toggle>더 보기</toggle><table-of-contents />\n`<div>` 코드다. \\<div> <https://a.b/c>\n' }, 's-n2')).code, 0);
});

test('반복 차단 상한: 위반이 번갈아 나와도 6번째 차단에서 멈춘다', () => {
  const f = path.join(tmp, 'cap.md');
  const post = (c) => ({ hook_event_name: 'PostToolUse', session_id: 's-cap', tool_name: 'Write', tool_input: { file_path: f, content: c }, cwd: tmp });
  const A = '이 하네스는 쓴다.\n';
  const B = '이 가드레일은 쓴다.\n';
  const outs = [];
  for (let i = 0; i < 6; i++) { fs.writeFileSync(f, i % 2 ? B : A); outs.push(runHook(post(i % 2 ? B : A)).err); }
  assert.ok(!outs[4].includes('멈춰라'));
  assert.ok(outs[5].includes('멈춰라'));
});
