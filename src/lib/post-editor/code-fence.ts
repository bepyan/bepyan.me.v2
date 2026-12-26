import { createProcessor } from '@mdx-js/mdx';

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

const parser = createProcessor();

/** 닫히지 않은 펜스는 문법 오류 없이 뒤따르는 글까지 코드로 만든다. */
export const closeOpenFence = (text: string): string => {
  let last;
  try {
    last = parser.parse(text).children.at(-1);
  } catch {
    // 문법 오류는 서버가 저장을 거부하며 알린다
    return text;
  }
  if (last?.type !== 'code') return text;
  const [first, ...rest] = text
    .slice(last.position!.start.offset)
    .trim()
    .split('\n');
  const fence = first.match(/^(`{3,}|~{3,})/)?.[1];
  if (!fence) return text;
  const end = rest.at(-1)?.trim() ?? '';
  const isClosed =
    end.length >= fence.length && end === fence[0].repeat(end.length);
  return isClosed ? text : `${text}\n${fence}`;
};
