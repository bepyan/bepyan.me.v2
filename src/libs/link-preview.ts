import { computePosition, flip, offset, shift } from '@floating-ui/dom';

const FETCH_DELAY_MS = 150;
const SHOW_DELAY_MS = 500;
const CLOSE_DELAY_MS = 300;
const GAP = 6;
const VIEWPORT_MARGIN = 8;
const SCROLL_MARGIN = 16;
const ID_PREFIX = 'preview-';

const LINK_SELECTOR = '.mdx a[href], [data-link-preview] a[href]';
const POST_PATH = /^\/(?:en\/)?post\/[^/]+\/?$/;
const FOCUSABLE =
  'a, button, input, select, textarea, summary, audio, video, [tabindex]';

interface Preview {
  title: string;
  date: string;
  article: Element;
}

type Trigger = 'pointer' | 'focus';

interface Request {
  link: HTMLAnchorElement;
  trigger: Trigger;
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const toPathname = (pathname: string) => pathname.replace(/\/$/, '');

const decodeHash = (hash: string) => {
  try {
    return decodeURIComponent(hash.slice(1));
  } catch {
    return hash.slice(1);
  }
};

const resolveUrls = (root: Element, attribute: string, base: string) => {
  root.querySelectorAll(`[${attribute}]:not(svg *)`).forEach((el) => {
    const url = URL.parse(el.getAttribute(attribute)!, base);
    if (url) el.setAttribute(attribute, url.href);
  });
};

const sanitizeArticle = (article: Element, base: string) => {
  article.className = 'mdx';
  article
    .querySelectorAll('script, style, link, template, noscript, iframe')
    .forEach((el) => el.remove());
  article
    .querySelectorAll('astro-island, astro-slot')
    .forEach((el) => el.replaceWith(...el.childNodes));

  resolveUrls(article, 'href', base);
  resolveUrls(article, 'src', base);
  resolveUrls(article, 'poster', base);

  article.querySelectorAll('[id]:not(svg *)').forEach((el) => {
    el.id = `${ID_PREFIX}${el.id}`;
  });
  article
    .querySelectorAll('img')
    .forEach((el) => el.setAttribute('loading', 'lazy'));
  article
    .querySelectorAll(FOCUSABLE)
    .forEach((el) => el.setAttribute('tabindex', '-1'));

  for (const el of [article, ...article.querySelectorAll('*')]) {
    for (const name of el.getAttributeNames()) {
      if (name.startsWith('data-src-')) el.removeAttribute(name);
    }
  }
};

const fetchPreview = async (pathname: string): Promise<Preview | null> => {
  const response = await fetch(pathname);
  if (!response.ok) return null;

  const doc = new DOMParser().parseFromString(
    await response.text(),
    'text/html',
  );
  const article = doc.querySelector('article.mdx');
  if (!article) return null;

  sanitizeArticle(article, response.url);
  return {
    title: doc.querySelector('main header h1')?.textContent ?? '',
    date: doc.querySelector('main header > p')?.textContent ?? '',
    article,
  };
};

const previews = new Map<string, Promise<Preview | null>>();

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

const createText = (className: string, text: string) => {
  const el = document.createElement('div');
  el.className = className;
  el.textContent = text;
  return el;
};

const scrollToHash = (card: HTMLElement, hash: string) => {
  const id = CSS.escape(`${ID_PREFIX}${decodeHash(hash)}`);
  const target = hash ? card.querySelector(`#${id}`) : null;
  card.scrollTop = target
    ? target.getBoundingClientRect().top -
      card.getBoundingClientRect().top -
      SCROLL_MARGIN
    : 0;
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
    if (!POST_PATH.test(link.pathname)) return null;
    if (toPathname(link.pathname) === toPathname(location.pathname)) {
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

  const show = async (request: Request, preview: Preview) => {
    const { link } = request;
    hide();
    shown = request;
    card.replaceChildren(
      createText('link-preview-title', preview.title),
      createText('link-preview-date', preview.date),
      document.importNode(preview.article, true),
    );
    card.showPopover();
    scrollToHash(card, link.hash);

    const { x, y } = await computePosition(link, card, {
      strategy: 'fixed',
      placement: 'bottom-start',
      middleware: [
        offset(GAP),
        flip({ padding: VIEWPORT_MARGIN }),
        shift({ padding: VIEWPORT_MARGIN }),
      ],
    });
    card.style.left = `${x}px`;
    card.style.top = `${y}px`;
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
      loadPreview(toPathname(link.pathname)),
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
};
