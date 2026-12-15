// 영문 괄호 병기 검사: 일반 단어 목록은 ERROR, 같은 단어를 다시 병기해도 ERROR. 전문 용어를 처음 한 번 병기하는 것만 통과한다.
import fs from 'node:fs';

const G = JSON.parse(fs.readFileSync(new URL('./gloss.json', import.meta.url), 'utf8'));
const ERR = new Set(G.errorWords);
const UNITS = new Set(G.units);

// 줄 하나의 병기 판정: [{start, end, text, kind:'ERROR'|'REPEAT'}] (start~end는 괄호 포함 위치)
// seen: 문서에서 이미 병기한 영어 단어(소문자). 줄 순서대로 같은 Set을 넘긴다.
export function glossHits(masked, seen = new Set()) {
  const out = [];
  for (const m of masked.matchAll(/\(([A-Za-z][A-Za-z -]{0,60})\)/g)) {
    const inner = m[1].trim();
    if (!/[a-z]/.test(inner) || !/^[A-Za-z][A-Za-z -]*$/.test(inner)) continue;
    const prior = masked.slice(Math.max(0, m.index - 100), m.index).replace(/\s+$/, '');
    if (!/[가-힣]$/.test(prior)) continue;
    const low = inner.toLowerCase();
    if (UNITS.has(low)) continue;
    const hit = { start: m.index, end: m.index + m[0].length, text: m[0] };
    if (ERR.has(low)) { out.push({ ...hit, kind: 'ERROR' }); continue; }
    if (seen.has(low)) out.push({ ...hit, kind: 'REPEAT' });
    seen.add(low);
  }
  return out;
}
