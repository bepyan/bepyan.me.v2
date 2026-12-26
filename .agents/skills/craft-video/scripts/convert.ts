import { stat } from 'node:fs/promises';
import { parseArgs } from 'node:util';

import { $ } from 'bun';
import sharp from 'sharp';

const OUT_DIR = 'public/craft';
const WIDTH = 960;
const MAX_FPS = 60;
const SIZE_LIMIT = 1.5 * 1024 * 1024;

const { positionals, values } = parseArgs({
  args: Bun.argv.slice(2),
  allowPositionals: true,
  options: {
    start: { type: 'string' },
    duration: { type: 'string' },
  },
});
const [slug, input] = positionals;

if (!slug || !input) {
  console.error(
    '사용법: bun .agents/skills/craft-video/scripts/convert.ts <slug> <녹화파일> [--start 초] [--duration 초]',
  );
  process.exit(1);
}

const video = `${OUT_DIR}/${slug}.mp4`;
const poster = `${OUT_DIR}/${slug}.webp`;
const trim = [
  ...(values.start ? ['-ss', values.start] : []),
  ...(values.duration ? ['-t', values.duration] : []),
];

await $`mkdir -p ${OUT_DIR}`;
await $`ffmpeg -v error -y ${trim} -i ${input} -an -vf scale=${WIDTH}:-2:flags=lanczos -fpsmax ${MAX_FPS} -c:v libx264 -preset veryslow -crf 26 -pix_fmt yuv420p -movflags +faststart ${video}`;

const frame =
  await $`ffmpeg -v error -i ${video} -frames:v 1 -f image2pipe -c:v png -`.arrayBuffer();
await sharp(Buffer.from(frame)).webp({ quality: 80 }).toFile(poster);

for (const path of [video, poster]) {
  const { size } = await stat(path);
  console.log(`✦ ${path} ${(size / 1024).toFixed(0)}KB`);
  if (size > SIZE_LIMIT) {
    console.warn('✧ 1.5MB를 넘습니다. 길이를 줄이는 것이 좋습니다.');
  }
}
