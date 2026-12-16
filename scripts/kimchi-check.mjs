#!/usr/bin/env node
// 사용: node scripts/kimchi-check.mjs [--json] <파일...>  (위반이 있으면 종료 코드 1)
//   --prep <파일>            원본 사본 + 기계 교정 + 위반 JSON을 OS 임시 폴더에 만들고 {snap, json, fixed, n} 한 줄만 출력한다.
//   --verify <사본> <파일>   사라진 사실 비교와 재검사를 하고 {lost, n, stop?} 한 줄만 출력한다(위반 JSON도 다시 쓴다).
//   --fix <파일...>          기계 교정을 파일에 적용하고 고친 건수만 출력한다.
//   --snapshot <파일>        파일을 임시 폴더에 복사하고 사본 경로만 출력한다.
//   --links <파일...>        끊어진 상대 링크·이미지·#절 링크를 줄 번호와 함께 stderr에 쓴다(GitHub 절 주소 규칙). 문서를 나눈 뒤 실행한다. 끊긴 것이 있으면 종료 코드 1.
//   --facts <전> <후>        사라진 사실을 JSON {n, lost:[...]}로 출력한다(있으면 종료 코드 1).
//   --cv                     문장 길이 변동계수(STYLE_CV)도 본다. 기본에서는 뺀다(따르다 문장이 나빠진 사례).
// 기본은 stderr에 "[줄] [등급] [규칙ID] 문맥 -> 대체어 / 가이드"와 요약(등급별 건수, 문단 점수 상위 3, 재작성 권고)을 쓴다.
// --json은 stdout에 같은 내용을 {n, c:{ERROR,WARN,STYLE}, v:[{id,s,l,m}], r:{규칙ID: "이유. 대체: ..."}, top:[{l,e,p}], rw:[{l,e,p}]}로 쓴다(경로 없음).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { checkText } from '../lib/check.mjs';
import { decodeBuffer } from '../lib/text.mjs';
import { formatCli, formatSummary, noteViolation, noteClean, STOP_AT, TAG } from '../lib/feedback.mjs';
import { counts, topParagraphs, rewriteParas } from '../lib/score.mjs';
import { fixFile } from '../lib/fixes.mjs';
import { lostFacts } from '../lib/facts.mjs';
import { lengthCheck } from '../lib/length.mjs';
import { checkLinks } from '../lib/links.mjs';

const args = process.argv.slice(2);
const has = (f) => args.includes(f);
const pos = () => args.filter((a) => !a.startsWith('--'));
const sha = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 8);
const snapDir = () => {
  const dir = path.join(os.tmpdir(), 'kimchi-it-text-snap');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
};
const snapshot = (f) => {
  const dest = path.join(snapDir(), `${sha(`${path.resolve(f)}\0${process.hrtime.bigint()}`)}-${path.basename(f)}`);
  fs.copyFileSync(f, dest);
  return dest;
};
const readText = (f) => (f === '-' ? decodeBuffer(fs.readFileSync(0)) : decodeBuffer(fs.readFileSync(f)));
const jsonPathOf = (f) => path.join(snapDir(), `${sha(path.resolve(f))}-${path.basename(f)}.json`);
const stateKey = (f) => `verify:${path.resolve(f)}`;

// 한 파일의 검사 결과: --json 출력과 같은 모양
function report(text, extra = {}, file = '') {
  const found = text == null ? [] : [...checkText(text, { file }), ...(file ? lengthCheck(text, { file }).errors : [])];
  const v = [];
  const r = {};
  for (const x of found) {
    v.push({ id: x.id, s: x.severity, l: x.line, m: [...String(x.text).replace(/\s+/g, ' ')].slice(0, 20).join('') });
    r[x.id] ??= `${x.reason}. 대체: ${x.alt}${x.guide ? ` / ${x.guide}` : ''}`;
  }
  const top = text == null ? [] : topParagraphs(text, found).map((t) => ({ l: t.start, e: t.end, p: t.score }));
  const rw = text == null ? [] : rewriteParas(text, found).map((t) => ({ l: t.start, e: t.end, p: t.score }));
  return { found, rep: { n: v.length, c: counts(found), v, r, top, rw, ...extra } };
}

if (has('--prep')) {
  const f = pos()[0];
  try {
    const snap = snapshot(f);
    const fixed = fixFile(f);
    noteClean('cli', stateKey(f));
    const { rep } = report(readText(f), {}, f);
    const json = jsonPathOf(f);
    fs.writeFileSync(json, JSON.stringify(rep), { mode: 0o600 });
    console.log(JSON.stringify({ snap, json, fixed, n: rep.n }));
  } catch { console.error('처리할 수 없음'); process.exit(2); }
  process.exit(0);
}
if (has('--verify')) {
  const [snap, f] = pos();
  let ta, tb;
  try { ta = readText(snap); tb = readText(f); } catch { ta = null; }
  if (ta == null || tb == null) { console.error('읽을 수 없음'); process.exit(2); }
  const lost = lostFacts(ta, tb);
  const { found, rep } = report(tb, { lost }, f);
  fs.writeFileSync(jsonPathOf(f), JSON.stringify(rep), { mode: 0o600 });
  const out = { lost, n: found.filter((x) => x.severity === 'ERROR').length };
  if (rep.c.ERROR || lost.length) {
    if (noteViolation('cli', stateKey(f), found.some((x) => x.severity === 'ERROR') ? found : [{ id: 'LOST', text: lost.join('|'), severity: 'ERROR' }], true, lengthCheck(tb, { file: f }).over) >= STOP_AT) out.stop = true;
  } else noteClean('cli', stateKey(f));
  console.log(JSON.stringify(out));
  process.exit(0);
}
if (has('--fix')) {
  let n = 0;
  for (const f of pos()) {
    try { n += fixFile(f); } catch { console.error(`${f}: 읽을 수 없음`); }
  }
  console.log(n);
  process.exit(0);
}
if (has('--snapshot')) {
  try { console.log(snapshot(pos()[0])); } catch { console.error('복사할 수 없음'); process.exit(2); }
  process.exit(0);
}
if (has('--links')) {
  const files = pos();
  if (!files.length) { console.error('파일을 지정하라'); process.exit(2); }
  const { root, problems } = checkLinks(files);
  for (const p of problems) console.error(`${path.relative(root, p.file) || p.file}:${p.line} [${p.kind}]${p.inbound ? ' (다른 문서에서 들어오는 링크)' : ''} ${p.detail}`);
  console.log(JSON.stringify({ n: problems.length }));
  process.exit(problems.length ? 1 : 0);
}
if (has('--facts')) {
  const [a, b] = pos();
  const [ta, tb] = [a, b].map((f) => { try { return decodeBuffer(fs.readFileSync(f)); } catch { return null; } });
  if (ta == null || tb == null) { console.error('읽을 수 없음'); process.exit(2); }
  const lost = lostFacts(ta, tb);
  console.log(JSON.stringify({ n: lost.length, lost }));
  process.exit(lost.length ? 1 : 0);
}

const json = has('--json');
const files = pos();
let bad = 0;
const v = [];
const r = {};
const top = [];
const rw = [];
const all = [];
for (const f of files) {
  let text;
  try { text = readText(f); } catch { console.error(`${f}: 읽을 수 없음`); bad++; continue; }
  if (text == null) continue;
  const found = [...checkText(text, { file: f === '-' ? '' : f, cv: has('--cv') }), ...(f === '-' ? [] : lengthCheck(text, { file: f }).errors)];
  if (!json && found.length) console.error(`== ${f}`);
  for (const x of found) {
    if (json) {
      v.push({ id: x.id, s: x.severity, l: x.line, m: [...String(x.text).replace(/\s+/g, ' ')].slice(0, 20).join('') });
      r[x.id] ??= `${x.reason}. 대체: ${x.alt}${x.guide ? ` / ${x.guide}` : ''}`;
    } else { console.error(formatCli(x)); if (x.split) console.error(x.split); }
    if ((x.severity || 'ERROR') === 'ERROR') bad++;
  }
  all.push(...found);
  for (const t of topParagraphs(text, found)) top.push({ l: t.start, e: t.end, p: t.score });
  for (const t of rewriteParas(text, found)) rw.push({ l: t.start, e: t.end, p: t.score });
}
const c = counts(all);
top.sort((a, b) => b.p - a.p).splice(3);
if (json) console.log(JSON.stringify({ n: v.length, c, v, r, top, rw }));
else if (all.length) console.error(formatSummary(c, top.map((t) => ({ start: t.l, end: t.e, score: t.p })), rw.map((t) => ({ start: t.l, end: t.e, score: t.p }))));
process.exit(bad ? 1 : 0);
