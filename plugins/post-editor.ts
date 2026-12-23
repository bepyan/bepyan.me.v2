import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { compile } from '@mdx-js/mdx';
import { z } from 'astro/zod';
import type { Plugin } from 'vite';

import { EditError, readJsonBody, useDevEndpoint } from './dev-endpoint';

const POST_DIR = 'src/content/post';

const fileSchema = z.string().regex(/^src\/content\/post\/.+\.mdx$/);

const payloadSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('block'),
    file: fileSchema,
    start: z.number().int().nonnegative(),
    end: z.number().int().nonnegative(),
    expected: z.string().min(1),
    text: z.string(),
    isCell: z.boolean(),
  }),
  z.object({
    type: z.literal('title'),
    file: fileSchema,
    expected: z.string(),
    text: z.string().trim().min(1).regex(/^.*$/),
  }),
]);

const historySchema = z.object({
  file: fileSchema,
  action: z.enum(['undo', 'redo']),
});

type Payload = z.infer<typeof payloadSchema>;
type BlockPayload = Extract<Payload, { type: 'block' }>;
type TitlePayload = Extract<Payload, { type: 'title' }>;
type HistoryPayload = z.infer<typeof historySchema>;

interface Change {
  before: string;
  after: string;
}

interface History {
  undo: Change[];
  redo: Change[];
}

const histories = new Map<string, History>();

const getHistory = (file: string) => {
  const history = histories.get(file) ?? { undo: [], redo: [] };
  histories.set(file, history);
  return history;
};

const resolvePost = (root: string, file: string) => {
  const resolved = path.resolve(root, file);
  if (!resolved.startsWith(path.resolve(root, POST_DIR) + path.sep)) {
    throw new EditError(400, '잘못된 글 경로입니다.');
  }
  return resolved;
};

const readPost = async (file: string) => {
  try {
    return await readFile(file, 'utf8');
  } catch {
    throw new EditError(404, '글 파일을 찾을 수 없습니다.');
  }
};

const FRONTMATTER = /^---\n[\s\S]*?\n---(?=\n|$)/;

const findTitle = (source: string) => {
  const frontmatter = source.match(FRONTMATTER)?.[0] ?? '';
  const match = frontmatter.match(/^(title: *)'((?:[^'\n]|'')*)' *$/m);
  if (!match) return undefined;
  const start = match.index! + match[1].length;
  return {
    start,
    end: match.index! + match[0].length,
    value: match[2].replaceAll("''", "'"),
  };
};

const describePost = (file: string, source: string) => {
  const { undo, redo } = getHistory(file);
  return {
    source,
    title: findTitle(source)?.value,
    canUndo: undo.at(-1)?.after === source,
    canRedo: redo.at(-1)?.before === source,
  };
};

const conflict = () =>
  new EditError(409, '파일 내용이 화면과 달라 저장하지 않았습니다.');

const editBlock = (source: string, payload: BlockPayload) => {
  const { start, end, expected, text, isCell } = payload;
  if (source.slice(start, end) !== expected) throw conflict();
  const before = source.slice(0, start);
  const after = source.slice(end);
  if (text) return before + text + after;
  if (isCell) {
    // 행 앞의 |가 생략된 표에서 첫 셀을 비우면 다음 셀이 첫 열로 당겨진다
    const isRowStart = /(^|\n)[ \t]*$/.test(before);
    return before + (isRowStart ? '| ' : '') + after;
  }
  const rest = after.replace(/^\n+/, '');
  return rest ? before + rest : before.trimEnd() + '\n';
};

const editTitle = (source: string, payload: TitlePayload) => {
  const title = findTitle(source);
  if (title?.value !== payload.expected) throw conflict();
  return (
    source.slice(0, title.start) +
    `'${payload.text.replaceAll("'", "''")}'` +
    source.slice(title.end)
  );
};

const assertCompiles = async (source: string) => {
  try {
    await compile(
      source.replace(FRONTMATTER, (text) => text.replace(/[^\n]/g, ' ')),
    );
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new EditError(422, `MDX 문법 오류라 저장하지 않았습니다. ${reason}`);
  }
};

const applyEdit = async (root: string, payload: Payload) => {
  const file = resolvePost(root, payload.file);
  const source = await readPost(file);
  const edited =
    payload.type === 'block'
      ? editBlock(source, payload)
      : editTitle(source, payload);
  if (edited !== source) {
    await assertCompiles(edited);
    if ((await readPost(file)) !== source) throw conflict();
    await writeFile(file, edited);
    const history = getHistory(file);
    history.undo.push({ before: source, after: edited });
    history.redo = [];
  }
  return describePost(file, edited);
};

const moveHistory = async (root: string, payload: HistoryPayload) => {
  const file = resolvePost(root, payload.file);
  const source = await readPost(file);
  const { undo, redo } = getHistory(file);
  const isUndo = payload.action === 'undo';
  const [from, to] = isUndo ? [undo, redo] : [redo, undo];
  const change = from.at(-1);
  if (!change) throw new EditError(409, '되돌릴 편집이 없습니다.');
  if (source !== (isUndo ? change.after : change.before)) throw conflict();

  const next = isUndo ? change.before : change.after;
  await writeFile(file, next);
  from.pop();
  to.push(change);
  return describePost(file, next);
};

export function postEditor(): Plugin {
  return {
    name: 'post-editor',
    apply: 'serve',
    configureServer(server) {
      const { root } = server.config;
      useDevEndpoint(server, '/__post/source', async (req) => {
        const url = new URL(req.url ?? '', 'http://localhost');
        const parsed = fileSchema.safeParse(url.searchParams.get('file'));
        if (!parsed.success) throw new EditError(400, '잘못된 글 경로입니다.');
        const file = resolvePost(root, parsed.data);
        return describePost(file, await readPost(file));
      });
      useDevEndpoint(server, '/__post/edit', async (req) => {
        const parsed = payloadSchema.safeParse(await readJsonBody(req));
        if (!parsed.success) throw new EditError(400, '잘못된 요청입니다.');
        return applyEdit(root, parsed.data);
      });
      useDevEndpoint(server, '/__post/history', async (req) => {
        const parsed = historySchema.safeParse(await readJsonBody(req));
        if (!parsed.success) throw new EditError(400, '잘못된 요청입니다.');
        return moveHistory(root, parsed.data);
      });
    },
  };
}
