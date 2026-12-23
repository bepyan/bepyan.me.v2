import {
  type Block,
  findBlockAt,
  findMoveSlotAt,
  getBlockElements,
  type Slot,
} from './block-gap';
import { keepEditorFocus } from './keep-editor-focus';
import { attachTooltip } from './tooltip';

interface BlockHandle {
  hide: () => void;
  isDragging: () => boolean;
}

interface BlockHandleOptions {
  article: HTMLElement;
  isEnabled: () => boolean;
  onMove: (block: Block, slot: Slot) => void;
}

const GUTTER = 64;
const HANDLE_HEIGHT = 24;
const VIEWPORT_MARGIN = 4;
const MAX_DISTANCE = 32;
const DRAG_THRESHOLD = 4;
const SCROLL_EDGE = 80;
const MAX_SCROLL_SPEED = 1.4;

const getScrollSpeed = (y: number) => {
  const above = SCROLL_EDGE - y;
  const below = y - (innerHeight - SCROLL_EDGE);
  const depth = above > 0 ? -above : Math.max(below, 0);
  const ratio = Math.max(-1, Math.min(depth / SCROLL_EDGE, 1));
  return ratio * MAX_SCROLL_SPEED;
};

const startAutoScroll = (getY: () => number, onScroll: () => void) => {
  let lastTime = performance.now();
  let frame = 0;
  const step = (time: number) => {
    const top = getScrollSpeed(getY()) * Math.max(time - lastTime, 0);
    lastTime = time;
    if (top !== 0) {
      window.scrollBy({ top, behavior: 'instant' });
      onScroll();
    }
    frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
  return () => cancelAnimationFrame(frame);
};

const createMarker = (article: HTMLElement) => {
  const marker = document.createElement('div');
  marker.className = 'pe-drop-marker';
  marker.hidden = true;
  document.body.append(marker);
  return {
    show: (y: number) => {
      const { left, width } = article.getBoundingClientRect();
      marker.style.left = `${left}px`;
      marker.style.width = `${width}px`;
      marker.style.top = `${y}px`;
      marker.hidden = false;
    },
    hide: () => {
      marker.hidden = true;
    },
  };
};

export const createBlockHandle = ({
  article,
  isEnabled,
  onMove,
}: BlockHandleOptions): BlockHandle => {
  const handle = document.createElement('button');
  handle.type = 'button';
  handle.className = 'pe-handle';
  handle.hidden = true;
  handle.tabIndex = -1;
  handle.setAttribute('aria-label', '끌어서 이동');
  handle.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="5" r="1.75"/><circle cx="9" cy="12" r="1.75"/><circle cx="9" cy="19" r="1.75"/><circle cx="15" cy="5" r="1.75"/><circle cx="15" cy="12" r="1.75"/><circle cx="15" cy="19" r="1.75"/></svg>`;
  const marker = createMarker(article);
  let block: Block | undefined;
  let isDragging = false;

  const hide = () => {
    if (isDragging) return;
    block = undefined;
    handle.hidden = true;
  };

  const update = (e: PointerEvent) => {
    if (isDragging) return;
    if (!isEnabled()) {
      hide();
      return;
    }
    if (handle.contains(e.target as Node)) return;
    const { left, right } = article.getBoundingClientRect();
    const isInside = e.clientX >= left - GUTTER && e.clientX <= right;
    const found = isInside
      ? findBlockAt(article, e.clientY, MAX_DISTANCE)
      : undefined;
    if (!found) {
      hide();
      return;
    }
    block = found.block;
    const { top, height } = found.rect;
    const lineHeight =
      parseFloat(getComputedStyle(block.first).lineHeight) || HANDLE_HEIGHT;
    const center = top + Math.min(lineHeight, height) / 2;
    handle.style.left = `${Math.max(VIEWPORT_MARGIN, left - GUTTER)}px`;
    handle.style.top = `${center - HANDLE_HEIGHT / 2}px`;
    handle.hidden = false;
  };

  const startDrag = (down: PointerEvent, target: Block) => {
    const drag = new AbortController();
    const { signal } = drag;
    const elements = getBlockElements(target);
    let y = down.clientY;
    let slot: Slot | undefined;
    let stopAutoScroll: (() => void) | undefined;

    const updateMarker = () => {
      const found = findMoveSlotAt(article, target, y);
      slot = found?.slot;
      if (found) marker.show(found.y);
      else marker.hide();
    };

    const begin = () => {
      isDragging = true;
      handle.setPointerCapture(down.pointerId);
      handle.dataset.dragging = '';
      elements.forEach((el) => el.classList.add('pe-dragging'));
      stopAutoScroll = startAutoScroll(() => y, updateMarker);
    };

    const end = (shouldMove: boolean) => {
      drag.abort();
      if (!isDragging) return;
      stopAutoScroll?.();
      isDragging = false;
      delete handle.dataset.dragging;
      elements.forEach((el) => el.classList.remove('pe-dragging'));
      marker.hide();
      hide();
      if (shouldMove && slot) onMove(target, slot);
    };

    const move = (e: PointerEvent) => {
      if (e.pointerId !== down.pointerId) return;
      if (!isDragging) {
        const distance = Math.hypot(
          e.clientX - down.clientX,
          e.clientY - down.clientY,
        );
        if (distance < DRAG_THRESHOLD) return;
        begin();
      }
      y = e.clientY;
      handle.style.top = `${y - HANDLE_HEIGHT / 2}px`;
      updateMarker();
    };

    const finish = (e: PointerEvent) => {
      if (e.pointerId === down.pointerId) end(e.type === 'pointerup');
    };

    window.addEventListener('pointermove', move, { signal });
    window.addEventListener('pointerup', finish, { signal });
    window.addEventListener('pointercancel', finish, { signal });
    window.addEventListener('blur', () => end(false), { signal });
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        end(false);
      },
      { signal, capture: true },
    );
  };

  window.addEventListener('pointermove', update, { passive: true });
  window.addEventListener('scroll', hide, { passive: true });
  keepEditorFocus(handle);
  attachTooltip(handle, ['⌘⇧↑', '⌘⇧↓']);
  handle.addEventListener('pointerdown', (e) => {
    if (e.button === 0 && e.isPrimary && block) startDrag(e, block);
  });

  document.body.append(handle);
  return { hide, isDragging: () => isDragging };
};
