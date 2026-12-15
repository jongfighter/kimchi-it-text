// 문체 혼용 검사: 본문(산문) 문장의 종결 어미로 합니다체와 한다체를 센다. 적게 쓴 쪽 문장을 한 건으로 묶어 보고한다.
// 제목·표·인용·코드는 보지 않는다. 목록 항목은 한 문장씩 세되 명사형 종결 항목은 세지 않는다. 인사말과 맺음 요청(~해 주세요, ~바랍니다)은 세지 않는다.
import { maskInline, stripPrefix } from './text.mjs';

const CLOSING = /(?:주시기\s*바랍니다|바랍니다|부탁\s*드립니다|부탁합니다|부탁해요|안녕하세요|안녕하십니까|수고하세요|감사합니다|감사드립니다|고맙습니다|죄송합니다)$/;
const QUOTED = /“[^”]*”|"[^"]*"|‘[^’]*’|「[^」]*」|『[^』]*』/g;
const MIN_SENTENCES = 3;

// 'formal'(합니다체) | 'plain'(한다체) | null
export function registerOf(sentence) {
  let t = sentence.trim();
  if (/^["“‘'「『]/.test(t)) return null; // 인용 문장
  t = t.replace(QUOTED, '').replace(/[\s"'”’)\]」』.!?~…。:;]+$/g, '').trim();
  if (!t || CLOSING.test(t)) return null;
  if (/(?:(?<!아)니다|니까|세요|십시오|시오)$/.test(t)) return 'formal';
  const m = /([가-힣])시다$/.exec(t);
  if (m && ((m[1].charCodeAt(0) - 0xac00) % 28 === 17 || m[1] === '읍')) return 'formal'; // ㅂ시다(합시다·봅시다·갑시다)
  if (/다$/.test(t)) return 'plain';
  return null;
}

export function registerViolations(cls, vio, rule) {
  const sents = [];
  let para = null;
  const flush = () => {
    if (!para) return;
    let from = 0;
    for (const part of para.text.split(/(?<=[.!?])\s+/)) {
      const idx = para.text.indexOf(part, from);
      from = idx + part.length;
      const r = registerOf(part);
      if (!r) continue;
      let line = para.spans[para.spans.length - 1].line;
      for (const s of para.spans) if (idx <= s.end) { line = s.line; break; }
      sents.push({ r, line });
    }
    para = null;
  };
  cls.forEach((c, i) => {
    if (c.kind === 'list') { // 명사형으로 끝나는 항목은 registerOf가 null을 돌려 세지 않는다
      flush();
      const r = registerOf(stripPrefix('list', maskInline(c.raw, true)));
      if (r) sents.push({ r, line: i + 1 });
      return;
    }
    if (c.kind !== 'prose') { flush(); return; }
    const t = maskInline(c.raw, true).trim();
    if (!para) para = { text: '', spans: [] };
    const start = para.text.length ? para.text.length + 1 : 0;
    para.text += (para.text.length ? ' ' : '') + t;
    para.spans.push({ line: i + 1, start, end: start + t.length });
  });
  flush();
  if (sents.length < MIN_SENTENCES) return [];
  const n = { formal: 0, plain: 0 };
  for (const s of sents) n[s.r]++;
  if (!n.formal || !n.plain) return [];
  const minor = n.formal < n.plain ? 'formal' : n.plain < n.formal ? 'plain' : (sents[0].r === 'formal' ? 'plain' : 'formal');
  const lines = [...new Set(sents.filter((s) => s.r === minor).map((s) => s.line))];
  const name = minor === 'formal' ? '합니다체' : '한다체';
  return [vio(rule, lines[0], `${name} ${lines.length}줄`, { lineEnd: lines[lines.length - 1], lines, ctx: `${name} ${lines.length}줄 (${lines.join(', ')})` })];
}
