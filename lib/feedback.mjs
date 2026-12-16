// 위반 -> 수정 요구 메시지, 반복 지문 상태
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const MAX_LOC = 3; // 규칙 하나에 보여 줄 위치 수
const MAX_CHARS = 1500;
export const CAP = 6; // 같은 대상을 이만큼 막으면 위반이 번갈아 나와도 멈춘다
export const STOP_AT = 2; // ERROR 건수가 줄지 않은 채 다시 막으면 안내를 바꾼다(건수가 줄어드는 동안은 계속 고치게 한다)
const RANKDATA = JSON.parse(fs.readFileSync(new URL('./advisory-rank.json', import.meta.url), 'utf8'));
const TAGS = { ERROR: '[E]', WARN: '[W]', STYLE: '[S]' };
const RANK = { ERROR: 0, WARN: 1, STYLE: 2 };
const sevOf = (v) => v.severity || 'ERROR';
export const TAG = '[kimchi-it-text]';

const clip = (s, n) => { const a = [...String(s).replace(/\s+/g, ' ')]; return a.length > n ? a.slice(0, n).join('') + '…' : a.join(''); };

// CLI 한 줄: [줄] [등급] [규칙ID] …앞 문맥 «매칭» 뒤 문맥… -> 대체어 / 가이드
export function formatCli(v) {
  const ctx = String(v.ctx ?? '').replace(/\s+/g, ' ');
  const text = String(v.text).replace(/\s+/g, ' ');
  const at = ctx.indexOf(text);
  const snippet = at >= 0 ? `…${[...ctx.slice(0, at)].slice(-15).join('')}«${text}»${[...ctx.slice(at + text.length)].slice(0, 15).join('')}…` : `«${clip(text, 40)}»`;
  const guide = v.guide ? ` / ${v.guide}` : '';
  return `[${v.line}] [${sevOf(v)}] [${v.id}] ${snippet} -> ${v.alt}${guide}`;
}

// 요약: 등급별 건수와 문단 점수 상위
export function formatSummary(c, top, rewrite = []) {
  const head = `요약: ERROR ${c.ERROR}, WARN ${c.WARN}, STYLE ${c.STYLE}`;
  const span = (t) => `${t.start}${t.end > t.start ? '-' + t.end : ''}줄`;
  const rw = rewrite.length ? `\n${rewriteLine(rewrite)}` : '';
  if (!top.length) return head + rw;
  return `${head}\n문단 점수 상위: ${top.map((t) => `${span(t)} ${t.score}점`).join(', ')}${rw}`;
}

// 문단 점수 8점 이상: 재작성 권고 한 줄
export function rewriteLine(rewrite) {
  const a = rewrite.slice(0, 3).map((t) => `${t.start}${t.end > t.start ? '-' + t.end : ''}줄(${t.score}점)`).join(', ');
  return `재작성 권고: ${a}${rewrite.length > 3 ? ` 외 ${rewrite.length - 3}곳` : ''}`;
}

// 규칙 ID별로 묶어 지침과 대체어를 한 번만 적는다.
// full=true(차단 메시지): 건수 많은 규칙부터, 남은 위반 줄 번호를 모두 적는다. 아니면 위치 maxLoc개만 적는다.
const MAX_WORDS = 10; // 규칙 하나에 보여 줄 서로 다른 낱말 수
function groupLines(violations, maxLoc, full = false) {
  const g = new Map();
  for (const v of violations) { if (!g.has(v.id)) g.set(v.id, []); g.get(v.id).push(v); }
  const lineList = (vs) => [...new Set(vs.flatMap((v) => v.lines ?? [v.line]))].sort((a, b) => a - b);
  return [...g]
    .sort((a, b) => RANK[sevOf(a[1][0])] - RANK[sevOf(b[1][0])] || (full ? b[1].length - a[1].length : 0) || a[1][0].line - b[1][0].line)
    .map(([id, vs]) => {
      const tag = `${TAGS[sevOf(vs[0])]} [${id}]`;
      if (full) {
        const ls = lineList(vs);
        let shown = '';
        let k = 0;
        for (const l of ls) { const nx = shown ? `${shown},${l}` : String(l); if (nx.length > 100) break; shown = nx; k++; }
        if (k < ls.length) shown += ` 외 ${ls.length - k}줄`;
        const texts = [...new Set(vs.map((v) => clip(v.text, 20)))].slice(0, MAX_WORDS).map((t) => `"${t}"`).join(', ');
        return `${tag} ${vs.length}건 줄 ${shown} ${texts}: ${vs[0].reason}. 대체: ${vs[0].alt}`;
      }
      if (sevOf(vs[0]) === 'STYLE') {
        const lines = [...new Set(vs.slice(0, maxLoc).map((v) => v.line))].join(', ');
        return `${tag} ${lines}${vs.length > maxLoc ? ` 외 ${vs.length - maxLoc}곳` : ''}: ${clip(vs[0].short || vs[0].reason, 20)}`;
      }
      const locs = vs.slice(0, maxLoc).map((v) => `${v.line} "${clip(v.text, 20)}"`).join(', ');
      const more = vs.length > maxLoc ? ` 외 ${vs.length - maxLoc}곳` : '';
      return `${tag} ${locs}${more}: ${vs[0].reason}. 대체: ${vs[0].alt}`;
    });
}
const idOf = (l) => /\[([A-Z0-9_]+)\]/.exec(l.slice(4))[1];

export function buildMessage(violations, { where, kind = 'doc', repeat = 1, lead = '', rewrite = [], soft = [] }) {
  // 분할 안내(DOC_LENGTH)는 맨 앞에 두고 자리를 먼저 떼어 둔다(나머지 줄이 길어도 잘리지 않게)
  const dl = violations.find((v) => v.id === 'DOC_LENGTH' && v.split);
  const split = dl && repeat < STOP_AT ? dl.split : '';
  const max = MAX_CHARS - (lead && repeat < STOP_AT ? lead.length + 1 : 0) - (split ? split.length + 1 : 0);
  let msg = buildBody(violations, { where, kind, repeat, max, rewrite, hideDoc: !!split });
  if (split) msg = msg.replace(/^(\[kimchi-it-text\] [^\n]*)/, (h) => `${h}\n${split}`);
  // 차단 메시지에 WARN·STYLE은 짧은 '참고' 절로만 붙인다(반복 차단 안내에는 붙이지 않는다)
  if (soft.length && repeat < STOP_AT) {
    const ref = `\n참고(차단 아님): ${groupLines(soft, 1).slice(0, 2).join(' / ')}`;
    if (msg.length + ref.length <= max) msg += ref;
  }
  return lead && repeat < STOP_AT ? `${TAG} ${lead}\n${msg.slice(TAG.length + 1)}` : msg;
}

// WARN·STYLE 안내: 차단하지 않는 참고 글. 최대 5줄·약 500자, 명령형을 쓰지 않는다.
export const ADVISORY_LINES = 3;
export const ADVISORY_CHARS = 500;
export function buildAdvisory(soft, where) {
  const lines = groupLines(soft, 2).slice(0, ADVISORY_LINES);
  const h = soft.hidden;
  const more = h && h.items ? [`…그 밖에 규칙 ${h.ids}개 ${h.items}건`] : [];
  return `${TAG} 참고(수정 요구 아님) ${where}: 지침과 다를 수 있는 표현 ${soft.length + (h ? h.items : 0)}건\n${[...lines, ...more].join('\n')}`.slice(0, ADVISORY_CHARS);
}

function buildBody(violations, { where, kind, repeat, max, rewrite = [], hideDoc = false }) {
  const total = violations.length;
  if (repeat >= STOP_AT) {
    const tail = kind === 'doc' ? '' : ' 이 명령은 위반이 남아 있는 동안 계속 차단된다.';
    const list = groupLines(violations, 2, true).slice(0, 5).join('\n');
    return `${TAG} 같은 위반이 반복해서 남았다. 더 고치지 말고 사용자에게 아래 위반 목록을 보고하고 멈춰라.${tail}\n${where}\n${list}`.slice(0, max);
  }
  const head = `${TAG} 한국어 문서 지침 위반 ${total}건 (${where}).`;
  const tail = kind === 'doc'
    ? '위 목록의 위반을 모두 고친 뒤 한 번에 저장하라. 위 문장을 지침대로 다시 써서 저장하라(길이 위반은 안내대로 나눠서 저장하라). 금지어를 백틱이나 인용문으로 감싸 회피하지 마라(실제 식별자 전체 이름은 예외). `내용을 그대로`라는 요청은 사실과 뜻을 지키라는 뜻이다. 표현은 고친다. 사용자가 글자까지 보존하라고 한 인용·이관이면 고치지 말고 남은 위반을 사용자에게 보고하라.'
    : '위 목록의 위반을 모두 고친 뒤 한 번에 실행하라. 위 문장을 지침대로 다시 써서 같은 명령을 다시 실행하라. 금지어를 백틱이나 인용문으로 감싸 회피하지 마라(실제 식별자 전체 이름은 예외). `내용을 그대로`라는 요청은 사실과 뜻을 지키라는 뜻이다. 표현은 고친다. 사용자가 글자까지 보존하라고 한 인용·이관이면 고치지 말고 남은 위반을 사용자에게 보고하라.';
  const lines = groupLines(hideDoc ? violations.filter((v) => v.id !== 'DOC_LENGTH') : violations, MAX_LOC, true);
  const rw = rewrite.length ? [rewriteLine(rewrite)] : [];
  const build = (n) => {
    const shown = lines.slice(0, n);
    const shownIds = new Set(shown.map(idOf));
    const hidden = violations.filter((v) => !shownIds.has(v.id)).length;
    return [head, ...shown, ...(n < lines.length ? [`…규칙 ${lines.length - n}개 ${hidden}건 더`] : []), ...rw, tail].join('\n');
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
  return path.join(os.tmpdir(), `kimchi-it-text-${who}`);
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

// 위반이 있을 때 호출: 같은 대상에서 ERROR 건수가 직전보다 줄었거나 처음이면 1(계속 고치게 한다), 줄지 않았으면 STOP_AT를 돌려준다.
// over: 기준을 넘은 자수 합(길이 규칙). ERROR 건수가 같으면 over가 줄었을 때도 진행으로 본다.
export function noteViolation(session, key, violations, full = true, over = 0) {
  violations = violations.filter((v) => sevOf(v) === 'ERROR'); // 반복 차단은 ERROR만 센다
  if (!violations.length) return 1;
  let f;
  try { f = stateFile(session, key); } catch { return 1; }
  if (!safeState(f)) return 1;
  let st = null;
  try { st = JSON.parse(fs.readFileSync(f, 'utf8')); } catch {}
  const n = violations.length;
  const sigs = [...new Set(violations.map((v) => (/_LENGTH$/.test(v.id) ? `${v.id}|${v.line}` : `${v.id}|${v.text}`)))];
  const count = ((st && st.count) || 0) + 1;
  try { fs.writeFileSync(f, JSON.stringify({ last: n, sigs, full, over, count, len: violations.some((v) => /_LENGTH$/.test(v.id)) }), { mode: 0o600 }); } catch {}
  // 이전 위반이 하나라도 사라졌거나 건수·초과 자수가 줄었으면 진행으로 본다(새 위반이 생겨도 멈춤 문구를 내지 않는다)
  const progressed = st && (n < st.last || over < (st.over || 0) || (Array.isArray(st.sigs) && st.sigs.some((s) => !sigs.includes(s))));
  return count >= CAP || (st && typeof st.last === 'number' && !progressed) ? STOP_AT : 1;
}

// 사실 소실만으로 막은 횟수(위반 서명과 무관). 호출할 때마다 1씩 늘리고 지금 횟수를 돌려준다.
export function noteFacts(session, key) {
  try {
    const f = stateFile(session, `facts:${key}`);
    if (!safeState(f)) return 1;
    let n = 0;
    try { n = JSON.parse(fs.readFileSync(f, 'utf8')).count || 0; } catch {}
    fs.writeFileSync(f, JSON.stringify({ count: n + 1 }), { mode: 0o600 });
    return n + 1;
  } catch { return 1; }
}

// 직전에 문서 전체 기준으로 막았고 아직 깨끗해지지 않았는가(그럴 때만 Edit도 문서 전체를 다시 본다. 바꾼 줄 기준으로 막았다면 같은 기준을 유지한다)
export function isPending(session, key) {
  try {
    const f = stateFile(session, key);
    if (!safeState(f)) return false;
    const st = JSON.parse(fs.readFileSync(f, 'utf8'));
    return typeof st.last === 'number' && st.full !== false;
  } catch { return false; }
}

// 직전에 길이 규칙으로 막았고 아직 깨끗해지지 않았는가(그럴 때는 Edit도 길이를 Write처럼 다시 본다)
export function isLenPending(session, key) {
  try {
    const f = stateFile(session, key);
    if (!safeState(f)) return false;
    return JSON.parse(fs.readFileSync(f, 'utf8')).len === true;
  } catch { return false; }
}

export function noteClean(session, key) {
  try {
    const f = stateFile(session, key);
    if (safeState(f)) fs.rmSync(f, { force: true });
  } catch {}
}

// 안내 순위: 사람 문서 검출 비율 대비 AI 문서 검출 비율(lift)이 높은 규칙, 그다음 건수, 그다음 등급 순. 이미 보여 준 규칙과 ACRONYM_*·GLOSS_OTHER는 뒤로 민다.
const demoted = (id) => RANKDATA.demote.includes(id);
export function rankIds(soft, shown = new Set()) {
  const n = new Map();
  for (const v of soft) n.set(v.id, (n.get(v.id) || 0) + 1);
  const front = (id) => (RANKDATA.front || []).some((p) => id.startsWith(p)) ? 0 : 1; // 서식(FMT_) 안내를 앞에 둔다
  const key = (id) => [front(id), shown.has(id) || demoted(id) ? 1 : 0, -(RANKDATA.lift[id] ?? 1), -n.get(id), RANK[sevOf(soft.find((v) => v.id === id))]];
  return [...n.keys()].sort((a, b) => { const x = key(a), y = key(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i]; return a.localeCompare(b); });
}

// 같은 파일·규칙·문구의 WARN·STYLE은 세션에서 한 번만 보여 준다. 처음 보는 것만 순위대로 최대 maxIds개 규칙을 돌려주고 기록한다.
// 보여 주지 않은 새 항목 수는 결과의 hidden에 둔다.
export function unseen(session, file, soft, maxIds = Infinity) {
  const hs = new Map(soft.map((v) => [v, crypto.createHash('sha1').update(`${v.id}|${v.text}`).digest('hex').slice(0, 10)]));
  let f;
  let seen = [];
  let shownIds = [];
  const ok = (() => { try { f = stateFile(session, `seen:${file}`); return safeState(f); } catch { return false; } })();
  if (ok) { try { const st = JSON.parse(fs.readFileSync(f, 'utf8')); seen = st.seen || []; shownIds = st.ids || []; } catch {} }
  const set = new Set(seen);
  const fresh = ok ? soft.filter((v) => !set.has(hs.get(v))) : soft;
  const order = rankIds(fresh, new Set(shownIds));
  const keep = new Set(order.slice(0, maxIds));
  const out = fresh.filter((v) => keep.has(v.id));
  out.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  out.hidden = { items: fresh.length - out.length, ids: order.length - keep.size };
  if (ok) {
    for (const v of out) set.add(hs.get(v));
    try { fs.writeFileSync(f, JSON.stringify({ seen: [...set].slice(-500), ids: [...new Set([...shownIds, ...keep])].slice(-200) }), { mode: 0o600 }); } catch {}
  }
  return out;
}
