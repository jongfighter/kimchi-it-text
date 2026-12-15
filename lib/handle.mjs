// 페이로드 -> 결정 -> 플랫폼 출력
import path from 'node:path';
import { extract } from './extract.mjs';
import { checkText } from './check.mjs';
import { rewriteParas } from './score.mjs';
import { buildMessage, buildAdvisory, noteViolation, noteClean, isPending, isLenPending, unseen, TAG, ADVISORY_LINES, STOP_AT } from './feedback.mjs';
import { lostFacts, factsLine } from './facts.mjs';
import { lengthCheck } from './length.mjs';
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
      const key = `doc:${item.file}`;
      // 직전에 이 문서를 막았다면 Edit도 문서 전체를 다시 본다(보여 주지 못한 위반이 조용히 통과하지 않게)
      const full = !item.ranges || isPending(ex.session, key);
      const all = checkText(item.text, { ranges: full ? null : item.ranges });
      const errs = all.filter((x) => x.severity === 'ERROR');
      const len = lengthCheck(item.text, { file: item.file, kind: 'doc', before: item.before ?? null, write: !!item.write || isLenPending(ex.session, key), ranges: full ? null : item.ranges });
      errs.push(...len.errors);
      let over = len.over;
      let soft = all.filter((x) => x.severity !== 'ERROR');
      // Edit: 문서 전체의 WARN·STYLE 개수를 수정 전후로 비교해 새로 늘어난 것만 남긴다
      if (item.ranges && item.before != null) {
        const old = new Map();
        const cnt = (x) => `${x.id}|${x.text}`;
        for (const x of checkText(item.before)) if (x.severity !== 'ERROR') old.set(cnt(x), (old.get(cnt(x)) || 0) + 1);
        soft = checkText(item.text).filter((x) => x.severity !== 'ERROR').filter((x) => { const n = old.get(cnt(x)) || 0; if (n > 0) { old.set(cnt(x), n - 1); return false; } return true; });
      }
      const where = path.relative(ex.cwd || process.cwd(), item.file) || item.file;
      const lost = item.before == null ? [] : lostFacts(item.before, item.text);
      const lead = lost.length ? factsLine(lost) : '';
      if (errs.length || lead) {
        // 차단. 사실만 사라진 경우는 반복 상태를 건드리지 않는다
        if (!errs.length) { blocks.push(`${TAG} ${lead}`); continue; }
        const n = noteViolation(ex.session, key, errs, full, over);
        const shown = n < STOP_AT ? unseen(ex.session, item.file, soft, 2) : []; // 참고 줄이 붙는 경우만 본 것으로 기록한다
        blocks.push(buildMessage(errs, { where, kind: 'doc', repeat: n, lead, rewrite: rewriteParas(item.text, errs), soft: shown }));
        continue;
      }
      noteClean(ex.session, key);
      // WARN만 있으면 차단하지 않고 참고만 한다. Codex는 안내 경로가 검증되지 않아 보내지 않는다.
      if (platform !== 'codex') {
        if (len.advisory.length) advisories.push(`${TAG} 참고(수정 요구 아님) ${where}: ${len.advisory.join(' ')}`);
        const fresh = unseen(ex.session, item.file, soft, ADVISORY_LINES);
        if (fresh.length) advisories.push(buildAdvisory(fresh, where));
      }
    } else if (pre) {
      const all = [];
      // 커밋·게시 직전에는 ERROR만 본다(WARN 안내는 amend·중복 게시를 부른다)
      item.parts.forEach((p) => checkText(p.text, { style: false }).filter((v) => v.severity === 'ERROR').forEach((v) => all.push({ ...v, where: p.label })));
      let over = 0;
      if (item.create) for (const p of item.parts) { const l = lengthCheck(p.text, { kind: 'publish' }); all.push(...l.errors.map((v) => ({ ...v, where: p.label }))); over += l.over; }
      const key = item.kind;
      if (!all.length) { noteClean(ex.session, key); continue; }
      const n = noteViolation(ex.session, key, all, true, over);
      blocks.push(buildMessage(all, { where: item.parts[0].label, kind: item.kind, repeat: n }));
    }
  }
  // 메시지는 문서 단위로 통째로 담고, 한도를 넘는 문서는 줄 중간을 자르지 않고 건수로 알린다
  let msg = '';
  let dropped = 0;
  blocks.forEach((b, i) => {
    const piece = i ? b.replace(`${TAG} `, '') : b;
    const next = msg ? `${msg}\n\n${piece}` : piece;
    if (next.length <= 1500 - 40 || !msg) msg = next.slice(0, 1500); else dropped++;
  });
  if (dropped) msg += `\n…문서 ${dropped}개 더 막혔다. 위를 고친 뒤 다시 저장하면 알려 준다.`;
  const decision = blocks.length ? { block: true, message: msg } : { block: false };
  if (!blocks.length && advisories.length) decision.advisory = advisories.join('\n').slice(0, 500);
  return render(platform, pre, decision, { result: ex.result });
}
