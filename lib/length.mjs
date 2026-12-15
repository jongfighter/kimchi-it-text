// 길이 제한: 문단(PARA_LENGTH)과 문서(DOC_LENGTH). 기준값과 메시지 틀은 length.json에 있다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { classify, maskInline, normalize } from './text.mjs';

export const LEN = JSON.parse(fs.readFileSync(new URL('./length.json', import.meta.url), 'utf8'));
const README_RE = new RegExp(LEN.readmeName, 'i');
const SKIP_RE = new RegExp(LEN.skipName, 'i');
const GEN_RE = new RegExp(LEN.generatedMarker, 'i');
const CHECK = fileURLToPath(new URL('../scripts/kimchi-check.mjs', import.meta.url));
const cp = (s) => [...s].length;

export const isReadme = (file) => README_RE.test(path.basename(file || ''));
export function limitFor(file) { return isReadme(file) ? LEN.readmeMax : LEN.docMax; }
export function skipFile(file, text = '') {
  if (!file) return false;
  const parts = String(file).split(/[\\/]/);
  if (SKIP_RE.test(parts[parts.length - 1])) return true;
  if (parts.slice(0, -1).some((d) => LEN.skipDirs.includes(d.toLowerCase()))) return true;
  return GEN_RE.test(text.split('\n', 5).join('\n'));
}

// 한글 비율(글자 중). 코드·URL은 maskInline으로 줄인 뒤 센다.
function hangulShare(s) {
  const letters = s.match(/\p{L}/gu);
  if (!letters) return 0;
  return (s.match(/[가-힣]/g) || []).length / letters.length;
}

// 줄 종류를 길이 검사용으로 다시 나눈다: 코드로 볼 줄(울타리·들여쓴 코드·HTML·MDX·수식)은 'code'로 바꾼다.
function lineKinds(cls, mdx) {
  const kinds = cls.map((c) => c.kind);
  let math = false;
  let comment = false;
  let prevEnd = true; // 직전 줄이 빈 줄·제목 등이라 들여쓰기 코드가 시작될 수 있는가
  let inList = false;
  cls.forEach((c, i) => {
    if (c.kind === 'code' || c.kind === 'front') { prevEnd = false; return; }
    const raw = c.raw;
    if (comment) { kinds[i] = 'code'; if (raw.includes('-->')) comment = false; return; }
    if (math) { kinds[i] = 'code'; if (/\$\$/.test(raw)) math = false; return; }
    if (/^\s*\$\$/.test(raw)) { kinds[i] = 'code'; if (!/\$\$.*\$\$/.test(raw) && (raw.match(/\$\$/g) || []).length === 1) math = true; return; }
    if (/^\s*<!--/.test(raw)) { kinds[i] = 'code'; if (!raw.includes('-->')) comment = true; return; }
    if (c.kind === 'blank') { prevEnd = true; return; }
    if (c.kind === 'heading') { prevEnd = true; inList = false; return; }
    if (c.kind === 'list') { inList = true; prevEnd = false; return; }
    if (c.kind === 'prose' || c.kind === 'quote') {
      if (c.kind === 'prose' && /^\s*<\/?[A-Za-z]/.test(raw)) { kinds[i] = 'code'; return; }
      if (c.kind === 'prose' && mdx && /^\s*(?:import|export)\s/.test(raw)) { kinds[i] = 'code'; return; }
      if (c.kind === 'prose' && /^(?: {4}|\t)/.test(raw) && prevEnd && !inList) { kinds[i] = 'code'; return; }
      prevEnd = false;
      return;
    }
    prevEnd = false;
  });
  return kinds;
}

// 문단 단위: 산문 문단과 목록 항목(이어지는 줄 포함, 하위 항목은 따로). 표·인용·제목·코드는 제외한다. setext 제목 줄은 뺀다.
function units(cls, kinds) {
  const out = [];
  let cur = null;
  let inList = false;
  const flush = () => { if (cur) out.push(cur); cur = null; };
  cls.forEach((c, i) => {
    const k = kinds[i];
    if (k === 'prose' && inList && /^\s/.test(c.raw)) { // 목록 항목의 이어지는 줄은 그 항목에 붙인다
      const t = maskInline(c.raw, true).trim();
      if (cur) { cur.text += ' ' + t; cur.end = i + 1; } else cur = { kind: 'prose', start: i + 1, end: i + 1, text: t };
      return;
    }
    if (k === 'prose') {
      inList = false;
      if (/^\s*=+\s*$/.test(c.raw)) { if (cur && cur.start === cur.end && cur.kind === 'prose') cur = null; flush(); return; }
      const t = maskInline(c.raw, true).trim();
      if (!cur) cur = { kind: 'prose', start: i + 1, end: i + 1, text: t };
      else { cur.text += ' ' + t; cur.end = i + 1; }
    } else if (k === 'list') {
      flush();
      inList = true;
      // 목록 항목은 하위 항목까지 따로 센다
      cur = { kind: 'list', start: i + 1, end: i + 1, text: maskInline(c.raw, true).replace(/^\s*(?:[-*+•]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/, '').trim() };
    } else if (k === 'blank' && /^\s*-{2,}\s*$/.test(c.raw) && cur && cur.kind === 'prose' && cur.start === cur.end) {
      cur = null; // setext H2 밑줄
    } else { if (c.kind === 'heading') inList = false; flush(); }
  });
  flush();
  return out;
}

export function analyze(input, file = '') {
  const text = normalize(input);
  const cls = classify(text);
  const kinds = lineKinds(cls, /\.mdx$/i.test(file || ''));
  // 문서 길이: 코드·머리말을 뺀 줄을 maskInline(collapse)한 뒤 코드 포인트로 센다(공백·줄바꿈 포함)
  let chars = 0;
  const body = [];
  cls.forEach((c, i) => {
    if (kinds[i] === 'code' || kinds[i] === 'front') return;
    const m = maskInline(c.raw, true);
    chars += cp(m) + 1;
    body.push(m);
  });
  const share = hangulShare(body.join('\n'));
  // 절(H2)별 길이
  const secs = [];
  let head = { title: '머리말', chars: 0 };
  cls.forEach((c, i) => {
    if (kinds[i] === 'code' || kinds[i] === 'front') return;
    if (c.kind === 'heading' && /^\s{0,3}##(?!#)/.test(c.raw)) {
      secs.push(head);
      head = { title: maskInline(c.raw, true).replace(/^\s{0,3}#+\s*/, '').replace(/\s*#*\s*$/, ''), chars: 0 };
    }
    head.chars += cp(maskInline(c.raw, true)) + 1;
  });
  secs.push(head);
  const sections = secs.filter((s) => s.chars > 0 && !(s.title === '머리말' && s.chars <= 1));
  const paras = units(cls, kinds).map((u) => ({ ...u, chars: cp(u.text), share: hangulShare(u.text) }));
  return { text, chars, share, sections, paras, h2: secs.length > 1 || secs[0].title !== '머리말' };
}

// 분할 안내 한 줄: 방법 + H2 절별 자수(큰 순 상위 N개 + "외 k"). 약 splitReserve자 안에 맞춘다.
export function splitLine(a, file, kind) {
  const base = path.basename(file || '').replace(/\.(md|mdx|txt)$/i, '') || 'X';
  const how = kind === 'publish'
    ? '하위 페이지로 나눠라(상위 페이지에는 개요와 하위 페이지 링크만 둔다)'
    : isReadme(file)
      ? '주제별로 나눠라: README에는 개요와 링크 목록만 남기고 상세는 docs/로 옮긴다'
      : `주제별로 나눠라: ${base}/index.md와 ${base}/NN-주제.md`;
  const after = kind === 'publish' ? '' : ` 나눈 뒤 node ${CHECK} --links <파일...>로 링크를 확인하라.`;
  const secs = a.sections.filter((s) => s.title !== '머리말').sort((x, y) => y.chars - x.chars);
  const fixed = `${how}.${after}`;
  const room = Math.max(0, LEN.splitReserve - fixed.length - 14);
  let list = '';
  let n = 0;
  for (const s of secs) {
    const t = [...s.title].slice(0, 16).join('');
    const piece = `${list ? ', ' : ''}${t} ${s.chars}`;
    const rest = secs.length - n - 1;
    const tail = rest > 0 ? ` 외 ${rest}개` : '';
    if (list.length + piece.length + tail.length > room) break;
    list += piece;
    n++;
  }
  const more = secs.length - n;
  const secText = secs.length ? ` 절별 자수: ${list}${more > 0 ? ` 외 ${more}개` : ''}.` : ' H2 절이 없다.';
  return `${fixed}${secText}`.slice(0, LEN.splitReserve + 60);
}

function mk(id, line, lineEnd, text, extra = {}) {
  const m = LEN.rules[id];
  return { id, category: m.category, severity: 'ERROR', line, lineEnd, text, ctx: text, reason: m.reason, alt: m.alt, short: m.short, ...extra };
}

// opts: file, kind('doc'|'publish'), before(수정 전 전체), write(Write 도구), ranges(수정 줄 범위)
// 반환: { errors, advisory(문자열 목록), over(기준 초과 자수 합: 진행 판단용) }
export function lengthCheck(input, opts = {}) {
  const { file = '', kind = 'doc', before = null, write = true, ranges = null } = opts;
  const out = { errors: [], advisory: [], over: 0 };
  const norm = normalize(input);
  if (kind === 'doc' && skipFile(file, norm)) return out;
  const a = analyze(norm, file);
  if (a.share < LEN.hangulShare) return out;
  const prev = before == null ? null : analyze(before, file);
  const limit = kind === 'publish' ? LEN.docMax : limitFor(file);
  const gateErr = kind === 'publish' || write || (prev != null && prev.share >= LEN.hangulShare);

  // 문서 길이
  if (a.chars > limit) {
    const pushed = kind === 'publish' || write || (prev != null && prev.chars <= limit);
    if (pushed && gateErr) {
      out.errors.push(mk('DOC_LENGTH', 1, 1, `${a.chars}자 (기준 ${limit}자)`, { split: splitLine(a, file, kind) }));
      out.over += a.chars - limit;
    } else out.advisory.push(`문서가 ${a.chars}자로 기준 ${limit}자를 넘는다. 이번 수정은 막지 않는다. 나누는 것을 고려할 수 있다.`);
  }
  // 문단 길이: Write는 전부, Edit는 수정 범위에서 새로 생긴 긴 문단만 ERROR
  const oldLong = new Set(prev ? prev.paras.filter((p) => p.chars > LEN.paraMax).map((p) => p.text) : []);
  let adv = 0;
  for (const p of a.paras) {
    if (p.chars <= LEN.paraMax || p.share < LEN.hangulShare) continue;
    const inRange = !ranges || ranges.some(([s, e]) => p.start <= e && p.end >= s);
    const isNew = write || (inRange && prev != null && !oldLong.has(p.text));
    if (isNew) {
      out.errors.push(mk('PARA_LENGTH', p.start, p.end, `${[...p.text].slice(0, 20).join('')}... (${p.chars}자)`));
      out.over += p.chars - LEN.paraMax;
    } else adv++;
  }
  if (adv) out.advisory.push(`기존 문단 ${adv}개가 ${LEN.paraMax}자를 넘는다. 이번 수정은 막지 않는다.`);
  return out;
}
