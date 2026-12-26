import { isSlidePath, toPreviewPath, trimSlash } from './shared';
import { createSlidePreview } from './slide';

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

export const loadPreview = (
  pathname: string,
): Promise<DocumentFragment | null> => {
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

export const createContent = async ({
  href,
  pathname,
}: HTMLAnchorElement): Promise<Node | null> => {
  if (isSlidePath(pathname)) return createSlidePreview(href);
  const preview = await loadPreview(trimSlash(pathname));
  return preview && document.importNode(preview, true);
};
