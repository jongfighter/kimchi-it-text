#!/usr/bin/env node
// 사용: node scripts/sync-guides.mjs [--check]
// lib/guide/*.md를 각 writer 스킬의 reference/에 복사한다. --check는 파일을 쓰지 않고 어긋나면 종료 코드 1이다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(root, 'lib', 'guide');
const WRITERS = ['md-writer', 'confluence-writer', 'notion-writer', 'txt-writer'];
const HEADER = '<!-- generated from lib/guide; do not edit -->\n';
const check = process.argv.includes('--check');

let bad = 0;
for (const name of fs.readdirSync(srcDir).filter((f) => f.endsWith('.md'))) {
  const want = HEADER + fs.readFileSync(path.join(srcDir, name), 'utf8');
  for (const w of WRITERS) {
    const dest = path.join(root, 'skills', w, 'reference', name);
    let have = null;
    try { have = fs.readFileSync(dest, 'utf8'); } catch {}
    if (have === want) continue;
    if (check) { bad++; console.error(`어긋남: ${path.relative(root, dest)}`); continue; }
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, want);
    console.log(`복사: ${path.relative(root, dest)}`);
  }
}
process.exit(bad ? 1 : 0);
