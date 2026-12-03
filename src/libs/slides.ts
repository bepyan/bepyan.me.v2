import { getLangFromSlug, type Language, translatePath } from './i18n';

export type SlideMeta = {
  title: string;
  date: Date;
  /** 발표 행사명 */
  event?: string;
  description?: string;
};

export type SlideInfo = SlideMeta & {
  slug: string;
  href: string;
  lang: Language;
};

// 발표 자료마다 src/pages/slides/<slug>/_meta.ts 에서 default export
// 영어판은 src/pages/en/slides/<slug>/_meta.ts
const metaModules = import.meta.glob<{ default: SlideMeta }>(
  ['/src/pages/slides/*/_meta.ts', '/src/pages/en/slides/*/_meta.ts'],
  { eager: true },
);

const toSlideInfo = ([path, module]: [
  string,
  { default: SlideMeta },
]): SlideInfo => {
  const slug = path.split('/').at(-2)!;
  const meta = module.default;
  const lang = getLangFromSlug(path);

  if (!meta?.title || !(meta.date instanceof Date)) {
    throw new Error(`[slides] ${path}: title, date 필드가 필요합니다.`);
  }

  return {
    ...meta,
    slug,
    href: translatePath(`/slides/${slug}`, lang),
    lang,
  };
};

export const getSlideList = (): SlideInfo[] =>
  Object.entries(metaModules)
    .map(toSlideInfo)
    .sort((a, b) => b.date.valueOf() - a.date.valueOf());
