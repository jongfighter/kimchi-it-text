// 상대 링크·이미지·#절 링크 점검. 절 주소는 GitHub 규칙(소문자, 구두점 제거, 공백은 -, 중복은 -1, -2)을 따른다.
import fs from 'node:fs';
import path from 'node:path';
import { classify, normalize, maskInline } from './text.mjs';

const dec = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
const nfc = (s) => s.normalize('NFC');

export function slugOf(title) {
  return nfc(title)
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]*>/g, '')
    .replace(/[`*~]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}_\- ]/gu, '')
    .replace(/ /g, '-');
}

export function anchorsOf(text) {
  const seen = new Map();
  const out = new Set();
  for (const c of classify(normalize(text))) {
    if (c.kind !== 'heading') continue;
    const t = c.raw.replace(/^\s{0,3}#{1,6}\s*/, '').replace(/\s+#+\s*$/, '');
    const base = slugOf(t);
    const n = seen.get(base) || 0;
    seen.set(base, n + 1);
    out.add(n ? `${base}-${n}` : base);
  }
  return out;
}

function read(p) { try { return normalize(fs.readFileSync(p, 'utf8')); } catch { return null; } }
function rootOf(start) {
  let d = path.resolve(start);
  for (;;) {
    if (fs.existsSync(path.join(d, '.git'))) return d;
    const up = path.dirname(d);
    if (up === d) return path.resolve(start);
    d = up;
  }
}

// 본문의 [글](대상), ![alt](대상)을 (줄, 대상)으로 뽑는다. 코드 블록·인라인 코드는 건너뛴다.
export function linksIn(text) {
  const out = [];
  classify(normalize(text)).forEach((c, i) => {
    if (c.kind === 'code' || c.kind === 'front') return;
    const line = c.raw.replace(/(`+)[^`\n]*?\1/g, (m) => ' '.repeat(m.length));
    for (const m of line.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) out.push({ line: i + 1, target: m[1] });
  });
  return out;
}

const EXTERNAL = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;
const anchorCache = new Map();
const anchorsFor = (p) => {
  if (!anchorCache.has(p)) { const t = read(p); anchorCache.set(p, t == null ? null : anchorsOf(t)); }
  return anchorCache.get(p);
};

function checkLink(from, link, root) {
  const t = link.target;
  if (EXTERNAL.test(t)) return null;
  const hash = t.indexOf('#');
  const rawPath = hash < 0 ? t : t.slice(0, hash);
  const frag = hash < 0 ? '' : nfc(dec(t.slice(hash + 1))).toLowerCase();
  const pathPart = nfc(dec(rawPath.split('?')[0]));
  const target = pathPart === '' ? from : pathPart.startsWith('/') ? path.join(root, pathPart) : path.resolve(path.dirname(from), pathPart);
  let st;
  try { st = fs.statSync(target); } catch { return { kind: 'MISSING', detail: pathPart }; }
  if (st.isDirectory()) {
    const hasReadme = fs.readdirSync(target).some((n) => /^readme(\.[a-z-]+)?\.(md|mdx|txt)$/i.test(n));
    return hasReadme ? null : { kind: 'DIR_NO_README', detail: `${pathPart} (GitHub 폴더 화면은 README.md만 보여 준다. index.md는 아니다)` };
  }
  if (frag && /\.(md|mdx)$/i.test(target) && !/^l\d+(-l\d+)?$/.test(frag)) {
    const a = anchorsFor(target);
    if (a && !a.has(frag)) return { kind: 'ANCHOR', detail: `${pathPart}#${frag}` };
  }
  return null;
}

// files의 바깥 링크를 모두 점검하고, 저장소의 다른 md가 files(또는 같은 폴더의 사라진 파일)를 가리키다 끊긴 링크도 함께 낸다.
export function checkLinks(files) {
  anchorCache.clear();
  const abs = files.map((f) => path.resolve(f));
  const root = rootOf(path.dirname(abs[0] || '.'));
  const problems = [];
  const scan = (f, inbound) => {
    const text = read(f);
    if (text == null) return;
    for (const l of linksIn(text)) {
      const r = checkLink(f, l, root);
      if (!r) continue;
      if (inbound) {
        const hash = l.target.indexOf('#');
        const p = nfc(dec((hash < 0 ? l.target : l.target.slice(0, hash)).split('?')[0]));
        if (!p || EXTERNAL.test(l.target)) continue;
        const tgt = p.startsWith('/') ? path.join(root, p) : path.resolve(path.dirname(f), p);
        const hits = abs.includes(tgt) || abs.some((a) => path.dirname(a) === path.dirname(tgt));
        if (!hits) continue;
      }
      problems.push({ file: f, line: l.line, kind: r.kind, detail: r.detail, inbound });
    }
  };
  for (const f of abs) scan(f, false);
  const walk = (d, depth) => {
    if (depth > 8) return;
    let ents;
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (e.name === 'node_modules' || e.name === '.git') continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p, depth + 1);
      else if (/\.(md|mdx)$/i.test(e.name) && !abs.includes(p)) scan(p, true);
    }
  };
  walk(root, 0);
  return { root, problems };
}
