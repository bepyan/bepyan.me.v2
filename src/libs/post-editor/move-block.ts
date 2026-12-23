import type { RangeShift, SourceRange } from './source-range';

export const moveBlock = (
  source: string,
  block: SourceRange,
  to: number,
): { source: string; shifts: RangeShift[] } => {
  const isDown = to >= block.end;
  const head = { start: 0, end: isDown ? block.start : to };
  const passed = isDown
    ? { start: block.end, end: to }
    : { start: to, end: block.start };
  const tail = { start: isDown ? to : block.end, end: source.length };
  const pieces = isDown
    ? [head, passed, block, tail]
    : [head, block, passed, tail];

  let moved = '';
  const shifts: RangeShift[] = [];
  for (const { start, end } of pieces) {
    const raw = source.slice(start, end);
    const lead = raw.match(/^\s*\n/)?.[0].length ?? 0;
    const text = raw.slice(lead).trimEnd();
    if (!text) continue;
    if (moved) moved += '\n\n';
    shifts.push({ start, end, delta: moved.length - (start + lead) });
    moved += text;
  }
  return { source: `${moved}\n`, shifts };
};
