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

import { type BlockKind, livePreview } from './live-preview';

export type EditorKind = BlockKind | 'code' | 'title';

interface EditorViewOptions {
  parent: HTMLElement;
  doc: string;
  kind: EditorKind;
  images?: HTMLElement[];
  onSave: () => void;
  onCancel: () => void;
  onChange: () => void;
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
  onSave,
  onCancel,
  onChange,
}: EditorViewOptions): EditorView => {
  const isSingleLine = kind === 'cell' || kind === 'title';
  const save = () => {
    onSave();
    return true;
  };
  const cancel = () => {
    onCancel();
    return true;
  };

  const extensions: Extension[] = [
    Prec.highest(
      keymap.of([
        { key: 'Mod-Enter', run: save },
        { key: 'Escape', run: cancel },
        ...(isSingleLine ? [{ key: 'Enter', run: save }] : []),
      ]),
    ),
    history(),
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
    extensions.push(markdownExtension(), livePreview({ kind, images }));
  }
  if (kind === 'list' || kind === 'code') {
    extensions.push(keymap.of([indentWithTab]));
  }
  extensions.push(keymap.of([...defaultKeymap, ...historyKeymap]));

  return new EditorView({
    parent,
    state: EditorState.create({ doc, extensions }),
  });
};
