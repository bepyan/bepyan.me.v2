import type { IncomingMessage, ServerResponse } from 'node:http';

import type { z } from 'astro/zod';
import type { ViteDevServer } from 'vite';

const MAX_BODY_BYTES = 64 * 1024;

export class EditError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const readBody = (req: IncomingMessage) =>
  new Promise<string>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        // 연결을 끊지 않고 나머지 본문을 버려야 413 응답이 전달된다.
        req.removeAllListeners('data');
        req.resume();
        reject(new EditError(413, '요청이 너무 큽니다.'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });

export const parseJsonBody = async <T extends z.ZodType>(
  req: IncomingMessage,
  schema: T,
): Promise<z.infer<T>> => {
  if (req.method !== 'POST') throw new EditError(405, 'POST만 받습니다.');
  // JSON만 받아 다른 origin의 단순 요청(form 등)을 막는다.
  if (!req.headers['content-type']?.startsWith('application/json')) {
    throw new EditError(415, 'JSON만 받습니다.');
  }
  const parsed = schema.safeParse(JSON.parse(await readBody(req)));
  if (!parsed.success) throw new EditError(400, '잘못된 요청입니다.');
  return parsed.data;
};

const sendJson = (res: ServerResponse, status: number, body: object) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
};

export const useDevEndpoint = (
  server: ViteDevServer,
  route: string,
  handle: (req: IncomingMessage) => Promise<object | void>,
): void => {
  server.middlewares.use(route, async (req, res) => {
    try {
      const result = await handle(req);
      sendJson(res, 200, { ok: true, ...result });
    } catch (error: unknown) {
      if (error instanceof EditError) {
        sendJson(res, error.status, { ok: false, error: error.message });
        return;
      }
      if (error instanceof SyntaxError) {
        sendJson(res, 400, { ok: false, error: '잘못된 JSON입니다.' });
        return;
      }
      server.config.logger.error(`[${route}] ${String(error)}`);
      sendJson(res, 500, { ok: false, error: '저장하지 못했습니다.' });
    }
  });
};
