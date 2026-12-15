#!/usr/bin/env node
// lib/rules.json -> skills/ai-wording/SKILL.md 생성. 사용: node scripts/gen-ai-wording.mjs [--write]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const OUT = path.join(root, 'skills', 'ai-wording', 'SKILL.md');

// 정규식 패턴을 사람이 읽는 표현으로 바꾼다 (표 칸용 근사치)
export function display(p) {
  let s = p;
  s = s.replace(/\(\?[=!<][^)]*\)/g, '');
  s = s.replace(/\[\^[^\]]*\]\{[^}]*\}\??/g, '…');
  s = s.replace(/\(\?:([^()]*)\)/g, (_, a) => `(${a.split('|').join('/')})`);
  s = s.replace(/\(\[가-힣\]\+(.+?)\)/g, '~$1');
  s = s.replace(/\[가-힣\]\+/g, '~');
  s = s.replace(/\\s[*+]/g, ' ').replace(/\?/g, '').replace(/\s+/g, ' ');
  s = s.replace(/\(([^()/]*)\)/g, '$1').trim();
  return s.split('|').map((x) => x.trim()).join(' 또는 ');
}

const cell = (t) => String(t).replace(/\|/g, '/').replace(/`/g, "'");

export function generate() {
  const { rules } = JSON.parse(fs.readFileSync(path.join(root, 'lib', 'rules.json'), 'utf8'));
  const groups = new Map();
  for (const r of rules) {
    if (!groups.has(r.category)) groups.set(r.category, []);
    groups.get(r.category).push(r);
  }
  const out = [
    '---',
    'name: ai-wording',
    'description: Use when a [kimchi-text] hook gives a rule ID, or Korean text has AI 직역어, 은유, 번역투, 즉석 약어.',
    '---',
    '',
    '# AI 특유 표현과 대체어',
    '',
    '`lib/rules.json`에서 생성한 표다. 직접 고치지 않는다. 금지 표현(활용형 포함)은 대체 표현으로 바꾼다.',
    '',
  ];
  for (const [cat, rs] of groups) {
    out.push(`## ${cat}`, '', '| 규칙 ID | 금지 표현 | 대체 표현 |', '|---|---|---|');
    for (const r of rs) {
      const shown = r.pattern ? `\`${cell(display(r.pattern))}\`` : '(문서 전체 검사)';
      const code = (x) => '`' + x + '`';
      out.push(`| ${r.id} | ${r.scope === 'special' ? '(특수 검사)' : code(shown)} | ${code(cell(r.alt))} |`);
    }
    out.push('');
  }
  return out.join('\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, generate());
  console.log(`wrote ${path.relative(root, OUT)}`);
}
