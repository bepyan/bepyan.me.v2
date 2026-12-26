import { enableCornerDrag } from './corner-drag';
import { keepEditorFocus } from './keep-editor-focus';
import { attachTooltip } from './tooltip';

export interface Panel {
  setActive: (isActive: boolean) => void;
  setBusy: (isBusy: boolean) => void;
  setHistory: (history: { canUndo: boolean; canRedo: boolean }) => void;
  showError: (message: string) => void;
  hideError: () => void;
  showLostDraft: (draft: string) => void;
}

interface PanelOptions {
  isActive: boolean;
  onToggle: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onDismissLostDraft: () => void;
}

const ERROR_MS = 6000;

const icon = (paths: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

const EDIT_ICON = icon(
  '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/>',
);
const UNDO_ICON = icon(
  '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
);
const REDO_ICON = icon(
  '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
);

export const createPanel = ({
  isActive,
  onToggle,
  onUndo,
  onRedo,
  onDismissLostDraft,
}: PanelOptions): Panel => {
  const root = document.createElement('aside');
  root.className = 'pe-panel';
  root.setAttribute('aria-label', '글 편집기');
  root.innerHTML = `
    <div class="pe-bar">
      <button type="button" class="pe-trigger" aria-label="편집 모드">${EDIT_ICON}</button>
      <div class="pe-tray">
        <div class="pe-tray-items">
          <span class="pe-separator"></span>
          <button type="button" class="pe-action" data-action="undo" aria-label="실행 취소">${UNDO_ICON}</button>
          <button type="button" class="pe-action" data-action="redo" aria-label="다시 실행">${REDO_ICON}</button>
        </div>
      </div>
    </div>
    <div class="pe-notice" role="alert" data-notice="error" hidden></div>
    <div class="pe-notice" role="alert" data-notice="lost-draft" hidden>
      <span>파일이 바뀌어 초안을 이어서 열지 못했습니다.</span>
      <textarea rows="4" readonly aria-label="저장하지 못한 초안"></textarea>
      <button type="button" class="pe-dismiss">초안 지우기</button>
    </div>`;

  const bar = root.querySelector<HTMLElement>('.pe-bar')!;
  const trigger = root.querySelector<HTMLButtonElement>('.pe-trigger')!;
  const tray = root.querySelector<HTMLElement>('.pe-tray')!;
  const undo = root.querySelector<HTMLButtonElement>('[data-action="undo"]')!;
  const redo = root.querySelector<HTMLButtonElement>('[data-action="redo"]')!;
  const error = root.querySelector<HTMLElement>('[data-notice="error"]')!;
  const lost = root.querySelector<HTMLElement>('[data-notice="lost-draft"]')!;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const setActive = (next: boolean) => {
    bar.toggleAttribute('data-active', next);
    trigger.setAttribute('aria-pressed', String(next));
    tray.inert = !next;
  };

  const hideError = () => {
    clearTimeout(timer);
    error.hidden = true;
  };

  enableCornerDrag(root, bar);
  keepEditorFocus(bar);
  root.addEventListener('keydown', (e) => e.stopPropagation());
  trigger.addEventListener('click', onToggle);
  undo.addEventListener('click', () => {
    if (undo.ariaDisabled !== 'true') onUndo();
  });
  redo.addEventListener('click', () => {
    if (redo.ariaDisabled !== 'true') onRedo();
  });
  attachTooltip(trigger, ['⌘E']);
  attachTooltip(undo, ['⌘Z']);
  attachTooltip(redo, ['⌘⇧Z']);
  lost.querySelector('button')!.addEventListener('click', () => {
    lost.hidden = true;
    onDismissLostDraft();
  });

  setActive(isActive);
  document.body.append(root);

  return {
    setActive,
    setBusy: (isBusy) => trigger.toggleAttribute('data-busy', isBusy),
    setHistory: ({ canUndo, canRedo }) => {
      // disabled로 막으면 hover를 받지 못해 툴팁을 띄울 수 없다
      undo.ariaDisabled = String(!canUndo);
      redo.ariaDisabled = String(!canRedo);
    },
    showError: (message) => {
      clearTimeout(timer);
      error.textContent = message;
      error.hidden = false;
      timer = setTimeout(hideError, ERROR_MS);
    },
    hideError,
    showLostDraft: (draft) => {
      lost.querySelector('textarea')!.value = draft;
      lost.hidden = false;
    },
  };
};
