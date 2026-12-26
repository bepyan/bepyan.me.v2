import type { EditorView } from '@codemirror/view';

import { getHost } from '../favicon';
import type { Slot } from './block-gap';
import { formatCode, parseCode } from './code-fence';
import {
  createEditorView,
  type EditorActions,
  type EditorKind,
  setReadOnly,
} from './view';

export interface Session {
  el: HTMLElement;
  kind: EditorKind;
  slot?: Slot;
  expected: string;
  view: EditorView;
  getText: () => string;
  setLocked: (isLocked: boolean) => void;
  restore: () => void;
}

interface SessionOptions extends EditorActions {
  el: HTMLElement;
  kind: EditorKind;
  slot?: Slot;
  expected: string;
  text: string;
}

/** 마크다운은 공백만 있는 줄을 그리지 않는다. */
export const BLANK_LINE = '&nbsp;';

const createInfoInput = (value: string) => {
  const input = document.createElement('input');
  input.className = 'pe-code-info';
  input.value = value;
  input.placeholder = '언어 title="파일 이름"';
  input.setAttribute('aria-label', '코드 블록 언어와 옵션');
  input.spellcheck = false;
  return input;
};

export const createSession = ({
  el,
  kind,
  slot,
  expected,
  text,
  ...actions
}: SessionOptions): Session | undefined => {
  const { onSave, onInsertBelow, onRemove, onMove, onCancel, onChange } =
    actions;
  const parts = kind === 'code' ? parseCode(text) : undefined;
  if (kind === 'code' && !parts) return undefined;

  const host =
    kind === 'code' ? el.querySelector<HTMLElement>('pre > code')! : el;
  const images = [
    ...host.querySelectorAll<HTMLElement>('figure, img:not(figure img)'),
  ];
  const faviconHosts = new Set(
    [
      ...document.querySelectorAll<HTMLAnchorElement>('a[data-favicon]'),
    ].flatMap((link) => getHost(link.href) ?? []),
  );
  const original = document.createDocumentFragment();
  original.append(...host.childNodes);

  const info = parts && createInfoInput(parts.info);
  if (info) el.prepend(info);

  const view = createEditorView({
    parent: host,
    doc: parts?.code ?? (text === BLANK_LINE ? '' : text),
    kind,
    images,
    faviconHosts,
    ...actions,
  });

  const getText = () => {
    const doc = view.state.doc.toString();
    if (parts) {
      return formatCode({ ...parts, info: info!.value.trim(), code: doc });
    }
    if (kind === 'cell') return doc.trim().replace(/(?<!\\)\|/g, '\\|');
    return doc.trim() ? doc.replace(/\s+$/, '') : BLANK_LINE;
  };

  const listeners = new AbortController();
  const { signal } = listeners;
  el.addEventListener('keydown', (e) => e.stopPropagation(), { signal });
  el.addEventListener(
    'focusout',
    (e) => {
      if (!document.hasFocus()) return;
      if (e.relatedTarget && el.contains(e.relatedTarget as Node)) return;
      onSave();
    },
    { signal },
  );
  info?.addEventListener('input', onChange, { signal });
  info?.addEventListener(
    'keydown',
    (e) => {
      if (e.isComposing) return;
      const isModified = e.shiftKey && (e.metaKey || e.ctrlKey);
      if (e.key === 'Enter') {
        if (isModified) onInsertBelow();
        else onSave();
      } else if (e.key === 'Escape') {
        onCancel();
      } else if (e.key === 'Backspace' && isModified) {
        e.preventDefault();
        onRemove();
      } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && isModified) {
        e.preventDefault();
        onMove(e.key === 'ArrowUp' ? 'up' : 'down');
      }
    },
    { signal },
  );

  el.dataset.peEditing = kind;
  return {
    el,
    kind,
    slot,
    expected,
    view,
    getText,
    setLocked: (isLocked) => {
      setReadOnly(view, isLocked);
      if (info) info.readOnly = isLocked;
    },
    restore: () => {
      listeners.abort();
      view.destroy();
      info?.remove();
      host.replaceChildren(original);
      el.removeAttribute('data-pe-editing');
      if (slot) el.remove();
    },
  };
};
