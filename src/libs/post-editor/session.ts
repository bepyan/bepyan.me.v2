import type { EditorView } from '@codemirror/view';

import { formatCode, parseCode } from './code-fence';
import { createEditorView, type EditorKind, setReadOnly } from './view';

export interface Session {
  el: HTMLElement;
  kind: EditorKind;
  expected: string;
  view: EditorView;
  getText: () => string;
  setLocked: (isLocked: boolean) => void;
  restore: () => void;
}

interface SessionOptions {
  el: HTMLElement;
  kind: EditorKind;
  expected: string;
  text: string;
  onSave: () => void;
  onCancel: () => void;
  onChange: () => void;
}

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
  expected,
  text,
  onSave,
  onCancel,
  onChange,
}: SessionOptions): Session | undefined => {
  const parts = kind === 'code' ? parseCode(text) : undefined;
  if (kind === 'code' && !parts) return undefined;

  const host =
    kind === 'code' ? el.querySelector<HTMLElement>('pre > code')! : el;
  const images = [
    ...host.querySelectorAll<HTMLElement>('figure, img:not(figure img)'),
  ];
  const original = document.createDocumentFragment();
  original.append(...host.childNodes);

  const info = parts && createInfoInput(parts.info);
  if (info) el.prepend(info);

  const view = createEditorView({
    parent: host,
    doc: parts?.code ?? text,
    kind,
    images,
    onSave,
    onCancel,
    onChange,
  });

  const getText = () => {
    const doc = view.state.doc.toString();
    if (parts) {
      return formatCode({ ...parts, info: info!.value.trim(), code: doc });
    }
    if (kind === 'cell') return doc.trim().replace(/(?<!\\)\|/g, '\\|');
    return doc.trim() ? doc.replace(/\s+$/, '') : '';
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
      if (e.key === 'Enter') onSave();
      if (e.key === 'Escape') onCancel();
    },
    { signal },
  );

  el.dataset.peEditing = kind;
  return {
    el,
    kind,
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
    },
  };
};
