// 규칙 검사: 텍스트(+바뀐 줄 범위) -> 위반 목록
import fs from 'node:fs';
import { classify, maskInline, stripPrefix, hasHangul, normalize } from './text.mjs';

const load = (n) => JSON.parse(fs.readFileSync(new URL(n, import.meta.url), 'utf8'));
const RULES = load('./rules.json');
const ACRONYMS = new Set(load('./acronyms.json'));

const compiled = RULES.rules
  .filter((r) => r.pattern && (r.scope === 'word' || r.scope === 'sentence' || r.scope === 'any'))
  .map((r) => ({ ...r, re: new RegExp((r.noBoundary ? '' : RULES.boundary) + r.pattern, 'gu') }));
const wordRules = compiled.filter((r) => r.scope === 'word');
const sentenceRules = compiled.filter((r) => r.scope === 'sentence' || r.scope === 'any');
const anyRules = compiled.filter((r) => r.scope === 'any');
const countRules = RULES.rules.filter((r) => r.scope === 'count').map((r) => ({ ...r, re: new RegExp(r.pattern, 'gu') }));
const lengthRule = RULES.rules.find((r) => r.scope === 'length');
const meta = (id) => RULES.rules.find((r) => r.id === id);

const WEIRD_RE = new RegExp(
  '[\\u3400-\\u4DBF\\u4E00-\\u9FFF\\uF900-\\uFAFF\\u{20000}-\\u{2FFFF}\\u3040-\\u30FF\\u0400-\\u04FF' +
    '\\u1100-\\u11FF\\u3131-\\u318C\\u318E\\uA960-\\uA97F\\uD7B0-\\uD7FF\\uFFA0-\\uFFDC' +
    '\\u200B\\u200C\\u2060\\uFEFF\\u00AD\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069\\uFFFD]+|\\u200D',
  'gu',
);
const VARIANTS = load('./hanja-variants.json');
const VARIANT_SET = new Set(Object.keys(VARIANTS));
// 한글 단어 바로 뒤 괄호 안의 한자만(한자 수 <= 앞 한글 음절 수, 간체·신자체 제외)은 허용한다
const PAREN_HANJA = /([가-힣]+)\(([\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]+)\)/gu;
function allowParenHanja(s) {
  return s.replace(PAREN_HANJA, (all, ko, hj) => {
    const han = [...hj];
    if (han.length > [...ko].length || han.some((ch) => VARIANT_SET.has(ch))) return all;
    return all.replace(hj, ' '.repeat(hj.length));
  });
}
const PICTO = /\p{Extended_Pictographic}/u;
const STOP = new Set(['of', 'and', 'the', 'for', 'a', 'an', 'to', 'in', 'on', 'as', 'by', 'with']);

function vio(rule, line, text, extra = {}) {
  return { id: rule.id, category: rule.category, line, lineEnd: line, text, reason: rule.reason, alt: rule.alt, ...extra };
}

function initialsMatch(words, acr) {
  const letters = acr.replace(/[^A-Z]/g, '');
  if (letters.length < 2 || letters.length !== acr.length) return false;
  for (const ws of [words.filter((w) => !STOP.has(w.toLowerCase())), words]) {
    const tail = ws.slice(-letters.length);
    if (tail.length === letters.length && tail.map((w) => w[0].toUpperCase()).join('') === letters) return true;
  }
  return false;
}

function collectDefinitions(maskedLines) {
  const defined = new Set();
  for (const l of maskedLines) {
    if (l == null) continue;
    for (const m of l.matchAll(/\(([A-Z][A-Z0-9]{1,7})\)/g)) {
      const before = l.slice(Math.max(0, m.index - 200), m.index).match(/((?:[A-Za-z][A-Za-z-]*[ \t]+){0,8}[A-Za-z][A-Za-z-]*)[ \t]*$/);
      if (!before) continue;
      if (initialsMatch(before[1].split(/[\s-]+/).filter(Boolean), m[1])) defined.add(m[1]);
    }
    for (const m of l.matchAll(/(?<![A-Za-z0-9_])([A-Z][A-Z0-9]{1,7})[ \t]*\(([A-Za-z][A-Za-z -]{3,80})\)/g)) {
      if (initialsMatch(m[2].split(/[\s-]+/).filter(Boolean), m[1])) defined.add(m[1]);
    }
  }
  return defined;
}

function acronymViolations(masked, lineNo, defined) {
  const out = [];
  const adhoc = meta('ACRONYM_AD_HOC');
  const undef = meta('ACRONYM_UNDEFINED');
  const used = [];
  const scan = masked.replace(/(?<![A-Za-z0-9_])[A-Z][A-Z0-9]+-\d+(?![A-Za-z0-9_])/g, (m) => ' '.repeat(m.length));
  for (const m of scan.matchAll(/[가-힣][ \t]?\(([A-Z][A-Z0-9]{1,7})\)/g)) {
    const acr = m[1];
    const start = m.index + m[0].indexOf('(') + 1;
    used.push([start, start + acr.length]);
    if (!ACRONYMS.has(acr)) out.push(vio(adhoc, lineNo, `(${acr})`));
  }
  for (const m of scan.matchAll(/(?<![A-Za-z0-9_])[A-Z][A-Z0-9]+(?![A-Za-z0-9_])/g)) {
    const acr = m[0];
    if (used.some(([s, e]) => m.index >= s && m.index < e)) continue;
    if (ACRONYMS.has(acr) || defined.has(acr)) continue;
    if (/^[A-Z]\d+$/.test(acr) || /^[IVX]+$/.test(acr)) continue;
    out.push(vio(undef, lineNo, acr));
  }
  return out;
}

function weirdViolations(masked, lineNo) {
  const out = [];
  const rule = meta('WEIRD_CHAR');
  const lineHangul = hasHangul(masked);
  const scan = allowParenHanja(masked);
  for (const m of scan.matchAll(WEIRD_RE)) {
    const run = m[0];
    if (run === '‍') {
      const before = scan.slice(0, m.index);
      const prev = [...before].pop() || '';
      const next = [...scan.slice(m.index + 1)][0] || '';
      if (PICTO.test(prev) || prev === '️' || PICTO.test(next)) continue;
    }
    if (!lineHangul && !run.includes('�')) continue;
    const label = [...run].map((c) => (/\p{L}|�/u.test(c) ? c : '') || '').join('');
    const shown = [...run].slice(0, 5).map((c) => `U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`).join(' ');
    const fix = [...run].filter((ch) => VARIANT_SET.has(ch)).map((ch) => `${ch}→${VARIANTS[ch]}`);
    const base = label ? `${label} (${shown})` : shown;
    out.push(vio(rule, lineNo, fix.length ? `${[...new Set(fix)].join(', ')} ${base}` : base));
  }
  return out;
}

function overlaps(v, ranges) {
  if (!ranges) return true;
  return ranges.some(([s, e]) => v.line <= e && v.lineEnd >= s);
}

// text: 전체 문서. opts.ranges: [[시작줄, 끝줄], ...] (1부터) 또는 null이면 전체.
export function checkText(input, opts = {}) {
  const text = normalize(input);
  if (!hasHangul(text) && !text.includes('�')) return [];
  const ranges = opts.ranges ?? null;
  const cls = classify(text);
  const checkable = new Set(['heading', 'table', 'list', 'quote', 'prose']);
  const maskedLines = cls.map((c) => (checkable.has(c.kind) ? stripPrefix(c.kind, maskInline(c.raw, false)) : null));
  const defined = collectDefinitions(maskedLines);
  const found = [];

  // 줄 단위(단어·글자 규칙)
  maskedLines.forEach((masked, i) => {
    if (masked == null) return;
    const lineNo = i + 1;
    if (ranges && !ranges.some(([s, e]) => lineNo >= s && lineNo <= e)) return;
    const from0 = found.length;
    const spans = [];
    const lineHangul = hasHangul(masked);
    if (lineHangul) {
      for (const r of wordRules) {
        r.re.lastIndex = 0;
        for (const m of masked.matchAll(r.re)) {
          const s = m.index, e = s + m[0].length;
          if (spans.some(([a, b]) => s < b && e > a)) continue;
          spans.push([s, e]);
          found.push(vio(r, lineNo, m[0]));
        }
      }
      if (cls[i].kind === 'heading' || cls[i].kind === 'table') {
        for (const r of anyRules) {
          r.re.lastIndex = 0;
          const m = r.re.exec(masked);
          if (m) found.push(vio(r, lineNo, m[0]));
        }
      }
      found.push(...acronymViolations(masked, lineNo, defined));
    }
    found.push(...weirdViolations(masked, lineNo));
    for (let k = from0; k < found.length; k++) found[k].ctx = masked.trim();
  });

  // 문장 단위
  let para = null;
  const flush = () => {
    if (para && para.text.trim()) checkParagraph(para, found);
    para = null;
  };
  cls.forEach((c, i) => {
    const sentenceKind = c.kind === 'prose' || c.kind === 'list' || c.kind === 'quote';
    if (!sentenceKind) { flush(); return; }
    if (c.kind === 'list' || (c.kind === 'quote' && !(para && para.kind === 'quote'))) flush();
    if (c.kind === 'prose' && para && para.kind === 'quote') flush();
    const t = stripPrefix(c.kind, maskInline(c.raw, true)).trim();
    if (!para) para = { kind: c.kind, text: '', spans: [] };
    const start = para.text.length ? para.text.length + 1 : 0;
    para.text += (para.text.length ? ' ' : '') + t;
    para.spans.push({ line: i + 1, start, end: start + t.length });
  });
  flush();

  return found
    .filter((v) => overlaps(v, ranges))
    .sort((a, b) => a.line - b.line);
}

function lineAt(para, offset) {
  for (const s of para.spans) if (offset <= s.end) return s.line;
  return para.spans[para.spans.length - 1].line;
}

function checkParagraph(para, found) {
  const text = para.text;
  let from = 0;
  for (const part of text.split(/(?<=[.!?])\s+/)) {
    const idx = text.indexOf(part, from);
    from = idx + part.length;
    const sent = part.trim();
    if (!sent || !hasHangul(sent)) continue;
    const line = lineAt(para, idx);
    const lineEnd = lineAt(para, idx + part.length);
    const add = (v) => found.push({ ...v, line, lineEnd, ctx: sent });
    for (const r of sentenceRules) {
      r.re.lastIndex = 0;
      const m = r.re.exec(sent);
      if (m) add(vio(r, line, m[0]));
    }
    for (const r of countRules) {
      r.re.lastIndex = 0;
      let hits = [...sent.matchAll(r.re)].map((m) => m[0]);
      if (r.exclusions) hits = hits.filter((w) => !r.exclusions.includes(w));
      if (hits.length >= r.min) add(vio(r, line, `${hits.slice(0, 4).join(', ')} (${hits.length}회)`));
    }
    const len = [...sent].length;
    if (len > lengthRule.max) add(vio(lengthRule, line, `${[...sent].slice(0, 24).join('')}... (${len}자)`));
  }
}

export function fingerprintOf(violations) {
  return violations.map((v) => `${v.id}|${v.text}|${(v.ctx || '').replace(/\s+/g, ' ')}`).sort().join('\n');
}
