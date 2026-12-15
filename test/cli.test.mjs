import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const CLI = new URL('../scripts/kimchi-check.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const run = (...a) => spawnSync(process.execPath, [CLI, ...a], { encoding: 'utf8' });

test('--prep와 --verify: 한 줄 JSON, 위반 JSON 갱신, 사실 손실과 반복 중단', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kt-cli-'));
  const f = path.join(dir, 'a.md');
  fs.writeFileSync(f, '서버 응답은 120ms였다. 이 도구는 청사진이다.\n');
  const prep = JSON.parse(run('--prep', f).stdout);
  assert.deepEqual(Object.keys(prep), ['snap', 'json', 'fixed', 'n']);
  assert.equal(prep.n, 1);
  assert.equal(JSON.parse(fs.readFileSync(prep.json, 'utf8')).v[0].id, 'LIT_BLUEPRINT');
  // 사실(120ms)을 지우고 위반은 그대로 둔다
  fs.writeFileSync(f, '서버 응답은 빨랐다. 이 도구는 청사진이다.\n');
  const v1 = JSON.parse(run('--verify', prep.snap, f).stdout);
  assert.equal(v1.n, 1);
  assert.ok(v1.lost.length > 0);
  assert.equal(v1.stop, undefined);
  // 같은 상태로 한 번 더 검증하면 멈춤 신호가 붙는다
  assert.equal(JSON.parse(run('--verify', prep.snap, f).stdout).stop, true);
  fs.writeFileSync(f, '서버 응답은 120ms였다. 이 도구는 계획이다.\n');
  assert.deepEqual(JSON.parse(run('--verify', prep.snap, f).stdout), { lost: [], n: 0 });
  fs.rmSync(dir, { recursive: true, force: true });
});

test('WARN만 있는 파일은 종료 코드 0, ERROR가 있으면 1', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kt-cli-'));
  const f = path.join(dir, 'w.md');
  fs.writeFileSync(f, '맥락을 본다.\n');
  const w = run(f);
  assert.ok(w.stderr.includes('WARN') && w.status === 0);
  fs.writeFileSync(f, '이 도구는 청사진이다.\n');
  assert.equal(run(f).status, 1);
});
