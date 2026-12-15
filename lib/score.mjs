// 등급별 건수와 문단 점수(가중치는 structure.json score, 규칙의 weight가 우선) 상위 N개
import { classify, normalize } from './text.mjs';
import { STRUCT } from './structure.mjs';

export const POINTS = { ERROR: STRUCT.score.ERROR, WARN: STRUCT.score.WARN, STYLE: STRUCT.score.STYLE };
export const ALERT_AT = STRUCT.score.alert;

export function counts(violations) {
  const c = { ERROR: 0, WARN: 0, STYLE: 0 };
  for (const v of violations) c[v.severity || 'ERROR']++;
  return c;
}

// 문단 = 같은 종류(산문·목록·표·인용)가 이어진 줄 묶음. 제목은 한 줄짜리 묶음이다.
export function topParagraphs(text, violations, n = 3) {
  return scoreParagraphs(text, violations).slice(0, n);
}

// 점수가 ALERT_AT 이상인 문단(재작성 권고), 줄 순서
export function rewriteParas(text, violations) {
  return scoreParagraphs(text, violations).filter((x) => x.score >= ALERT_AT).sort((a, b) => a.start - b.start);
}

function scoreParagraphs(text, violations) {
  const cls = classify(normalize(text));
  const block = new Array(cls.length).fill(-1);
  const info = [];
  let prev = null;
  cls.forEach((c, i) => {
    const k = c.kind;
    if (k === 'blank' || k === 'code' || k === 'front') { prev = null; return; }
    if (k === 'heading' || prev !== k) info.push({ start: i + 1, end: i + 1, score: 0, e: 0, w: 0, s: 0 });
    else info[info.length - 1].end = i + 1;
    block[i] = info.length - 1;
    prev = k === 'heading' ? null : k;
  });
  for (const v of violations) {
    const b = block[v.line - 1];
    if (b < 0 || b === undefined) continue;
    const sev = v.severity || 'ERROR';
    info[b].score += v.weight ?? POINTS[sev];
    info[b][sev === 'ERROR' ? 'e' : sev === 'WARN' ? 'w' : 's']++;
  }
  return info.filter((x) => x.score > 0).sort((a, b) => b.score - a.score || a.start - b.start);
}
