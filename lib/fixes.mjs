// 기계 교정: 문맥 판단 없이 바꿀 수 있는 것만 본문 영역에서 고친다.
import fs from 'node:fs';
import { classify, hasHangul, maskInline } from './text.mjs';

const F = JSON.parse(fs.readFileSync(new URL('./fixes.json', import.meta.url), 'utf8'));
const VARIANTS = JSON.parse(fs.readFileSync(new URL('./hanja-variants.json', import.meta.url), 'utf8'));
const P = F.passive;
const BASE = 0xac00;

// 한글 음절에 받침(종성 인덱스)을 붙인다. 이미 받침이 있으면 그대로 둔다.
export function withFinal(syl, fin) {
  const c = syl.codePointAt(0) - BASE;
  if (c < 0 || c > 11171 || c % 28 !== 0) return syl;
  return String.fromCodePoint(BASE + c + fin);
}
const last = (s) => [...s].pop();
const head = (s) => [...s].slice(0, -1).join('');

// 어미(진/질/집/졌/져/지+어미)를 처리해 stem 뒤에 붙일 문자열을 돌려준다.
function tail(stem, y, p) {
  const yo = y === '어' ? null : y;
  if (p === '져') return stem + y;
  if (p === '졌') return yo ? stem + withFinal(y, P.ssang) : stem + '었';
  if (p.startsWith('지')) return yo ? stem + P.yo[y] + p.slice(1) : stem + p.slice(1);
  const fin = P.final[p];
  return yo ? stem + withFinal(P.yo[y], fin) : head(stem) + withFinal(last(stem), fin);
}

const END = `진|질|집|졌|져|지(?=[${P.ending}])`;
const NOT_HAN = '(?<![가-힣])';
const passiveRules = [
  ...Object.entries(P.stems).map(([y, list]) => ({ y, re: new RegExp(`${NOT_HAN}(${list.join('|')})${y}(${END})`, 'gu') })),
  { y: '어', re: new RegExp(`(${P.eo.free.join('|')})어(${END})`, 'gu') },
  { y: '어', re: new RegExp(`${NOT_HAN}(${P.eo.bounded.join('|')})어(${END})`, 'gu') },
];
const POSS = new RegExp(`${NOT_HAN}([가-힣]*)하는 것이 가능(하다|한|했다|합니다)`, 'gu');
const INVIS = new RegExp(`[${F.invisible}]`, 'gu');
const PICTO = /\p{Extended_Pictographic}/u;
const PAREN = /([가-힣]+\()([㐀-䶿一-鿿豈-﫿]+)(?=\))/gu;
const PROTECT = /(`+)[^`\n]*?\1|\]\([^)\s]*(?:\s+"[^"]*")?\)|(?:https?|ftp):\/\/[^\s)>\]]+|www\.[^\s)>\]]+|<!--.*?-->|<\/?[A-Za-z][^<>\n]*>/gu;

// 자유 영역 한 조각을 고쳐 [새 문자열, 건수]를 돌려준다.
export function fixSegment(s, hangul = hasHangul(s)) {
  let n = 0;
  const hit = (re, fn) => { s = s.replace(re, (...a) => { const r = fn(...a); if (r !== a[0]) n++; return r; }); };
  for (const { y, re } of passiveRules) hit(re, (all, stem, p) => tail(stem, y, p));
  hit(POSS, (all, pre, t, off, str) => {
    const w = str.slice(Math.max(0, off - 4), off) + pre + '하는';
    return F.possible.exclude.some((x) => w.endsWith(x)) ? all : `${pre}할 수 ${F.possible.tail[t]}`;
  });
  hit(PAREN, (all, open, hj) => open + [...hj].map((c) => VARIANTS[c] ?? c).join(''));
  if (hangul) {
    hit(INVIS, () => '');
    s = stripZwj(s, () => n++);
  }
  return [s, n];
}

function stripZwj(s, count) {
  const a = [...s];
  const out = [];
  a.forEach((ch, i) => {
    if (ch === '‍') {
      const prev = a[i - 1] || '', next = a[i + 1] || '';
      if (PICTO.test(prev) || prev === '️' || PICTO.test(next)) { out.push(ch); return; }
      count();
      return;
    }
    out.push(ch);
  });
  return out.join('');
}

function fixLine(line) {
  const hg = hasHangul(maskInline(line, false));
  let n = 0, out = '', pos = 0;
  for (const m of line.matchAll(PROTECT)) {
    const [seg, k] = fixSegment(line.slice(pos, m.index), hg);
    out += seg + m[0]; n += k; pos = m.index + m[0].length;
  }
  const [seg, k] = fixSegment(line.slice(pos), hg);
  return [out + seg, n + k];
}

// 원문 문자열을 고친다. 줄바꿈, BOM, 유니코드 형태는 그대로 둔다. {text, count}
export function fixText(raw) {
  const bom = raw.charCodeAt(0) === 0xfeff ? '﻿' : '';
  const parts = raw.slice(bom.length).split(/(\r\n|\n|\r)/);
  const lines = parts.filter((_, i) => i % 2 === 0);
  const kinds = classify(lines.join('\n'));
  const ok = new Set(['heading', 'table', 'list', 'quote', 'prose']);
  let count = 0;
  for (let i = 0; i < lines.length; i++) {
    if (!ok.has(kinds[i].kind)) continue;
    const [t, n] = fixLine(lines[i]);
    lines[i] = t; count += n;
  }
  parts.forEach((_, i) => { if (i % 2 === 0) parts[i] = lines[i / 2]; });
  return { text: bom + parts.join(''), count };
}

export function fixFile(file) {
  const buf = fs.readFileSync(file);
  const { text, count } = fixText(new TextDecoder('utf-8', { ignoreBOM: true }).decode(buf));
  if (count > 0 && !text.includes('�')) { fs.writeFileSync(file, text); return count; }
  return 0;
}
