// 사실 보존 검사: 수정 전 본문의 사실(숫자·날짜·버전·코드·영문 식별자)이 수정 후 파일에 남았는지 본다.
import { classify, maskInline, stripPrefix, normalize } from './text.mjs';
import { checkText } from './check.mjs';

const PARTICLE = new Set([...'은는이가을를의에도로과와']);
const CODE = /(`+)([^`\n]+?)\1/g;
const DATE_FULL = /(?<![\d.])(\d{4})(?:[-./]\s?(\d{1,2})[-./]\s?(\d{1,2})|년\s?(\d{1,2})월\s?(\d{1,2})일)(?!\d)/g;
const DATE_MD = /(?<!\d)(\d{1,2})월\s?(\d{1,2})일/g;
const VERSION = /(?<![A-Za-z0-9_.])v?(\d+(?:\.\d+){2,})(?![\d.]*[A-Za-z0-9_])/g;
const NUM = /(?<![A-Za-z0-9_.,])(\d[\d,]*(?:\.\d+)?)\s?([A-Za-z]+|%|[가-힣])?/g;
const TOKEN = /[A-Za-z][A-Za-z0-9]*(?:[._-][A-Za-z0-9]+)*/g;
const blank = (m) => ' '.repeat(m.length);

const numKey = (s) => String(Number(s.replace(/,/g, '')));

function numbers(line, add) {
  line = line.replace(DATE_FULL, (m, y, m1, d1, m2, d2) => { add(`d:${y}-${+(m1 ?? m2)}-${+(d1 ?? d2)}`, m); return blank(m); });
  line = line.replace(DATE_MD, (m, mo, d) => { add(`d:-${+mo}-${+d}`, m); return blank(m); });
  line = line.replace(VERSION, (m, v) => { add(`v:${v}`, m); return blank(m); });
  for (const m of line.matchAll(NUM)) {
    let unit = m[2] ?? '';
    if (PARTICLE.has(unit)) unit = '';
    if (!unit) continue;
    add(`n:${numKey(m[1])}${unit.toLowerCase()}`, m[0].trim());
  }
  return line;
}

const KO_PAREN = /(?<![가-힣])[가-힣]+\([^()]*\)/g;
function english(line, skip, add, sentenceStart) {
  const inParen = [...line.matchAll(KO_PAREN)].map((x) => [x.index, x.index + x[0].length]);
  let pi = 0;
  for (const m of line.matchAll(TOKEN)) {
    const t = m[0];
    while (pi < inParen.length && inParen[pi][1] <= m.index) pi++;
    if (pi < inParen.length && m.index > inParen[pi][0]) continue;
    if (skip.has(t) || /^[A-Z][A-Z0-9]*$/.test(t) && !/\d/.test(t)) continue;
    const ident = /[A-Z][a-z0-9]*[A-Z]|[a-z][A-Z]|[\d._-]/.test(t);
    const cap = /^[A-Z][a-z]+$/.test(t);
    if (!ident && !cap) continue;
    if (!ident) {
      const pre = line.slice(0, m.index);
      const next = line[m.index + t.length];
      if (sentenceStart.test(pre) && (next === undefined || /\s/.test(next))) continue;
    }
    add(`e:${t}`, t);
  }
}

// 문서 하나의 사실: Map<키, 표시 문자열>
export function factsOf(text, skip = new Set()) {
  const out = new Map();
  const add = (k, label) => { if (!out.has(k)) out.set(k, label); };
  const kinds = classify(normalize(text));
  const lines = normalize(text).split('\n');
  const body = new Set(['heading', 'table', 'list', 'quote', 'prose']);
  kinds.forEach((c, i) => {
    if (!body.has(c.kind)) return;
    let raw = lines[i];
    for (const m of raw.matchAll(CODE)) add(`c:${m[2].trim()}`, m[2].trim());
    let s = stripPrefix(c.kind, maskInline(raw, false));
    if (c.kind === 'heading') s = s.replace(/^\s*\d+(?:\.\d+)*[.)]?(?=\s)/, blank);
    s = numbers(s, add);
    if (c.kind !== 'heading') english(s, skip, add, /(?:^|[.!?]\s+)\s*$/);
  });
  return out;
}

const acronymsIn = (t) => new Set(checkText(t).filter((v) => v.id.startsWith('ACRONYM')).map((v) => v.text.replace(/[()]/g, '')));

// 사라진 사실의 표시 문자열 목록
export function lostFacts(before, after) {
  const skip = new Set([...acronymsIn(before), ...acronymsIn(after)]);
  const b = factsOf(before, skip);
  const a = factsOf(after, skip);
  // 하이픈·공백·밑줄만 다른 낱말은 같은 사실로 본다
  const squash = (t) => t.replace(/[-_\s]+/g, '').toLowerCase();
  const flat = squash(after);
  return [...b].filter(([k, label]) => !a.has(k) && !((k.startsWith('e:') || k.startsWith('c:')) && /[-_]/.test(label) && flat.includes(squash(label)))).map(([, label]) => label);
}

export const MAX_FACTS = 5;
export function factsLine(lost) {
  const shown = lost.slice(0, MAX_FACTS).map((s) => [...s].slice(0, 20).join(''));
  const more = lost.length > MAX_FACTS ? ` 외 ${lost.length - MAX_FACTS}건` : '';
  return `사라진 사실: ${shown.join(', ')}${more}. 다른 곳으로 옮겼거나 사용자가 요청한 삭제가 아니면 한 번만 되살려라(이미 있으면 중복하지 마라).`;
}
