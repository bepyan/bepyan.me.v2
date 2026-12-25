import { Glob } from 'bun';

import { ensureFavicon } from '../plugins/favicon-store';
import { getHost } from '../src/libs/favicon';

const BOLD_LINK_URL =
  /(?:\[\*\*[^\]]+\*\*|\*\*\[[^\]]+)\]\(<?(https?:\/\/[^\s)>]+)/g;

async function fetchFavicons() {
  const hosts = new Set<string>();
  for await (const path of new Glob('src/content/post/**/*.mdx').scan('.')) {
    const content = await Bun.file(path).text();
    for (const [, url] of content.matchAll(BOLD_LINK_URL)) {
      const host = getHost(url);
      if (host) hosts.add(host);
    }
  }
  await Promise.all([...hosts].map(ensureFavicon));
}

await fetchFavicons();
