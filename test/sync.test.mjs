import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { generate, OUT } from '../scripts/gen-ai-wording.mjs';

test('ai-wording SKILL.md는 lib/rules.json에서 생성한 내용과 같다', () => {
  assert.equal(fs.readFileSync(OUT, 'utf8'), generate());
});
