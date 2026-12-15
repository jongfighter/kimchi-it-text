// 억제 키워드 컴파일과 검사. ASCII 키워드는 단어 단위로, "re:"로 시작하면 정규식 그대로 쓴다.
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function compileKeywords(list = []) {
  return list.map((k) => {
    let src;
    let flags = 'u';
    if (k.startsWith('re:')) src = k.slice(3);
    else if (/^[\x20-\x7e]+$/.test(k)) {
      src = `(?<![A-Za-z0-9])${esc(k)}(?![A-Za-z0-9])`;
      if (!(k === k.toUpperCase() && k.length <= 3)) flags += 'i';
    } else src = esc(k);
    return { win: new RegExp(src, flags), before: new RegExp(`(?:${src})\\s?$`, flags), after: new RegExp(`^\\s?(?:${src})`, flags) };
  });
}

export const inWindow = (kws, s) => kws.some((k) => k.win.test(s));

// 매칭 바로 앞뒤(공백 한 칸 이내)에 키워드가 붙은 복합어인가
export function adjacentTo(kws, line, s, e) {
  const b = line.slice(Math.max(0, s - 20), s);
  const a = line.slice(e, e + 20);
  return kws.some((k) => k.before.test(b) || k.after.test(a));
}
