import { computePosition, flip, offset, shift, size } from '@floating-ui/dom';

import { ID_PREFIX, isPostPath, toPreviewPath, trimSlash } from './shared';

const FETCH_DELAY_MS = 50;
const SHOW_DELAY_MS = 250;
const CLOSE_DELAY_MS = 300;
const GAP = 6;
const VIEWPORT_MARGIN = 8;
const SCROLL_MARGIN = 16;
const PREFETCH_MARGIN = '200px';

const LINK_SELECTOR = '.mdx a[href], [data-link-preview] a[href]';

type Trigger = 'pointer' | 'focus';

interface Request {
  link: HTMLAnchorElement;
  trigger: Trigger;
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const decodeHash = (hash: string) => {
  try {
    return decodeURIComponent(hash.slice(1));
  } catch {
    return hash.slice(1);
  }
};

const fetchHtml = async (pathname: string) => {
  const response = await fetch(pathname, { priority: 'low' });
  return response.ok ? response.text() : null;
};

const loadHtml = async (pathname: string) => {
  if (!import.meta.env.DEV) return fetchHtml(toPreviewPath(pathname));

  const html = await fetchHtml(pathname);
  if (!html) return null;
  const { extractPreview } = await import('./extract');
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return extractPreview(doc, new URL(pathname, location.origin));
};

const fetchPreview = async (pathname: string) => {
  const html = await loadHtml(pathname);
  if (!html) return null;
  const template = document.createElement('template');
  template.innerHTML = html;
  template.content.querySelectorAll('meta').forEach((el) => el.remove());
  return template.content;
};

const previews = new Map<string, Promise<DocumentFragment | null>>();

const loadPreview = (pathname: string) => {
  const cached = previews.get(pathname);
  if (cached) return cached;

  const preview = fetchPreview(pathname)
    .catch(() => null)
    .then((result) => {
      if (!result) previews.delete(pathname);
      return result;
    });
  previews.set(pathname, preview);
  return preview;
};

const createCard = () => {
  const card = document.createElement('div');
  card.className = 'link-preview';
  card.popover = 'manual';
  card.tabIndex = -1;
  card.ariaHidden = 'true';
  document.body.append(card);
  return card;
};

const scrollToHash = (card: HTMLElement, hash: string) => {
  const id = CSS.escape(`${ID_PREFIX}${decodeHash(hash)}`);
  const target = hash ? card.querySelector(`#${id}`) : null;
  card.scrollTop = target
    ? card.scrollTop +
      target.getBoundingClientRect().top -
      card.getBoundingClientRect().top -
      SCROLL_MARGIN
    : 0;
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

const prefetchNearby = (links: HTMLAnchorElement[]) => {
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
  links.forEach((link) => observer.observe(link));
};

export const initLinkPreview = (): void => {
  const card = createCard();
  let pending: Request | undefined;
  let shown: Request | undefined;
  let closeTimer: ReturnType<typeof setTimeout> | undefined;

  const isInCard = (target: EventTarget | null) =>
    target instanceof Node && card.contains(target);

  const findLink = (target: EventTarget | null) => {
    if (!(target instanceof Element) || isInCard(target)) return null;
    if (document.documentElement.hasAttribute('data-post-editing')) return null;

    const link = target.closest<HTMLAnchorElement>(LINK_SELECTOR);
    if (!link || link.closest('[data-no-preview]')) return null;
    if (link.origin !== location.origin) return null;
    if (!isPostPath(link.pathname)) return null;
    if (trimSlash(link.pathname) === trimSlash(location.pathname)) {
      return null;
    }
    return link;
  };

  const hide = () => {
    clearTimeout(closeTimer);
    pending = undefined;
    if (!shown) return;
    shown = undefined;
    card.hidePopover();
    card.replaceChildren();
  };

  const scheduleHide = () => {
    pending = undefined;
    clearTimeout(closeTimer);
    closeTimer = setTimeout(hide, CLOSE_DELAY_MS);
  };

  const keepOpen = () => {
    clearTimeout(closeTimer);
    pending = undefined;
  };

  const show = async (request: Request, preview: DocumentFragment) => {
    const { link } = request;
    hide();
    shown = request;
    card.replaceChildren(document.importNode(preview, true));
    card.style.removeProperty('--available-height');
    card.showPopover();

    const { x, y } = await computePosition(link, card, {
      strategy: 'fixed',
      placement: 'bottom-start',
      middleware: [
        offset(GAP),
        flip({ padding: VIEWPORT_MARGIN }),
        shift({ padding: VIEWPORT_MARGIN }),
        size({
          padding: VIEWPORT_MARGIN,
          apply: ({ availableHeight }) => {
            card.style.setProperty(
              '--available-height',
              `${availableHeight}px`,
            );
          },
        }),
      ],
    });
    card.style.left = `${x}px`;
    card.style.top = `${y}px`;
    scrollToHash(card, link.hash);
  };

  const open = async (link: HTMLAnchorElement, trigger: Trigger) => {
    if (link === shown?.link) return keepOpen();
    if (link === pending?.link) return;

    if (shown) scheduleHide();
    const request = { link, trigger };
    pending = request;

    await wait(FETCH_DELAY_MS);
    if (pending !== request) return;
    const [preview] = await Promise.all([
      loadPreview(trimSlash(link.pathname)),
      wait(SHOW_DELAY_MS - FETCH_DELAY_MS),
    ]);
    if (pending !== request) return;

    pending = undefined;
    if (preview && link.isConnected) await show(request, preview);
  };

  const leave = (trigger: Trigger) => {
    if ((pending ?? shown)?.trigger === trigger) scheduleHide();
  };

  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse' || e.buttons > 0) return;
    if (isInCard(e.target)) return keepOpen();
    const link = findLink(e.target);
    if (link) void open(link, 'pointer');
    else leave('pointer');
  });
  document.documentElement.addEventListener('pointerleave', () =>
    leave('pointer'),
  );
  document.addEventListener('focusin', (e) => {
    const link = findLink(e.target);
    if (link?.matches(':focus-visible')) void open(link, 'focus');
  });
  document.addEventListener('focusout', () => leave('focus'));
  document.addEventListener('pointerdown', (e) => {
    if (!isInCard(e.target)) hide();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hide();
  });
  document.addEventListener(
    'scroll',
    (e) => {
      if (shown && !isInCard(e.target)) hide();
    },
    { capture: true, passive: true },
  );
  window.addEventListener('pagehide', hide);

  if (canPrefetch()) {
    prefetchNearby(
      [...document.querySelectorAll(LINK_SELECTOR)]
        .map(findLink)
        .filter((link) => link !== null),
    );
  }
};
