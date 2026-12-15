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
  fs.writeFileSync(f, Array.from({ length: 33 }, (_, i) => `단어${i}`).join(' ') + '다.\n');
  const w = run(f);
  assert.ok(w.stderr.includes('WARN') && w.status === 0);
  fs.writeFileSync(f, '이 도구는 청사진이다.\n');
  assert.equal(run(f).status, 1);
});

const mk = () => fs.mkdtempSync(path.join(os.tmpdir(), 'kt-len-'));

test('PARA_LENGTH: 400자 넘는 한글 문단은 ERROR, 짧은 문단과 영문 문단은 통과', () => {
  const d = mk();
  const f = path.join(d, 'a.md');
  fs.writeFileSync(f, `${'서버가 요청을 받아 처리한다. '.repeat(30)}\n`);
  const r = run(f);
  assert.equal(r.status, 1);
  assert.ok(r.stderr.includes('PARA_LENGTH'));
  fs.writeFileSync(f, `${'서버가 요청을 받아 처리한다. '.repeat(5)}\n\n${'The server handles the request. '.repeat(30)}\n`);
  assert.equal(run(f).status, 0);
  fs.rmSync(d, { recursive: true, force: true });
});

test('DOC_LENGTH: README 5,000자 초과는 ERROR와 분할 안내, 제외 파일은 통과', () => {
  const d = mk();
  const body = Array.from({ length: 40 }, (_, i) => `## 절${i}\n\n${'서버가 요청을 받아 처리한다.\n'.repeat(8)}`).join('\n');
  const f = path.join(d, 'README.md');
  fs.writeFileSync(f, body);
  const r = run(f);
  assert.equal(r.status, 1);
  assert.ok(r.stderr.includes('DOC_LENGTH') && r.stderr.includes('docs/') && r.stderr.includes('--links') && r.stderr.includes('외 '));
  fs.writeFileSync(path.join(d, 'CHANGELOG.md'), body);
  assert.equal(run(path.join(d, 'CHANGELOG.md')).status, 0);
  fs.writeFileSync(path.join(d, 'guide.md'), body.slice(0, 4500));
  assert.equal(run(path.join(d, 'guide.md')).status, 0);
  fs.rmSync(d, { recursive: true, force: true });
});

test('--links: 끊긴 파일·이미지·#절 링크를 줄 번호와 함께 알리고, 올바른 링크는 통과', () => {
  const d = mk();
  fs.mkdirSync(path.join(d, 'docs'));
  fs.writeFileSync(path.join(d, 'docs', 'a.md'), '# 시작하기\n\n## 설치 방법\n');
  const f = path.join(d, 'README.md');
  fs.writeFileSync(f, '[좋음](docs/a.md#설치-방법)\n[좋음2](docs/a.md#%EC%8B%9C%EC%9E%91%ED%95%98%EA%B8%B0)\n');
  assert.equal(run('--links', f).status, 0);
  fs.writeFileSync(f, '[없음](docs/b.md)\n![그림](img/x.png)\n[절](docs/a.md#없는-절)\n');
  const r = run('--links', f);
  assert.equal(r.status, 1);
  assert.equal(JSON.parse(r.stdout).n, 3);
  assert.ok(r.stderr.includes(':1 [MISSING]') && r.stderr.includes(':3 [ANCHOR]'));
  fs.rmSync(d, { recursive: true, force: true });
});
