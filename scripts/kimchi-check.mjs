#!/usr/bin/env node
// 사용: node scripts/kimchi-check.mjs [--json] <파일...>  (위반이 있으면 종료 코드 1)
//   --fix <파일...>      기계 교정을 파일에 적용하고 고친 건수만 출력한다.
//   --snapshot <파일>    파일을 OS 임시 폴더(kimchi-text-snap)에 복사하고 사본 경로만 출력한다.
//   --facts <전> <후>    사라진 사실을 JSON {n, lost:[...]}로 출력한다(있으면 종료 코드 1).
// 기본은 stderr에 줄 단위로, --json은 stdout에 짧은 JSON {n, v:[{id,l,m}], r:{규칙ID: "이유. 대체: ..."}}로 쓴다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { checkText } from '../lib/check.mjs';
import { decodeBuffer } from '../lib/text.mjs';
import { formatLine } from '../lib/feedback.mjs';
import { fixFile } from '../lib/fixes.mjs';
import { lostFacts } from '../lib/facts.mjs';

if (process.argv.includes('--fix')) {
  let n = 0;
  for (const f of process.argv.slice(2).filter((a) => !a.startsWith('--'))) {
    try { n += fixFile(f); } catch { console.error(`${f}: 읽을 수 없음`); }
  }
  console.log(n);
  process.exit(0);
}
if (process.argv.includes('--snapshot')) {
  const f = process.argv.slice(2).find((a) => !a.startsWith('--'));
  try {
    const dir = path.join(os.tmpdir(), 'kimchi-text-snap');
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const h = crypto.createHash('sha1').update(`${path.resolve(f)}\0${process.hrtime.bigint()}`).digest('hex').slice(0, 8);
    const dest = path.join(dir, `${h}-${path.basename(f)}`);
    fs.copyFileSync(f, dest);
    console.log(dest);
  } catch { console.error('복사할 수 없음'); process.exit(2); }
  process.exit(0);
}
if (process.argv.includes('--facts')) {
  const [a, b] = process.argv.slice(2).filter((x) => !x.startsWith('--'));
  const [ta, tb] = [a, b].map((f) => { try { return decodeBuffer(fs.readFileSync(f)); } catch { return null; } });
  if (ta == null || tb == null) { console.error('읽을 수 없음'); process.exit(2); }
  const lost = lostFacts(ta, tb);
  console.log(JSON.stringify({ n: lost.length, lost }));
  process.exit(lost.length ? 1 : 0);
}

const json = process.argv.includes('--json');
const files = process.argv.slice(2).filter((a) => !a.startsWith('--'));
let bad = 0;
const v = [];
const r = {};
for (const f of files) {
  let buf;
  try { buf = f === '-' ? fs.readFileSync(0) : fs.readFileSync(f); } catch { console.error(`${f}: 읽을 수 없음`); bad++; continue; }
  const text = decodeBuffer(buf);
  if (text == null) continue;
  for (const x of checkText(text)) {
    if (json) {
      v.push({ id: x.id, l: x.line, m: [...String(x.text).replace(/\s+/g, ' ')].slice(0, 20).join('') });
      r[x.id] ??= `${x.reason}. 대체: ${x.alt}`;
    } else console.error(formatLine(x, f));
    bad++;
  }
}
if (json) console.log(JSON.stringify({ n: v.length, v, r }));
process.exit(bad ? 1 : 0);
