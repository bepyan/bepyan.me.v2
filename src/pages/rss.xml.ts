import rss from '@astrojs/rss';
import type { APIContext } from 'astro';

import { SITE } from '~/consts';
import { getPostInfoList } from '~/libs/mdx';

export async function GET(context: APIContext) {
  const posts = await getPostInfoList('all');

  return rss({
    title: SITE.title,
    description: SITE.description,
    site: context.site ?? SITE.site,
    trailingSlash: false,
    items: posts.map((post) => ({
      ...post,
      pubDate: new Date(post.date),
      link: post.href,
    })),
  });
}
