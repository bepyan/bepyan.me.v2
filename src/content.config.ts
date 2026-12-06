import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { defineCollection } from 'astro:content';

// frontmatter 시각은 KST로 적지만 YAML은 타임존 없는 timestamp를 UTC로 해석한다
const kstDate = z.coerce
  .date()
  .transform((date) => new Date(date.getTime() - 9 * 60 * 60 * 1000));

const postCollection = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/post' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    date: kstDate,
    updatedDate: kstDate.optional(),
    tags: z.array(z.string()).optional(),
    draft: z.boolean().optional(),
  }),
});

export const collections = {
  post: postCollection,
};
