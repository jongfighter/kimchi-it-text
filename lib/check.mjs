// 규칙 검사: 텍스트(+바뀐 줄 범위) -> 위반 목록
import fs from 'node:fs';
import { classify, maskInline, stripPrefix, hasHangul, normalize } from './text.mjs';
import { compileKeywords, inWindow, adjacentTo } from './suppress.mjs';
import { glossHits } from './gloss.mjs';
import { STRUCT, styleViolations } from './structure.mjs';

const load = (n) => JSON.parse(fs.readFileSync(new URL(n, import.meta.url), 'utf8'));
const RULES = load('./rules.json');
const ACRONYMS = new Set(load('./acronyms.json'));
const SKIP_JSON = load('./acronym-skip.json');
const ACR_SKIP = new Set([...SKIP_JSON.sql]);
// 영어 낱말처럼 읽히는 대문자열(모음 2개 이상, 자음 4연속 없음, 4자 이상)은 약어로 보지 않는다
const wordLike = (a) => a.length >= 4 && /^[A-Z]+$/.test(a) && (a.match(/[AEIOU]/g) || []).length >= 2 && !/[^AEIOU]{4}/.test(a);

const SEV = { ERROR: 0, WARN: 1, STYLE: 2 };
export const SEVERITIES = Object.keys(SEV);
const compiled = RULES.rules
  .filter((r) => r.pattern && (r.scope === 'word' || r.scope === 'sentence' || r.scope === 'any'))
  .map((r) => ({
    ...r,
    severity: r.severity || 'ERROR',
    sup: r.suppress && r.suppress.length ? compileKeywords(r.suppress) : null,
    re: new RegExp((r.noBoundary ? '' : RULES.boundary) + r.pattern, 'gu'),
  }));
// 같은 자리는 ERROR > WARN 순으로 하나만 남긴다
const wordRules = compiled.filter((r) => r.scope === 'word').sort((a, b) => SEV[a.severity] - SEV[b.severity]);
// 줄에 단어 규칙이 하나도 안 맞으면 규칙별 검사를 건너뛰는 사전 필터(경계·억제 조건 없이 느슨하게)
const WORD_PRE = new RegExp(wordRules.map((r) => `(?:${r.pattern})`).join('|'), 'u');
const sentenceRules = compiled.filter((r) => r.scope === 'sentence' || r.scope === 'any');
const anyRules = compiled.filter((r) => r.scope === 'any');
const countRules = RULES.rules.filter((r) => r.scope === 'count').map((r) => ({ ...r, re: new RegExp(r.pattern, 'gu') }));
const lengthRule = RULES.rules.find((r) => r.scope === 'length');
const words = (t) => t.split(/\s+/).filter(Boolean).length;
const META = new Map(RULES.rules.map((r) => [r.id, r]));
const meta = (id) => META.get(id);

const WEIRD_RE = new RegExp(
  '[\\u3400-\\u4DBF\\u4E00-\\u9FFF\\uF900-\\uFAFF\\u{20000}-\\u{2FFFF}\\u3040-\\u30FF\\u0400-\\u04FF' +
    '\\u1100-\\u11FF\\u3131-\\u318C\\u318E\\uA960-\\uA97F\\uD7B0-\\uD7FF\\uFFA0-\\uFFDC' +
    '\\u200B\\u200C\\u2060\\uFEFF\\u00AD\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069\\uFFFD]+|\\u200D',
  'gu',
);
const VARIANTS = load('./hanja-variants.json');
const VARIANT_SET = new Set(Object.keys(VARIANTS));
// 한글 단어 바로 뒤 괄호 안의 한자만(한자 수 <= 앞 한글 음절 수, 간체·신자체 제외)은 허용한다
const PAREN_HANJA = /(?<![가-힣])([가-힣]+)\(([\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]+)\)/gu;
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
  return { id: rule.id, category: rule.category, severity: rule.severity || 'ERROR', line, lineEnd: line, text, reason: rule.reason, alt: rule.alt, guide: rule.guide, weight: rule.weight, ...extra };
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
    // 한국어 이름 바로 뒤 (ACR)은 정의로 본다: 정보통신기술(ICT)
    for (const m of l.matchAll(/[가-힣][ \t]?\(([A-Z][A-Z0-9]{1,7})\)/g)) defined.add(m[1]);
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

function acronymViolations(masked, lineNo, defined, seen, occ) {
  const out = [];
  const adhoc = meta('ACRONYM_AD_HOC');
  const undef = meta('ACRONYM_UNDEFINED');
  const used = [];
  const scan = masked.replace(/(?<![A-Za-z0-9_])[A-Z][A-Z0-9]+-\d+(?![A-Za-z0-9_])/g, (m) => ' '.repeat(m.length));
  for (const m of scan.matchAll(/[가-힣][ \t]?\(([A-Z][A-Z0-9]{1,7})\)/g)) {
    const acr = m[1];
    const start = m.index + m[0].indexOf('(') + 1;
    used.push([start, start + acr.length]);
    // 정의해 놓고 문서에서 한 번도 다시 쓰지 않은 약어만 즉석 약어로 본다
    if (!ACRONYMS.has(acr) && !seen.has('A' + acr) && (occ.get(acr) || 0) <= 1) { seen.add('A' + acr); out.push(vio(adhoc, lineNo, `(${acr})`)); }
  }
  for (const m of scan.matchAll(/(?<![A-Za-z0-9_])[A-Z][A-Z0-9]+(?![A-Za-z0-9_])/g)) {
    const acr = m[0];
    if (used.some(([s, e]) => m.index >= s && m.index < e)) continue;
    if (ACRONYMS.has(acr) || defined.has(acr)) continue;
    if (/^[A-Z]\d+$/.test(acr) || /^[IVX]+$/.test(acr)) continue;
    if (ACR_SKIP.has(acr) || wordLike(acr) || seen.has('U' + acr)) continue;
    seen.add('U' + acr);
    out.push(vio(undef, lineNo, acr));
  }
  return out;
}

const JAMO_ONLY = /^[\u3131-\u318E]+$/u;
const JAMO_REPEAT = /^[ㅋㅎㅠㅜ]{2,}$/u; // ㅋㅋ, ㅎㅎ, ㅠㅠ, ㅜㅠ 같은 반복 웃음·울음
const QUOTE_OPEN = '<＜‘“"\'「『([';
const QUOTE_CLOSE = '>＞’”"\'」』)]';
function weirdViolations(masked, lineNo, headingText = '') {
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
    if (JAMO_REPEAT.test(run)) continue;
    if (JAMO_ONLY.test(run)) {
      const pb = scan[m.index - 1] ?? '', pa = scan[m.index + run.length] ?? '';
      if ((QUOTE_OPEN.includes(pb) && QUOTE_CLOSE.includes(pa))) continue;
    }
    const trailing = !scan.slice(m.index + run.length).trim() && /^[\u200B\u200C\u2060\uFEFF]+$/.test(run); // 줄 끝에 남은 보이지 않는 글자는 복사 잔여물이라 WARN
    const label = [...run].map((c) => (/\p{L}|�/u.test(c) ? c : '') || '').join('');
    const shown = [...run].slice(0, 5).map((c) => `U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`).join(' ');
    const fix = [...run].filter((ch) => VARIANT_SET.has(ch)).map((ch) => `${ch}→${VARIANTS[ch]}`);
    const base = label ? `${label} (${shown})` : shown;
    out.push(vio(rule, lineNo, fix.length ? `${[...new Set(fix)].join(', ')} ${base}` : base, trailing || JAMO_ONLY.test(run) ? { severity: 'WARN' } : {})); // 초성 약어(ㅈㄹ 등)는 깨진 글자가 아니라 구어체라 WARN
  }
  return out;
}

function overlaps(v, ranges) {
  if (!ranges) return true;
  return ranges.some(([s, e]) => v.line <= e && v.lineEnd >= s);
}

const EM_RE = /[\u2014\u2015]+/g;

// text: 전체 문서. opts.ranges: [[시작줄, 끝줄], ...] (1부터) 또는 null이면 전체. opts.style=false면 STYLE 검사를 끈다.
export function checkText(input, opts = {}) {
  const text = normalize(input);
  if (!hasHangul(text) && !text.includes('�')) return [];
  const ranges = opts.ranges ?? null;
  const cls = classify(text);
  // 인용문은 마스킹한다. 다만 > [!NOTE] 같은 강조 블록은 검사한다.
  let callout = false;
  for (const c of cls) {
    if (c.kind === 'quote') {
      if (/^\s*>\s*\[!/.test(c.raw)) callout = true;
      if (!callout) c.kind = 'mquote';
    } else callout = false;
  }
  const checkable = new Set(['heading', 'table', 'list', 'quote', 'prose']);
  const maskedLines = cls.map((c) => (checkable.has(c.kind) ? stripPrefix(c.kind, maskInline(c.raw, false)) : null));
  const defined = collectDefinitions(maskedLines);
  const acrOcc = new Map();
  for (const l of maskedLines) if (l) for (const m of l.matchAll(/(?<![A-Za-z0-9_])[A-Z][A-Z0-9]{1,7}(?![A-Za-z0-9_])/g)) acrOcc.set(m[0], (acrOcc.get(m[0]) || 0) + 1);
  const seenAcr = new Set(); // 문서당 약어 하나는 한 번만 보고한다
  const found = [];
  const warnCands = [];
  const win = STRUCT.warn.window;

  // 억제 문맥: 같은 문단 원문 앞뒤 win자 + 가장 가까운 앞 제목
  const blockCache = new Map();
  const isBlk = (k) => k === 'prose' || k === 'list' || k === 'table' || k === 'quote';
  const heading = [];
  let lastHead = '';
  cls.forEach((c, i) => { if (c.kind === 'heading') lastHead = c.raw; heading[i] = lastHead; });
  const blockOf = (i) => {
    if (!isBlk(cls[i].kind)) return { text: cls[i].raw, offs: [0], start: i };
    let s0 = i;
    while (s0 > 0 && isBlk(cls[s0 - 1].kind)) s0--;
    if (blockCache.has(s0)) return blockCache.get(s0);
    let e0 = i;
    while (e0 + 1 < cls.length && isBlk(cls[e0 + 1].kind)) e0++;
    const offs = [];
    let t = '';
    for (let k = s0; k <= e0; k++) { offs.push(t.length); t += cls[k].raw + '\n'; }
    const b = { text: t, offs, start: s0 };
    blockCache.set(s0, b);
    return b;
  };
  const suppressed = (r, i, s, e) => {
    if (!r.sup) return false;
    if (r.suppressMode === 'adjacent') return adjacentTo(r.sup, cls[i].raw, s, e);
    // near: 바로 붙은 복합어이거나, 매칭 앞 두 어절(문단 기준, 문장부호뿐인 토큰 제외) 안에 도메인어가 있을 때만 버린다. 바로 앞 어절이 도메인어 없는 '-의' 꼴이면 비유로 본다.
    if (r.suppressMode === 'near') {
      if (adjacentTo(r.sup, cls[i].raw, s, e)) return true;
      const b = blockOf(i);
      const pre = b.text.slice(Math.max(0, b.offs[i - b.start] + s - 120), b.offs[i - b.start] + s);
      // 문장·목록 항목 경계를 넘어 보지 않는다
      let bd = -1;
      for (const m of pre.matchAll(/[.!?。]\s|\n\s*(?:[-*+•]|\d+[.)])\s/g)) bd = m.index + m[0].length;
      const toks = pre.slice(Math.max(bd, 0)).split(/\s+/).filter((t) => /[\p{L}\p{N}]/u.test(t)).slice(-2);
      if (!toks.length) return false;
      if (/의$/.test(toks[toks.length - 1]) && !inWindow(r.sup, toks[toks.length - 1])) return false;
      return inWindow(r.sup, toks.join(' '));
    }
    const b = blockOf(i);
    const off = b.offs[i - b.start] + s;
    const around = b.text.slice(Math.max(0, off - win), off + (e - s) + win);
    return inWindow(r.sup, around) || (heading[i] ? inWindow(r.sup, heading[i]) : false);
  };

  // 줄 단위(단어·글자 규칙)
  maskedLines.forEach((masked, i) => {
    if (masked == null) return;
    const lineNo = i + 1;
    const from0 = found.length;
    const spans = [];
    const lineHangul = hasHangul(masked);
    const inRange = !ranges || ranges.some(([s, e]) => lineNo >= s && lineNo <= e);
    if (lineHangul) {
      for (const r of WORD_PRE.test(masked) ? wordRules : []) {
        if (!inRange && r.severity !== 'WARN') continue;
        r.re.lastIndex = 0;
        for (const m of masked.matchAll(r.re)) {
          const s = m.index, e = s + m[0].length;
          if (spans.some(([a, b]) => s < b && e > a)) continue;
          if (suppressed(r, i, s, e)) continue;
          spans.push([s, e]);
          const v = vio(r, lineNo, m[0], { ctx: masked.trim() });
          if (r.severity === 'WARN') warnCands.push({ ...v }); else found.push(v);
        }
      }
      if (inRange && (cls[i].kind === 'heading' || cls[i].kind === 'table')) {
        for (const r of anyRules) {
          r.re.lastIndex = 0;
          const m = r.re.exec(masked);
          if (m) found.push(vio(r, lineNo, m[0]));
        }
      }
      if (inRange) {
        for (const v of acronymViolations(masked, lineNo, defined, seenAcr, acrOcc)) {
          if (v.severity === 'WARN') warnCands.push({ ...v, ctx: masked.trim() }); else found.push(v);
        }
        found.push(...emDashViolations(masked, cls[i], lineNo));
      }
      for (const g of glossHits(masked)) {
        if (spans.some(([a, b]) => g.start < b && g.end > a)) continue;
        if (g.kind === 'ERROR') { if (inRange) found.push(vio(meta('GLOSS_AI'), lineNo, g.text)); }
        else warnCands.push({ ...vio(meta('GLOSS_OTHER'), lineNo, g.text, { ctx: masked.trim() }) });
      }
    }
    if (inRange) found.push(...weirdViolations(masked, lineNo, heading[i] || ''));
    for (let k = from0; k < found.length; k++) found[k].ctx ??= masked.trim();
  });

  // WARN은 1건부터 보여 준다(차단하지 않는다). 개수 기준은 두지 않는다.
  const chars = maskedLines.reduce((a, l) => a + (l ? l.length : 0), 0);
  found.push(...warnCands);
  if (opts.style !== false) found.push(...styleViolations(cls, chars));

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

  // 같은 자리를 두 번 보고하지 않는다: 대조구·끝맺음 STYLE은 같은 줄에서 겹치는 개별 규칙 위반이 있으면 버린다
  const norm = (t) => String(t).replace(/\s+/g, '');
  const dupStyle = (v) => (v.id === 'STYLE_CONTRAST' || v.id === 'STYLE_ENDING') && found.some((w) => w.severity !== 'STYLE' && w.line <= v.lineEnd && w.lineEnd >= v.line && (() => {
    const a = norm(w.text), b = norm(v.text);
    if (a.includes(b) || b.includes(a) || (a.length >= 3 && a.slice(0, 3) === b.slice(0, 3))) return true;
    for (let k = Math.min(a.length, b.length); k >= 3; k--) if (a.endsWith(b.slice(0, k)) || b.endsWith(a.slice(0, k))) return true;
    return false;
  })());
  return found
    .filter((v) => !dupStyle(v))
    .filter((v) => overlaps(v, ranges))
    .sort((a, b) => a.line - b.line || SEV[a.severity] - SEV[b.severity]);
}

// 엠 대시(U+2014, U+2015). 표에서 대시만 있는 칸은 빈 칸 표시이므로 허용한다.
function emDashViolations(masked, c, lineNo) {
  let scan = masked;
  if (c.kind === 'table') {
    let pos = 0;
    scan = c.raw.split('|').map((cell) => {
      const out = /^\s*[\u2014\u2015]+\s*$/.test(cell) ? ' '.repeat(cell.length) : masked.slice(pos, pos + cell.length);
      pos += cell.length + 1;
      return out;
    }).join(' ');
  }
  const m = scan.match(EM_RE);
  return m ? [vio(meta('EM_DASH'), lineNo, m[0])] : [];
}

function lineAt(para, offset) {
  for (const s of para.spans) if (offset <= s.end) return s.line;
  return para.spans[para.spans.length - 1].line;
}

function checkParagraph(para, found) {
  const text = para.text;
  let from = 0;
  const lens = [];
  const first = lineAt(para, 0);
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
    const w = words(sent);
    lens.push(w);
    const max = para.kind === 'list' ? lengthRule.listMax : lengthRule.proseMax;
    if (w > max) add(vio(lengthRule, line, `${[...sent].slice(0, 24).join('')}... (${w}어절)`));
  }
  // 문단 안에서 긴 문장이 몰린 경우(3문장 이상 문단에서 paraOver어절 초과가 paraOverMin개 이상)
  if (para.kind !== 'list' && lens.length >= lengthRule.paraMinSentences && lens.filter((n) => n > lengthRule.paraOver).length >= lengthRule.paraOverMin) {
    found.push(vio(lengthRule, first, `문단 ${lens.length}문장 중 ${lens.filter((n) => n > lengthRule.paraOver).length}문장이 ${lengthRule.paraOver}어절 초과`, { lineEnd: lineAt(para, text.length), ctx: text.slice(0, 60) }));
  }
}

// 반복 차단 지문은 ERROR만 센다(규칙·문구·문맥). WARN·STYLE은 차단하지 않으므로 넣지 않는다.
export function fingerprintOf(violations) {
  return violations.filter((v) => (v.severity || 'ERROR') === 'ERROR').map((v) => `${v.id}|${v.text}|${(v.ctx || '').replace(/\s+/g, ' ')}`).sort().join('\n');
}
