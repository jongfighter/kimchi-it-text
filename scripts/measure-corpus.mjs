#!/usr/bin/env node
// 사람이 쓴 문서에서 규칙 위반을 측정한다. 참고용이다: 기준이 아니며 항상 종료 코드 0으로 끝난다.
// 사용: node scripts/measure-corpus.mjs <기준 묶음 폴더> [--json]
//   폴더 구조: <폴더>/<분야>/<번호>.md (본문은 저장소 밖에 둔다). 보정용/검증용 구분은 test/human-corpus.urls.json에서 읽는다.
//   출력: 구분(split)·분야·등급·규칙별 1만 자당 건수, ERROR 위치(파일:줄)와 문장, 구분별 ERROR 건수(참고).
//   본문은 표준 출력에만 쓰고 저장소에 복사하지 않는다. 수치만 출력하고 판정하지 않는다.
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkText } from '../lib/check.mjs';
import { decodeBuffer } from '../lib/text.mjs';

const args = process.argv.slice(2);
const asJson = args.includes('--json');
// --split=tune: 검증용(heldout) 문서는 읽지도 않는다. 보정 중에는 이 옵션만 쓴다.
const onlySplit = (args.find((a) => a.startsWith('--split=')) || '').slice(8) || null;
// --write-sha: 목록의 sha256을 현재 파일 내용으로 채운다(수집 직후 한 번만)
const writeSha = args.includes('--write-sha');
const dir = args.find((a) => !a.startsWith('--'));
if (!dir) { console.error('사용: node scripts/measure-corpus.mjs <기준 묶음 폴더> [--json]'); process.exit(0); }
const listPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'test', 'human-corpus.urls.json');
const list = JSON.parse(fs.readFileSync(listPath, 'utf8'));

const SEVS = ['ERROR', 'WARN', 'STYLE'];
const per = (n, chars) => (chars ? +((n * 10000) / chars).toFixed(2) : 0);
const bucket = () => ({ docs: 0, chars: 0, sev: { ERROR: 0, WARN: 0, STYLE: 0 }, rules: {} });
const buckets = {}; // 'all' | 'split:tune' | 'domain:it' | 'split:tune/domain:it'
const at = (k) => (buckets[k] ??= bucket());
const errors = [];
let advDocs = 0, advAll = 0, advLines = 0;
const problems = []; // sha256 불일치
let shaChanged = false;

for (const it of list) {
  if (onlySplit && it.split !== onlySplit) continue;
  const file = path.join(dir, it.domain, `${it.id}.md`);
  let text;
  try { text = decodeBuffer(fs.readFileSync(file)); } catch { problems.push(`${it.domain}/${it.id}.md 파일 없음`); continue; }
  const sha = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  if (writeSha) { it.sha256 = sha; shaChanged = true; }
  else if (it.sha256 && it.sha256 !== sha) problems.push(`${it.domain}/${it.id}.md sha256 불일치`);
  else if (!it.sha256) problems.push(`${it.domain}/${it.id}.md sha256 없음`);
  const chars = [...text].length;
  const found = checkText(text, { file });
  const lines = text.split(/\r?\n/);
  for (const k of ['all', `split:${it.split}`, `domain:${it.domain}`, `split:${it.split}/domain:${it.domain}`]) {
    const b = at(k);
    b.docs++; b.chars += chars;
    for (const v of found) {
      b.sev[v.severity]++;
      const r = (b.rules[v.id] ??= { severity: v.severity, n: 0 });
      r.n++;
    }
  }
  // 안내(WARN·STYLE)가 한 번이라도 나가는 문서 수. 훅은 문서마다 최대 3줄만 보내므로 줄 수도 센다.
  const soft = found.filter((v) => v.severity !== 'ERROR');
  advAll++; if (soft.length) { advDocs++; advLines += Math.min(3, new Set(soft.map((v) => v.id)).size); }
  for (const v of found) {
    if (v.severity !== 'ERROR') continue;
    const sentence = String(v.ctx ?? lines[v.line - 1] ?? '').replace(/\s+/g, ' ').trim();
    errors.push({ split: it.split, file: `${it.domain}/${it.id}.md`, line: v.line, id: v.id, hit: String(v.text).replace(/\s+/g, ' ').slice(0, 40), sentence });
  }
}

const advPct = advAll ? +((advDocs * 100) / advAll).toFixed(1) : 0;
if (writeSha) { fs.writeFileSync(listPath, JSON.stringify(list, null, 1) + '\n'); console.error('sha256 기록'); process.exit(0); }
const out = { buckets: {}, errors, problems, perSplitClean: {}, advisory: { docs: advDocs, of: advAll, pct: advPct, avgLines: advAll ? +(advLines / advAll).toFixed(2) : 0 } };
for (const [k, b] of Object.entries(buckets)) {
  const rules = Object.entries(b.rules).map(([id, r]) => ({ id, severity: r.severity, n: r.n, per10k: per(r.n, b.chars) }));
  rules.sort((a, c) => SEVS.indexOf(a.severity) - SEVS.indexOf(c.severity) || c.n - a.n || a.id.localeCompare(c.id));
  out.buckets[k] = { docs: b.docs, chars: b.chars, count: b.sev, per10k: Object.fromEntries(SEVS.map((s) => [s, per(b.sev[s], b.chars)])), rules };
}
for (const s of ['tune', 'heldout', 'heldout2']) if (!onlySplit || onlySplit === s) out.perSplitClean[s] = errors.filter((e) => e.split === s).length === 0;
// 검증용은 문장·규칙별 내역을 출력하지 않는다(오염 방지). 건수만 남긴다.
// 사전 등록: 검증용(tune이 아닌 모든 split)에서 ERROR가 1건이라도 나오면 그 묶음은 오염된 것으로 본다. 규칙 ID별 건수만 보고한다.
const isTune = (s) => s === 'tune';
out.errors = errors.map((e) => (isTune(e.split) ? e : { split: e.split, id: e.id }));
for (const k of Object.keys(out.buckets)) if (k.includes('heldout')) out.buckets[k].rules = [];

if (asJson) console.log(JSON.stringify(out, null, 1));
else {
  const keys = Object.keys(out.buckets).sort();
  for (const k of keys) {
    const b = out.buckets[k];
    console.log(`\n## ${k}  문서 ${b.docs}, ${b.chars}자  | 1만 자당 ERROR ${b.per10k.ERROR} / WARN ${b.per10k.WARN} / STYLE ${b.per10k.STYLE}  (건수 ${b.count.ERROR}/${b.count.WARN}/${b.count.STYLE})`);
    if (!k.includes('heldout') && (k === 'all' || k.startsWith('split:') && !k.includes('/'))) for (const r of b.rules) console.log(`  ${r.severity.padEnd(5)} ${r.id.padEnd(28)} ${String(r.n).padStart(4)}건  ${r.per10k}/1만자`);
  }
  console.log(`\n## ERROR 목록 (보정용 ${errors.filter((e) => e.split === 'tune').length}건, 검증용 ${errors.filter((e) => e.split !== 'tune').length}건은 규칙 ID별 건수만)`);
  for (const e of errors.filter((e) => e.split === 'tune')) console.log(`[${e.split}] ${e.file}:${e.line} ${e.id} "${e.hit}" :: ${e.sentence}`);
  const hid = {};
  for (const e of errors.filter((e) => e.split !== 'tune')) { const k = `${e.split} ${e.id}`; hid[k] = (hid[k] || 0) + 1; }
  for (const [k, n] of Object.entries(hid)) console.log(`[검증용] ${k} ${n}건`);
  console.log(`\n## 안내 비율: ${advDocs}/${advAll}문서 (${advPct}%), 문서당 평균 ${out.advisory.avgLines}줄`);
  console.log(`\n## 무결성 문제 (${problems.length}건)`);
  for (const p of problems) console.log(p);
  console.log('');
  for (const s of ['tune', 'heldout', 'heldout2'].filter((x) => !onlySplit || onlySplit === x)) console.log(`${s}: ERROR ${errors.filter((e) => e.split === s).length}건 (참고)`);
}
process.exit(0); // 참고용: 항상 0
