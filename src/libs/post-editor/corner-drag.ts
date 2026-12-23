const CORNERS = [
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right',
] as const;

type Corner = (typeof CORNERS)[number];

const STORAGE_KEY = 'post-editor:corner';
const DRAG_THRESHOLD = 5;
const FLICK_MS = 200;
const SNAP: KeyframeAnimationOptions = {
  duration: 480,
  easing: 'cubic-bezier(0.34, 1.25, 0.64, 1)',
};

const readCorner = (): Corner => {
  const stored = localStorage.getItem(STORAGE_KEY);
  return CORNERS.find((corner) => corner === stored) ?? 'top-left';
};

const swallowClick = (e: Event) => {
  e.preventDefault();
  e.stopPropagation();
};

/** 끌어서 놓으면 던진 방향의 모서리에 붙고, 위치를 다음 방문까지 기억한다. */
export const enableCornerDrag = (
  root: HTMLElement,
  handle: HTMLElement,
): void => {
  root.dataset.corner = readCorner();

  const snap = (velocityX: number, velocityY: number) => {
    const from = handle.getBoundingClientRect();
    const x = from.x + from.width / 2 + velocityX * FLICK_MS;
    const y = from.y + from.height / 2 + velocityY * FLICK_MS;
    const corner: Corner = `${y < innerHeight / 2 ? 'top' : 'bottom'}-${
      x < innerWidth / 2 ? 'left' : 'right'
    }`;
    root.dataset.corner = corner;
    localStorage.setItem(STORAGE_KEY, corner);
    handle.style.translate = '';

    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const to = handle.getBoundingClientRect();
    handle.animate(
      { translate: [`${from.x - to.x}px ${from.y - to.y}px`, '0 0'] },
      SNAP,
    );
  };

  handle.addEventListener('pointerdown', (down) => {
    if (down.button !== 0) return;
    const drag = new AbortController();
    const { signal } = drag;
    let isDragging = false;
    let last = down;
    let velocity = { x: 0, y: 0 };

    const move = (e: PointerEvent) => {
      const x = e.clientX - down.clientX;
      const y = e.clientY - down.clientY;
      if (!isDragging) {
        if (Math.hypot(x, y) < DRAG_THRESHOLD) return;
        isDragging = true;
        handle.setPointerCapture(e.pointerId);
        handle.dataset.dragging = '';
      }
      const elapsed = Math.max(e.timeStamp - last.timeStamp, 1);
      velocity = {
        x: (e.clientX - last.clientX) / elapsed,
        y: (e.clientY - last.clientY) / elapsed,
      };
      last = e;
      handle.style.translate = `${x}px ${y}px`;
    };

    const end = () => {
      drag.abort();
      if (!isDragging) return;
      delete handle.dataset.dragging;
      const options = { capture: true, once: true };
      handle.addEventListener('click', swallowClick, options);
      setTimeout(
        () => handle.removeEventListener('click', swallowClick, options),
        0,
      );
      snap(velocity.x, velocity.y);
    };

    window.addEventListener('pointermove', move, { signal });
    window.addEventListener('pointerup', end, { signal });
    window.addEventListener('pointercancel', end, { signal });
  });
};
