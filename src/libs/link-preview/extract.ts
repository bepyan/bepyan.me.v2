import { ID_PREFIX } from './shared';

const FOCUSABLE =
  'a, button, input, select, textarea, summary, audio, video, [tabindex]';

const queryOutsideSvg = (root: Element, selector: string) =>
  [...root.querySelectorAll(selector)].filter((el) => !el.closest('svg'));

const resolveUrls = (root: Element, attribute: string, base: URL) => {
  for (const el of queryOutsideSvg(root, `[${attribute}]`)) {
    const value = el.getAttribute(attribute) ?? '';
    if (!URL.canParse(value, base)) continue;
    const url = new URL(value, base);
    el.setAttribute(
      attribute,
      url.origin === base.origin
        ? `${url.pathname}${url.search}${url.hash}`
        : url.href,
    );
  }
};

const sanitizeArticle = (article: Element, base: URL) => {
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

  for (const el of queryOutsideSvg(article, '[id]')) {
    el.id = `${ID_PREFIX}${el.id}`;
  }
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

/** 배포본은 빌드에서, dev 서버는 브라우저에서 호출하므로 양쪽 DOM에 모두 있는 API만 쓴다. */
export const extractPreview = (doc: Document, base: URL): string | null => {
  const article = doc.querySelector('article.mdx');
  if (!article) return null;

  sanitizeArticle(article, base);

  const createText = (className: string, selector: string) => {
    const el = doc.createElement('div');
    el.className = className;
    el.textContent = doc.querySelector(selector)?.textContent ?? '';
    return el.outerHTML;
  };

  return [
    createText('link-preview-title', 'main header h1'),
    createText('link-preview-date', 'main header > p'),
    article.outerHTML,
  ].join('');
};
