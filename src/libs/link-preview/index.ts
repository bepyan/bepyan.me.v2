import { createContent, loadPreview } from './load';
import { placeCard, scrollToHash } from './place';
import { isPostPath, isSlidePath, trimSlash } from './shared';
import { fitSlidePreview } from './slide';

const FETCH_DELAY_MS = 50;
const SHOW_DELAY_MS = 250;
const LIST_SHOW_DELAY_MS = 500;
const CLOSE_DELAY_MS = 150;
const SWITCH_DELAY_MS = 300;
const SCROLL_SETTLE_MS = 100;
const PREFETCH_MARGIN = '200px';

const LINK_SELECTOR = '.mdx a[href], [data-link-preview] a[href]';
const LIST_SELECTOR = '[data-link-preview="list"]';

type Trigger = 'pointer' | 'focus';

interface Request {
  link: HTMLAnchorElement;
  trigger: Trigger;
}

interface Card extends Request {
  el: HTMLElement;
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const isInList = (link: Element) => link.closest(LIST_SELECTOR) !== null;

const createCard = (content: Node) => {
  const el = document.createElement('div');
  el.className = 'link-preview';
  el.popover = 'manual';
  el.tabIndex = -1;
  el.ariaHidden = 'true';
  el.append(content);
  return el;
};

const canPrefetch = () => {
  const { connection } = navigator as Navigator & {
    connection?: { saveData?: boolean };
  };
  return (
    !import.meta.env.DEV &&
    !connection?.saveData &&
    matchMedia('(hover: hover) and (pointer: fine)').matches
  );
};

export const initLinkPreview = (): void => {
  /** 뒤의 카드는 바로 앞 카드 안의 링크에서 열렸다. */
  const cards: Card[] = [];
  let pending: Request | undefined;
  let closeTimer: ReturnType<typeof setTimeout> | undefined;
  let pointerX = 0;
  let isScrolledUnderPointer = false;
  let scrolledAt = -Infinity;

  /** 대상을 담은 카드까지의 개수이고, 카드 밖이면 0이다. */
  const depthOf = (target: EventTarget | null) =>
    target instanceof Node
      ? cards.findIndex(({ el }) => el.contains(target)) + 1
      : 0;

  const findLink = (target: EventTarget | null) => {
    if (!(target instanceof Element)) return null;
    if (document.documentElement.hasAttribute('data-post-editing')) return null;

    const link = target.closest<HTMLAnchorElement>(LINK_SELECTOR);
    if (!link || link.closest('[data-no-preview]')) return null;
    if (link.origin !== location.origin) return null;
    if (!isPostPath(link.pathname) && !isSlidePath(link.pathname)) return null;

    const opened = cards.slice(0, depthOf(link)).map((card) => card.link);
    const isOpened = [location, ...opened].some(
      ({ pathname }) => trimSlash(pathname) === trimSlash(link.pathname),
    );
    return isOpened ? null : link;
  };

  const closeTo = (depth: number) => {
    clearTimeout(closeTimer);
    cards.splice(depth).forEach(({ el }) => el.remove());
  };

  const scheduleCloseTo = (depth: number, delay = CLOSE_DELAY_MS) => {
    clearTimeout(closeTimer);
    if (depth >= cards.length) return;
    closeTimer = setTimeout(() => closeTo(depth), delay);
  };

  const closeAll = () => {
    pending = undefined;
    closeTo(0);
  };

  const prefetchNearby = (root: ParentNode) => {
    if (!canPrefetch()) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { isIntersecting, target } of entries) {
          if (!isIntersecting) continue;
          observer.unobserve(target);
          void loadPreview(trimSlash((target as HTMLAnchorElement).pathname));
        }
      },
      { rootMargin: PREFETCH_MARGIN },
    );
    root.querySelectorAll(LINK_SELECTOR).forEach((el) => {
      const link = findLink(el);
      if (link && isPostPath(link.pathname) && !isInList(link)) {
        observer.observe(link);
      }
    });
  };

  const waitForScrollEnd = async () => {
    while (performance.now() - scrolledAt < SCROLL_SETTLE_MS) {
      await wait(SCROLL_SETTLE_MS);
    }
  };

  const show = async (request: Request, content: Node) => {
    const { link, trigger } = request;
    closeTo(depthOf(link));

    const el = createCard(content);
    document.body.append(el);
    cards.push({ ...request, el });
    el.showPopover();
    fitSlidePreview(el);

    const isBesidePointer = trigger === 'pointer' && isInList(link);
    await placeCard(el, link, isBesidePointer ? pointerX : undefined);
    scrollToHash(el, link.hash);
    prefetchNearby(el);
  };

  const open = async (link: HTMLAnchorElement, trigger: Trigger) => {
    const depth = depthOf(link);
    if (cards[depth]?.link === link) {
      pending = undefined;
      scheduleCloseTo(depth + 1);
      return;
    }

    if (link === pending?.link) return;
    const isFirstInList = isInList(link) && cards.length === 0;
    const showDelay = isFirstInList ? LIST_SHOW_DELAY_MS : SHOW_DELAY_MS;
    scheduleCloseTo(depth, SWITCH_DELAY_MS);
    const request = { link, trigger };
    pending = request;

    await wait(FETCH_DELAY_MS);
    if (pending !== request) return;
    const [content] = await Promise.all([
      createContent(link),
      wait(showDelay - FETCH_DELAY_MS),
    ]);
    if (trigger === 'focus') await waitForScrollEnd();
    if (pending !== request) return;

    pending = undefined;
    if (content && link.isConnected) await show(request, content);
  };

  const leavePointer = (depth: number) => {
    if (pending?.trigger === 'pointer') pending = undefined;
    const isKeptByFocus = cards[0]?.trigger === 'focus';
    scheduleCloseTo(isKeptByFocus ? Math.max(depth, 1) : depth);
  };

  const followPointer = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || e.buttons > 0) return;
    const link = findLink(e.target);
    if (link) void open(link, 'pointer');
    else leavePointer(depthOf(e.target));
  };

  document.addEventListener('pointerover', (e) => {
    if (!isScrolledUnderPointer) followPointer(e);
  });
  document.addEventListener(
    'pointermove',
    (e) => {
      pointerX = e.clientX;
      if (!isScrolledUnderPointer) return;
      isScrolledUnderPointer = false;
      followPointer(e);
    },
    { passive: true },
  );
  document.documentElement.addEventListener('pointerleave', () =>
    leavePointer(0),
  );
  document.addEventListener('focusin', (e) => {
    const link = findLink(e.target);
    if (link?.matches(':focus-visible')) void open(link, 'focus');
  });
  document.addEventListener('focusout', () => {
    if ((pending ?? cards[0])?.trigger !== 'focus') return;
    pending = undefined;
    scheduleCloseTo(0);
  });
  document.addEventListener('pointerdown', (e) => {
    if (depthOf(e.target) === 0) closeAll();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    pending = undefined;
    closeTo(Math.max(cards.length - 1, 0));
  });
  document.addEventListener(
    'scroll',
    (e) => {
      isScrolledUnderPointer = true;
      scrolledAt = performance.now();
      if (pending?.trigger === 'pointer') pending = undefined;
      const depth = depthOf(e.target);
      if (depth < cards.length) closeTo(depth);
    },
    { capture: true, passive: true },
  );
  window.addEventListener('pagehide', closeAll);

  prefetchNearby(document);
};
