export const FRONTMATTER = /^---\n[\s\S]*?\n---(?=\n|$)/;

/** Astro가 프론트매터를 같은 길이의 공백으로 바꿔 컴파일하므로 본문의 해시와 전체 길이로 원문을 식별한다. */
export const getSourceVersion = (source: string): string => {
  const body = source.replace(FRONTMATTER, '').trim();
  let hash = 5381;
  for (let i = 0; i < body.length; i++) {
    hash = (hash * 33) ^ body.charCodeAt(i);
  }
  return `${source.length}-${(hash >>> 0).toString(36)}`;
};
