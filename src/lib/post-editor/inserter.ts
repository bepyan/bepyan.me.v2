import { findSlotAt, type Slot } from './block-gap';
import { keepEditorFocus } from './keep-editor-focus';
import { attachTooltip } from './tooltip';

interface Inserter {
  hide: () => void;
}

interface InserterOptions {
  article: HTMLElement;
  isEnabled: () => boolean;
  onInsert: (slot: Slot) => void;
}

const MAX_DISTANCE = 32;
const GUTTER = 36;
const BUTTON_SIZE = 24;
const VIEWPORT_MARGIN = 4;

export const createInserter = ({
  article,
  isEnabled,
  onInsert,
}: InserterOptions): Inserter => {
  const root = document.createElement('div');
  root.className = 'pe-inserter';
  root.hidden = true;
  root.innerHTML = `
    <button type="button" aria-label="블록 추가">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
    </button>`;
  const button = root.querySelector('button')!;
  let slot: Slot | undefined;

  const hide = () => {
    slot = undefined;
    root.hidden = true;
  };

  const update = (e: PointerEvent) => {
    if (!isEnabled()) {
      hide();
      return;
    }
    if (e.target instanceof Node && root.contains(e.target)) return;
    const { left, right } = article.getBoundingClientRect();
    const isInside = e.clientX >= left - GUTTER && e.clientX <= right;
    const found = isInside
      ? findSlotAt(article, e.clientY, MAX_DISTANCE)
      : undefined;
    if (!found) {
      hide();
      return;
    }
    slot = found.slot;
    const start = Math.max(VIEWPORT_MARGIN, left - GUTTER);
    root.style.left = `${start}px`;
    root.style.top = `${found.y - BUTTON_SIZE / 2}px`;
    root.style.width = `${right - start}px`;
    root.hidden = false;
  };

  window.addEventListener('pointermove', update, { passive: true });
  window.addEventListener('scroll', hide, { passive: true });
  keepEditorFocus(button);
  attachTooltip(button, ['⌘⇧Enter']);
  button.addEventListener('click', () => {
    if (slot) onInsert(slot);
    hide();
  });

  document.body.append(root);
  return { hide };
};
