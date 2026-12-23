import { patchArticle } from './article-patch';
import { findSlotByOffset, getSlotOffset, type Slot } from './block-gap';
import type { Session } from './session';
import { getRange, POSITIONED } from './source-range';
import { getSourceVersion } from './source-version';

export const fetchArticle = async (
  source: string,
): Promise<HTMLElement | undefined> => {
  const res = await fetch(location.href, { cache: 'no-store' });
  const html = new DOMParser().parseFromString(await res.text(), 'text/html');
  const next = html.querySelector<HTMLElement>('[data-src-file]');
  const isCurrent = next?.dataset.srcVersion === getSourceVersion(source);
  return isCurrent ? next : undefined;
};

const findNodeIndex = (
  nodes: Node[],
  isMatched: (start: number) => boolean,
) => {
  const index = nodes.findIndex(
    (node) =>
      node instanceof HTMLElement &&
      node.matches(POSITIONED) &&
      isMatched(getRange(node).start),
  );
  return index < 0 ? undefined : index;
};

const locateSession = ({ el, slot }: Session) => {
  if (slot) {
    const offset = getSlotOffset(slot);
    return (next: Node[]) => ({
      index: findNodeIndex(next, (start) => start >= offset) ?? next.length,
      replacedCount: 0,
    });
  }
  const offset = getRange(el).start;
  return (next: Node[]) => {
    const index = findNodeIndex(next, (start) => start === offset);
    return index === undefined ? undefined : { index, replacedCount: 1 };
  };
};

const moveBesideNeighbor = (el: HTMLElement, { side, neighbor }: Slot) => {
  if (side === 'before') return;
  const between: Element[] = [];
  let node = neighbor.nextElementSibling;
  while (node && node !== el) {
    between.push(node);
    node = node.nextElementSibling;
  }
  if (node) el.after(...between);
};

export const applyArticle = (
  article: HTMLElement,
  next: HTMLElement,
  source: string,
  session?: Session,
): boolean => {
  if (!session || !article.contains(session.el)) {
    return patchArticle(article, next);
  }
  const offset = session.slot && getSlotOffset(session.slot);
  const live = { el: session.el, locate: locateSession(session) };
  if (!patchArticle(article, next, live)) return false;
  if (offset === undefined) return true;

  session.slot = findSlotByOffset(article, source, offset);
  if (!session.slot) return false;
  moveBesideNeighbor(session.el, session.slot);
  return true;
};
