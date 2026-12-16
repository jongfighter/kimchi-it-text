// 페이로드 -> 검사 대상(문서 파일, 커밋·PR 본문, 게시 문자열)
import fs from 'node:fs';
import path from 'node:path';
import { DOC_EXT, readFileText, normalize } from './text.mjs';
import { isAdf, parseAdf, flattenAdf, platformOf, publishFormat } from './publish.mjs';

const SHELL_TOOLS = new Set(['Bash', 'PowerShell', 'shell', 'shell_command', 'local_shell', 'exec_command', 'run_command']);
const SKIP_KEYS = /^(?:id|query|jql|cql|url|uri|selection_with_ellipsis|old_str|cloudId|parent)$|_id$|[a-z]Id$|^(?:icon|cover)$/;
const PUBLISH_TOOL = /(?:notion|jira|confluence|atlassian)/i;
const WRITE_VERB = /(?:create|update|add|edit|post|comment|append|insert|replace|write|move|duplicate|transition)/i;

const abs = (p, cwd) => (path.isAbsolute(p) || /^[A-Za-z]:[\\/]/.test(p) ? p : path.resolve(cwd || process.cwd(), p));

// 플랫폼별 도구 호출을 한 모양으로 맞춘다.
export function canonical(payload) {
  if (payload && payload.toolCall) {
    const { name, args = {} } = payload.toolCall;
    const base = { cwd: payload.cwd, session: payload.conversationId || payload.rootConversationId, event: payload.hookEventName, result: payload.result };
    if (name === 'write_file') return { ...base, tool: 'Write', input: { file_path: args.Path, content: args.Content, append: !!args.Append } };
    if (name === 'edit_file') return { ...base, tool: 'Edit', input: { file_path: args.Path, old_string: args.Target, new_string: args.Replacement } };
    if (name === 'run_command') return { ...base, tool: 'Shell', input: { command: args.CommandLine } };
    if (name === 'call_mcp_tool') return { ...base, tool: `mcp__${args.ServerName}__${args.ToolName}`, input: args.Arguments || {} };
    return { ...base, tool: name, input: args };
  }
  const tool = payload.tool_name;
  return {
    cwd: payload.cwd,
    session: payload.session_id,
    event: payload.hook_event_name,
    tool: SHELL_TOOLS.has(tool) ? 'Shell' : tool,
    input: payload.tool_input ?? {},
    response: payload.tool_response,
  };
}

export function extract(payload) {
  const c = canonical(payload);
  const base = { event: c.event, session: c.session || 'nosession', cwd: c.cwd, result: c.result, tool: c.tool };
  let items = [];
  try {
    if (c.tool === 'Write' || c.tool === 'Edit' || c.tool === 'MultiEdit') items = docItems(c);
    else if (c.tool === 'apply_patch') items = patchItems(c);
    else if (c.tool === 'Shell') items = commitItems(c);
    else if (typeof c.tool === 'string' && c.tool.startsWith('mcp__')) items = publishItems(c);
  } catch {
    items = [];
  }
  return { ...base, items };
}

// ---------- 문서 파일 ----------
function locate(fileText, needle) {
  const n = normalize(String(needle ?? '')).replace(/\n+$/, '');
  if (!n) return [];
  const out = [];
  let from = 0;
  for (;;) {
    const idx = fileText.indexOf(n, from);
    if (idx < 0) break;
    const start = fileText.slice(0, idx).split('\n').length;
    out.push([start, start + n.split('\n').length - 1]);
    from = idx + Math.max(1, n.length);
  }
  return out;
}

function patchRanges(structuredPatch) {
  const ranges = [];
  for (const h of structuredPatch) {
    let ln = h.newStart;
    for (const l of h.lines || []) {
      if (l.startsWith('+')) { ranges.push([ln, ln]); ln++; }
      else if (l.startsWith('-')) continue;
      else ln++;
    }
  }
  return ranges;
}

function docItems(c) {
  const input = c.input;
  const p = input.file_path;
  if (typeof p !== 'string' || !DOC_EXT.test(p)) return [];
  const file = abs(p, c.cwd);
  const disk = readFileText(file);
  if (c.tool === 'Write') {
    if (input.append) {
      if (disk == null) return [];
      const n = normalize(String(input.content ?? '')).replace(/\n+$/, '').split('\n').length;
      const total = disk.replace(/\n+$/, '').split('\n').length;
      return [{ kind: 'doc', file, text: disk, ranges: [[Math.max(1, total - n + 1), total]] }];
    }
    const text = typeof input.content === 'string' ? normalize(input.content) : disk;
    const orig = c.response && typeof c.response.originalFile === 'string' ? normalize(c.response.originalFile) : null;
    return text == null ? [] : [{ kind: 'doc', file, text, ranges: null, before: orig, write: true }];
  }
  if (disk == null) return [];
  let ranges = [];
  const sp = c.response && Array.isArray(c.response.structuredPatch) ? c.response.structuredPatch : [];
  if (sp.length) ranges = patchRanges(sp);
  else if (c.tool === 'MultiEdit' && Array.isArray(input.edits)) for (const e of input.edits) ranges.push(...locate(disk, e.new_string));
  else ranges = locate(disk, input.new_string);
  const before = beforeText(c, disk);
  return ranges.length || before != null ? [{ kind: 'doc', file, text: disk, ranges, before }] : [];
}

// 수정 전 내용: Claude는 originalFile, 없으면 (Edit) 최종 파일에서 new_string을 old_string으로 되돌려 만든다.
function beforeText(c, disk) {
  const o = c.response && c.response.originalFile;
  if (typeof o === 'string') return normalize(o);
  const { old_string: a, new_string: b } = c.input;
  if (c.tool !== 'Edit' || typeof a !== 'string' || typeof b !== 'string' || !b) return null;
  const nb = normalize(b);
  return disk.includes(nb) ? disk.replace(nb, () => normalize(a)) : null;
}

function patchText(input) {
  const cands = [];
  if (typeof input === 'string') cands.push(input);
  else if (input && typeof input === 'object') {
    for (const k of ['command', 'input', 'patch', 'cmd']) {
      const v = input[k];
      if (Array.isArray(v)) cands.push(...v.filter((x) => typeof x === 'string'));
      else if (typeof v === 'string') cands.push(v);
    }
  }
  return cands.find((s) => s.includes('*** Begin Patch')) || null;
}

function patchItems(c) {
  const patch = patchText(c.input);
  if (!patch) return [];
  const files = [];
  let cur = null;
  let hunk = null;
  const endHunk = () => { if (cur && hunk && hunk.length) cur.hunks.push(hunk.join('\n')); hunk = null; };
  for (const line of normalize(patch).split('\n')) {
    let m;
    if ((m = /^\*\*\* (Add|Update|Delete) File: (.+)$/.exec(line))) {
      endHunk();
      cur = { op: m[1], file: m[2].trim(), hunks: [], adds: [] };
      files.push(cur);
    } else if ((m = /^\*\*\* Move to: (.+)$/.exec(line))) {
      if (cur) cur.file = m[1].trim();
    } else if (line.startsWith('***')) {
      endHunk();
    } else if (line.startsWith('@@')) {
      endHunk();
    } else if (cur && line.startsWith('+')) {
      if (cur.op === 'Add') cur.adds.push(line.slice(1));
      else (hunk ||= []).push(line.slice(1));
    } else if (cur && cur.op === 'Update') {
      endHunk();
    }
  }
  endHunk();
  const items = [];
  for (const f of files) {
    if (f.op === 'Delete' || !DOC_EXT.test(f.file)) continue;
    const file = abs(f.file, c.cwd);
    const disk = readFileText(file);
    if (disk == null) continue;
    if (f.op === 'Add') { items.push({ kind: 'doc', file, text: disk, ranges: null, write: true }); continue; }
    const ranges = [];
    for (const h of f.hunks) ranges.push(...locate(disk, h));
    if (ranges.length) items.push({ kind: 'doc', file, text: disk, ranges });
  }
  return items;
}

// ---------- 셸: 커밋·PR ----------
function skipHeredoc(s, i) {
  // s[i..]가 '<<TAG' 형태면 끝(종결어 줄 끝) 위치와 본문을 돌려준다.
  const m = /^<<-?[ \t]*(['"]?)([A-Za-z_][\w-]*)\1/.exec(s.slice(i, i + 80));
  if (!m) return null;
  const nl = s.indexOf('\n', i + m[0].length);
  if (nl < 0) return { end: i + m[0].length, body: '' };
  const re = new RegExp(`\\n[ \\t]*${m[2]}[ \\t]*(?=\\r?\\n|\\)|$)`, 'g');
  re.lastIndex = nl;
  const t = re.exec(s);
  if (!t) return { end: s.length, body: s.slice(nl + 1) };
  return { end: t.index + t[0].length, body: s.slice(nl + 1, t.index) };
}

function skipHereString(s, i) {
  const q = s[i + 1];
  if ((q !== '"' && q !== "'") || !/^\r?\n/.test(s.slice(i + 2, i + 4))) return null;
  const nl = s.indexOf('\n', i);
  const end = s.indexOf(`\n${q}@`, nl);
  if (end < 0) return { end: s.length, body: s.slice(nl + 1) };
  return { end: end + 3, body: s.slice(nl + 1, end) };
}

// 따옴표 한 덩이를 읽는다. i는 여는 따옴표 위치.
function readQuoted(s, i) {
  const q = s[i];
  let j = i + 1;
  let out = '';
  while (j < s.length) {
    const ch = s[j];
    if (q === '"') {
      if (ch === '<' && s[j + 1] === '<') {
        const h = skipHeredoc(s, j);
        if (h) { out += h.body + '\n'; j = h.end; continue; }
      }
      if ((ch === '\\' || ch === '`') && /["\\$`]/.test(s[j + 1] || '')) { out += s[j + 1]; j += 2; continue; }
      if (ch === '"') return { value: out, end: j + 1 };
    } else if (ch === "'") {
      if (s[j + 1] === "'") { out += "'"; j += 2; continue; }
      return { value: out, end: j + 1 };
    }
    out += ch;
    j++;
  }
  return { value: out, end: s.length };
}

function readToken(s, i) {
  while (i < s.length && /[ \t]/.test(s[i])) i++;
  let value = '';
  const start = i;
  while (i < s.length && !/[\s;&|]/.test(s[i])) {
    if (s[i] === '@' && (s[i + 1] === '"' || s[i + 1] === "'")) {
      const h = skipHereString(s, i);
      if (h) { value += h.body; i = h.end; continue; }
    }
    if (s[i] === '"' || s[i] === "'") { const r = readQuoted(s, i); value += r.value; i = r.end; continue; }
    value += s[i++];
  }
  return { value, end: i, empty: i === start };
}

function splitSegments(cmd) {
  const segs = [];
  let cur = '';
  let i = 0;
  const push = () => { if (cur.trim()) segs.push(cur); cur = ''; };
  while (i < cmd.length) {
    const ch = cmd[i];
    if (ch === '@' && (cmd[i + 1] === '"' || cmd[i + 1] === "'")) {
      const h = skipHereString(cmd, i);
      if (h) { cur += cmd.slice(i, h.end); i = h.end; continue; }
    }
    if (ch === '<' && cmd[i + 1] === '<' && cmd[i + 2] !== '<') {
      const h = skipHeredoc(cmd, i);
      if (h) { cur += cmd.slice(i, h.end); i = h.end; continue; }
    }
    if (ch === '"' || ch === "'") {
      const r = readQuoted(cmd, i);
      cur += cmd.slice(i, r.end);
      i = r.end;
      continue;
    }
    if (ch === '\\' || ch === '`') { cur += cmd.slice(i, i + 2); i += 2; continue; }
    if (ch === ';' || ch === '\n' || ch === '|' || ch === '&') {
      push();
      i += (cmd[i + 1] === ch && ch !== ';' && ch !== '\n') ? 2 : 1;
      continue;
    }
    cur += ch;
    i++;
  }
  push();
  return segs;
}

const GIT_COMMIT = /^\s*(?:[A-Za-z_]\w*=\S*\s+)*(?:&\s*)?git(?:\.exe)?[ \t]+(?:(?:-C[ \t]+("[^"]*"|'[^']*'|\S+)|-c[ \t]+\S+|--[\w-]+(?:=\S+)?|-p)[ \t]+)*commit(?![\w-])/;
const GH_CMD = /^\s*(?:[A-Za-z_]\w*=\S*\s+)*(?:&\s*)?gh(?:\.exe)?[ \t]+(?:pr|issue)[ \t]+(?:create|edit|comment)(?![\w-])/;

function parseFlags(rest, spec) {
  // spec: { msg: Set(짧은/긴 옵션), file: Set }
  const msgs = [];
  const files = [];
  let i = 0;
  while (i < rest.length) {
    const t = readToken(rest, i);
    if (t.empty) { i = Math.max(t.end, i + 1); continue; }
    i = t.end;
    const v = t.value;
    const eq = /^(--[\w-]+)=([\s\S]*)$/.exec(v);
    if (eq) {
      if (spec.msg.has(eq[1])) msgs.push(eq[2]);
      else if (spec.file.has(eq[1])) files.push(eq[2]);
      continue;
    }
    const takeNext = () => { const n = readToken(rest, i); i = n.end; return n.value; };
    if (spec.msg.has(v)) { msgs.push(takeNext()); continue; }
    if (spec.file.has(v)) { files.push(takeNext()); continue; }
    if (spec.short && /^-[a-zA-Z]*$/.test(v) && v.length > 2 && spec.short.test(v)) { msgs.push(takeNext()); continue; }
    const attached = /^-([mF])([\s\S]+)$/.exec(v);
    if (spec.attached && attached && !v.startsWith('--')) {
      if (attached[1] === 'm') msgs.push(attached[2]); else files.push(attached[2]);
    }
  }
  return { msgs, files };
}

// 저장소 루트와 브랜치로 만든 차단 횟수 키. .git/HEAD만 읽는다(프로세스를 띄우지 않는다). 못 찾으면 cwd를 쓴다.
function commitKey(cwd) {
  let d = path.resolve(cwd);
  for (let i = 0; i < 40; i++) {
    try {
      const g = path.join(d, '.git');
      const st = fs.statSync(g);
      let head = '';
      if (st.isDirectory()) head = fs.readFileSync(path.join(g, 'HEAD'), 'utf8');
      else {
        const m = /gitdir:\s*(.+)/.exec(fs.readFileSync(g, 'utf8'));
        if (m) head = fs.readFileSync(path.join(path.resolve(d, m[1].trim()), 'HEAD'), 'utf8');
      }
      return `commit:${d}:${head.trim().replace(/^ref:\s*/, '')}`;
    } catch {}
    const up = path.dirname(d);
    if (up === d) break;
    d = up;
  }
  return `commit:${path.resolve(cwd)}`;
}

function commitItems(c) {
  let cmd = c.input.command ?? c.input.cmd ?? c.input.script;
  if (Array.isArray(cmd)) cmd = cmd.length > 1 && /^-\w*c$/.test(cmd[cmd.length - 2]) ? cmd[cmd.length - 1] : cmd.join(' ');
  if (typeof cmd !== 'string') return [];
  cmd = cmd.replace(/\r\n/g, '\n');
  if (!/git|gh/.test(cmd)) return [];
  let cwd = c.cwd || process.cwd();
  const parts = new Map();
  let keyDir = cwd;
  const addPart = (label, text) => { const t = normalize(text); if (t.trim() && !parts.has(t)) parts.set(t, label); };
  for (const seg of splitSegments(cmd)) {
    const cd = /^\s*(?:cd|Set-Location|sl|pushd)[ \t]+(?:\/d[ \t]+)?([\s\S]+?)\s*$/i.exec(seg);
    if (cd) { cwd = abs(readToken(cd[1], 0).value, cwd); continue; }
    const g = GIT_COMMIT.exec(seg);
    const h = g ? null : GH_CMD.exec(seg);
    if (!g && !h) continue;
    const m = g || h;
    let dir = cwd;
    if (g && g[1]) dir = abs(readToken(g[1], 0).value, cwd);
    keyDir = dir;
    const rest = seg.slice(m.index + m[0].length);
    const flags = g
      ? parseFlags(rest, { msg: new Set(['-m', '--message']), file: new Set(['-F', '--file']), short: /^-[a-zA-Z]*m$/, attached: true })
      : parseFlags(rest, { msg: new Set(['--title', '-t', '--body', '-b']), file: new Set(['--body-file', '-F']), attached: false });
    const label = g ? '커밋 메시지' : 'PR·이슈 본문';
    for (const t of flags.msgs) addPart(label, t);
    for (const f of flags.files) {
      if (f === '-') {
        const body = /<<-?[ \t]*['"]?\w+/.test(rest) ? skipHeredoc(rest, rest.search(/<<-?[ \t]*['"]?\w/)) : null;
        if (body) addPart(label, body.body);
        continue;
      }
      const txt = readFileText(abs(f, dir));
      if (txt) addPart(label, txt);
    }
  }
  return parts.size ? [{ kind: 'commit', key: commitKey(keyDir), parts: [...parts].map(([text, label]) => ({ label, text })) }] : [];
}

// ---------- MCP 게시 ----------
// out: 검사할 글, ctx.raws: 태그를 지우기 전 원문, ctx.langs: ADF 코드 블록 언어. ADF는 JSON 객체·문자열 모두 평평하게 만들기 전에 해석한다.
function collectStrings(v, out, key = '', ctx = { raws: [], langs: [] }) {
  if (typeof v === 'string') {
    if (SKIP_KEYS.test(key)) return;
    const adf = parseAdf(v);
    if (adf) { out.push(flattenAdf(adf, ctx)); return; }
    out.push(v);
    ctx.raws.push(v);
    return;
  }
  if (isAdf(v)) { out.push(flattenAdf(v, ctx)); return; }
  if (Array.isArray(v)) { for (const x of v) collectStrings(x, out, key, ctx); return; }
  if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) collectStrings(x, out, k, ctx);
}

export function stripTags(s) {
  return s
    .replace(/<\/?(?:p|br|li|ul|ol|h[1-6]|tr|table|div|blockquote)\b[^>]*>/gi, '\n')
    .replace(/<[^>\n]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function publishItems(c) {
  const name = c.tool;
  if (!PUBLISH_TOOL.test(name)) return [];
  const toolPart = name.split('__').pop();
  if (!WRITE_VERB.test(toolPart)) return [];
  const strs = [];
  const ctx = { raws: [], langs: [] };
  collectStrings(c.input, strs, '', ctx);
  const parts = strs.map((s) => ({ label: '게시 본문', text: normalize(stripTags(s.replace(/<(strong|b)>([^<\n]+?)<\/\1>/gi, '**$2**'))) })).filter((p) => p.text.trim());
  // 길이 제한은 Notion·Confluence 새 페이지 생성에만 건다
  const create = /(?:notion|confluence)/i.test(name) && /create/i.test(toolPart);
  const fmt = publishFormat(platformOf(name), ctx.raws, ctx.langs);
  const tk = ['pageId', 'page_id', 'id', 'issueKey', 'issue_key', 'issueIdOrKey', 'title'].map((k) => c.input?.[k]).find((v) => typeof v === 'string' || typeof v === 'number');
  return parts.length ? [{ kind: 'publish', key: `publish:${name}:${tk ?? ''}`, parts, create, fmt }] : [];
}
