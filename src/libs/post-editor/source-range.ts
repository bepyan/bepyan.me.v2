export interface SourceRange {
  start: number;
  end: number;
}

export interface RangeShift extends SourceRange {
  delta: number;
}

export const RANGE = '[data-src-range]';
/** data-src-block은 통째로 편집하지 않고 새 블록의 기준으로만 쓰는 블록에 붙는다. */
export const POSITIONED = `${RANGE}, [data-src-block]`;

export const getRange = (el: HTMLElement): SourceRange => {
  const { srcRange, srcBlock } = el.dataset;
  const [start, end] = (srcRange ?? srcBlock)!.split(':').map(Number);
  return { start, end };
};

export const setRange = (
  el: HTMLElement,
  { start, end }: SourceRange,
): void => {
  const key = el.matches('[data-src-block]') ? 'srcBlock' : 'srcRange';
  el.dataset[key] = `${start}:${end}`;
};

export const shiftRanges = (from: number, delta: number): void => {
  document.querySelectorAll<HTMLElement>(POSITIONED).forEach((el) => {
    const { start, end } = getRange(el);
    if (end < from) return;
    // 셀을 고치면 그 셀을 감싼 표는 끝만 밀린다
    setRange(el, {
      start: start < from ? start : start + delta,
      end: end + delta,
    });
  });
};

export const applyShifts = (shifts: RangeShift[]): void => {
  document.querySelectorAll<HTMLElement>(POSITIONED).forEach((el) => {
    const { start, end } = getRange(el);
    const shift = shifts.find(
      (piece) => start >= piece.start && start < piece.end,
    );
    if (!shift) return;
    setRange(el, { start: start + shift.delta, end: end + shift.delta });
  });
};

export const replaceRange = (
  source: string,
  { start, end }: SourceRange,
  text: string,
): string => source.slice(0, start) + text + source.slice(end);
