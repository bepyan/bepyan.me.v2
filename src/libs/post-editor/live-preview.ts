import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { type EditorState, type Range, StateField } from '@codemirror/state';
import { Decoration, EditorView, WidgetType } from '@codemirror/view';

export type BlockKind = 'text' | 'heading' | 'list' | 'quote' | 'cell';

type SyntaxNode = ReturnType<typeof syntaxTree>['topNode'];

interface LivePreviewOptions {
  kind: BlockKind;
  /** 원본의 이미지 순서대로 재사용할, 이미 렌더링된 이미지 */
  images: HTMLElement[];
}

class TextWidget extends WidgetType {
  constructor(readonly text: string) {
    super();
  }
  eq(other: TextWidget) {
    return other.text === this.text;
  }
  toDOM() {
    const span = document.createElement('span');
    span.textContent = this.text;
    return span;
  }
}

class ElementWidget extends WidgetType {
  constructor(readonly element: HTMLElement) {
    super();
  }
  eq(other: ElementWidget) {
    return other.element === this.element;
  }
  toDOM() {
    return this.element.cloneNode(true) as HTMLElement;
  }
}

const HIDDEN = Decoration.replace({});
// CodeMirror가 넣는 <img> 버퍼 때문에 em에 `.mdx img + em` 규칙이 걸리지 않게 한다
const EMPHASIS_WRAPPER = Decoration.mark({ class: 'pe-emphasis' });
const COLLAPSED_LINE = Decoration.line({ class: 'pe-collapsed' });
const LINE_BREAK = document.createElement('br');

const INLINE_TAGS: Record<string, string> = {
  StrongEmphasis: 'strong',
  Emphasis: 'em',
  Strikethrough: 'del',
  InlineCode: 'code',
};

const INLINE_MARKS = new Set([
  'EmphasisMark',
  'StrikethroughMark',
  'CodeMark',
  'LinkMark',
]);

const isExternal = (href: string) => /^https?:/.test(href);

const createLink = (href: string) =>
  Decoration.mark({
    tagName: 'a',
    class: isExternal(href) ? 'external-link' : undefined,
    attributes: { href },
  });

const isTouched = (state: EditorState, from: number, to: number) =>
  state.selection.ranges.some(
    (range) => range.from <= to && range.to >= from && !state.readOnly,
  );

const getChildren = (node: SyntaxNode) => {
  const children: SyntaxNode[] = [];
  for (let child = node.firstChild; child; child = child.nextSibling) {
    children.push(child);
  }
  return children;
};

const hasLinkAncestor = (node: SyntaxNode) => {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (parent.name === 'Link') return true;
  }
  return false;
};

const decodeEntity = (entity: string) => {
  const element = document.createElement('textarea');
  element.innerHTML = entity;
  return element.value;
};

const EMPTY_EXPRESSION = /\{(?:\/\*[\s\S]*?\*\/)?\}/g;
// Lezer는 localhost처럼 점이 없는 주소를 자동 링크로 해석하지 않는다
const BARE_URL = /https?:\/\/[^\s<]*[^\s<.,:;!?'")]/g;

type CharKind = 'word' | 'space' | 'punctuation' | 'code';

const getCharKind = (char: string): CharKind => {
  if (/\s/.test(char)) return 'space';
  return /[\p{L}\p{N}\p{M}]/u.test(char) ? 'word' : 'punctuation';
};

/** remark-smartypants의 기본 규칙과 같은 방향으로 따옴표를 고른다. */
const getSmartQuote = (
  quote: string,
  previous: CharKind | undefined,
  next: CharKind | undefined,
  afterNext: CharKind | undefined,
) => {
  const [open, close] = quote === '"' ? '“”' : '‘’';
  if (next === 'punctuation' && afterNext !== 'word') return close;
  if ((previous === 'space' || previous === 'punctuation') && next === 'word') {
    return open;
  }
  if (previous === 'word' || previous === 'code') return close;
  return !next || next === 'space' ? close : open;
};

interface VisibleChar {
  char: string;
  pos: number;
  kind: CharKind;
}

const addSmartPunctuation = (
  state: EditorState,
  chars: VisibleChar[],
  replace: (from: number, to: number, text: string) => void,
) => {
  for (let i = 0; i < chars.length; i++) {
    const { char, pos, kind } = chars[i];
    if (kind !== 'punctuation') continue;
    if (char === "'" && chars[i + 1]?.char === "'") {
      replace(pos, pos + 2, '”');
      i++;
      continue;
    }
    const isSentenceEnd = /[.?!]/.test(chars[i - 1]?.char ?? '');
    if (char === '"' && isSentenceEnd) {
      replace(pos, pos + 1, '”');
      continue;
    }
    if (char === '"' || char === "'") {
      replace(
        pos,
        pos + 1,
        getSmartQuote(
          char,
          chars[i - 1]?.kind,
          chars[i + 1]?.kind,
          chars[i + 2]?.kind,
        ),
      );
      continue;
    }
    if (char !== '.' && char !== '-') continue;
    let length = 1;
    while (
      chars[i + length]?.char === char &&
      chars[i + length].pos === pos + length &&
      chars[i + length].kind === 'punctuation'
    ) {
      length++;
    }
    if (char === '.' && length >= 3) replace(pos, pos + length, '…');
    if (char === '-' && length === 2) replace(pos, pos + length, '—');
    i += length - 1;
  }
};

const getListLines = (state: EditorState, root: SyntaxNode) => {
  const lines = new Map<
    number,
    { left: string; marker?: string; hideTo: number; isItem: boolean }
  >();
  const isTopOrdered = root.name === 'OrderedList';

  const walk = (
    list: SyntaxNode,
    depth: number,
    left: string,
    counter: { value: number },
  ) => {
    const isOrdered = list.name === 'OrderedList';
    const ownCounter = isOrdered ? { value: 0 } : counter;
    for (const item of getChildren(list)) {
      if (item.name !== 'ListItem') continue;
      const mark = item.firstChild!;
      const firstLine = state.doc.lineAt(item.from);
      const spaces = state.sliceDoc(mark.to, firstLine.to).match(/^[ \t]*/)![0]
        .length;
      const contentStart = mark.to + spaces;
      const contentColumn = contentStart - firstLine.from;
      const itemLeft = isTopOrdered ? `${left} + 24px` : left;

      let marker: string | undefined;
      if (isTopOrdered) marker = `${++ownCounter.value}. `;
      else if (!isOrdered) marker = depth === 0 ? 'disc' : 'circle';

      lines.set(firstLine.from, {
        left: itemLeft,
        marker,
        hideTo: contentStart,
        isItem: true,
      });
      const lastLine = state.doc.lineAt(item.to).number;
      for (let n = firstLine.number + 1; n <= lastLine; n++) {
        const line = state.doc.line(n);
        const indent = line.text.match(/^[ \t]*/)![0].length;
        lines.set(line.from, {
          left: itemLeft,
          hideTo: line.from + Math.min(indent, contentColumn),
          isItem: false,
        });
      }
      for (const child of getChildren(item)) {
        if (child.name === 'BulletList') {
          walk(
            child,
            depth + 1,
            isTopOrdered ? itemLeft : `${itemLeft} + 1rem`,
            ownCounter,
          );
        } else if (child.name === 'OrderedList') {
          walk(child, depth + 1, itemLeft, ownCounter);
        }
      }
    }
  };
  walk(root, 0, '0px', { value: 0 });
  return { lines, isTopOrdered };
};

const buildDecorations = (
  state: EditorState,
  { kind, images }: LivePreviewOptions,
) => {
  const tree =
    ensureSyntaxTree(state, state.doc.length, 200) ?? syntaxTree(state);
  const ranges: Range<Decoration>[] = [];
  const atomic: Range<Decoration>[] = [];
  const opaque: { from: number; to: number; isCode: boolean }[] = [];
  const openTags: { tagName: string; from: number; to: number }[] = [];
  let imageIndex = 0;

  const hide = (from: number, to: number) => {
    if (to > from) ranges.push(HIDDEN.range(from, to));
  };
  const hidePrefix = (from: number, to: number) => {
    if (to <= from) return;
    ranges.push(HIDDEN.range(from, to));
    atomic.push(HIDDEN.range(from, to));
  };

  tree.iterate({
    enter: (ref) => {
      const { name, from, to } = ref;

      if (name in INLINE_TAGS) {
        const isCode = name === 'InlineCode';
        ranges.push(
          Decoration.mark({ tagName: INLINE_TAGS[name] }).range(from, to),
        );
        if (name === 'Emphasis') ranges.push(EMPHASIS_WRAPPER.range(from, to));
        const marks = getChildren(ref.node).filter((child) =>
          INLINE_MARKS.has(child.name),
        );
        const open = marks[0];
        const close = marks.at(-1)!;
        const isShown = isTouched(state, from, to);
        if (isCode) {
          opaque.push({ from, to, isCode: true });
          const code = state.sliceDoc(open.to, close.from);
          const pad = /^ .*[^ ].* $/s.test(code) ? 1 : 0;
          if (!isShown) {
            hide(open.from, open.to + pad);
            hide(close.from - pad, close.to);
          }
          if (kind === 'cell' && !isShown) {
            for (const match of code.matchAll(/\\\|/g)) {
              hide(open.to + match.index, open.to + match.index + 1);
            }
          }
          return false;
        }
        opaque.push({ ...pick(open), isCode: false });
        opaque.push({ ...pick(close), isCode: false });
        if (!isShown) {
          hide(open.from, open.to);
          hide(close.from, close.to);
        }
        return;
      }

      switch (name) {
        case 'Link': {
          const children = getChildren(ref.node);
          const url = children.findLast((child) => child.name === 'URL');
          const marks = children.filter((child) => child.name === 'LinkMark');
          if (!url || marks.length < 2) return;
          ranges.push(
            createLink(state.sliceDoc(url.from, url.to)).range(from, to),
          );
          opaque.push({ ...pick(marks[0]), isCode: false });
          opaque.push({ from: marks[1].from, to, isCode: false });
          if (!isTouched(state, from, to)) {
            hide(marks[0].from, marks[0].to);
            hide(marks[1].from, to);
          }
          return;
        }
        case 'URL': {
          if (hasLinkAncestor(ref.node)) return;
          opaque.push({ from, to, isCode: true });
          ranges.push(createLink(state.sliceDoc(from, to)).range(from, to));
          return;
        }
        case 'Image': {
          opaque.push({ from, to, isCode: true });
          const image = images[imageIndex++];
          if (image && !isTouched(state, from, to)) {
            ranges.push(
              Decoration.replace({ widget: new ElementWidget(image) }).range(
                from,
                to,
              ),
            );
          }
          return false;
        }
        case 'HeaderMark':
          if (kind === 'heading') {
            const spaces = state.sliceDoc(to).match(/^ */)![0].length;
            opaque.push({ from, to: to + spaces, isCode: false });
            if (!isTouched(state, from, to)) hide(from, to + spaces);
          }
          return;
        case 'QuoteMark':
          if (kind === 'quote') {
            const space = state.sliceDoc(to, to + 1) === ' ' ? 1 : 0;
            opaque.push({ from, to: to + space, isCode: false });
            hidePrefix(from, to + space);
            const line = state.doc.lineAt(from);
            if (
              /^[>\s]*$/.test(line.text) &&
              line.number < state.doc.lines &&
              !isTouched(state, line.from, line.to)
            ) {
              ranges.push(COLLAPSED_LINE.range(line.from));
            }
          }
          return;
        case 'Escape':
          opaque.push({ from, to, isCode: true });
          if (!isTouched(state, from, to)) hide(from, from + 1);
          return;
        case 'Entity':
          opaque.push({ from, to, isCode: true });
          if (!isTouched(state, from, to)) {
            ranges.push(
              Decoration.replace({
                widget: new TextWidget(decodeEntity(state.sliceDoc(from, to))),
              }).range(from, to),
            );
          }
          return;
        case 'HTMLTag': {
          opaque.push({ from, to, isCode: false });
          const [, slash, tagName] =
            state.sliceDoc(from, to).match(/^<(\/?)([a-z]+)>$/) ?? [];
          if (tagName && tagName !== 'br') {
            if (!slash) {
              openTags.push({ tagName, from, to });
              return;
            }
            const index = openTags.findLastIndex(
              (tag) => tag.tagName === tagName,
            );
            if (index < 0) return;
            const [opening] = openTags.splice(index);
            ranges.push(Decoration.mark({ tagName }).range(opening.from, to));
            if (!isTouched(state, opening.from, to)) {
              hide(opening.from, opening.to);
              hide(from, to);
            }
            return;
          }
          if (
            /^<br\s*\/?>$/.test(state.sliceDoc(from, to)) &&
            !isTouched(state, from, to)
          ) {
            ranges.push(
              Decoration.replace({
                widget: new ElementWidget(LINE_BREAK),
              }).range(from, to),
            );
          }
          return;
        }
        case 'FencedCode':
        case 'CodeBlock':
          opaque.push({ from, to, isCode: true });
          return false;
      }
    },
  });

  for (const match of state.doc.toString().matchAll(EMPTY_EXPRESSION)) {
    const isInCode = opaque.some(
      ({ from, to, isCode }) =>
        isCode && from <= match.index && match.index < to,
    );
    if (isInCode) continue;
    const to = match.index + match[0].length;
    opaque.push({ from: match.index, to, isCode: true });
    if (!isTouched(state, match.index, to)) hide(match.index, to);
  }

  for (const match of state.doc.toString().matchAll(BARE_URL)) {
    const from = match.index;
    const to = from + match[0].length;
    if (opaque.some((range) => range.from < to && range.to > from)) continue;
    opaque.push({ from, to, isCode: true });
    ranges.push(createLink(match[0]).range(from, to));
  }

  if (kind === 'list') {
    const root = tree.topNode.firstChild;
    if (root?.name === 'BulletList' || root?.name === 'OrderedList') {
      const { lines, isTopOrdered } = getListLines(state, root);
      const isLoose = [...lines.keys()].some(
        (pos) => !state.doc.lineAt(pos).text.trim(),
      );
      for (const [pos, { left, marker, hideTo, isItem }] of lines) {
        const line = state.doc.lineAt(pos);
        const classes = ['pe-list-line'];
        if (!isTopOrdered) classes.push('pe-unordered');
        if (isItem) classes.push(isTopOrdered ? 'pe-ordered' : 'pe-bullet');
        if (isItem && !isTopOrdered && pos > 0) classes.push('pe-spaced');
        if (!line.text.trim() && !isTopOrdered) classes.push('pe-gap');
        if (isLoose && !isTopOrdered && line.to === state.doc.length) {
          classes.push('pe-loose-end');
        }
        ranges.push(
          Decoration.line({
            class: classes.join(' '),
            attributes: {
              style: `--pe-left: calc(${left}); --pe-marker: ${marker && !isTopOrdered ? marker : 'none'}`,
              ...(marker && isTopOrdered && { 'data-marker': marker }),
            },
          }).range(pos),
        );
        hidePrefix(pos, hideTo);
        opaque.push({ from: pos, to: hideTo, isCode: false });
      }
    }
  }

  opaque.sort((a, b) => a.from - b.from);
  const chars: VisibleChar[] = [];
  const text = state.doc.toString();
  let skipIndex = 0;
  for (let pos = 0; pos < text.length; ) {
    while (skipIndex < opaque.length && opaque[skipIndex].to <= pos) {
      skipIndex++;
    }
    const skip = opaque[skipIndex];
    if (skip && skip.from <= pos) {
      if (skip.isCode) chars.push({ char: '', pos, kind: 'code' });
      pos = skip.to;
      continue;
    }
    const char = String.fromCodePoint(text.codePointAt(pos)!);
    chars.push({ char, pos, kind: getCharKind(char) });
    pos += char.length;
  }
  addSmartPunctuation(state, chars, (from, to, replacement) => {
    if (isTouched(state, from, to)) return;
    ranges.push(
      Decoration.replace({ widget: new TextWidget(replacement) }).range(
        from,
        to,
      ),
    );
  });

  return {
    decorations: Decoration.set(ranges, true),
    atomic: Decoration.set(atomic, true),
  };
};

const pick = ({ from, to }: SyntaxNode) => ({ from, to });

/** 문서는 원본 마크다운 그대로 두고 보이는 모양만 최종 화면에 맞춘다. */
export const livePreview = (options: LivePreviewOptions) =>
  StateField.define({
    create: (state) => buildDecorations(state, options),
    update: (value, tr) =>
      tr.docChanged || tr.selection || tr.reconfigured
        ? buildDecorations(tr.state, options)
        : value,
    provide: (field) => [
      EditorView.decorations.from(field, (value) => value.decorations),
      EditorView.atomicRanges.of((view) => view.state.field(field).atomic),
    ],
  });
