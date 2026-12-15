#!/usr/bin/env node
// 사용: node scripts/kimchi-check.mjs <파일...>  (위반이 있으면 stderr에 쓰고 종료 코드 1)
import fs from 'node:fs';
import { checkText } from '../lib/check.mjs';
import { decodeBuffer } from '../lib/text.mjs';
import { formatLine } from '../lib/feedback.mjs';

const files = process.argv.slice(2).filter((a) => !a.startsWith('--'));
let bad = 0;
for (const f of files) {
  let buf;
  try { buf = f === '-' ? fs.readFileSync(0) : fs.readFileSync(f); } catch { console.error(`${f}: 읽을 수 없음`); bad++; continue; }
  const text = decodeBuffer(buf);
  if (text == null) continue;
  for (const v of checkText(text)) {
    console.error(formatLine(v, f));
    bad++;
  }
}
process.exit(bad ? 1 : 0);
