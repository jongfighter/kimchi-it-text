import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, spawn } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..');
const fx = (n) => JSON.parse(fs.readFileSync(path.join(root, 'test/fixtures/payloads', n), 'utf8'));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kt-pl-'));
const env = { ...process.env, TMPDIR: tmp, TEMP: tmp, TMP: tmp };
const run = (payload, ...args) => {
  const r = spawnSync('node', [path.join(root, 'hooks/run.mjs'), ...args], { input: JSON.stringify(payload), encoding: 'utf8', env });
  return { code: r.status, out: r.stdout, err: r.stderr };
};
const withContent = (p, file, content) => {
  const q = structuredClone(p);
  if (q.tool_input) { q.tool_input.file_path = file; q.tool_input.content = content; q.session_id = 'sess-' + Math.random(); }
  return q;
};

test('Claude: Write 위반은 exit 2 + stderr, 통과는 무출력', () => {
  const f = path.join(tmp, 'a.md');
  const p = fx('claude-post-write.json');
  const bad = run(withContent(p, f, '이 하네스는 쓴다.\n'), 'claude');
  assert.equal(bad.code, 2);
  assert.ok(bad.err.startsWith('[kimchi-text]') && bad.err.includes('[ARCH_HARNESS]') && bad.err.includes('백틱'));
  assert.ok(bad.err.length <= 1500);
  const ok = run(withContent(p, f, '서버가 요청을 받는다.\n'), 'claude');
  assert.deepEqual([ok.code, ok.out, ok.err], [0, '', '']);
});

test('Claude·Codex·agy: 커밋과 MCP 게시 출력 규약', () => {
  const sub = (p, key, from, to) => { const q = structuredClone(p); const s = JSON.stringify(q).replaceAll(from, to); return JSON.parse(s); };
  const badCommit = (p) => sub(p, 0, '문서 수정', '하네스 수정');
  for (const [name, hint] of [['claude-pre-shell-commit.json', 'claude'], ['claude-pre-shell-commit-powershell.json', 'claude'], ['codex-pre-shell-commit.json', 'codex']]) {
    assert.equal(run(badCommit(fx(name)), hint).code, 2, name);
    assert.equal(run(fx(name), hint).code, 0, name);
  }
  const blocked = run(badCommit(fx('agy-pre-shell-commit.json')), 'agy', 'pre');
  assert.deepEqual(Object.keys(JSON.parse(blocked.out)), ['decision', 'reason']);
  assert.equal(JSON.parse(blocked.out).decision, 'deny');
  assert.equal(run(fx('agy-pre-shell-commit.json'), 'agy', 'pre').out, '{}');
  const mcp = (p) => sub(p, 0, '본문입니다.', '하네스 본문입니다.');
  assert.equal(run(mcp(fx('claude-pre-mcp-create.json')), 'claude').code, 2);
  assert.equal(run(fx('claude-pre-mcp-create.json'), 'claude').code, 0);
  assert.equal(run(sub(fx('claude-pre-mcp-search.json'), 0, '검색어', '하네스'), 'claude').code, 0);
  assert.equal(JSON.parse(run(mcp(fx('agy-pre-mcp-create.json')), 'agy', 'pre').out).decision, 'deny');
  assert.equal(run(sub(fx('agy-pre-mcp-search.json'), 0, '검색어', '하네스'), 'agy', 'pre').out, '{}');
});

test('agy Post: write_file 위반은 overwriteResult, 통과는 무출력', () => {
  const f = path.join(tmp, 'agy.md');
  const p = fx('agy-post-write.json');
  p.toolCall.args.Path = f;
  p.toolCall.args.Content = '이 하네스는 쓴다.\n';
  const r = run(p, 'agy', 'post');
  const j = JSON.parse(r.out);
  assert.ok(j.overwriteResult.startsWith('Created file.') && j.overwriteResult.includes('[kimchi-text]'));
  p.toolCall.args.Content = '서버가 요청을 받는다.\n';
  assert.equal(run(p, 'agy', 'post').out, '');
});

test('agy 내부 오류: lib가 깨져도 PreToolUse는 allow JSON', () => {
  const copy = path.join(tmp, 'broken');
  fs.cpSync(path.join(root, 'hooks'), path.join(copy, 'hooks'), { recursive: true });
  fs.cpSync(path.join(root, 'lib'), path.join(copy, 'lib'), { recursive: true });
  fs.writeFileSync(path.join(copy, 'package.json'), '{"type":"module"}');
  fs.appendFileSync(path.join(copy, 'lib/check.mjs'), '\n}}} 문법 오류\n');
  const r = spawnSync('node', [path.join(copy, 'hooks/run.mjs'), 'agy', 'pre'], { input: JSON.stringify(fx('agy-pre-shell-commit.json')), encoding: 'utf8', env });
  assert.equal(r.stdout, '{}');
  const c = spawnSync('node', [path.join(copy, 'hooks/run.mjs'), 'claude'], { input: JSON.stringify(fx('claude-pre-shell-commit.json')), encoding: 'utf8', env });
  assert.deepEqual([c.status, c.stdout, c.stderr], [0, '', '']);
});

test('반복 차단: 같은 위반 2회째 안내가 보고하고 멈춰라로 바뀐다', () => {
  const f = path.join(tmp, 'rep.md');
  const p = withContent(fx('claude-post-write.json'), f, '이 하네스는 쓴다.\n');
  p.session_id = 'rep-session';
  const msgs = [1, 2].map(() => run(p, 'claude'));
  assert.ok(msgs[0].err.includes('다시 써서'));
  assert.ok(msgs[1].err.includes('보고하고 멈춰라') && msgs[1].code === 2);
  const c = fx('claude-pre-shell-commit.json');
  c.tool_input.command = 'git commit -m "하네스"';
  const cm = [1, 2].map(() => run(c, 'claude'));
  assert.ok(cm.every((x) => x.code === 2));
  assert.ok(cm[1].err.includes('멈춰라'));
});

test('인코딩: 200KB 한글 stdin을 1바이트 어긋난 청크로 보내도 오탐 0건', async () => {
  const f = path.join(tmp, 'big.md');
  const content = '서버가 요청을 받으면 결과를 돌려준다. 짧다. 응답은 로그에 남고 운영자가 나중에 확인한다. '.repeat(3000);
  const buf = Buffer.from(JSON.stringify(withContent(fx('claude-post-write.json'), f, content)), 'utf8');
  const child = spawn('node', [path.join(root, 'hooks/run.mjs'), 'claude'], { env });
  let err = '';
  child.stderr.on('data', (d) => (err += d));
  child.stdin.write(buf.subarray(0, 1));
  for (let i = 1; i < buf.length; i += 4099) child.stdin.write(buf.subarray(i, i + 4099));
  child.stdin.end();
  const code = await new Promise((r) => child.on('close', r));
  assert.deepEqual([code, err], [0, '']);
});

test('사실 보존 hook: Edit로 사라진 사실을 알린다', () => {
  const f = path.join(tmp, 'facts.md');
  fs.writeFileSync(f, '서버가 요청을 받는다.\n');
  const p = { session_id: 'sess-' + Math.random(), cwd: tmp, hook_event_name: 'PostToolUse', tool_name: 'Edit', tool_input: { file_path: f, old_string: '2,000건을 ', new_string: '' }, tool_response: { originalFile: '서버가 2,000건을 요청을 받는다.\n', structuredPatch: [] } };
  const r = run(p, 'claude');
  assert.equal(r.code, 2);
  assert.ok(r.err.includes('사라진 사실') && r.err.includes('2,000건'));
});

test('WARN 안내: 차단 없이 additionalContext, 같은 문구는 한 번만, 승인 결정 필드 없음', () => {
  const f = path.join(tmp, 'adv.md');
  const p = withContent(fx('claude-post-write.json'), f, '맥락을 본다.\n');
  const a = run(p, 'claude');
  const j = JSON.parse(a.out);
  assert.equal(a.code, 0);
  assert.deepEqual(Object.keys(j), ['hookSpecificOutput']);
  assert.deepEqual(Object.keys(j.hookSpecificOutput), ['hookEventName', 'additionalContext']);
  assert.ok(j.hookSpecificOutput.additionalContext.length <= 500);
  assert.deepEqual([run(p, 'claude').out, run(p, 'codex').out], ['', '']);
});

test('ERROR와 WARN이 함께 있으면 차단 메시지에 참고 절이 붙는다', () => {
  const f = path.join(tmp, 'mix.md');
  const r = run(withContent(fx('claude-post-write.json'), f, '이 하네스는 쓴다. 맥락을 본다.\n'), 'claude');
  assert.equal(r.code, 2);
  assert.ok(r.err.includes('참고(차단 아님)') && r.err.includes('WORD_MAEKRAK'));
});
