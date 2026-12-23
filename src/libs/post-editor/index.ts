import '~/styles/post-editor.css';

import { redo, redoDepth, undo, undoDepth } from '@codemirror/commands';

import type {
  EditPayload,
  HistoryPayload,
  PostSource,
} from '../../../plugins/post-editor';
import { createPanel } from './panel';
import { createSession, type Session } from './session';
import type { EditorKind } from './view';

const ACTIVE_KEY = 'post-editor:active';
const DRAFT_KEY = 'post-editor:draft';
const EDIT_ROUTE = '/__post/edit';
const RELOAD_FALLBACK_MS = 2000;
const RANGE = '[data-src-range]';

type EditResponse = ({ ok: true } & PostSource) | { ok: false; error: string };

interface Draft {
  file: string;
  /** 글 제목이면 null */
  start: number | null;
  expected: string;
  text: string;
  anchor: number;
}

const getRange = (el: HTMLElement) => {
  const [start, end] = el.dataset.srcRange!.split(':').map(Number);
  return { start, end };
};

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
  const lostDraftKey = `post-editor:lost-draft:${file}`;

  const post = (await fetch(
    `/__post/source?file=${encodeURIComponent(file)}`,
  ).then((res) => res.json())) as EditResponse;
  if (!post.ok) return;
  let current: PostSource = post;
  // 프론트매터는 새로고침 뒤에 콘텐츠 저장소에 반영되어 화면의 제목이 한 박자 늦는다
  if (title && current.title) title.textContent = current.title;
  let isActive = sessionStorage.getItem(ACTIVE_KEY) !== null;
  let isStale = false;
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

  const shiftRanges = (from: number, delta: number) => {
    document.querySelectorAll<HTMLElement>(RANGE).forEach((el) => {
      const { start, end } = getRange(el);
      if (start < from) return;
      el.dataset.srcRange = `${start + delta}:${end + delta}`;
    });
  };

  const accept = (next: PostSource, from: number) => {
    shiftRanges(from, next.source.length - current.source.length);
    current = next;
    panel.hideError();
  };

  const saveTitle = async ({ expected }: Session, text: string) => {
    const result = await send(EDIT_ROUTE, {
      type: 'title',
      file,
      expected,
      text,
    });
    if (result.ok) accept(result, 0);
    else panel.showError(result.error);
    return result.ok;
  };

  const saveBlock = async ({ el, kind, expected }: Session, text: string) => {
    const { start, end } = getRange(el);
    const result = await send(EDIT_ROUTE, {
      type: 'block',
      file,
      start,
      end,
      expected,
      text,
      isCell: kind === 'cell',
    });
    if (result.ok) {
      accept(result, end);
      el.dataset.srcRange = `${start}:${start + text.length}`;
    } else {
      panel.showError(result.error);
    }
    return result.ok;
  };

  const panel = createPanel({
    isActive,
    onToggle: () => void toggle(),
    onUndo: () => void moveHistory('undo'),
    onRedo: () => void moveHistory('redo'),
    onDismissLostDraft: () => sessionStorage.removeItem(lostDraftKey),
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

  const storeDraft = () => {
    if (!session) return;
    const text = session.getText();
    const draft: Draft = {
      file,
      start: session.kind === 'title' ? null : getRange(session.el).start,
      expected: session.expected,
      text,
      anchor: session.view.state.selection.main.head,
    };
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  };

  const close = (target: Session, shouldRestore: boolean) => {
    if (session === target) session = undefined;
    syncHistory();
    sessionStorage.removeItem(DRAFT_KEY);
    if (shouldRestore) {
      target.restore();
      return;
    }
    // 새로고침 전까지 저장한 모양을 보여 준다
    target.view.contentDOM.contentEditable = 'false';
    target.el.removeAttribute('data-pe-editing');
  };

  let committing: Promise<boolean> | undefined;

  const commit = () => {
    committing ??= commitSession().finally(() => (committing = undefined));
    return committing;
  };

  const commitSession = async () => {
    const target = session;
    if (!target) return true;
    const text = target.getText();
    if (text === target.expected) {
      close(target, true);
      return true;
    }
    storeDraft();
    target.setLocked(true);
    const isSaved = await enqueue(() =>
      target.kind === 'title'
        ? saveTitle(target, text)
        : saveBlock(target, text),
    );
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

  const open = (
    el: HTMLElement,
    initial?: Pick<Draft, 'text' | 'anchor'>,
  ): Session | undefined => {
    const kind = getKind(el);
    const { start, end } =
      kind === 'title' ? { start: 0, end: 0 } : getRange(el);
    const expected =
      kind === 'title' ? current.title : current.source.slice(start, end);
    if (!expected) return undefined;

    const opened = createSession({
      el,
      kind,
      expected,
      text: initial?.text ?? expected,
      onSave: () => void commit(),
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

  let openRequest = 0;

  const openAt = async (el: HTMLElement, x: number, y: number) => {
    const request = ++openRequest;
    if (!(await commit()) || isStale || !isActive) return;
    if (request !== openRequest) return;
    const opened = open(el);
    if (!opened) {
      panel.showError('이 블록은 편집할 수 없습니다.');
      return;
    }
    const { view } = opened;
    view.dispatch({
      selection: { anchor: view.posAtCoords({ x, y }, false) },
    });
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
    // 화면의 위치 정보가 파일과 어긋나므로 새로고침 전까지 편집기를 열지 않는다
    isStale = true;
    current = result;
    syncHistory();
    setTimeout(() => location.reload(), RELOAD_FALLBACK_MS);
  };

  const findTarget = (node: Element) => {
    if (title?.contains(node)) return title;
    if (!article.contains(node)) return undefined;
    const target = node.closest<HTMLElement>(RANGE);
    if (target) return target;
    // <p> 안의 <figure>는 HTML 파서가 밖으로 꺼내 빈 <p>의 형제로 만든다
    let sibling = node.closest('.mdx > figure')?.previousElementSibling;
    while (sibling && !sibling.matches(RANGE)) {
      sibling = sibling.previousElementSibling;
    }
    return sibling?.tagName === 'P' ? (sibling as HTMLElement) : undefined;
  };

  const setActive = (next: boolean) => {
    isActive = next;
    document.documentElement.toggleAttribute('data-post-editing', next);
    panel.setActive(next);
    if (next) sessionStorage.setItem(ACTIVE_KEY, '1');
    else sessionStorage.removeItem(ACTIVE_KEY);
  };

  const toggle = async () => {
    if (isActive && !(await commit())) return;
    setActive(!isActive);
  };

  // medium-zoom과 링크보다 먼저 클릭을 가로채도록 window의 capture에 붙인다
  window.addEventListener(
    'click',
    (e) => {
      if (!isActive || !(e.target instanceof Element)) return;
      const target = findTarget(e.target);
      if (!target) return;
      e.preventDefault();
      e.stopPropagation();
      if (target === session?.el) return;
      void openAt(target, e.clientX, e.clientY);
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

  const restoreDraft = () => {
    const stored = sessionStorage.getItem(DRAFT_KEY);
    if (!stored) return;
    const draft = JSON.parse(stored) as Draft;
    if (draft.file !== file) return;
    sessionStorage.removeItem(DRAFT_KEY);

    const readSource = (el: HTMLElement) => {
      const { start, end } = getRange(el);
      return current.source.slice(start, end);
    };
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

    const previous = sessionStorage.getItem(lostDraftKey);
    const text = previous ? `${previous}\n\n${draft.text}` : draft.text;
    sessionStorage.setItem(lostDraftKey, text);
  };

  syncHistory();
  if (isActive) {
    setActive(true);
    restoreDraft();
  }
  const lostDraft = sessionStorage.getItem(lostDraftKey);
  if (lostDraft) panel.showLostDraft(lostDraft);
};
