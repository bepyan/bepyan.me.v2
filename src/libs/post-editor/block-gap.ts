import type { EditPayload } from '../../../plugins/post-editor';
import { getRange, POSITIONED, RANGE } from './source-range';

type BlockPayload = Extract<EditPayload, { type: 'block' }>;
type BlockEdit = Pick<BlockPayload, 'start' | 'end' | 'expected' | 'text'>;

export interface Block {
  first: HTMLElement;
  last: HTMLElement;
}

interface Gap {
  prev?: Block;
  next?: Block;
}

export interface Slot {
  anchor: HTMLElement;
  side: 'before' | 'after';
  neighbor: HTMLElement;
}

const isStrayParagraph = (el: Element) =>
  el.tagName === 'P' && !el.matches(RANGE) && el.childNodes.length === 0;

/** <p> 안의 <figure>를 HTML 파서가 밖으로 꺼내면 닫는 태그는 빈 <p>로 남는다. */
const findDetachedEnd = (paragraph: HTMLElement) => {
  if (paragraph.tagName !== 'P') return undefined;
  let el = paragraph.nextElementSibling;
  if (el?.tagName !== 'FIGURE') return undefined;
  while (el && !el.matches(POSITIONED)) {
    if (isStrayParagraph(el)) return el as HTMLElement;
    el = el.nextElementSibling;
  }
  return undefined;
};

/** astro-island은 display: contents라 자신의 크기가 없다. */
const getContentsRect = (el: HTMLElement) => {
  const range = document.createRange();
  range.selectNodeContents(el);
  const rect = range.getBoundingClientRect();
  return rect.height > 0 ? rect : undefined;
};

const isRendered = (el: HTMLElement) =>
  el.getClientRects().length > 0 || getContentsRect(el) !== undefined;

const getBlocks = (article: HTMLElement) => {
  const blocks: Block[] = [];
  let el = article.firstElementChild as HTMLElement | null;
  while (el) {
    const last: HTMLElement = (el.matches(RANGE) && findDetachedEnd(el)) || el;
    if (isRendered(el) && !isStrayParagraph(el)) {
      blocks.push({ first: el, last });
    }
    el = last.nextElementSibling as HTMLElement | null;
  }
  return blocks;
};

const getGaps = (article: HTMLElement): Gap[] => {
  const blocks = getBlocks(article);
  if (blocks.length === 0) return [];
  return [
    { next: blocks[0] },
    ...blocks.map((prev, i) => ({ prev, next: blocks[i + 1] })),
  ];
};

const toSlot = ({ prev, next }: Gap): Slot | undefined => {
  if (prev?.first.matches(POSITIONED)) {
    return { anchor: prev.first, side: 'after', neighbor: prev.last };
  }
  if (next?.first.matches(POSITIONED)) {
    return { anchor: next.first, side: 'before', neighbor: next.first };
  }
  return undefined;
};

const getSlots = (article: HTMLElement) =>
  getGaps(article)
    .map(toSlot)
    .filter((slot) => slot !== undefined);

const getBlockRect = ({ first, last }: Block) => {
  const range = document.createRange();
  range.setStartBefore(first);
  range.setEndAfter(last);
  const rect = range.getBoundingClientRect();
  return rect.height > 0 ? rect : (getContentsRect(first) ?? rect);
};

const EDGE_OFFSET = 14;

const getGapY = ({ prev, next }: Gap) => {
  const top = prev && getBlockRect(prev).bottom;
  const bottom = next && getBlockRect(next).top;
  if (top === undefined) return bottom! - EDGE_OFFSET;
  if (bottom === undefined) return top + EDGE_OFFSET;
  return (top + bottom) / 2;
};

export const findSlotAt = (
  article: HTMLElement,
  y: number,
  maxDistance: number,
): { slot: Slot; y: number } | undefined => {
  let nearest: { gap: Gap; y: number } | undefined;
  for (const gap of getGaps(article)) {
    const gapY = getGapY(gap);
    if (Math.abs(gapY - y) > maxDistance) continue;
    if (nearest && Math.abs(nearest.y - y) <= Math.abs(gapY - y)) continue;
    nearest = { gap, y: gapY };
  }
  const slot = nearest && toSlot(nearest.gap);
  return slot && { slot, y: nearest!.y };
};

const containsNode = ({ first, last }: Block, node: Node) => {
  for (let el: Element | null = first; el; el = el.nextElementSibling) {
    if (el.contains(node)) return true;
    if (el === last) return false;
  }
  return false;
};

export const findBlockOf = (
  article: HTMLElement,
  node: Node,
): Block | undefined =>
  getBlocks(article).find(
    (block) => block.first.matches(POSITIONED) && containsNode(block, node),
  );

export const removeBlockNodes = ({ first, last }: Block): void => {
  const range = document.createRange();
  range.setStartBefore(first);
  range.setEndAfter(last);
  range.deleteContents();
};

export const findSlotBelow = (
  article: HTMLElement,
  el: HTMLElement,
): Slot | undefined => {
  const gaps = getGaps(article);
  const gap = article.contains(el)
    ? gaps.find(({ prev }) => prev?.first.contains(el))
    : gaps[0];
  return gap && toSlot(gap);
};

export const getSlotOffset = ({ anchor, side }: Slot): number => {
  const { start, end } = getRange(anchor);
  return side === 'after' ? end : start;
};

/** 앞서 저장한 블록이 여러 블록으로 나뉘면 기준 블록이 달라지므로 빈 줄만 사이에 둔 자리는 같은 자리로 본다. */
export const findSlotByOffset = (
  article: HTMLElement,
  source: string,
  offset: number,
): Slot | undefined =>
  getSlots(article).find((slot) => {
    const slotOffset = getSlotOffset(slot);
    const between = source.slice(
      Math.min(slotOffset, offset),
      Math.max(slotOffset, offset),
    );
    return !between.trim();
  });

export const findSlotByAnchor = (
  article: HTMLElement,
  source: string,
  side: Slot['side'],
  expected: string,
): Slot | undefined => {
  const slots = getSlots(article).filter((slot) => {
    const { start, end } = getRange(slot.anchor);
    return slot.side === side && source.slice(start, end) === expected;
  });
  return slots.length === 1 ? slots[0] : undefined;
};

/** 서버가 충돌을 확인할 수 있도록 기준 블록을 새 블록이 붙은 원문으로 바꾸는 편집을 만든다. */
export const createInsertion = (
  source: string,
  { anchor, side }: Slot,
  text: string,
): BlockEdit & { insertedAt: number } => {
  const { start, end } = getRange(anchor);
  const expected = source.slice(start, end);
  if (side === 'after') {
    const isTight = /^[ \t]*\n(?![ \t]*(\n|$))/.test(source.slice(end));
    return {
      start,
      end,
      expected,
      text: `${expected}\n\n${text}${isTight ? '\n' : ''}`,
      insertedAt: end + 2,
    };
  }
  const isTight = /[^\s][ \t]*\n[ \t]*$/.test(source.slice(0, start));
  const lead = isTight ? '\n' : '';
  return {
    start,
    end,
    expected,
    text: `${lead}${text}\n\n${expected}`,
    insertedAt: start + lead.length,
  };
};
