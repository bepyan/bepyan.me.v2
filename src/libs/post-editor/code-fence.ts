interface CodeParts {
  open: string;
  info: string;
  code: string;
  close: string;
}

export const parseCode = (source: string): CodeParts | undefined => {
  const match = source.match(
    /^((`{3,}|~{3,})[ \t]*)([^\n]*)\n(?:([\s\S]*)\n)?([ \t]*\2[`~]*)$/,
  );
  if (!match) return undefined;
  return {
    open: match[1],
    info: match[3],
    code: match[4] ?? '',
    close: match[5],
  };
};

/** 본문에 바깥 펜스를 닫는 줄이 있으면 펜스를 그보다 길게 늘린다. */
export const formatCode = ({ open, info, code, close }: CodeParts): string => {
  const marker = open.trimEnd();
  // MDX는 들여쓰기 코드가 없어 4칸 이상 들여쓴 펜스도 블록을 닫는다
  const closers = code.matchAll(/^[ \t]*(`{3,}|~{3,})[ \t]*$/gm);
  const longest = Math.max(
    0,
    ...[...closers]
      .map((match) => match[1])
      .filter((fence) => fence[0] === marker[0])
      .map((fence) => fence.length),
  );
  const body = code ? `${code}\n` : '';
  if (longest < marker.length) return `${open}${info}\n${body}${close}`;
  const fence = marker[0].repeat(longest + 1);
  return `${fence}${open.slice(marker.length)}${info}\n${body}${fence}`;
};
