// 페이로드 -> 결정 -> 플랫폼 출력
import path from 'node:path';
import { extract } from './extract.mjs';
import { checkText } from './check.mjs';
import { rewriteParas } from './score.mjs';
import { buildMessage, buildAdvisory, noteViolation, noteClean, unseen, TAG, ADVISORY_LINES, STOP_AT } from './feedback.mjs';
import { lostFacts, factsLine } from './facts.mjs';
import { detect, isPre, render } from './platforms.mjs';

export function handle(payload, hint) {
  const platform = detect(payload, hint);
  const pre = isPre(payload, platform);
  const ex = extract(payload);
  const blocks = [];
  const advisories = [];
  for (const item of ex.items) {
    if (item.kind === 'doc') {
      if (pre) continue;
      const all = checkText(item.text, { ranges: item.ranges });
      const errs = all.filter((x) => x.severity === 'ERROR');
      let soft = all.filter((x) => x.severity !== 'ERROR');
      // Edit: 문서 전체의 WARN·STYLE 개수를 수정 전후로 비교해 새로 늘어난 것만 남긴다
      if (item.ranges && item.before != null) {
        const old = new Map();
        const cnt = (x) => `${x.id}|${x.text}`;
        for (const x of checkText(item.before)) if (x.severity !== 'ERROR') old.set(cnt(x), (old.get(cnt(x)) || 0) + 1);
        soft = checkText(item.text).filter((x) => x.severity !== 'ERROR').filter((x) => { const n = old.get(cnt(x)) || 0; if (n > 0) { old.set(cnt(x), n - 1); return false; } return true; });
      }
      const key = `doc:${item.file}`;
      const where = path.relative(ex.cwd || process.cwd(), item.file) || item.file;
      const lost = item.before == null ? [] : lostFacts(item.before, item.text);
      const lead = lost.length ? factsLine(lost) : '';
      if (errs.length || lead) {
        // 차단. 사실만 사라진 경우는 반복 상태를 건드리지 않는다
        if (!errs.length) { blocks.push(`${TAG} ${lead}`); continue; }
        const n = noteViolation(ex.session, key, errs);
        const shown = n < STOP_AT ? unseen(ex.session, item.file, soft, 2) : []; // 참고 줄이 붙는 경우만 본 것으로 기록한다
        blocks.push(buildMessage(errs, { where, kind: 'doc', repeat: n, lead, rewrite: rewriteParas(item.text, errs), soft: shown }));
        continue;
      }
      noteClean(ex.session, key);
      // WARN만 있으면 차단하지 않고 참고만 한다. Codex는 안내 경로가 검증되지 않아 보내지 않는다.
      if (platform !== 'codex') {
        const fresh = unseen(ex.session, item.file, soft, ADVISORY_LINES);
        if (fresh.length) advisories.push(buildAdvisory(fresh, where));
      }
    } else if (pre) {
      const all = [];
      // 커밋·게시 직전에는 ERROR만 본다(WARN 안내는 amend·중복 게시를 부른다)
      item.parts.forEach((p) => checkText(p.text, { style: false }).filter((v) => v.severity === 'ERROR').forEach((v) => all.push({ ...v, where: p.label })));
      const key = item.kind;
      if (!all.length) { noteClean(ex.session, key); continue; }
      const n = noteViolation(ex.session, key, all);
      blocks.push(buildMessage(all, { where: item.parts[0].label, kind: item.kind, repeat: n }));
    }
  }
  const decision = blocks.length ? { block: true, message: blocks.map((b, i) => (i ? b.replace(`${TAG} `, '') : b)).join('\n\n').slice(0, 1500) } : { block: false };
  if (!blocks.length && advisories.length) decision.advisory = advisories.join('\n').slice(0, 500);
  return render(platform, pre, decision, { result: ex.result });
}
