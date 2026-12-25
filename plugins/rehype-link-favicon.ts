import type { RehypePlugin } from '@astrojs/markdown-remark';
import type { Element, Nodes, Parents, Root } from 'hast';
import { visit } from 'unist-util-visit';

import { getFaviconAttributes, getHost } from '../src/libs/favicon';
import { ensureFavicon, hasFavicon } from './favicon-store';

interface LinkFaviconOptions {
  shouldFetch: boolean;
}

const isStrong = (node: Nodes) =>
  node.type === 'element' && node.tagName === 'strong';

const isBoldLink = (link: Element, parent: Parents | undefined) =>
  (link.children.length === 1 && isStrong(link.children[0])) ||
  (parent?.children.length === 1 && isStrong(parent));

export const rehypeLinkFavicon: RehypePlugin<[LinkFaviconOptions]> =
  ({ shouldFetch }) =>
  async (tree: Root) => {
    const links: { node: Element; host: string }[] = [];
    visit(tree, 'element', (node, _index, parent) => {
      const { href } = node.properties;
      if (node.tagName !== 'a' || typeof href !== 'string') return;
      const host = getHost(href);
      if (host && isBoldLink(node, parent)) links.push({ node, host });
    });
    await Promise.all(
      links.map(async ({ node, host }) => {
        const isAvailable = shouldFetch
          ? await ensureFavicon(host)
          : hasFavicon(host);
        if (isAvailable) {
          Object.assign(node.properties, getFaviconAttributes(host));
        }
      }),
    );
  };
