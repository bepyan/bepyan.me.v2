import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type { AstroIntegration } from 'astro';
import { parseHTML } from 'linkedom';

import { extractPreview } from '../src/libs/link-preview/extract';
import {
  isPostPath,
  toPreviewPath,
  trimSlash,
} from '../src/libs/link-preview/shared';

const toDocument = (preview: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><meta name="robots" content="noindex"></head><body>${preview}</body></html>`;

/** 글 링크 미리보기가 받을 본문 조각을 빌드된 글 HTML에서 뽑아 저장한다. */
export const linkPreview = (): AstroIntegration => {
  let site = 'http://localhost';

  const writePreview = async (root: string, pathname: string) => {
    const page = path.join(root, pathname, 'index.html');
    const { document } = parseHTML(await fs.readFile(page, 'utf8'));
    const preview = extractPreview(document, new URL(pathname, site));
    if (!preview) throw new Error(`글 본문을 찾지 못했습니다: ${pathname}`);

    const file = path.join(root, toPreviewPath(pathname));
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, toDocument(preview));
  };

  return {
    name: 'link-preview',
    hooks: {
      'astro:config:done': ({ config }) => {
        site = config.site ?? site;
      },
      'astro:build:done': async ({ dir, pages, logger }) => {
        const root = fileURLToPath(dir);
        const posts = pages
          .map((page) => trimSlash(`/${page.pathname}`))
          .filter(isPostPath);
        await Promise.all(posts.map((post) => writePreview(root, post)));
        logger.info(`미리보기 ${posts.length}개 생성`);
      },
    },
  };
};
