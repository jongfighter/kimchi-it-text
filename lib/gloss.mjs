// 영문 괄호 병기 검사: 음역은 통과, 일반 명사 목록은 ERROR, 그 밖은 WARN 후보
import fs from 'node:fs';

const G = JSON.parse(fs.readFileSync(new URL('./gloss.json', import.meta.url), 'utf8'));
const ERR = new Set(G.errorWords);
const UNITS = new Set(G.units);

const INIT = ['K', 'K', 'N', 'D', 'D', 'L', 'M', 'B', 'B', 'S', 'S', '', 'S', 'S', 'S', 'K', 'D', 'B', ''];
const FINAL = ['', 'K', 'K', 'K', 'N', 'N', 'N', 'D', 'L', 'L', 'M', 'L', 'L', 'L', 'L', 'L', 'M', 'B', 'B', 'D', 'D', 'N', 'D', 'D', 'K', 'D', 'B', ''];

// 한글을 자음 부류 뼈대로 바꾼다 (모음 제외)
export function skeletonKo(s) {
  let out = '';
  for (const ch of s) {
    const c = ch.charCodeAt(0) - 0xac00;
    if (c < 0 || c > 11171) continue;
    out += INIT[Math.floor(c / 588)] + FINAL[c % 28];
  }
  return out;
}

const L_MAP = { b: 'B', p: 'B', f: 'B', v: 'B', d: 'D', t: 'D', g: 'K', k: 'K', c: 'K', q: 'K', j: 'S', s: 'S', z: 'S', x: 'KS', l: 'L', r: 'L', m: 'M', n: 'N' };

export function skeletonEn(s) {
  let t = s.toLowerCase().replace(/[^a-z]/g, '');
  t = t.replace(/ph/g, 'p').replace(/ck/g, 'k').replace(/sh|ch/g, 's').replace(/th/g, 't').replace(/c(?=[eiy])/g, 's').replace(/ng(?![aeiouy])/g, 'n');
  let out = '';
  for (const ch of t) out += L_MAP[ch] ?? '';
  return out;
}

function lcs(a, b) {
  const dp = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
  return dp[a.length][b.length];
}

export function isTransliteration(ko, en) {
  const a = skeletonKo(ko);
  const b = skeletonEn(en);
  if (!a || !b) return false;
  if (a.length <= 1 || b.length <= 1) return a === b;
  return lcs(a, b) / Math.max(a.length, b.length) >= G.minRatio;
}

// 줄 하나의 병기 판정: [{start, end, text, kind:'ERROR'|'WARN'}] (start~end는 괄호 포함 위치)
export function glossHits(masked) {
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
    const words = prior.split(/\s+/);
    const n = inner.split(/[\s-]+/).filter(Boolean).length;
    const tries = new Set([words.slice(-n).join(''), words[words.length - 1]]);
    if ([...tries].some((k) => isTransliteration(k, inner))) continue;
    out.push({ ...hit, kind: 'WARN' });
  }
  return out;
}
