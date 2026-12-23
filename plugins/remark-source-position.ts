import type { RemarkPlugin } from '@astrojs/markdown-remark';
import type { Nodes, Root } from 'mdast';
import { visit } from 'unist-util-visit';

const getRange = (first: Nodes, last: Nodes = first) => {
  const start = first.position?.start.offset;
  const end = last.position?.end.offset;
  return start === undefined || end === undefined
    ? undefined
    : `${start}:${end}`;
};

const setRange = (node: Nodes, range: string | undefined) => {
  if (!range) return;
  const data = (node.data ??= {}) as { hProperties?: Record<string, string> };
  data.hProperties = { ...data.hProperties, 'data-src-range': range };
};

/** Astro가 프론트매터를 같은 길이의 공백으로 바꿔 컴파일하므로 offset은 파일 기준과 같다. */
export const remarkSourcePosition: RemarkPlugin = () => (tree: Root) => {
  for (const node of tree.children) {
    switch (node.type) {
      case 'paragraph':
      case 'heading':
      case 'list':
      case 'blockquote':
        setRange(node, getRange(node));
        break;
      case 'code':
        // Shiki가 요소 속성을 버리므로 transformerFragment까지 meta로 전달한다
        node.meta = `${node.meta ?? ''} src-range="${getRange(node)}"`.trim();
        break;
      case 'table':
        visit(node, 'tableCell', (cell) => {
          const first = cell.children[0];
          if (first) setRange(cell, getRange(first, cell.children.at(-1)));
        });
        break;
    }
  }
};
