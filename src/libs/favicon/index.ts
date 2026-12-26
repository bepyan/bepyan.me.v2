export const getHost = (href: string): string | undefined =>
  /^https?:/.test(href) && URL.canParse(href)
    ? new URL(href).hostname
    : undefined;

export const getFaviconAttributes = (host: string): Record<string, string> => ({
  'data-favicon': '',
  style: `--favicon: url('/favicons/${host}.png')`,
});
