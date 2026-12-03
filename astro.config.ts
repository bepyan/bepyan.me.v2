import { unified } from '@astrojs/markdown-remark';
import mdx from '@astrojs/mdx';
import react from '@astrojs/react';
import svelte from '@astrojs/svelte';
import {
  transformerMetaHighlight,
  transformerMetaWordHighlight,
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
import { slideEditor } from './plugins/slide-editor';
import { transformerFragment } from './plugins/transformer-fragment';
import { SITE } from './src/consts';

export default defineConfig({
  site: SITE.site,
  output: 'static',
  redirects: {
    '/slides': '/writing',
    '/en/slides': '/en/writing',
  },
  vite: {
    plugins: [tailwindcss(), slideEditor()],
  },
  markdown: {
    processor: unified({
      remarkPlugins: [remarkBreaks],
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
      ],
    }),
  },
  integrations: [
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
