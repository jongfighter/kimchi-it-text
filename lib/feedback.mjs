// 위반 -> 수정 요구 메시지, 반복 지문 상태
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fingerprintOf } from './check.mjs';

const MAX_LOC = 3; // 규칙 하나에 보여 줄 위치 수
const MAX_CHARS = 1500;
export const STOP_AT = 2; // 같은 지문이 연속 2번째로 나오면 안내를 바꾼다
export const TAG = '[kimchi-text]';

const clip = (s, n) => { const a = [...String(s).replace(/\s+/g, ' ')]; return a.length > n ? a.slice(0, n).join('') + '…' : a.join(''); };

export function formatLine(v, where) {
  return `${where}:${v.line} [${v.id}] "${clip(v.text, 40)}" — ${v.reason}. 대체: ${v.alt}`;
}

// 규칙 ID별로 묶어 지침과 대체어를 한 번만 적는다
function groupLines(violations, maxLoc) {
  const g = new Map();
  for (const v of violations) { if (!g.has(v.id)) g.set(v.id, []); g.get(v.id).push(v); }
  return [...g].map(([id, vs]) => {
    const locs = vs.slice(0, maxLoc).map((v) => `${v.line} "${clip(v.text, 20)}"`).join(', ');
    const more = vs.length > maxLoc ? ` 외 ${vs.length - maxLoc}곳` : '';
    return `[${id}] ${locs}${more} — ${vs[0].reason}. 대체: ${vs[0].alt}`;
  });
}

export function buildMessage(violations, { where, kind = 'doc', repeat = 1, lead = '' }) {
  const max = MAX_CHARS - (lead && repeat < STOP_AT ? lead.length + 1 : 0);
  const msg = buildBody(violations, { where, kind, repeat, max });
  return lead && repeat < STOP_AT ? `${TAG} ${lead}\n${msg.slice(TAG.length + 1)}` : msg;
}

function buildBody(violations, { where, kind, repeat, max }) {
  const total = violations.length;
  if (repeat >= STOP_AT) {
    const tail = kind === 'doc' ? '' : ' 이 명령은 위반이 남아 있는 동안 계속 차단된다.';
    const list = groupLines(violations, 2).slice(0, 5).join('\n');
    return `${TAG} 같은 위반이 ${repeat}번 연속 남았다. 더 고치지 말고 사용자에게 아래 위반 목록을 보고하고 멈춰라.${tail}\n${where}\n${list}`.slice(0, max);
  }
  const head = `${TAG} 한국어 문서 지침 위반 ${total}건 (${where}).`;
  const tail = kind === 'doc'
    ? '위 문장을 지침대로 다시 써서 같은 위치에 저장하라. 금지어를 백틱으로 감싸 회피하지 마라.'
    : '위 문장을 지침대로 다시 써서 같은 명령을 다시 실행하라. 금지어를 백틱으로 감싸 회피하지 마라.';
  const lines = groupLines(violations, MAX_LOC);
  const build = (n) => {
    const shown = lines.slice(0, n);
    const shownIds = new Set(shown.map((l) => l.slice(1, l.indexOf(']'))));
    const hidden = violations.filter((v) => !shownIds.has(v.id)).length;
    return [head, ...shown, ...(n < lines.length ? [`…${hidden}건 더`] : []), tail].join('\n');
  };
  let n = lines.length;
  while (build(n).length > max && n > 1) n--;
  let msg = build(n);
  if (msg.length > max) msg = msg.slice(0, max - tail.length - 1) + '\n' + tail;
  return msg;
}

function stateDir() {
  const base = process.env.CLAUDE_PLUGIN_DATA || process.env.PLUGIN_DATA;
  if (base) return path.join(base, 'state');
  let who;
  try { who = typeof process.getuid === 'function' ? String(process.getuid()) : ''; } catch {}
  if (!who) who = crypto.createHash('sha1').update(os.userInfo().username).digest('hex').slice(0, 12);
  return path.join(os.tmpdir(), `kimchi-text-${who}`);
}

function stateFile(session, key) {
  const h = crypto.createHash('sha1').update(`${session}\0${key}`).digest('hex').slice(0, 24);
  return path.join(stateDir(), `${h}.json`);
}

// 심볼릭 링크나 일반 파일이 아닌 경로는 상태를 쓰지 않는다 (실패해도 통과)
function safeState(f) {
  try {
    const dir = path.dirname(f);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    if (!fs.lstatSync(dir).isDirectory()) return false;
    try { if (!fs.lstatSync(f).isFile()) return false; } catch (e) { if (e.code !== 'ENOENT') return false; }
    return true;
  } catch { return false; }
}

// 위반이 있을 때 호출: 연속 횟수를 돌려준다.
export function noteViolation(session, key, violations) {
  const fp = crypto.createHash('sha1').update(fingerprintOf(violations)).digest('hex');
  let st = { fp: '', n: 0 };
  let f;
  try { f = stateFile(session, key); } catch { return 1; }
  if (!safeState(f)) return 1;
  try { st = JSON.parse(fs.readFileSync(f, 'utf8')); } catch {}
  const n = st.fp === fp ? st.n + 1 : 1;
  try { fs.writeFileSync(f, JSON.stringify({ fp, n }), { mode: 0o600 }); } catch {}
  return n;
}

export function noteClean(session, key) {
  try {
    const f = stateFile(session, key);
    if (safeState(f)) fs.rmSync(f, { force: true });
  } catch {}
}
