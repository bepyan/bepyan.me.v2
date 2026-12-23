import '~/styles/post-editor.css';

import { redo, redoDepth, undo, undoDepth } from '@codemirror/commands';

import type {
  EditPayload,
  HistoryPayload,
  PostSource,
} from '../../../plugins/post-editor';
import { applyArticle, fetchArticle } from './article-refresh';
import {
  type Block,
  createInsertion,
  type Direction,
  findBlockOf,
  findMoveSlotBeside,
  findSlotBelow,
  findSlotByAnchor,
  findSlotByOffset,
  getSlotOffset,
  moveBlockNodes,
  removeBlockNodes,
  type Slot,
} from './block-gap';
import { createBlockHandle } from './block-handle';
import { closeOpenFence } from './code-fence';
import { createDraftStore, type Draft } from './draft';
import { createInserter } from './inserter';
import { moveBlock } from './move-block';
import { createPanel } from './panel';
import { type Press, trackPress } from './press';
import { createSession, type Session } from './session';
import {
  applyShifts,
  getRange,
  POSITIONED,
  RANGE,
  replaceRange,
  setRange,
  shiftRanges,
} from './source-range';
import { getSourceVersion } from './source-version';
import type { EditorKind } from './view';

const ACTIVE_KEY = 'post-editor:active';
const EDIT_ROUTE = '/__post/edit';
const RELOAD_FALLBACK_MS = 2000;
const REFRESH_ATTEMPTS = 15;
const REFRESH_RETRY_MS = 100;

type EditResponse = ({ ok: true } & PostSource) | { ok: false; error: string };

type BlockEdit = Omit<
  Extract<EditPayload, { type: 'block' }>,
  'type' | 'file' | 'isCell'
>;
type Caret = Pick<Draft, 'text' | 'anchor'>;

const isTyping = ({ target }: Event) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.matches('input, textarea, select'));

const getKind = (el: HTMLElement): EditorKind => {
  if (el.matches('[data-code-fragment]')) return 'code';
  switch (el.tagName) {
    case 'H1':
    case 'H2':
    case 'H3':
    case 'H4':
    case 'H5':
    case 'H6':
      return el.dataset.srcRange ? 'heading' : 'title';
    case 'UL':
    case 'OL':
      return 'list';
    case 'BLOCKQUOTE':
      return 'quote';
    case 'TD':
    case 'TH':
      return 'cell';
    default:
      return 'text';
  }
};

export const initPostEditor = async (): Promise<void> => {
  const article = document.querySelector<HTMLElement>('[data-src-file]');
  const file = article?.dataset.srcFile;
  if (!article || !file?.endsWith('.mdx')) return;
  const title = document.querySelector<HTMLElement>('main header h1');
  const drafts = createDraftStore(file);

  const post = (await fetch(
    `/__post/source?file=${encodeURIComponent(file)}`,
  ).then((res) => res.json())) as EditResponse;
  if (!post.ok) return;
  let current: PostSource = post;
  // 프론트매터는 새로고침 뒤에 콘텐츠 저장소에 반영되어 화면의 제목이 한 박자 늦는다
  if (title && current.title) title.textContent = current.title;
  let isActive = sessionStorage.getItem(ACTIVE_KEY) !== null;
  let isStale = false;
  let isRefreshDeferred = false;
  let reloadTimer: ReturnType<typeof setTimeout> | undefined;
  let session: Session | undefined;
  let queue: Promise<unknown> = Promise.resolve();

  const send = async (
    route: string,
    body: EditPayload | HistoryPayload,
  ): Promise<EditResponse> => {
    panel.setBusy(true);
    try {
      const res = await fetch(route, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      return (await res.json()) as EditResponse;
    } catch {
      return { ok: false, error: 'dev 서버에 연결하지 못했습니다.' };
    } finally {
      panel.setBusy(false);
    }
  };

  const accept = (next: PostSource, from: number) => {
    shiftRanges(from, next.source.length - current.source.length);
    current = next;
    panel.hideError();
  };

  const submit = async (
    payload: EditPayload,
    onAccepted: (result: PostSource) => void,
  ) => {
    const result = await send(EDIT_ROUTE, payload);
    if (result.ok) onAccepted(result);
    else panel.showError(result.error);
    return result.ok;
  };

  const submitBlock = (
    edit: BlockEdit,
    onAccepted: (result: PostSource) => void,
    isCell = false,
  ) => submit({ type: 'block', file, ...edit, isCell }, onAccepted);

  const saveTitle = ({ expected }: Session, text: string) =>
    submit({ type: 'title', file, expected, text }, (result) =>
      accept(result, 0),
    );

  const saveBlock = ({ el, kind, expected }: Session, text: string) => {
    const { start, end } = getRange(el);
    return submitBlock(
      { start, end, expected, text },
      (result) => {
        accept(result, end);
        setRange(el, { start, end: start + text.length });
      },
      kind === 'cell',
    );
  };

  const saveInsertion = (el: HTMLElement, slot: Slot, text: string) => {
    const { insertedAt, ...edit } = createInsertion(current.source, slot, text);
    return submitBlock(edit, (result) => {
      const anchorRange = getRange(slot.anchor);
      accept(result, getSlotOffset(slot));
      if (slot.side === 'after') setRange(slot.anchor, anchorRange);
      setRange(el, { start: insertedAt, end: insertedAt + text.length });
    });
  };

  const save = (target: Session, text: string) => {
    if (target.slot) return saveInsertion(target.el, target.slot, text);
    if (target.kind === 'title') return saveTitle(target, text);
    return saveBlock(target, text);
  };

  const panel = createPanel({
    isActive,
    onToggle: () => void toggle(),
    onUndo: () => void moveHistory('undo'),
    onRedo: () => void moveHistory('redo'),
    onDismissLostDraft: drafts.clearLost,
  });

  const hasUnsavedText = () =>
    session !== undefined && session.getText() !== session.expected;

  const syncHistory = () => {
    const state = session?.view.state;
    panel.setHistory({
      canUndo: current.canUndo || (state ? undoDepth(state) > 0 : false),
      // 저장하면 서버의 다시 실행 이력이 비워지므로 고친 내용이 있으면 파일 단위로는 막는다
      canRedo:
        (current.canRedo && !hasUnsavedText()) ||
        (state ? redoDepth(state) > 0 : false),
    });
  };

  const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
    const next = queue.then(task);
    queue = next.catch(() => undefined);
    return next;
  };

  const readSource = (el: HTMLElement) => {
    const { start, end } = getRange(el);
    return current.source.slice(start, end);
  };

  const findSlotNear = (offset: number) =>
    findSlotByOffset(article, current.source, offset);

  const storeDraft = (savedSource?: string) => {
    if (!session) return;
    const { el, kind, slot, expected, view } = session;
    drafts.save({
      text: session.getText(),
      anchor: view.state.selection.main.head,
      savedSource,
      ...(slot
        ? {
            start: getSlotOffset(slot),
            side: slot.side,
            expected: readSource(slot.anchor),
          }
        : { start: kind === 'title' ? null : getRange(el).start, expected }),
    });
  };

  const close = (target: Session, shouldRestore: boolean) => {
    if (session === target) session = undefined;
    syncHistory();
    drafts.clear();
    if (isRefreshDeferred) void enqueue(refresh);
    if (shouldRestore) {
      target.restore();
      return;
    }
    // 본문이 갱신될 때까지 저장한 모양을 보여 준다
    target.view.contentDOM.contentEditable = 'false';
    target.el.removeAttribute('data-pe-editing');
  };

  const predictSource = ({ el, kind, slot }: Session, text: string) => {
    if (kind === 'title' || !text) return undefined;
    const { source } = current;
    if (!slot) return replaceRange(source, getRange(el), text);
    const edit = createInsertion(source, slot, text);
    return replaceRange(source, edit, edit.text);
  };

  const refresh = async () => {
    isRefreshDeferred = false;
    for (let i = 0; i < REFRESH_ATTEMPTS; i++) {
      const next = await fetchArticle(current.source).catch(() => undefined);
      if (!next) {
        await new Promise((resolve) => setTimeout(resolve, REFRESH_RETRY_MS));
        continue;
      }
      // 표 안의 셀은 제자리에 두고 표만 바꿀 수 없어 편집이 끝난 뒤 갱신한다
      if (session?.kind === 'cell') {
        isRefreshDeferred = true;
        return;
      }
      if (!applyArticle(article, next, current.source, session)) break;
      clearTimeout(reloadTimer);
      isStale = false;
      hideGutter();
      document.dispatchEvent(new CustomEvent('post:refresh'));
      return;
    }
    location.reload();
  };

  let committing: Promise<boolean> | undefined;

  const commit = () => {
    committing ??= commitSession().finally(() => (committing = undefined));
    return committing;
  };

  const commitSession = async () => {
    const target = session;
    if (!target) return true;
    const written = target.getText();
    if (written === target.expected) {
      close(target, true);
      return true;
    }
    const isMarkdown = !['code', 'cell', 'title'].includes(target.kind);
    const text = isMarkdown ? closeOpenFence(written) : written;
    storeDraft(predictSource(target, text));
    target.setLocked(true);
    const isSaved = await enqueue(() => save(target, text));
    if (isSaved) {
      close(target, false);
    } else {
      target.setLocked(false);
      target.view.focus();
    }
    return isSaved;
  };

  const cancel = () => {
    if (!session || committing) return;
    close(session, true);
    panel.hideError();
  };

  const startSession = (
    target: Pick<Session, 'el' | 'kind' | 'slot' | 'expected'>,
    initial?: Caret,
  ): Session | undefined => {
    const opened = createSession({
      ...target,
      text: initial?.text ?? target.expected,
      onSave: () => void commit(),
      onInsertBelow: () => void insertBelow(),
      onRemove: () => void removeEditing(),
      onMove: (direction) => void moveEditing(direction),
      onCancel: cancel,
      onChange: () => {
        storeDraft();
        syncHistory();
      },
    });
    if (!opened) return undefined;

    session = opened;
    const { view } = opened;
    if (initial) {
      view.dispatch({
        selection: {
          anchor: Math.min(initial.anchor, view.state.doc.length),
        },
      });
    }
    view.focus();
    return opened;
  };

  const open = (el: HTMLElement, initial?: Caret): Session | undefined => {
    const kind = getKind(el);
    const { start, end } =
      kind === 'title' ? { start: 0, end: 0 } : getRange(el);
    const expected =
      kind === 'title' ? current.title : current.source.slice(start, end);
    if (!expected) return undefined;

    return startSession({ el, kind, expected }, initial);
  };

  const insertAt = (slot: Slot, initial?: Caret) => {
    const el = document.createElement('p');
    if (slot.side === 'after') slot.neighbor.after(el);
    else slot.neighbor.before(el);
    startSession({ el, kind: 'new', slot, expected: '' }, initial);
    // 저장 뒤 새로고침되어도 빈 편집기를 이어서 연다
    storeDraft();
    el.scrollIntoView({ block: 'nearest' });
  };

  let openRequest = 0;

  const openAt = async ({ target, offsetX, offsetY }: Press) => {
    const request = ++openRequest;
    if (!(await commit()) || isStale || !isActive) return;
    if (request !== openRequest) return;
    const el = target.isConnected
      ? target
      : article.querySelector<HTMLElement>(
          `[data-src-range="${target.dataset.srcRange}"]`,
        );
    if (!el) return;
    const { left, top } = el.getBoundingClientRect();
    const opened = open(el);
    if (!opened) {
      panel.showError('이 블록은 편집할 수 없습니다.');
      return;
    }
    const { view } = opened;
    view.dispatch({
      selection: {
        anchor: view.posAtCoords(
          { x: left + offsetX, y: top + offsetY },
          false,
        ),
      },
    });
  };

  const openInsertion = async (findSlot: () => Slot | undefined) => {
    const request = ++openRequest;
    if (!(await commit()) || isStale || !isActive) return;
    if (request !== openRequest) return;
    const slot = findSlot();
    if (slot) insertAt(slot);
    else panel.showError('이 위치에는 블록을 추가할 수 없습니다.');
  };

  const insertBelow = async () => {
    if (!session) return;
    const { el } = session;
    await openInsertion(() =>
      el.isConnected
        ? findSlotBelow(article, el)
        : findSlotNear(getRange(el).end),
    );
  };

  // 기다리는 동안 본문이 갱신되면 요소가 교체되므로 같은 위치의 요소를 다시 찾는다
  const findCurrentSlot = (slot: Slot) =>
    slot.anchor.isConnected ? slot : findSlotNear(getSlotOffset(slot));

  const findCurrentBlock = ({ first }: Block) => {
    if (first.isConnected) return findBlockOf(article, first);
    const { start } = getRange(first);
    const el = [...article.querySelectorAll<HTMLElement>(POSITIONED)].find(
      (candidate) => getRange(candidate).start === start,
    );
    return el && findBlockOf(article, el);
  };

  const move = (block: Block, slot: Slot) => {
    const { start, end } = getRange(block.first);
    const to = getSlotOffset(slot);
    const { source } = current;
    const version = getSourceVersion(source);
    return submit({ type: 'move', file, start, end, to, version }, (result) => {
      applyShifts(moveBlock(source, { start, end }, to).shifts);
      current = result;
      panel.hideError();
      moveBlockNodes(block, slot);
      storeDraft();
      syncHistory();
      hideGutter();
    });
  };

  const dropBlock = async (dragged: Block, target: Slot) => {
    openRequest++;
    if (!(await commit())) return;
    await enqueue(async () => {
      if (isStale) return;
      const block = findCurrentBlock(dragged);
      const slot = findCurrentSlot(target);
      if (block && slot) await move(block, slot);
      else panel.showError('이 위치로는 블록을 옮길 수 없습니다.');
    });
  };

  const moveEditing = async (direction: Direction) => {
    if (session?.slot) return;
    await enqueue(async () => {
      if (!session || committing || isStale) return;
      const block = findBlockOf(article, session.el);
      if (!block) {
        panel.showError('이 블록은 옮길 수 없습니다.');
        return;
      }
      const slot = findMoveSlotBeside(article, block, direction);
      if (!slot || !(await move(block, slot))) return;
      block.first.scrollIntoView({ block: 'nearest' });
    });
  };

  const removeBlock = async (block: Block) => {
    openRequest++;
    if (committing) await committing;
    if (session && block.first.contains(session.el)) close(session, true);
    if (!(await commit()) || isStale || !block.first.isConnected) return;
    isStale = true;
    // 편집기를 닫으며 되살아난 원래 내용이 지워지기 전에 잠깐 보이지 않게 한다
    block.first.style.visibility = 'hidden';
    const isRemoved = await enqueue(() => {
      const { start, end } = getRange(block.first);
      const expected = readSource(block.first);
      return submitBlock({ start, end, expected, text: '' }, (result) => {
        accept(result, end);
        removeBlockNodes(block);
        syncHistory();
      });
    });
    isStale = false;
    if (!isRemoved) block.first.style.removeProperty('visibility');
  };

  const removeEditing = async () => {
    if (!session) return;
    if (session.slot) {
      cancel();
      return;
    }
    const block = findBlockOf(article, session.el);
    if (block) await removeBlock(block);
    else panel.showError('이 블록은 삭제할 수 없습니다.');
  };

  const inserter = createInserter({
    article,
    isEnabled: () => isActive && !isStale && !blockHandle.isDragging(),
    onInsert: (slot) => void openInsertion(() => findCurrentSlot(slot)),
  });

  const blockHandle = createBlockHandle({
    article,
    isEnabled: () => isActive && !isStale,
    onMove: (block, slot) => void dropBlock(block, slot),
  });

  const hideGutter = () => {
    inserter.hide();
    blockHandle.hide();
  };

  const moveHistory = async (action: 'undo' | 'redo') => {
    if (committing) return;
    if (session) {
      const { view } = session;
      const [move, depth] =
        action === 'undo' ? [undo, undoDepth] : [redo, redoDepth];
      if (depth(view.state) > 0) {
        move(view);
        return;
      }
      if (action === 'redo' && hasUnsavedText()) return;
      if (!(await commit())) return;
    }
    const result = await enqueue(() =>
      send('/__post/history', { file, action }),
    );
    if (!result.ok) {
      panel.showError(result.error);
      return;
    }
    // 화면의 위치 정보가 파일과 어긋나므로 본문이 갱신될 때까지 편집기를 열지 않는다
    isStale = true;
    current = result;
    syncHistory();
    reloadTimer = setTimeout(() => location.reload(), RELOAD_FALLBACK_MS);
  };

  const findTarget = (node: Element) => {
    if (session?.el.contains(node)) return session.el;
    if (title?.contains(node)) return title;
    if (!article.contains(node)) return undefined;
    const target = node.closest<HTMLElement>(RANGE);
    if (target) return target;
    const owner = findBlockOf(article, node)?.first;
    return owner?.matches(RANGE) ? owner : undefined;
  };

  const setActive = (next: boolean) => {
    isActive = next;
    document.documentElement.toggleAttribute('data-post-editing', next);
    panel.setActive(next);
    if (!next) hideGutter();
    if (next) sessionStorage.setItem(ACTIVE_KEY, '1');
    else sessionStorage.removeItem(ACTIVE_KEY);
  };

  const toggle = async () => {
    if (isActive && !(await commit())) return;
    setActive(!isActive);
  };

  const takePress = trackPress({ isEnabled: () => isActive, findTarget });

  // medium-zoom과 링크보다 먼저 클릭을 가로채도록 window의 capture에 붙인다
  window.addEventListener(
    'click',
    (e) => {
      if (!isActive) return;
      const press = takePress(e);
      if (!press) return;
      e.preventDefault();
      e.stopPropagation();
      if (press.target === session?.el) return;
      void openAt(press);
    },
    { capture: true },
  );
  window.addEventListener(
    'keydown',
    (e) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      // Ctrl+E는 macOS에서 줄 끝으로 이동하는 키다
      const isToggle =
        e.code === 'KeyE' &&
        e.metaKey &&
        !(e.ctrlKey || e.altKey || e.shiftKey);
      if (isToggle) {
        void toggle();
      } else if (e.code === 'KeyZ' && isActive && !session && !isTyping(e)) {
        void moveHistory(e.shiftKey ? 'redo' : 'undo');
      } else {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
    },
    { capture: true },
  );

  const restoreInsertion = (draft: Draft, side: Slot['side']) => {
    const slot =
      findSlotByAnchor(article, current.source, side, draft.expected) ??
      findSlotNear(draft.start!);
    if (slot) insertAt(slot, draft);
    else drafts.keepLost(draft.text);
  };

  const restoreDraft = () => {
    const draft = drafts.take();
    if (!draft || draft.savedSource === current.source) return;
    if (draft.side) {
      restoreInsertion(draft, draft.side);
      return;
    }

    const blocks = [...article.querySelectorAll<HTMLElement>(RANGE)];
    const original =
      draft.start === null
        ? title
        : blocks.find((block) => getRange(block).start === draft.start);
    const source =
      draft.start === null ? current.title : original && readSource(original);
    let target = source === draft.expected ? original : undefined;
    if (!target) {
      if (source === draft.text || draft.text === draft.expected) return;
      // 앞부분이 바뀌어 위치만 밀렸으면 원문이 같은 유일한 블록에서 이어 간다
      const moved = blocks.filter(
        (block) => readSource(block) === draft.expected,
      );
      if (draft.start !== null && moved.length === 1) target = moved[0];
    }
    if (target) {
      open(target, draft);
      storeDraft();
      return;
    }

    drafts.keepLost(draft.text);
  };

  import.meta.hot?.on('post-editor:refresh', () => void enqueue(refresh));
  import.meta.hot?.send('post-editor:open', { file });

  syncHistory();
  if (isActive) {
    setActive(true);
    restoreDraft();
  }
  const lostDraft = drafts.readLost();
  if (lostDraft) panel.showLostDraft(lostDraft);
};
