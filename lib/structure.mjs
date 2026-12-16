// STYLE 규칙: 문장 구조·밀도·리듬 휴리스틱. 기준값과 패턴은 structure.json에 있다.
import fs from 'node:fs';
import { maskInline, hasHangul } from './text.mjs';

export const STRUCT = JSON.parse(fs.readFileSync(new URL('./structure.json', import.meta.url), 'utf8'));
const C = STRUCT.style;
const rx = (p, f = 'gu') => new RegExp(p, f);
const OPEN = rx(`^(?:${C.openers.join('|')})(?=[\\s,])`, 'u');
const FILL = rx(C.fillers.join('|'));
const WEAK = rx(C.weakFillers.join('|'));
const BUZZ = rx(C.buzz.join('|'));
const BULLET = rx(C.bulletPattern, 'u');
const ENUMS = C.enumPatterns.map((p) => rx(p));
const CONTRAST = C.contrast.map((p) => rx(p));
const ENDING = C.ending.patterns.map((p) => rx(p));
const CONCRETE = rx(C.concrete, 'u');
const PASSIVE = rx(C.passive.pattern);

function svio(id, line, lineEnd, text, ctx) {
  const m = STRUCT.rules[id];
  return { id, category: m.category, severity: m.severity || 'STYLE', weight: m.weight, line, lineEnd, text, ctx: ctx ?? text, reason: m.reason, alt: m.alt, short: m.short, guide: m.guide };
}

const clip = (s, n = 24) => [...String(s).replace(/\s+/g, ' ').trim()].slice(0, n).join('');

// 산문 문단만(목록·표·인용·코드 제외). 제목을 만나면 구간 번호가 올라간다.
export function paragraphs(cls) {
  const out = [];
  let sec = 0;
  let cur = null;
  const flush = () => {
    if (!cur) return;
    cur.sents = [];
    let from = 0;
    for (const part of cur.text.split(/(?<=[.!?])\s+/)) {
      const idx = cur.text.indexOf(part, from);
      from = idx + part.length;
      const t = part.trim();
      if (t) cur.sents.push({ text: t, line: lineAt(cur, idx) });
    }
    out.push(cur);
    cur = null;
  };
  cls.forEach((c, i) => {
    if (c.kind === 'heading') { flush(); sec++; return; }
    if (c.kind !== 'prose') { flush(); return; }
    const t = maskInline(c.raw, true).trim();
    if (!cur) cur = { sec, start: i + 1, end: i + 1, text: '', raw: '', spans: [] };
    const st = cur.text.length ? cur.text.length + 1 : 0;
    cur.text += (cur.text ? ' ' : '') + t;
    cur.raw += c.raw + ' ';
    cur.spans.push({ line: i + 1, start: st, end: st + t.length });
    cur.end = i + 1;
  });
  flush();
  return out;
}

function lineAt(p, off) {
  for (const s of p.spans) if (off <= s.end) return s.line;
  return p.spans[p.spans.length - 1].line;
}

export function styleViolations(cls, chars, opts = {}) {
  const out = [];
  const paras = paragraphs(cls);

  // 1. 도입어 반복: 문단 연속, 문장 연속
  let streak = [];
  const emit = () => {
    if (streak.length >= C.openerParas) out.push(svio('STYLE_OPENER', streak[0].start, streak[streak.length - 1].end, clip(streak[0].text)));
    streak = [];
  };
  for (const p of paras) {
    const op = p.sents.length > 0 && OPEN.test(p.sents[0].text);
    if (op && streak.length && streak[streak.length - 1].sec === p.sec) streak.push(p);
    else { emit(); if (op) streak = [p]; }
    let run = 0;
    p.sents.forEach((s, k) => {
      run = OPEN.test(s.text) ? run + 1 : 0;
      if (run === C.openerSentences) out.push(svio('STYLE_OPENER', p.sents[k - run + 1].line, s.line, clip(p.sents[k - run + 1].text)));
    });
  }
  emit();

  for (const p of paras) {
    // 2. 빈 수식어 과밀
    for (const s of p.sents) {
      // 크게·더욱은 평범한 부사로도 쓰이므로 강한 수식어가 하나라도 함께 있을 때만 센다
      const strong = (s.text.match(FILL) || []).length;
      const n = strong + (s.text.match(WEAK) || []).length;
      if (strong >= 1 && n >= C.fillerPerSentence) out.push(svio('STYLE_FILLER', s.line, s.line, clip(s.text), s.text));
    }
    // 3. 구체성 결여
    if ([...p.text].length >= C.vagueMinChars && (p.text.match(BUZZ) || []).length >= C.vagueMinBuzz && !CONCRETE.test(p.raw)) {
      out.push(svio('STYLE_VAGUE', p.start, p.end, clip(p.text)));
    }
    // 4c. 문장 길이 변동계수
    const lens = p.sents.filter((s) => hasHangul(s.text)).map((s) => [...s.text].length);
    // 문장 길이 변동계수(STYLE_CV)는 따르다 문장이 나빠진 사례가 있어 옵션을 켠 CLI에서만 본다
    if (opts.cv && lens.length >= C.cvMinSentences) {
      const mean = lens.reduce((a, b) => a + b, 0) / lens.length;
      const sd = Math.sqrt(lens.reduce((a, b) => a + (b - mean) ** 2, 0) / lens.length);
      if (mean >= C.cvMinMean && sd / mean < C.cvMax) out.push(svio('STYLE_CV', p.start, p.end, `문장 ${lens.length}개 CV ${(sd / mean).toFixed(2)}`, clip(p.text)));
    }
    // 5. 대조 상투구
    for (const r of CONTRAST) {
      r.lastIndex = 0;
      const m = r.exec(p.text);
      if (m) out.push(svio('STYLE_CONTRAST', lineAt(p, m.index), lineAt(p, m.index), clip(m[0]), p.text));
    }
  }

  // 5. 문서 끝 상투구
  if (paras.length >= C.ending.minParas) {
    for (const p of paras.slice(-C.ending.lastParas)) {
      for (const r of ENDING) {
        r.lastIndex = 0;
        const m = r.exec(p.text);
        if (m) out.push(svio('STYLE_ENDING', lineAt(p, m.index), lineAt(p, m.index), clip(m[0]), p.text));
      }
    }
  }

  // 4a. 굵은 키워드 불릿 연속
  let run = [];
  let runHangul = false;
  const endRun = () => {
    if (run.length >= C.bulletRun && runHangul) out.push(svio('STYLE_BULLET', run[0], run[run.length - 1], clip(cls[run[0] - 1].raw)));
    run = [];
    runHangul = false;
  };
  cls.forEach((c, i) => {
    // 굵은 라벨 불릿은 라벨 언어와 상관없이 연속으로 센다. 한글 라벨이 하나라도 있어야 걸고, 영문 식별자만 있는 묶음(**limit**:, **p99**:)은 항목 설명이라 통과시킨다.
    const bl = c.kind === 'list' ? BULLET.exec(c.raw) : null;
    if (bl) { run.push(i + 1); if (hasHangul(bl[1])) runHangul = true; }
    else endRun();
  });
  endRun();

  // 4b. 3단 나열 밀도
  const hits = [];
  for (const p of paras) {
    for (const r of ENUMS) {
      r.lastIndex = 0;
      // 한글 없는 나열(p50·p95·p99, CPU·GPU·TPU)은 지표·식별자 목록이라 보지 않는다
      for (const m of p.text.matchAll(r)) if (hasHangul(m[0])) hits.push(svio('STYLE_ENUM', lineAt(p, m.index), lineAt(p, m.index), clip(m[0], 30), p.text));
    }
  }
  // 6. 피동 서술 밀도(1,000자당 perThousand회 초과)
  const pv = [];
  for (const p of paras) for (const m of p.text.matchAll(PASSIVE)) pv.push(svio('STYLE_PASSIVE', lineAt(p, m.index), lineAt(p, m.index), clip(m[0], 12), p.text));
  if (pv.length > (C.passive.perThousand * Math.max(chars, 1000)) / 1000) out.push(...pv);
  if (hits.length >= C.enumMin && (hits.length * 1000) / Math.max(chars, 1000) >= C.enumPerThousand) out.push(...hits);
  return out;
}
