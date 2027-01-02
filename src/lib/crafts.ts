import { readFile } from 'node:fs/promises';

import { type Language, translatePath } from '~/lib/i18n';
import {
  getImagePlaceholder,
  type ImagePlaceholder,
} from '~/lib/image-placeholder';
import { getPostInfoList, sortDateDesc } from '~/lib/mdx';

type Craft = {
  slug: string;
  title: string;
  description: string;
  date: Date;
  /** src/pages/craft/<slug>/index.astro 상세 페이지 유무 */
  detail?: true;
  url?: string;
  post?: { slug: string; anchor?: Partial<Record<Language, string>> };
  caption?: {
    position?: 'top' | 'bottom';
    color?: 'black' | 'white';
  };
};

export type CraftInfo = Craft & {
  link?: { href: string; isExternal?: boolean };
};

export type CraftPoster = ImagePlaceholder & { src: string };

const crafts: Craft[] = [
  {
    slug: 'blur-placeholder',
    title: 'Blur Placeholder',
    description: 'A 4×4 pixel preview, blurred until the image loads.',
    date: new Date('2027-01-01'),
    post: { slug: 'blur-placeholder', anchor: { ko: '완성', en: 'result' } },
  },
  {
    slug: 'progressive-blur',
    title: 'Progressive Blur',
    description: 'An iOS-style soft scroll edge built with layered blurs.',
    date: new Date('2026-12-06'),
    post: { slug: 'progressive-blur', anchor: { ko: '완성', en: 'result' } },
  },
  {
    slug: 'liquid-glass-button',
    title: 'Liquid Glass Button',
    description:
      'A floating glass button with inset shadows and an SVG refraction filter.',
    date: new Date('2026-12-03'),
    post: {
      slug: 'liquid-glass-button',
      anchor: { ko: '글-위에-띄워-보기', en: 'floating-over-a-post' },
    },
  },
  {
    slug: 'cursor-effect',
    title: 'Cursor Effect',
    description: 'Three dots trailing the cursor at different speeds.',
    date: new Date('2025-08-16'),
    post: { slug: 'cursor-effect', anchor: { ko: 'tv-sy-스타일-구현하기' } },
  },
  {
    slug: 'bottom-drawer',
    title: 'Bottom Drawer',
    description: 'A bottom drawer with framer-motion.',
    date: new Date('2024-06-04'),
    detail: true,
  },
  {
    slug: 'dynamic-mail',
    title: 'Dynamic Mail',
    description: 'A button that morphs into an invitation card.',
    date: new Date('2024-06-03'),
    post: { slug: 'animations-on-the-web', anchor: { ko: 'demo' } },
  },
  {
    slug: 'r3f-bubble',
    title: 'R3F Bubble',
    description: 'A simple example of react-three-fiber with rapier.',
    date: new Date('2024-01-05'),
    detail: true,
    caption: { color: 'white' },
  },
];

const getPostHref = async (
  { slug, anchor }: NonNullable<Craft['post']>,
  lang: Language,
): Promise<string> => {
  const posts = await getPostInfoList();
  const findByLang = (target: Language) =>
    posts.find((p) => p.href === translatePath(`/post/${slug}`, target));
  const found = findByLang(lang) ?? findByLang('ko');

  if (!found) throw new Error(`[crafts] '${slug}' 글을 찾지 못했습니다.`);

  const id = anchor?.[found.lang];
  return id ? `${found.href}#${id}` : found.href;
};

const getLink = async (
  { slug, detail, url, post }: Craft,
  lang: Language,
): Promise<CraftInfo['link']> => {
  if (detail) return { href: `/craft/${slug}` };
  if (url) return { href: url, isExternal: true };
  if (post) return { href: await getPostHref(post, lang) };
  return undefined;
};

export const getCraftList = async (lang: Language): Promise<CraftInfo[]> => {
  const list = await Promise.all(
    crafts.map(async (craft) => ({
      ...craft,
      link: await getLink(craft, lang),
    })),
  );
  return list.sort(sortDateDesc);
};

export const getCraft = (slug: string): Craft => {
  const craft = crafts.find((c) => c.slug === slug);
  if (!craft) throw new Error(`[crafts] '${slug}' craft가 없습니다.`);

  return craft;
};

export const getCraftPoster = async (slug: string): Promise<CraftPoster> => {
  const src = `/craft/${slug}.webp`;
  return {
    src,
    ...(await getImagePlaceholder(await readFile(`public${src}`))),
  };
};
