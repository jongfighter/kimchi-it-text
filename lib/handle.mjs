// 페이로드 -> 결정 -> 플랫폼 출력
import path from 'node:path';
import { extract } from './extract.mjs';
import { checkText } from './check.mjs';
import { buildMessage, noteViolation, noteClean } from './feedback.mjs';
import { detect, isPre, render } from './platforms.mjs';

export function handle(payload, hint) {
  const platform = detect(payload, hint);
  const pre = isPre(payload, platform);
  const ex = extract(payload);
  const blocks = [];
  for (const item of ex.items) {
    if (item.kind === 'doc') {
      if (pre) continue;
      const v = checkText(item.text, { ranges: item.ranges });
      const key = `doc:${item.file}`;
      if (!v.length) { noteClean(ex.session, key); continue; }
      const n = noteViolation(ex.session, key, v);
      blocks.push(buildMessage(v, { where: path.relative(ex.cwd || process.cwd(), item.file) || item.file, kind: 'doc', repeat: n }));
    } else if (pre) {
      const all = [];
      item.parts.forEach((p) => checkText(p.text).forEach((v) => all.push({ ...v, where: p.label })));
      const key = item.kind;
      if (!all.length) { noteClean(ex.session, key); continue; }
      const n = noteViolation(ex.session, key, all);
      blocks.push(buildMessage(all, { where: item.parts[0].label, kind: item.kind, repeat: n }));
    }
  }
  const decision = blocks.length ? { block: true, message: blocks.join('\n\n').slice(0, 1500) } : { block: false };
  return render(platform, pre, decision, { result: ex.result });
}
