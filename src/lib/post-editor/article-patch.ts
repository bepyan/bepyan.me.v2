import { POSITIONED } from './source-range';

const POSITION_ATTRIBUTES = ['data-src-range', 'data-src-block'];
// Astro dev 툴바가 읽은 뒤 화면에서 지운다
const TOOLBAR_ATTRIBUTES = ['data-astro-source-file', 'data-astro-source-loc'];
const HYDRATION_ATTRIBUTES = [
  'ssr',
  'client-render-time',
  'server-render-time',
];
const RUNTIME_CLASSES = [
  'medium-zoom-image',
  'loaded',
  'copied',
  'pe-dragging',
];

const getKey = (node: Node) => {
  if (!(node instanceof Element)) return node.textContent;
  const root = document.createElement('div');
  root.append(node.cloneNode(true));
  root.querySelectorAll('astro-island').forEach((island) => {
    HYDRATION_ATTRIBUTES.forEach((name) => island.removeAttribute(name));
    island.replaceChildren();
  });
  root.querySelectorAll('*').forEach((el) => {
    [...POSITION_ATTRIBUTES, ...TOOLBAR_ATTRIBUTES].forEach((name) =>
      el.removeAttribute(name),
    );
    el.classList.remove(...RUNTIME_CLASSES);
    if (el.classList.length === 0) el.removeAttribute('class');
  });
  return root.innerHTML;
};

const withDescendants = (node: Node) =>
  node instanceof Element ? [node, ...node.querySelectorAll('*')] : [];

const getPositioned = (node: Node) =>
  withDescendants(node).filter((el) => el.matches(POSITIONED));

const copyPositions = (from: Node, to: Node) => {
  const targets = getPositioned(to);
  getPositioned(from).forEach((source, i) => {
    POSITION_ATTRIBUTES.forEach((name) => {
      const value = source.getAttribute(name);
      if (value !== null) targets[i].setAttribute(name, value);
    });
  });
};

interface Patch {
  added: Node[];
  apply: () => void;
}

/** 앞뒤로 같은 노드는 옮기지 않는다. 다시 붙이면 이미지의 등장 애니메이션이 재생된다. */
const createPatch = (
  parent: Node,
  current: Node[],
  next: Node[],
  end: Node | null,
): Patch => {
  const currentKeys = current.map(getKey);
  const nextKeys = next.map(getKey);
  const shortest = Math.min(current.length, next.length);
  let head = 0;
  while (head < shortest && currentKeys[head] === nextKeys[head]) head++;
  let tail = 0;
  while (
    tail < shortest - head &&
    currentKeys.at(-1 - tail) === nextKeys.at(-1 - tail)
  ) {
    tail++;
  }
  const added = next.slice(head, next.length - tail);
  return {
    added,
    apply: () => {
      for (let i = 0; i < head; i++) copyPositions(next[i], current[i]);
      for (let i = 1; i <= tail; i++) {
        copyPositions(next.at(-i)!, current.at(-i)!);
      }
      const before = tail > 0 ? current.at(-tail)! : end;
      current
        .slice(head, current.length - tail)
        .forEach((node) => parent.removeChild(node));
      added.forEach((node) => parent.insertBefore(node, before));
    },
  };
};

/** 파싱한 <script>는 실행되지 않고, 새 컴포넌트에 필요한 모듈은 페이지에 없을 수 있다. */
const needsReload = (node: Node) =>
  withDescendants(node).some(
    (el) =>
      el.matches('astro-island') ||
      (el.matches('script') &&
        !el.getAttribute('src')?.includes('post-image.astro')),
  );

/** 블록을 옮기면 사이의 줄바꿈 노드가 서버가 그린 순서와 달라지므로 비교에서 뺀다. */
const getContentNodes = (parent: Node) =>
  [...parent.childNodes].filter(
    (node) => !(node instanceof Text) || node.data.trim() !== '',
  );

interface LiveBlock {
  el: HTMLElement;
  locate: (
    next: Node[],
  ) => { index: number; replacedCount: number } | undefined;
}

/** 편집 중인 블록은 포커스와 한글 조합이 끊기지 않도록 제자리에 두고 주변만 바꾼다. */
export const patchArticle = (
  article: HTMLElement,
  nextArticle: HTMLElement,
  live?: LiveBlock,
): boolean => {
  const current = getContentNodes(article);
  const next = getContentNodes(nextArticle).map((node) =>
    document.importNode(node, true),
  );
  const patches: Patch[] = [];
  if (live) {
    const position = live.locate(next);
    if (!position) return false;
    const liveIndex = current.indexOf(live.el);
    const { index, replacedCount } = position;
    patches.push(
      createPatch(
        article,
        current.slice(0, liveIndex),
        next.slice(0, index),
        live.el,
      ),
      createPatch(
        article,
        current.slice(liveIndex + 1),
        next.slice(index + replacedCount),
        null,
      ),
    );
  } else {
    patches.push(createPatch(article, current, next, null));
  }
  if (patches.some(({ added }) => added.some(needsReload))) return false;
  patches.forEach(({ apply }) => apply());
  return true;
};
