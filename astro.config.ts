import { unified } from '@astrojs/markdown-remark';
import mdx from '@astrojs/mdx';
import react from '@astrojs/react';
import svelte from '@astrojs/svelte';
import {
  transformerMetaHighlight,
  transformerNotationDiff,
  transformerNotationErrorLevel,
  transformerNotationFocus,
  transformerNotationHighlight,
} from '@shikijs/transformers';
import { transformerTwoslash } from '@shikijs/twoslash';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';
import rehypeAutolinkHeadings from 'rehype-autolink-headings';
import rehypeExternalLinks from 'rehype-external-links';
import rehypeSlug from 'rehype-slug';
import remarkBreaks from 'remark-breaks';
import { createTwoslasher as createTwoslasherESLint } from 'twoslash-eslint';

import myESLintConfig from './eslint.config';
import { faviconServer } from './plugins/favicon-store';
import { linkPreview } from './plugins/link-preview';
import { postEditor } from './plugins/post-editor';
import { rehypeLinkFavicon } from './plugins/rehype-link-favicon';
import { remarkSourcePosition } from './plugins/remark-source-position';
import { slideEditor } from './plugins/slide-editor';
import { transformerFragment } from './plugins/transformer-fragment';
import { transformerMetaWordHighlight } from './plugins/transformer-meta-word-highlight';
import { SITE } from './src/consts';

export default defineConfig({
  site: SITE.site,
  output: 'static',
  redirects: {
    '/slides': '/writing',
    '/en/slides': '/en/writing',
    '/craft/liquid-glass-button': '/post/liquid-glass-button#글-위에-띄워-보기',
  },
  vite: {
    plugins: [tailwindcss(), slideEditor(), postEditor(), faviconServer()],
  },
  markdown: {
    processor: unified({
      remarkPlugins: [
        remarkBreaks,
        ...(process.argv.includes('dev') ? [remarkSourcePosition] : []),
      ],
      rehypePlugins: [
        rehypeSlug,
        [
          rehypeAutolinkHeadings,
          {
            behavior: 'wrap',
            properties: {
              className: ['anchor'],
            },
          },
        ],
        [
          rehypeExternalLinks,
          {
            properties: {
              class: 'external-link',
            },
            target: '_blank',
            rel: ['noopener noreferrer'],
          },
        ],
        [rehypeLinkFavicon, { shouldFetch: process.argv.includes('dev') }],
      ],
    }),
  },
  integrations: [
    linkPreview(),
    react(),
    svelte(),
    mdx({
      syntaxHighlight: 'shiki',
      shikiConfig: {
        theme: 'css-variables',
        transformers: [
          transformerTwoslash({
            explicitTrigger: true,
          }),
          transformerTwoslash({
            explicitTrigger: /\beslint\b/,
            twoslasher: createTwoslasherESLint({
              eslintConfig: myESLintConfig as [],
            }),
          }),
          transformerNotationHighlight(),
          transformerNotationDiff(),
          transformerNotationFocus(),
          transformerNotationErrorLevel(),
          transformerMetaHighlight(),
          transformerMetaWordHighlight(),
          transformerFragment(),
        ],
      },
    }),
  ],
});
