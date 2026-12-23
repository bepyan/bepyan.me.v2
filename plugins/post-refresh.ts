import { z } from 'astro/zod';
import type { HotPayload, ViteDevServer, WebSocketClient } from 'vite';

const OWN_RELOAD_MS = 3000;

const openSchema = z.object({ file: z.string() });

let lastWrite: { file: string; at: number } | undefined;

export const markOwnWrite = (file: string): void => {
  lastWrite = { file, at: Date.now() };
};

export const clearOwnWrite = (): void => {
  lastWrite = undefined;
};

const findRefreshedFile = (payload: HotPayload | string) => {
  if (typeof payload === 'string' || payload.type !== 'full-reload') {
    return undefined;
  }
  if (!lastWrite || Date.now() - lastWrite.at >= OWN_RELOAD_MS) {
    return undefined;
  }
  return lastWrite.file;
};

/** 편집기가 저장해 생긴 새로고침은 그 글을 편집하는 탭에만 본문 갱신으로 바꿔 보낸다. */
export const replaceOwnReload = (server: ViteDevServer): void => {
  const openFiles = new WeakMap<WebSocketClient, string>();
  server.ws.on('post-editor:open', (data: unknown, client) => {
    const parsed = openSchema.safeParse(data);
    if (parsed.success) openFiles.set(client, parsed.data.file);
  });

  const { hot } = server.environments.client;
  const send = hot.send.bind(hot) as (...args: unknown[]) => void;
  hot.send = (...args: [payload: HotPayload] | [string, unknown?]) => {
    const file = findRefreshedFile(args[0]);
    if (!file) {
      send(...args);
      return;
    }
    server.ws.clients.forEach((client) => {
      if (openFiles.get(client) === file) client.send('post-editor:refresh');
      else client.send(args[0] as HotPayload);
    });
  };
};
