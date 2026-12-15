import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { extract } from '../lib/extract.mjs';
import { checkText } from '../lib/check.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kt-ex-'));
const bash = (command, cwd = tmp) => ({ session_id: 's', cwd, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } });
const commitTexts = (command, cwd) => extract(bash(command, cwd)).items.flatMap((i) => i.parts.map((p) => p.text));
const bad = (texts) => texts.some((t) => checkText(t).length > 0);

test('commit-pr 파싱: 위반은 잡고 나머지는 통과', () => {
  fs.mkdirSync(path.join(tmp, 'sub'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'msg.txt'), '하네스를 고친다.\n');
  fs.writeFileSync(path.join(tmp, 'sub', 'body.md'), '폭발 반경을 줄였다.\n');
  const blocked = [
    'git commit -m "하네스를 고친다"',
    'git commit -m "제목" -m "본문에 하네스가 있다"',
    'git commit --message="하네스를 고친다"',
    "git commit -am '하네스를 고친다'",
    'git commit -m "$(cat <<\'EOF\'\n제목\n\n하네스를 고친다.\nEOF\n)"',
    'git commit -F - <<\'EOF\'\n하네스를 고친다.\nEOF',
    'git commit -m @"\n하네스를 고친다.\n"@',
    'git commit -F msg.txt',
    'cd sub && gh pr create --title t --body-file body.md',
    'git add . && git commit -m "하네스를 고친다"',
    'gh pr create --title "제목" --body "하네스를 고친다."',
    'gh issue comment 3 --body "하네스를 고친다."',
  ];
  for (const c of blocked) assert.ok(bad(commitTexts(c)), c);
  for (const c of ['git commit --amend --no-edit', 'git status', 'git log -m', 'git commit -m "문서를 고친다"', 'echo "하네스" && git status']) {
    assert.ok(!bad(commitTexts(c)), c);
  }
});

test('publish 매처: 쓰기 도구만, id·query 키 제외', () => {
  const mk = (tool_name, tool_input) => extract({ session_id: 's', cwd: tmp, hook_event_name: 'PreToolUse', tool_name, tool_input }).items;
  const body = { parent: { page_id: '하네스' }, pages: [{ title: '제목', content: '<p>하네스를 쓴다.</p>' }] };
  assert.equal(mk('mcp__notion__notion-create-pages', body).length, 1);
  assert.ok(bad(mk('mcp__notion__notion-create-pages', body)[0].parts.map((p) => p.text)));
  assert.equal(mk('mcp__notion__notion-search', { query: '하네스' }).length, 0);
  assert.equal(mk('mcp__atlassian__getJiraIssue', { issueIdOrKey: 'P-1' }).length, 0);
  assert.equal(mk('mcp__other__create-thing', { text: '하네스' }).length, 0);
  assert.ok(!bad(mk('mcp__claude_ai_Notion__notion-update-page', { page_id: '하네스', selection_with_ellipsis: '하네스...끝', new_str: '본문이다.' })[0].parts.map((p) => p.text)));
});

test('Edit 부분 검사: 기존 위반은 보고하지 않는다', () => {
  const f = path.join(tmp, 'a.md');
  fs.writeFileSync(f, '첫 줄은 하네스를 쓴다.\n\n깨끗한 새 문장이다.\n');
  const mk = (newStr, sp) => extract({ session_id: 's', cwd: tmp, hook_event_name: 'PostToolUse', tool_name: 'Edit', tool_input: { file_path: f, old_string: 'x', new_string: newStr }, tool_response: sp ? { structuredPatch: sp } : {} }).items[0];
  const clean = mk('깨끗한 새 문장이다.');
  assert.equal(checkText(clean.text, { ranges: clean.ranges }).length, 0);
  const viaPatch = mk('x', [{ newStart: 2, newLines: 3, lines: [' ', '+깨끗한 새 문장이다.', ' ']}]);
  assert.deepEqual(viaPatch.ranges, [[3, 3]]);
  fs.writeFileSync(path.join(tmp, 'b.md'), '```\n하네스\n```\n');
  const inCode = extract({ session_id: 's', cwd: tmp, hook_event_name: 'PostToolUse', tool_name: 'Edit', tool_input: { file_path: path.join(tmp, 'b.md'), old_string: 'x', new_string: '하네스' }, tool_response: {} }).items[0];
  assert.equal(checkText(inCode.text, { ranges: inCode.ranges }).length, 0);
});

test('범위 밖: .ts 파일과 영어만 있는 .md', () => {
  const w = (file_path, content) => extract({ session_id: 's', cwd: tmp, hook_event_name: 'PostToolUse', tool_name: 'Write', tool_input: { file_path, content } });
  assert.equal(w(path.join(tmp, 'a.ts'), '// 하네스').items.length, 0);
  const en = w(path.join(tmp, 'e.md'), 'harness only').items[0];
  assert.equal(checkText(en.text).length, 0);
});

test('Codex patch: 바뀐 줄만 대상', () => {
  fs.writeFileSync(path.join(tmp, 'p.md'), '옛 줄은 하네스다.\n바뀐 문장입니다.\n');
  const patch = '*** Begin Patch\n*** Update File: p.md\n@@\n-둘째 문장입니다.\n+바뀐 문장입니다.\n*** End Patch\n';
  const it = extract({ session_id: 's', cwd: tmp, hook_event_name: 'PostToolUse', tool_name: 'apply_patch', tool_input: { command: patch } }).items[0];
  assert.deepEqual(it.ranges, [[2, 2]]);
});
