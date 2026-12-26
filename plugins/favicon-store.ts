import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import sharp from 'sharp';
import type { Plugin } from 'vite';

import { SITE } from '../src/consts';

const FAVICON_DIR = fileURLToPath(
  new URL('../public/favicons/', import.meta.url),
);
const ICON_SIZE = 64;
const FETCH_TIMEOUT = 3000;

const pending = new Map<string, Promise<boolean>>();

const getPath = (host: string) => `${FAVICON_DIR}${host}.png`;

const isFetchable = (host: string) =>
  /\.[a-z][a-z\d-]*$/.test(host) && host !== new URL(SITE.site).hostname;

const isInvisibleOnDark = async (icon: Buffer) => {
  const data = await sharp(icon).ensureAlpha().raw().toBuffer();
  let opaque = 0;
  let bright = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    opaque += 1;
    if (Math.max(data[i], data[i + 1], data[i + 2]) > 96) bright += 1;
  }
  return opaque < data.length / 4 && bright < opaque * 0.02;
};

const toIcon = async (source: ArrayBuffer) => {
  const icon = await sharp(source)
    .resize(ICON_SIZE, ICON_SIZE, { fit: 'contain', background: 'transparent' })
    .png()
    .toBuffer();
  if (!(await isInvisibleOnDark(icon))) return icon;

  const padding = ICON_SIZE / 8;
  return sharp(icon)
    .resize(ICON_SIZE - padding * 2)
    .extend({
      top: padding,
      bottom: padding,
      left: padding,
      right: padding,
      background: 'transparent',
    })
    .flatten({ background: 'white' })
    .png()
    .toBuffer();
};

const download = async (host: string) => {
  try {
    const res = await fetch(
      `https://www.google.com/s2/favicons?domain=${host}&sz=${ICON_SIZE}`,
      { signal: AbortSignal.timeout(FETCH_TIMEOUT) },
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const icon = await toIcon(await res.arrayBuffer());
    await mkdir(FAVICON_DIR, { recursive: true });
    await writeFile(getPath(host), icon);
    console.log(`✦ favicon ${host}`);
    return true;
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : String(error);
    console.warn(`✧ favicon ${host} skipped: ${reason}`);
    return false;
  }
};

export const hasFavicon = (host: string): boolean => existsSync(getPath(host));

/** 실패한 결과도 프로세스가 끝날 때까지 남겨 렌더링마다 다시 요청하지 않는다. */
export const ensureFavicon = async (host: string): Promise<boolean> => {
  const running = pending.get(host);
  if (running && !(await running)) return hasFavicon(host);
  if (hasFavicon(host)) return true;
  if (!isFetchable(host)) return false;
  const request = download(host);
  pending.set(host, request);
  return request;
};

/** Vite는 public에 추가된 파일을 감시 이벤트 뒤에야 제공해 방금 받은 아이콘의 첫 요청이 404가 된다. */
export const faviconServer = (): Plugin => ({
  name: 'favicon-server',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/favicons', (req, res, next) => {
      const host = /^\/([\w.-]+)\.png(?:\?|$)/.exec(req.url ?? '')?.[1];
      if (!host) {
        next();
        return;
      }
      readFile(getPath(host)).then(
        (icon) => {
          res.setHeader('Content-Type', 'image/png');
          res.setHeader('Cache-Control', 'no-cache');
          res.end(icon);
        },
        () => next(),
      );
    });
  },
});
