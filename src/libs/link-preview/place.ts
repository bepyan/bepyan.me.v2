import {
  computePosition,
  flip,
  offset,
  type Placement,
  shift,
  size,
} from '@floating-ui/dom';

import { ID_PREFIX } from './shared';

const LINK_GAP = 6;
const POINTER_GAP = 24;
const VIEWPORT_MARGIN = 8;
const SCROLL_MARGIN = 16;

const getAnchor = (link: Element, pointerX?: number) => {
  if (pointerX === undefined) {
    return {
      reference: link,
      gap: LINK_GAP,
      placements: ['bottom-start', 'top-start'] satisfies Placement[],
    };
  }

  const { top, height } = link.getBoundingClientRect();
  const rect = new DOMRect(pointerX, top, 0, height);
  return {
    reference: { getBoundingClientRect: () => rect, contextElement: link },
    gap: POINTER_GAP,
    placements: [
      'right-start',
      'left-start',
      'bottom-start',
      'top-start',
    ] satisfies Placement[],
  };
};

/** pointerX를 넘기면 링크 위아래 대신 마우스 옆에 놓는다. */
export const placeCard = async (
  card: HTMLElement,
  link: Element,
  pointerX?: number,
): Promise<void> => {
  const { reference, gap, placements } = getAnchor(link, pointerX);
  const [placement, ...fallbackPlacements] = placements;
  const { x, y } = await computePosition(reference, card, {
    strategy: 'fixed',
    placement,
    middleware: [
      offset(gap),
      flip({
        padding: VIEWPORT_MARGIN,
        crossAxis: false,
        fallbackPlacements,
      }),
      shift({ padding: VIEWPORT_MARGIN }),
      size({
        padding: VIEWPORT_MARGIN,
        apply: ({ availableHeight }) => {
          card.style.setProperty('--available-height', `${availableHeight}px`);
        },
      }),
    ],
  });
  card.style.left = `${x}px`;
  card.style.top = `${y}px`;
};

const decodeHash = (hash: string) => {
  try {
    return decodeURIComponent(hash.slice(1));
  } catch {
    return hash.slice(1);
  }
};

export const scrollToHash = (card: HTMLElement, hash: string): void => {
  if (!hash) return;
  const id = CSS.escape(`${ID_PREFIX}${decodeHash(hash)}`);
  const target = card.querySelector(`#${id}`);
  if (!target) return;
  card.scrollTop +=
    target.getBoundingClientRect().top -
    card.getBoundingClientRect().top -
    SCROLL_MARGIN;
};
