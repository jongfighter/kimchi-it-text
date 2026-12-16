// 텍스트 디코드와 마크다운 영역 분류
import fs from 'node:fs';

export const DOC_EXT = /\.(?:md|mdx|txt)$/i;

// Buffer 조각을 모아 한 번에 디코드한다. 깨진 디코드(U+FFFD 다수)는 null.
export function decodeBuffer(buf) {
  let s = new TextDecoder('utf-8', { fatal: false }).decode(buf);
  let bad = 0;
  for (const ch of s) if (ch === '�') bad++;
  if (bad > 3 && bad / Math.max(1, s.length) > 0.001) return null;
  return normalize(s);
}

export function normalize(s) {
  if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
  return s.replace(/\r\n?/g, '\n').normalize('NFC');
}

export function readFileText(p) {
  try {
    return decodeBuffer((()=>{const st=fs.statSync(p);if(!st.isFile()||st.size>1048576)throw new Error('skip');return fs.readFileSync(p);})());
  } catch {
    return null;
  }
}

export const hasHangul = (s) => /[가-힣]/.test(s);

// 인라인 마스크. collapse=false: 같은 길이의 공백으로 바꿔 위치를 보존한다.
// collapse=true: 문장 길이 계산용. 코드·URL은 자리표시자 한 글자로 줄인다.
export function maskInline(line, collapse = false) {
  const rep = (m, ph) => (collapse ? ph : ' '.repeat(m.length));
  let s = line;
  s = s.replace(/<!--.*?-->/g, (m) => rep(m, ''));
  s = s.replace(/(`+)[^`\n]*?\1/g, (m) => rep(m, 'C'));
  s = s.replace(/!\[[^\]]*\]\([^)]*\)/g, (m) => rep(m, ''));
  s = s.replace(/\]\(([^)\s]*)(?:\s+"[^"]*")?\)/g, (m) => (collapse ? '' : ' '.repeat(m.length)));
  s = s.replace(/(?:https?|ftp):\/\/[^\s)>\]]+|www\.[^\s)>\]]+/g, (m) => rep(m, 'U'));
  s = s.replace(/<\/?[A-Za-z][^<>\n]*>/g, (m) => rep(m, ''));
  return s;
}

// 줄 종류: code | front | blank | heading | table | list | quote | prose
export function classify(text) {
  const lines = text.split('\n');
  const out = [];
  let i = 0;
  if (lines[0] !== undefined && /^---\s*$/.test(lines[0])) {
    let end = -1;
    for (let j = 1; j < lines.length; j++) {
      if (/^(?:---|\.\.\.)\s*$/.test(lines[j])) { end = j; break; }
    }
    if (end > 0) {
      for (; i <= end; i++) out.push({ kind: 'front', raw: lines[i] });
    }
  }
  let fence = null;
  let inList = false; // 목록 항목 안(들여쓴 줄 포함)이면 울타리를 얼마나 들여써도 열 수 있다
  for (; i < lines.length; i++) {
    const raw = lines[i];
    const t = raw.trim();
    if (fence) {
      const m = /^\s*(`{3,}|~{3,})\s*$/.exec(raw);
      out.push({ kind: 'code', raw, lang: fence.lang });
      if (m && m[1][0] === fence.ch && m[1].length >= fence.len) fence = null;
      continue;
    }
    // 목록 밖에서는 4칸 이상 들여쓴 줄이 코드 블록이라 울타리가 아니다. 백틱 울타리의 안내 문자열에는 백틱이 없다.
    const indent = /^\s*/.exec(raw)[0].replace(/\t/g, '    ').length;
    let f = null;
    if (inList || indent <= 3) f = /^\s*(`{3,})[ \t]*([^\s`]*)[^`]*$/.exec(raw) || /^\s*(~{3,})[ \t]*(\S*).*$/.exec(raw);
    if (f) {
      fence = { ch: f[1][0], len: f[1].length, lang: f[2].toLowerCase() };
      out.push({ kind: 'code', raw, lang: fence.lang, open: true });
      continue;
    }
    const isItem = /^\s*(?:[-*+]|\d+[.)])\s+/.test(raw);
    if (isItem) inList = true;
    else if (t !== '' && indent === 0) inList = false;
    if (t === '') out.push({ kind: 'blank', raw });
    else if (/^\s{0,3}#{1,6}(?:\s|$)/.test(raw)) out.push({ kind: 'heading', raw });
    else if (t.startsWith('|')) out.push({ kind: 'table', raw });
    else if (/^\s*(?:[-*+]|\d+[.)])\s+/.test(raw)) out.push({ kind: 'list', raw });
    else if (/^\s*>/.test(raw)) out.push({ kind: 'quote', raw });
    else if (/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(raw)) out.push({ kind: 'blank', raw });
    else out.push({ kind: 'prose', raw });
  }
  return out;
}

// 줄에서 마크다운 접두(제목 #, 목록 기호, 인용 >)를 같은 길이 공백으로 지운다.
export function stripPrefix(kind, s) {
  const blank = (m) => ' '.repeat(m.length);
  if (kind === 'heading') return s.replace(/^\s{0,3}#{1,6}/, blank);
  if (kind === 'list') return s.replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/, blank);
  if (kind === 'quote') return s.replace(/^(?:\s*>\s?)+/, blank);
  if (kind === 'table') return s.replace(/\|/g, ' ');
  return s;
}
