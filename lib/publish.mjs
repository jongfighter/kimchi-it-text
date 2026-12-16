// 게시 본문의 플랫폼 서식 검사(ERROR): Confluence의 mermaid, Notion의 허용되지 않은 HTML.
// 태그를 지우기 전의 원문 문자열로 검사한다. ADF는 JSON 객체나 JSON 문자열로 올 수 있어 평평하게 만들기 전에 해석한다.
import { FORMAT, fv } from './format.mjs';

const NOTION = new Set(FORMAT.notionTags);
const HTML = new Set(FORMAT.htmlTags);

export const isAdf = (v) => !!v && typeof v === 'object' && !Array.isArray(v) && v.type === 'doc' && Array.isArray(v.content);

export function parseAdf(s) {
  const t = s.trim();
  if (t[0] !== '{' || !t.includes('"doc"')) return null;
  try { const j = JSON.parse(t); return isAdf(j) ? j : null; } catch { return null; }
}

// ADF -> 마크다운 비슷한 글. 코드 블록은 울타리로 바꿔 코드 마스킹을 받게 하고, strong 표식은 **로 남긴다. 언어는 ctx.langs에 모은다.
export function flattenAdf(doc, ctx) {
  const walk = (n, depth = 0) => {
    if (!n || typeof n !== 'object') return '';
    const kids = () => (n.content || []).map((c) => walk(c, depth + 1)).join('');
    switch (n.type) {
      case 'text': {
        let t = n.text || '';
        const marks = (n.marks || []).map((m) => m.type);
        if (marks.includes('code')) t = `\`${t}\``;
        if (marks.includes('strong')) t = `**${t}**`;
        return t;
      }
      case 'codeBlock': {
        const lang = String((n.attrs && n.attrs.language) || '').toLowerCase();
        ctx.langs.push(lang);
        return `\n\`\`\`${lang}\n${kids()}\n\`\`\`\n`;
      }
      case 'heading': return `\n${'#'.repeat((n.attrs && n.attrs.level) || 1)} ${kids()}\n`;
      case 'paragraph': return `${kids()}\n\n`;
      case 'listItem': return `- ${kids().trim()}\n`;
      case 'hardBreak': return '\n';
      case 'emoji': return (n.attrs && (n.attrs.text || n.attrs.shortName)) || '';
      case 'status': case 'mention': return (n.attrs && n.attrs.text) || '';
      case 'inlineCard': case 'blockCard': return (n.attrs && n.attrs.url) || '';
      case 'tableCell': case 'tableHeader': return `${kids().trim()} | `;
      case 'tableRow': return `${kids()}\n`;
      default: return kids();
    }
  };
  return walk(doc).trim();
}

const CONF_MERMAID = [
  /^[ \t]*(?:`{3,}|~{3,})[ \t]*mermaid\b/im, // 마크다운 울타리
  /<ac:parameter[^>]*ac:name=["']language["'][^>]*>\s*mermaid\s*</i, // storage 코드 매크로
  /<ac:structured-macro[^>]*ac:name=["']mermaid/i, // 별도 mermaid 매크로
  /\{code(?::[^}]*)?\b(?:language=)?mermaid\b[^}]*\}|\{mermaid\b[^}]*\}/i, // 위키 마크업
];

export function confluenceMermaid(raw, langs = []) {
  return langs.includes('mermaid') || CONF_MERMAID.some((re) => re.test(raw));
}

// 코드(울타리·인라인), 이스케이프(\<, &lt;), 자동 링크를 지운 뒤 허용 목록 밖의 HTML 태그 이름을 모은다.
export function notionBadTags(raw) {
  const s = raw
    .replace(/^[ \t]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:\n[ \t]*\1[ \t]*(?:\n|$)|$)/gm, ' ')
    .replace(/(`+)[^`\n]*?\1/g, ' ')
    .replace(/\\</g, ' ')
    .replace(/&lt;|&#60;|&#x3c;/gi, ' ')
    .replace(/<(?:https?|mailto|ftp):[^>\s]*>|<[^<>\s@]+@[^<>\s]+>/gi, ' ');
  const bad = new Set();
  for (const m of s.matchAll(/<\/?([A-Za-z][\w-]*)(?=[\s/>])[^<>]*>/g)) {
    if (m[1] !== m[1].toLowerCase()) continue;
    const name = m[1];
    if (HTML.has(name) && !NOTION.has(name)) bad.add(name);
  }
  return [...bad];
}

// 도구 이름으로 플랫폼을 나눈다. Jira는 mermaid를 막지 않는다.
export const platformOf = (toolName) => (/confluence/i.test(toolName) ? 'confluence' : /jira/i.test(toolName) ? 'jira' : /notion/i.test(toolName) ? 'notion' : '');

export function publishFormat(platform, raws, langs) {
  const out = [];
  if (platform === 'confluence' && (langs.includes('mermaid') || raws.some((r) => confluenceMermaid(r)))) {
    out.push(fv('PUB_CONFLUENCE_MERMAID', 1, 'mermaid', 'mermaid'));
  }
  if (platform === 'notion') {
    const tags = [...new Set(raws.flatMap(notionBadTags))];
    if (tags.length) out.push(fv('PUB_NOTION_HTML', 1, tags.slice(0, 4).map((t) => `<${t}>`).join(' '), tags.join(',')));
  }
  return out;
}
