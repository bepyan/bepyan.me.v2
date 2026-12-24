export const ID_PREFIX = 'preview-';

const POST_PATH = /^\/(?:en\/)?post\/[^/]+\/?$/;

export const isPostPath = (pathname: string): boolean =>
  POST_PATH.test(pathname);

export const trimSlash = (pathname: string): string =>
  pathname.replace(/\/$/, '');

/** @example /en/post/dotfiles -> /preview/en/post/dotfiles.html */
export const toPreviewPath = (pathname: string): string =>
  `/preview${trimSlash(pathname)}.html`;
