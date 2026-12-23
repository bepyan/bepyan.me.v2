type CharKind = 'word' | 'space' | 'punctuation' | 'code';

export const getCharKind = (char: string): CharKind => {
  if (/\s/.test(char)) return 'space';
  return /[\p{L}\p{N}\p{M}]/u.test(char) ? 'word' : 'punctuation';
};

/** remark-smartypants의 기본 규칙과 같은 방향으로 따옴표를 고른다. */
const getSmartQuote = (
  quote: string,
  previous: CharKind | undefined,
  next: CharKind | undefined,
  afterNext: CharKind | undefined,
) => {
  const [open, close] = quote === '"' ? '“”' : '‘’';
  if (next === 'punctuation' && afterNext !== 'word') return close;
  if ((previous === 'space' || previous === 'punctuation') && next === 'word') {
    return open;
  }
  if (previous === 'word' || previous === 'code') return close;
  return !next || next === 'space' ? close : open;
};

export interface VisibleChar {
  char: string;
  pos: number;
  kind: CharKind;
}

export const addSmartPunctuation = (
  chars: VisibleChar[],
  replace: (from: number, to: number, text: string) => void,
): void => {
  for (let i = 0; i < chars.length; i++) {
    const { char, pos, kind } = chars[i];
    if (kind !== 'punctuation') continue;
    if (char === "'" && chars[i + 1]?.char === "'") {
      replace(pos, pos + 2, '”');
      i++;
      continue;
    }
    const isSentenceEnd = /[.?!]/.test(chars[i - 1]?.char ?? '');
    if (char === '"' && isSentenceEnd) {
      replace(pos, pos + 1, '”');
      continue;
    }
    if (char === '"' || char === "'") {
      replace(
        pos,
        pos + 1,
        getSmartQuote(
          char,
          chars[i - 1]?.kind,
          chars[i + 1]?.kind,
          chars[i + 2]?.kind,
        ),
      );
      continue;
    }
    if (char !== '.' && char !== '-') continue;
    let length = 1;
    while (
      chars[i + length]?.char === char &&
      chars[i + length].pos === pos + length &&
      chars[i + length].kind === 'punctuation'
    ) {
      length++;
    }
    if (char === '.' && length >= 3) replace(pos, pos + length, '…');
    if (char === '-' && length === 2) replace(pos, pos + length, '—');
    i += length - 1;
  }
};
