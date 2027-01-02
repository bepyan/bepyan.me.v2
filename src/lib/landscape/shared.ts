export const WIDTH = 800;

const TONES = {
  light: { sky: 0.07, orb: 0.13, farRidge: 0.1, nearRidge: 0.55 },
  dark: { sky: 0.02, orb: 0.6, farRidge: 0.07, nearRidge: 0.3 },
};

export interface Stage {
  ctx: CanvasRenderingContext2D;
  height: number;
  ink: string;
  page: string;
  tone: (typeof TONES)[keyof typeof TONES];
}

export interface Motion {
  elapsed: number;
  sway: number;
}

export type Drawing = (motion: Motion) => void;

export const lerp = (a: number, b: number, t: number): number =>
  a + (b - a) * t;

export const fract = (n: number): number => n - Math.floor(n);

export const random = (n: number, seed: number): number =>
  fract(Math.sin(n * 127.1 + seed * 311.7) * 43758.5453);

const toChannels = (color: string) =>
  (color.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);

export const withAlpha = (color: string, alpha: number): string =>
  `rgba(${toChannels(color).join(', ')}, ${alpha})`;

export const mixColor = (from: string, to: string, t: number): string => {
  const target = toChannels(to);
  const mixed = toChannels(from).map((channel, i) =>
    Math.round(lerp(channel, target[i] ?? channel, t)),
  );
  return `rgb(${mixed.join(', ')})`;
};

export const createStage = (
  ctx: CanvasRenderingContext2D,
  height: number,
): Stage => {
  const { color: ink, backgroundColor: page } = getComputedStyle(ctx.canvas);
  const isDark = (toChannels(ink)[0] ?? 0) > 127;
  return { ctx, height, ink, page, tone: TONES[isDark ? 'dark' : 'light'] };
};
