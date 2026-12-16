// 서식 검사: 로컬 문서(.md/.mdx/.txt)의 FMT_* (WARN), 이모지·굵은 글씨 밀도(ERROR). 기준값과 메시지는 format.json에 있다.
import fs from 'node:fs';
import path from 'node:path';

export const FORMAT = JSON.parse(fs.readFileSync(new URL('./format.json', import.meta.url), 'utf8'));
const R = FORMAT.rules;
const MERMAID_TYPE = new RegExp(`^(?:${FORMAT.mermaidTypes.join('|')})(?:-[A-Za-z0-9]+)*(?=[\\s;]|$)`);
const TXT_SKIP = new RegExp(FORMAT.txtSkipName, 'i');
// 닫힌 박스 테두리(┌──┐, └──┘, +---+)
const BOX_BORDER = /[┌└╭╰╔╚├╠][─━═]+[─━═┬┴┼╦╩╬ \w가-힣]*[┐┘╮╯╗╝┤╣]|\+[-=]{3,}(?:\+[-=]{2,})*\+/;
const BOX_CHARS = /[│┌┐└┘├┤┬┴┼─━═║╔╗╚╝╭╮╯╰]/;
const UNFENCED_MERMAID = /^\s*(?:(?:graph|flowchart(?:-elk)?)\s+(?:TD|TB|BT|RL|LR)\b.*|sequenceDiagram|classDiagram(?:-v2)?|stateDiagram(?:-v2)?|erDiagram|gantt|gitGraph|quadrantChart|requirementDiagram|pie\s+(?:showData|title\b).*)\s*$/;
const EMOJI_RE = /\p{Emoji_Presentation}|️|⃣/u;
const BOLD_RE = /(\*\*|__)(?=\S)(.+?)(?<=\S)\1/g;
const BOLD_LABEL = /^\s*(?:[-*+]\s+|\d+[.)]\s+)?(?:\*\*|__)[^*_\n]{1,30}?(?:[:：](?:\*\*|__)|(?:\*\*|__)\s*[:：])/;

export function fv(id, line, text, ctx = text, extra = {}) {
  const r = R[id];
  return { id, category: r.category, severity: r.severity, line, lineEnd: extra.lineEnd ?? line, text, ctx, reason: r.reason, alt: r.alt, short: r.short, guide: r.guide, ...extra };
}

export function emojiMatch(s) {
  const m = EMOJI_RE.exec(s);
  return m ? m[0] : null;
}

// 굵은 글씨 위치. 코드 스팬을 지운 줄에서 센다. 라벨(`**상태:** 완료`)은 세지 않는다.
export function boldHits(cls) {
  const hits = [];
  cls.forEach((c, i) => {
    if (!['heading', 'table', 'list', 'prose', 'quote'].includes(c.kind)) return;
    const line = c.raw.replace(/(`+)[^`\n]*?\1/g, '');
    const labelAt = BOLD_LABEL.test(line) ? line.search(/\*\*|__/) : -1;
    for (const m of line.matchAll(BOLD_RE)) {
      if (m.index === labelAt) continue;
      hits.push({ line: i + 1, text: m[2] });
    }
    for (const m of line.matchAll(/<(strong|b)>(.+?)<\/\1>/gi)) hits.push({ line: i + 1, text: m[2] });
  });
  return hits;
}

export function boldDense(cls, chars) {
  const hits = boldHits(cls);
  const base = Math.max(chars, FORMAT.boldMinChars);
  if (hits.length < FORMAT.boldMinCount || (hits.length * 1000) / base <= FORMAT.boldPerThousand) return [];
  const label = `굵은 글씨 ${hits.length}개 / ${chars}자`;
  const lines = [...new Set(hits.map((h) => h.line))];
  return lines.map((l) => fv('BOLD_DENSE', l, label));
}

// 표시 폭: 한글·한자·전각은 2칸, 결합 문자는 0칸, 나머지(박스 문자 포함, 모호 폭은 1칸으로 본다)는 1칸이다.
export function displayWidth(s) {
  let w = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (/\p{Mn}|\p{Me}|\p{Cf}/u.test(ch)) continue;
    w += (c >= 0x1100 && c <= 0x115f) || (c >= 0x2e80 && c <= 0xa4cf) || (c >= 0xac00 && c <= 0xd7a3) || (c >= 0xf900 && c <= 0xfaff) || (c >= 0xfe30 && c <= 0xfe6f) || (c >= 0xff00 && c <= 0xff60) || (c >= 0xffe0 && c <= 0xffe6) || (c >= 0x1f300 && c <= 0x1f64f) || (c >= 0x1f900 && c <= 0x1f9ff) || (c >= 0x20000 && c <= 0x3fffd) ? 2 : 1;
  }
  return w;
}

const cells = (raw) => {
  let t = raw.trim();
  if (t.startsWith('|')) t = t.slice(1);
  if (/(?<!\\)\|$/.test(t)) t = t.slice(0, -1);
  return t.split(/(?<!\\)\|/);
};
const DELIM = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;

function tableCols(cls, out) {
  for (let i = 0; i < cls.length; i++) {
    if (cls[i].kind !== 'table') continue;
    let j = i;
    while (j + 1 < cls.length && cls[j + 1].kind === 'table') j++;
    const run = cls.slice(i, j + 1);
    if (run.length >= 2 && DELIM.test(run[1].raw) && /-/.test(run[1].raw)) {
      const h = cells(run[0].raw).length;
      const d = cells(run[1].raw).length;
      if (h !== d) out.push(fv('FMT_TABLE_COLS', i + 1, `머리 ${h}칸, 구분 행 ${d}칸`, run[0].raw.trim()));
      for (let k = 2; k < run.length; k++) {
        const n = cells(run[k].raw).length;
        if (n > h) out.push(fv('FMT_TABLE_COLS', i + k + 1, `본문 ${n}칸, 머리 ${h}칸`, run[k].raw.trim()));
      }
    }
    i = j;
  }
}

// mermaid 블록 첫 줄: 머리말(---), %% 줄, 빈 줄을 건너뛰고 종류 키워드(-beta·-v2 접미 허용)인지 본다.
function mermaidType(cls, out) {
  for (let i = 0; i < cls.length; i++) {
    const c = cls[i];
    if (c.kind !== 'code' || !c.open || c.lang !== 'mermaid') continue;
    const body = [];
    let j = i + 1;
    for (; j < cls.length && cls[j].kind === 'code' && !cls[j].open && !/^\s*(?:`{3,}|~{3,})\s*$/.test(cls[j].raw); j++) body.push(cls[j].raw.trim());
    let first = null;
    let at = i;
    for (let k = 0; k < body.length; k++) {
      const t = body[k];
      if (!t || t.startsWith('%%')) continue;
      if (t === '---') { // 머리말 건너뛰기
        const end = body.indexOf('---', k + 1);
        if (end > k) { k = end; continue; }
      }
      first = t;
      at = i + 1 + k;
      break;
    }
    if (first === null) out.push(fv('FMT_MERMAID_TYPE', i + 1, '(빈 블록)', c.raw.trim()));
    else if (!MERMAID_TYPE.test(first)) out.push(fv('FMT_MERMAID_TYPE', at + 1, first.slice(0, 30), first));
  }
}

function asciiRules(cls, isTxt, out) {
  let runStart = -1;
  let hangulRun = false;
  let unfencedRun = false;
  const endRun = () => { runStart = -1; hangulRun = false; };
  cls.forEach((c, i) => {
    const code = isTxt || c.kind === 'code';
    const raw = c.raw;
    if (c.kind === 'code' && (c.open || /^\s*(?:`{3,}|~{3,})\s*$/.test(raw))) { endRun(); unfencedRun = false; return; }
    if (c.kind === 'code' && c.lang === 'mermaid') { endRun(); return; }
    const box = BOX_CHARS.test(raw) || /^\s*\+[-=+]{3,}\+?\s*$/.test(raw) || /^\s*\|.*\|\s*$/.test(raw) && runStart >= 0;
    if (code) {
      if (BOX_BORDER.test(raw) && runStart < 0) runStart = i;
      if (runStart >= 0 && box) {
        if (/[가-힣]/.test(raw) && !hangulRun) { hangulRun = true; out.push(fv('FMT_ASCII_HANGUL', i + 1, raw.trim().slice(0, 30), raw.trim())); }
      } else if (!box) endRun();
      return;
    }
    // 코드 밖: 닫힌 박스 테두리만 건다. 표 줄, .txt, 4칸 이상 들여쓴 줄(코드 블록), 한 줄짜리 하위 항목 기호는 제외한다.
    if (c.kind === 'table' || /^(?: {4}|\t)/.test(raw)) { unfencedRun = false; return; }
    if (BOX_CHARS.test(raw)) {
      if (!unfencedRun && /^\s*(?:[-*+]\s+)?[┌└╭╰╔╚├╠+]/.test(raw) && BOX_BORDER.test(raw) && !/^\s*\+[-=]{3,}(?:\+[-=]{3,})*\+\s*$/.test(raw)) { unfencedRun = true; out.push(fv('FMT_ASCII_UNFENCED', i + 1, raw.trim().slice(0, 30), raw.trim())); }
    } else unfencedRun = false;
  });
}

function txtRules(cls, out) {
  cls.forEach((c, i) => {
    const raw = c.raw;
    if (/^#{1,6}[ \t]+\S/.test(raw)) out.push(fv('FMT_TXT_MARKUP', i + 1, raw.trim().slice(0, 20), raw.trim()));
    else if (/\*\*[^*\n]+\*\*/.test(raw)) out.push(fv('FMT_TXT_MARKUP', i + 1, raw.match(/\*\*[^*\n]+\*\*/)[0].slice(0, 20), raw.trim()));
    else if (/^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(raw)) out.push(fv('FMT_TXT_MARKUP', i + 1, '표 구분 행', raw.trim()));
    const fig = BOX_CHARS.test(raw) || /^\s*[|+].*[|+]\s*$/.test(raw);
    if (fig && displayWidth(raw.replace(/\s+$/, '')) > FORMAT.txtWidth) out.push(fv('FMT_TXT_WIDTH', i + 1, `${displayWidth(raw.replace(/\s+$/, ''))}칸`, raw.trim().slice(0, 30)));
  });
}

// cls: classify() 결과. file: 경로(.md/.mdx/.txt만 검사). WARN만 돌려준다.
export function formatViolations(cls, file) {
  const ext = path.extname(String(file || '')).toLowerCase();
  if (!['.md', '.mdx', '.txt'].includes(ext)) return [];
  const out = [];
  if (ext === '.txt') {
    if (TXT_SKIP.test(path.basename(file))) return [];
    txtRules(cls, out);
    asciiRules(cls, true, out);
    return out;
  }
  tableCols(cls, out);
  mermaidType(cls, out);
  cls.forEach((c, i) => {
    if (c.kind !== 'prose' && c.kind !== 'list') return;
    if (/^(?: {4}|\t)/.test(c.raw) && c.kind === 'prose') return;
    if (UNFENCED_MERMAID.test(c.raw) && !(i > 0 && UNFENCED_MERMAID.test(cls[i - 1].raw))) out.push(fv('FMT_MERMAID_UNFENCED', i + 1, c.raw.trim().slice(0, 30), c.raw.trim()));
  });
  asciiRules(cls, false, out);
  return out;
}
