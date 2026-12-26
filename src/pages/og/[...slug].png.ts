import type { APIContext } from 'astro';

import { getPostCollection } from '~/lib/mdx';
import { generateOgImage } from '~/lib/og-image';
import { formatDate } from '~/lib/utils';

const posts = await getPostCollection();

export function getStaticPaths() {
  return posts.map((post) => ({
    params: { slug: post.id },
  }));
}

export async function GET(ctx: APIContext) {
  const post = posts.find((post) => post.id === ctx.params.slug);
  if (!post) return ctx.rewrite('/404');

  const ogImage = await generateOgImage({
    title: post.data.title,
    desc: formatDate(post.data.date, 'MMM dd, yyyy'),
  });

  return new Response(ogImage, {
    status: 200,
    headers: {
      'Content-Type': 'image/png',
    },
  });
}
