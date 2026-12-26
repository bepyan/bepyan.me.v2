const OPEN_DELAY_MS = 400;
const SKIP_DELAY_MS = 300;
const GAP = 10;
const VIEWPORT_MARGIN = 8;

let tooltip: HTMLElement | undefined;
let owner: HTMLElement | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let closedAt = -Infinity;

const hide = () => {
  clearTimeout(timer);
  owner = undefined;
  if (!tooltip?.matches(':popover-open')) return;
  tooltip.hidePopover();
  closedAt = performance.now();
};

const createTooltip = () => {
  const el = document.createElement('div');
  el.className = 'pe-tooltip';
  el.popover = 'manual';
  document.body.append(el);
  window.addEventListener('keydown', hide, { capture: true });
  window.addEventListener('scroll', hide, { passive: true });
  return el;
};

const place = (el: HTMLElement, target: HTMLElement) => {
  const anchor = target.getBoundingClientRect();
  const { offsetWidth: width, offsetHeight: height } = el;
  const below = anchor.bottom + GAP;
  const isBelow = below + height + VIEWPORT_MARGIN <= innerHeight;
  const center = anchor.left + anchor.width / 2;
  const maxLeft = document.documentElement.clientWidth - width;
  const left = Math.max(
    VIEWPORT_MARGIN,
    Math.min(center - width / 2, maxLeft - VIEWPORT_MARGIN),
  );
  el.style.left = `${left}px`;
  el.style.top = `${isBelow ? below : anchor.top - GAP - height}px`;
  el.style.transformOrigin = `${center - left}px ${isBelow ? 'top' : 'bottom'}`;
};

const show = (target: HTMLElement, shortcuts: string[], isInstant: boolean) => {
  tooltip ??= createTooltip();
  tooltip.replaceChildren(
    target.ariaLabel ?? '',
    ...shortcuts.map((shortcut) => {
      const key = document.createElement('kbd');
      key.textContent = shortcut;
      return key;
    }),
  );
  tooltip.toggleAttribute('data-instant', isInstant);
  tooltip.showPopover();
  place(tooltip, target);
};

export const attachTooltip = (
  target: HTMLElement,
  shortcuts: string[],
): void => {
  const open = (isImmediate: boolean) => {
    hide();
    owner = target;
    if (isImmediate || performance.now() - closedAt < SKIP_DELAY_MS) {
      show(target, shortcuts, true);
    } else {
      timer = setTimeout(() => show(target, shortcuts, false), OPEN_DELAY_MS);
    }
  };
  const close = () => {
    if (owner === target) hide();
  };

  target.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'touch' || e.buttons > 0) return;
    open(false);
  });
  target.addEventListener('focus', () => {
    if (target.matches(':focus-visible')) open(true);
  });
  target.addEventListener('pointerleave', close);
  target.addEventListener('pointerdown', close);
  target.addEventListener('blur', close);
};
