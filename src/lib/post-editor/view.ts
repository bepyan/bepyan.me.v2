import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { indentUnit } from '@codemirror/language';
import {
  Compartment,
  EditorState,
  type Extension,
  Prec,
} from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';

import type { Direction } from './block-gap';
import { type BlockKind, livePreview } from './live-preview';

export type EditorKind = BlockKind | 'code' | 'title' | 'new';

export interface EditorActions {
  onSave: () => void;
  onInsertBelow: () => void;
  onRemove: () => void;
  onMove: (direction: Direction) => void;
  onCancel: () => void;
  onChange: () => void;
}

interface EditorViewOptions extends EditorActions {
  parent: HTMLElement;
  doc: string;
  kind: EditorKind;
  images?: HTMLElement[];
  faviconHosts?: Set<string>;
}

const readOnly = new Compartment();

export const setReadOnly = (view: EditorView, isReadOnly: boolean): void => {
  view.dispatch({
    effects: readOnly.reconfigure(EditorState.readOnly.of(isReadOnly)),
  });
};

const singleLine = EditorState.transactionFilter.of((tr) =>
  tr.newDoc.lines > 1 ? [] : tr,
);

const flattenPaste = EditorView.clipboardInputFilter.of((text) =>
  text.replace(/\s*\n\s*/g, ' '),
);

const toCommand = (action: () => void) => () => {
  action();
  return true;
};

const removeOnBackspace = (onRemove: () => void) =>
  Prec.highest(
    EditorView.domEventHandlers({
      keydown: (e, { state }) => {
        // 길게 눌러 글을 지우다가 블록까지 지우지 않게 한다
        if (e.key !== 'Backspace' || e.repeat || e.isComposing) return false;
        if (state.doc.length > 0 || state.readOnly) return false;
        onRemove();
        return true;
      },
    }),
  );

const getIndentUnit = (kind: EditorKind, doc: string) => {
  if (kind === 'code') return /^\t/m.test(doc) ? '\t' : '  ';
  return /^\s*\d+[.)]/.test(doc) ? '   ' : '  ';
};

const SINGLE_TILDE = {
  resolve: 'Strikethrough',
  mark: 'StrikethroughMark',
};

type MarkdownExtension = NonNullable<
  NonNullable<Parameters<typeof markdown>[0]>['extensions']
>;

/** remark-gfm은 `~물결 하나~`도 취소선으로 해석한다. */
const singleTildeStrikethrough: MarkdownExtension = {
  parseInline: [
    {
      name: 'SingleTilde',
      after: 'Strikethrough',
      parse: (cx, next, pos) => {
        const tilde = '~'.charCodeAt(0);
        if (next !== tilde || cx.char(pos + 1) === tilde) return -1;
        const before = cx.slice(pos - 1, pos);
        const after = cx.slice(pos + 1, pos + 2);
        if (before === '~') return -1;
        return cx.addDelimiter(
          SINGLE_TILDE,
          pos,
          pos + 1,
          /\S/.test(after),
          /\S/.test(before),
        );
      },
    },
  ],
};

const markdownExtension = () =>
  markdown({
    base: markdownLanguage,
    completeHTMLTags: false,
    extensions: [
      { remove: ['Subscript', 'Superscript', 'Emoji'] },
      singleTildeStrikethrough,
    ],
  });

export const createEditorView = ({
  parent,
  doc,
  kind,
  images = [],
  faviconHosts = new Set(),
  onSave,
  onInsertBelow,
  onRemove,
  onMove,
  onCancel,
  onChange,
}: EditorViewOptions): EditorView => {
  const isSingleLine = kind === 'cell' || kind === 'title';

  const extensions: Extension[] = [
    Prec.highest(
      keymap.of([
        { key: 'Mod-Enter', run: toCommand(onSave) },
        { key: 'Shift-Mod-Enter', run: toCommand(onInsertBelow) },
        { key: 'Shift-Mod-Backspace', run: toCommand(onRemove) },
        { key: 'Shift-Mod-ArrowUp', run: toCommand(() => onMove('up')) },
        { key: 'Shift-Mod-ArrowDown', run: toCommand(() => onMove('down')) },
        { key: 'Escape', run: toCommand(onCancel) },
        ...(isSingleLine ? [{ key: 'Enter', run: toCommand(onSave) }] : []),
      ]),
    ),
    history(),
    ...(isSingleLine ? [] : [removeOnBackspace(onRemove)]),
    readOnly.of([]),
    EditorState.tabSize.of(2),
    indentUnit.of(getIndentUnit(kind, doc)),
    EditorView.editorAttributes.of({ class: 'pe-editor' }),
    EditorView.contentAttributes.of({
      'aria-label': '원본 마크다운 편집',
      spellcheck: 'false',
    }),
    EditorView.updateListener.of((update) => {
      if (update.docChanged || update.selectionSet) onChange();
    }),
  ];
  if (isSingleLine) extensions.push(singleLine, flattenPaste);
  if (kind !== 'code') extensions.push(EditorView.lineWrapping);
  if (kind !== 'code' && kind !== 'title') {
    extensions.push(
      markdownExtension(),
      livePreview({
        kind: kind === 'new' ? 'text' : kind,
        images,
        faviconHosts,
      }),
    );
  }
  if (kind === 'list' || kind === 'code' || kind === 'new') {
    extensions.push(keymap.of([indentWithTab]));
  }
  extensions.push(keymap.of([...defaultKeymap, ...historyKeymap]));

  return new EditorView({
    parent,
    state: EditorState.create({ doc, extensions }),
  });
};
