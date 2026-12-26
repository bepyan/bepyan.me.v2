import { mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { $ } from 'bun';
import { chromium } from 'playwright-core';

import { type Scene, scenes, type Stage } from './scenes';

const SLOWDOWN = 4;
const FPS = 60;
const SCALE = 2;

const { positionals, values } = parseArgs({
  args: Bun.argv.slice(2),
  allowPositionals: true,
  options: { url: { type: 'string', default: 'http://localhost:4321' } },
});
const [slug] = positionals;
const scene = scenes[slug];

if (!scene) {
  console.error(
    `사용법: bun .agents/skills/craft-video/scripts/record.ts <slug> [--url 개발서버주소]\nslug: ${Object.keys(scenes).join(', ')}`,
  );
  process.exit(1);
}

const outDir = join(tmpdir(), 'craft-record', slug);
const video = join(outDir, `${slug}.mp4`);
const sheet = join(outDir, `${slug}-sheet.png`);

const sleep = (ms: number) => Bun.sleep(ms);

const easeInOut = (t: number): number =>
  t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;

const createStage = async ({
  path,
  target,
  size,
  theme = 'light',
  cursor,
  lift = 0,
  css,
  setup,
}: Scene) => {
  const [width, height] = size;
  const browser = await chromium.launch({
    channel: 'chrome',
    args: [
      '--hide-scrollbars',
      // deviceScaleFactor만으로는 screencast가 1배 크기로 찍힌다
      `--force-device-scale-factor=${SCALE}`,
    ],
  });
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: SCALE,
    colorScheme: theme,
  });
  const page = await context.newPage();

  await page.addInitScript((slowdown) => {
    const now = performance.now.bind(performance);
    const dateNow = Date.now.bind(Date);
    const timeout = window.setTimeout.bind(window);
    const frame = window.requestAnimationFrame.bind(window);
    const startedAt = dateNow();

    performance.now = () => now() / slowdown;
    Date.now = () => startedAt + (dateNow() - startedAt) / slowdown;
    window.requestAnimationFrame = (callback) =>
      frame((time) => callback(time / slowdown));
    window.setTimeout = ((handler: TimerHandler, ms = 0, ...args: unknown[]) =>
      timeout(handler, ms * slowdown, ...args)) as typeof window.setTimeout;
  }, SLOWDOWN);

  await page.goto(new URL(path, values.url).href);
  const element = page.locator(target).last();
  await element.waitFor({ timeout: 15_000 });
  await sleep(3000);
  await setup?.(page);

  const cdp = await context.newCDPSession(page);
  await cdp.send('Animation.enable');
  await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 / SLOWDOWN });

  await element.evaluate(
    (node, { css, lift, hasCursor }) => {
      node.classList.add('craft-stage');

      const style = document.createElement('style');
      style.textContent = `
        html { scroll-behavior: auto !important; }
        body * { visibility: hidden; }
        .craft-stage, .craft-stage *,
        [role=dialog], [role=dialog] *, [data-state] { visibility: visible; }
        [role=dialog] button { outline: none !important; }
        astro-dev-toolbar { display: none !important; }
        #craft-cursor {
          position: fixed; top: 0; left: 0; z-index: 99999;
          width: 20px; pointer-events: none;
        }
        ${css}
      `;
      document.head.append(style);

      const spacer = document.createElement('div');
      spacer.style.height = '100vh';
      document.body.append(spacer);

      if (hasCursor) {
        document.documentElement.insertAdjacentHTML(
          'beforeend',
          '<svg id="craft-cursor" viewBox="0 0 20 24"><path d="M2 1v18l5-4.5 3 7 3-1.3-3-6.8h7z" fill="#000" stroke="#fff" stroke-width="1.5"/></svg>',
        );
        const cursor = document.getElementById('craft-cursor')!;
        window.addEventListener(
          'mousemove',
          ({ clientX, clientY }) => {
            cursor.style.transform = `translate(${clientX - 2}px, ${clientY - 1}px)`;
          },
          true,
        );
      }

      const { top, height } = node.getBoundingClientRect();
      window.scrollTo(
        0,
        window.scrollY + top + height / 2 - window.innerHeight / 2 + lift,
      );
    },
    { css: css ?? '', lift, hasCursor: !!cursor },
  );

  let current = cursor ?? [0.5, 0.5];
  const point = async (to: [number, number]) => {
    current = to;
    await page.mouse.move(to[0] * width, to[1] * height);
  };
  const animate = async (
    ms: number,
    step: (progress: number) => Promise<void>,
  ) => {
    const startedAt = performance.now();
    let progress = 0;
    while (progress < 1) {
      progress = Math.min(1, (performance.now() - startedAt) / (ms * SLOWDOWN));
      await step(progress);
      await sleep(6);
    }
  };

  if (cursor) await point(cursor);

  const stage: Stage = {
    page,
    wait: (ms) => sleep(ms * SLOWDOWN),
    follow: (path, ms, [from, to] = [0, 1]) =>
      animate(ms, (progress) => point(path(from + (to - from) * progress))),
    move: async (to, ms = 650) => {
      const from = current;
      await animate(ms, (progress) => {
        const t = easeInOut(progress);
        return point([
          from[0] + (to[0] - from[0]) * t,
          from[1] + (to[1] - from[1]) * t,
        ]);
      });
    },
    click: async (target) => {
      const box = await target.boundingBox();
      if (!box) throw new Error('누를 요소가 화면에 없습니다.');

      await stage.move([
        (box.x + box.width / 2) / width,
        (box.y + box.height / 2) / height,
      ]);
      await stage.wait(100);
      await page.mouse.down();
      await stage.wait(90);
      await page.mouse.up();
    },
    scroll: (distance, ms) =>
      element.evaluate(
        (node, { distance, ms }) => {
          const area = node.querySelector<HTMLElement>('.overflow-y-auto')!;
          const startedAt = performance.now();
          return new Promise<void>((resolve) => {
            const step = () => {
              const t = Math.min(1, (performance.now() - startedAt) / ms);
              area.scrollTop = (distance * (1 - Math.cos(2 * Math.PI * t))) / 2;
              if (t < 1) requestAnimationFrame(step);
              else resolve();
            };
            step();
          });
        },
        { distance, ms },
      ),
  };

  return { browser, cdp, stage };
};

await rm(outDir, { recursive: true, force: true });
await mkdir(join(outDir, 'ticks'), { recursive: true });

const { browser, cdp, stage } = await createStage(scene);
await sleep(1200);
await scene.warmUp?.(stage);

const capturedAt: number[] = [];
const writes: Promise<void>[] = [];
cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
  capturedAt.push(metadata.timestamp!);
  writes.push(
    writeFile(
      join(outDir, `${capturedAt.length}.jpg`),
      Buffer.from(data, 'base64'),
    ),
  );
  cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
});

await cdp.send('Page.startScreencast', {
  format: 'jpeg',
  quality: 95,
  maxWidth: scene.size[0] * SCALE,
  maxHeight: scene.size[1] * SCALE,
});
const startedAt = Date.now() / 1000;
await scene.run(stage);
const seconds = (Date.now() / 1000 - startedAt) / SLOWDOWN;
await cdp.send('Page.stopScreencast');
await browser.close();
await Promise.all(writes);

// ffmpeg concat은 이미지의 표시 시각을 25fps 단위로 반올림하므로 칸마다 프레임을 직접 고른다
const tickCount = Math.round(seconds * FPS);
let picked = 0;
for (let tick = 0; tick < tickCount; tick++) {
  const time = startedAt + (tick * SLOWDOWN) / FPS;
  while (capturedAt[picked + 1] <= time) picked++;
  await symlink(
    `../${picked + 1}.jpg`,
    join(outDir, 'ticks', `${String(tick).padStart(5, '0')}.jpg`),
  );
}

await $`ffmpeg -v error -y -framerate ${FPS} -i ${join(outDir, 'ticks', '%05d.jpg')} -c:v libx264 -crf 10 -pix_fmt yuv420p ${video}`;
await $`ffmpeg -v error -y -i ${video} -vf ${`fps=${15 / seconds},scale=400:-2,tile=5x3`} -frames:v 1 ${sheet}`;

console.log(`✦ 받은 화면 ${capturedAt.length}장 → ${tickCount}칸`);
console.log(`✦ 원본 ${video}`);
console.log(`✦ 장면 모음 ${sheet}`);
console.log(
  `✧ 확인 후: bun .agents/skills/craft-video/scripts/convert.ts ${slug} ${video}`,
);
