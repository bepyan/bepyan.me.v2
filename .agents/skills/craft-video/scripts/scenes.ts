import type { Locator, Page } from 'playwright-core';

type Point = [x: number, y: number];

/** 시간은 완성된 영상 기준 ms, 좌표는 화면 크기에 대한 비율이다 */
export type Stage = {
  page: Page;
  wait: (ms: number) => Promise<void>;
  move: (to: Point, ms?: number) => Promise<void>;
  click: (target: Locator) => Promise<void>;
  follow: (
    path: (progress: number) => Point,
    ms: number,
    range?: [from: number, to: number],
  ) => Promise<void>;
  scroll: (distance: number, ms: number) => Promise<void>;
};

export type Scene = {
  path: string;
  target: string;
  size: [width: number, height: number];
  theme?: 'light' | 'dark';
  cursor?: Point;
  lift?: number;
  css?: string;
  setup?: (page: Page) => Promise<void>;
  warmUp?: (stage: Stage) => Promise<void>;
  run: (stage: Stage) => Promise<void>;
};

const wave = (progress: number, turns: number, phase = 0): number =>
  Math.sin(2 * Math.PI * turns * progress + phase);

const flick =
  (points: Point[]) =>
  (progress: number): Point => {
    const count = points.length;
    const position = (((progress * count) % count) + count) % count;
    const index = Math.floor(position);
    const rest = position - index;
    const t = rest * rest * (3 - 2 * rest);
    const at = (offset: number) => points[(index + offset + count) % count];
    const [a, b, c, d] = [at(-1), at(0), at(1), at(2)];
    const spline = (axis: 0 | 1) =>
      0.5 *
      (2 * b[axis] +
        (c[axis] - a[axis]) * t +
        (2 * a[axis] - 5 * b[axis] + 4 * c[axis] - d[axis]) * t ** 2 +
        (3 * b[axis] - a[axis] - 3 * c[axis] + d[axis]) * t ** 3);
    return [spline(0), spline(1)];
  };

const cursorEffectPath = (progress: number): Point => [
  0.46 + 0.29 * wave(progress, 2, 0.4) + 0.08 * wave(progress, 5, 1),
  0.48 + 0.2 * wave(progress, 3, 1.2) + 0.05 * wave(progress, 4),
];

const bubblePath = flick([
  [0.88, 0.8],
  [0.12, 0.2],
  [0.8, 0.15],
  [0.2, 0.85],
  [0.55, 0.1],
  [0.9, 0.5],
  [0.08, 0.55],
  [0.6, 0.9],
  [0.35, 0.12],
  [0.92, 0.25],
  [0.3, 0.6],
  [0.7, 0.45],
  [0.1, 0.88],
  [0.5, 0.3],
  [0.95, 0.7],
  [0.15, 0.4],
]);

const LOOP = 6600;

export const scenes: Record<string, Scene> = {
  'blur-placeholder': {
    path: '/post/blur-placeholder',
    target: 'div:has(> div > canvas)',
    size: [480, 500],
    lift: 13,
    cursor: [0.91, 0.66],
    run: async ({ page, wait, move, click }) => {
      const stage = (name: string) =>
        page.getByRole('button', { name, exact: true });
      await wait(300);
      await click(stage('4×4'));
      await wait(900);
      await click(stage('blur'));
      await wait(900);
      await click(stage('loaded'));
      await wait(700);
      await click(stage('original'));
      await move([0.91, 0.66], 600);
      await wait(200);
    },
  },
  'progressive-blur': {
    path: '/post/progressive-blur',
    target: 'div:has(> .overflow-y-auto)',
    size: [500, 568],
    lift: 13,
    run: async ({ wait, scroll }) => {
      await wait(200);
      await scroll(420, 6000);
      await wait(100);
    },
  },
  'liquid-glass-button': {
    path: '/post/liquid-glass-button',
    target: 'div:has(> .overflow-y-auto)',
    size: [500, 568],
    lift: 13,
    setup: (page) =>
      page
        .getByText(/^refraction$/i)
        .last()
        .click(),
    run: async ({ wait, scroll }) => {
      await wait(200);
      await scroll(420, 6000);
      await wait(100);
    },
  },
  'cursor-effect': {
    path: '/post/cursor-effect',
    target: '[class*=box]',
    size: [480, 300],
    lift: -4,
    cursor: cursorEffectPath(0),
    css: `
      .craft-stage { border-color: transparent !important; overflow: visible !important; }
      .craft-stage p { margin: 0; padding: 0 0 0 16px; }
    `,
    warmUp: ({ follow }) => follow(cursorEffectPath, 2200, [-2200 / LOOP, 0]),
    run: ({ follow }) => follow(cursorEffectPath, LOOP),
  },
  'bottom-drawer': {
    path: '/craft/bottom-drawer',
    target: 'main .rounded-2xl',
    size: [480, 460],
    cursor: [0.79, 0.87],
    run: async ({ page, wait, move, click }) => {
      await wait(400);
      await click(page.getByText('Click', { exact: true }));
      await wait(800);
      await click(page.getByText('자세히 보기'));
      await wait(1300);
      await click(page.getByText('확인', { exact: true }));
      await wait(250);
      await move([0.79, 0.87], 600);
      await wait(400);
    },
  },
  'dynamic-mail': {
    path: '/post/animations-on-the-web',
    target: '.h-50.font-serif',
    size: [480, 320],
    cursor: [0.625, 0.906],
    run: async ({ page, wait, move, click }) => {
      await wait(400);
      await click(page.getByRole('button', { name: '초대장' }));
      await wait(900);
      await click(page.getByRole('button', { name: '참석합니다' }));
      await move([0.625, 0.906], 700);
      await wait(3400);
    },
  },
  'r3f-bubble': {
    path: '/craft/r3f-bubble',
    target: 'main .h-96',
    size: [640, 400],
    cursor: bubblePath(0),
    css: `
      .craft-stage {
        position: fixed !important; inset: 0; z-index: 9;
        width: 100vw !important; height: 100vh !important;
        background: var(--page-background);
      }
    `,
    warmUp: ({ follow }) => follow(bubblePath, 2200, [-2200 / LOOP, 0]),
    run: ({ follow }) => follow(bubblePath, LOOP),
  },
};
