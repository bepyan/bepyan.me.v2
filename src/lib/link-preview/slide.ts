const STAGE_WIDTH = 1280;
const STAGE_HEIGHT = 720;

const prepareDeck = (doc: Document) => {
  const style = doc.createElement('style');
  style.textContent = '*, ::before, ::after { transition: none !important }';
  doc.head.append(style);
  doc.documentElement.classList.toggle(
    'dark',
    document.documentElement.classList.contains('dark'),
  );
  doc.querySelectorAll('.slide').forEach((slide) => {
    slide.setAttribute('data-current', '');
  });
  const deck = doc.querySelector<HTMLElement>('.deck');
  if (deck) deck.style.overscrollBehavior = 'contain';
};

export const createSlidePreview = (href: string): HTMLElement => {
  const frame = document.createElement('iframe');
  // 스크립트를 막아 방문 통계 집계와 발표용 키보드 포커스를 피한다
  frame.setAttribute('sandbox', 'allow-same-origin');
  frame.tabIndex = -1;
  frame.width = `${STAGE_WIDTH}`;
  frame.height = `${STAGE_HEIGHT}`;
  frame.src = href;
  frame.addEventListener('load', () => {
    if (!frame.contentDocument) return;
    prepareDeck(frame.contentDocument);
    frame.toggleAttribute('data-loaded', true);
  });

  const stage = document.createElement('div');
  stage.className = 'link-preview-slide';
  stage.append(frame);
  return stage;
};

export const fitSlidePreview = (card: HTMLElement): void => {
  const stage = card.querySelector<HTMLElement>('.link-preview-slide');
  stage?.style.setProperty('--scale', `${stage.clientWidth / STAGE_WIDTH}`);
};
