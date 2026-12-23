import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { compile } from '@mdx-js/mdx';
import { z } from 'astro/zod';
import type { Plugin } from 'vite';

import { moveBlock } from '../src/libs/post-editor/move-block';
import {
  FRONTMATTER,
  getSourceVersion,
} from '../src/libs/post-editor/source-version';
import { EditError, parseJsonBody, useDevEndpoint } from './dev-endpoint';
import { clearOwnWrite, markOwnWrite, replaceOwnReload } from './post-refresh';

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
    type: z.literal('move'),
    file: fileSchema,
    start: z.number().int().nonnegative(),
    end: z.number().int().nonnegative(),
    to: z.number().int().nonnegative(),
    version: z.string(),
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

export type EditPayload = z.infer<typeof payloadSchema>;
type BlockPayload = Extract<EditPayload, { type: 'block' }>;
type MovePayload = Extract<EditPayload, { type: 'move' }>;
type TitlePayload = Extract<EditPayload, { type: 'title' }>;
export type HistoryPayload = z.infer<typeof historySchema>;

export interface PostSource {
  source: string;
  title?: string;
  canUndo: boolean;
  canRedo: boolean;
}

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

const getFrontmatter = (source: string) => source.match(FRONTMATTER)?.[0] ?? '';

const findTitle = (source: string) => {
  const frontmatter = getFrontmatter(source);
  const match = frontmatter.match(/^(title: *)'((?:[^'\n]|'')*)' *$/m);
  if (!match) return undefined;
  const start = match.index! + match[1].length;
  return {
    start,
    end: match.index! + match[0].length,
    value: match[2].replaceAll("''", "'"),
  };
};

const describePost = (file: string, source: string): PostSource => {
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
    // 행 양 끝의 |가 생략된 표에서 끝 셀을 비우면 열이 당겨지거나 줄어든다
    const isRowStart = /(^|\n)[ \t]*$/.test(before);
    const isRowEnd = /^[ \t]*(\n|$)/.test(after);
    return before + (isRowStart ? '| ' : '') + (isRowEnd ? ' |' : '') + after;
  }
  const rest = after.replace(/^\n+/, '');
  if (!rest) return before.trimEnd() + '\n';
  // 빈 줄 없이 붙어 있던 앞뒤 블록이 하나로 합쳐지지 않게 한다
  const isSeparated = !before || /\n[ \t]*\n[ \t]*$/.test(before);
  return (isSeparated ? before : before.trimEnd() + '\n\n') + rest;
};

const editMove = (source: string, payload: MovePayload) => {
  const { start, end, to, version } = payload;
  if (getSourceVersion(source) !== version) throw conflict();
  const isOutside = to <= start || (to >= end && to <= source.length);
  if (start >= end || !isOutside) {
    throw new EditError(400, '잘못된 위치입니다.');
  }
  return moveBlock(source, { start, end }, to).source;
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

const editSource = (source: string, payload: EditPayload) => {
  switch (payload.type) {
    case 'block':
      return editBlock(source, payload);
    case 'move':
      return editMove(source, payload);
    case 'title':
      return editTitle(source, payload);
  }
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

const writePost = async (
  root: string,
  file: string,
  { before, after }: Change,
) => {
  // 제목 같은 프론트매터는 본문 밖에도 쓰여 본문만 갱신해서는 화면이 맞지 않는다
  if (getFrontmatter(before) === getFrontmatter(after)) markOwnWrite(file);
  else clearOwnWrite();
  await writeFile(resolvePost(root, file), after);
};

const applyEdit = async (root: string, payload: EditPayload) => {
  const file = resolvePost(root, payload.file);
  const source = await readPost(file);
  const edited = editSource(source, payload);
  if (edited !== source) {
    await assertCompiles(edited);
    if ((await readPost(file)) !== source) throw conflict();
    const change = { before: source, after: edited };
    await writePost(root, payload.file, change);
    const history = getHistory(file);
    history.undo.push(change);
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
  await writePost(root, payload.file, { before: source, after: next });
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
      replaceOwnReload(server);
      useDevEndpoint(server, '/__post/source', async (req) => {
        const url = new URL(req.url ?? '', 'http://localhost');
        const parsed = fileSchema.safeParse(url.searchParams.get('file'));
        if (!parsed.success) throw new EditError(400, '잘못된 글 경로입니다.');
        const file = resolvePost(root, parsed.data);
        return describePost(file, await readPost(file));
      });
      useDevEndpoint(server, '/__post/edit', async (req) => {
        return applyEdit(root, await parseJsonBody(req, payloadSchema));
      });
      useDevEndpoint(server, '/__post/history', async (req) => {
        return moveHistory(root, await parseJsonBody(req, historySchema));
      });
    },
  };
}
