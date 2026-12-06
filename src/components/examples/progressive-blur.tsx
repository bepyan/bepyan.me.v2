'use client';

import { type CSSProperties, useState } from 'react';

import { cn } from '~/libs/utils';

// iOS 27 soft scroll edge 측정값과 레이어 계산 출처: https://github.com/raphaelsalaja/web-kits/tree/main/packages/blur

const CURVE = [
  1, 0.9804, 0.9239, 0.829, 0.6957, 0.5373, 0.3749, 0.2259, 0.1114, 0.0361, 0,
];

const SHARP: [mask: number, radiusPx: number][] = [
  [0, 0],
  [0.025, 0.37],
  [0.05, 0.5],
  [0.1, 0.6],
  [0.2, 0.84],
  [0.3, 1.08],
  [0.4, 1.26],
  [0.5, 1.42],
  [0.6, 1.61],
  [0.7, 1.95],
  [0.8, 2.27],
  [0.9, 2.56],
  [1, 2.88],
];

// 다크 모드 레시피는 옮기지 않았다
const RECIPE = {
  fill: 29.6,
  normal: 0.25,
  lighten: 0.6,
  darken: 0.4,
  veil: 0.5,
};

const START = 0.34;
const END = 0.97;
const LEVELS = 4;
const STOPS = 24;

const clamp = (v: number) => Math.min(1, Math.max(0, v));

function mask(t: number) {
  if (t <= START) return 1;
  if (t >= END) return 0;
  const u = ((t - START) / (END - START)) * (CURVE.length - 1);
  const i = Math.floor(u);
  return CURVE[i] + (CURVE[i + 1] - CURVE[i]) * (u - i);
}

function sharp(m: number) {
  let i = 1;
  while (i < SHARP.length - 1 && SHARP[i][0] < m) i++;
  const [m0, s0] = SHARP[i - 1];
  const [m1, s1] = SHARP[i];
  return s0 + (s1 - s0) * clamp((m - m0) / (m1 - m0));
}

function gradient(alpha: (m: number) => number) {
  const stops = [0, START];
  for (let i = 1; i < STOPS; i++)
    stops.push(START + ((END - START) * i) / STOPS);
  stops.push(END, 1);
  const list = stops.map((t) => {
    const a = Math.round(alpha(mask(t)) * 1000) / 1000;
    return `rgb(0 0 0 / ${a}) ${Math.round(t * 10000) / 100}%`;
  });
  return `linear-gradient(to bottom, ${list.join(', ')})`;
}

type Layer = {
  backdrop?: string;
  blend?: 'lighten' | 'darken';
  background?: string;
  alpha: (m: number) => number;
};

/**
 * 가우시안 blur는 겹치면 분산이 더해진다.
 * 각 단계가 앞 단계 결과를 다시 흐려도 누적 반경이 등간격으로 늘도록 σ를 나눈다.
 */
function sharpSigmas() {
  const most = sharp(1);
  return Array.from({ length: LEVELS }, (_, i) => {
    const from = (most * i) / LEVELS;
    const to = (most * (i + 1)) / LEVELS;
    return { from, to, sigma: Math.sqrt(to * to - from * from) };
  });
}

/** Chrome 등은 backdrop-filter 레이어의 mix-blend-mode를 무시해 Safari에서만 blend 합성을 쓴다 */
function layers(blend: boolean): Layer[] {
  // veil을 blur 아래에 둬야 wide blur가 색 페이드까지 번지게 한다
  const out: Layer[] = [
    { background: 'var(--page-background)', alpha: (m) => RECIPE.veil * m },
  ];
  for (const { from, to, sigma } of sharpSigmas()) {
    out.push({
      backdrop: `blur(${sigma.toFixed(2)}px)`,
      alpha: (m) => clamp((sharp(m) - from) / (to - from)),
    });
  }
  const wide = `blur(${RECIPE.fill}px)`;
  if (blend) {
    out.push(
      { backdrop: wide, alpha: (m) => RECIPE.normal * m },
      { backdrop: wide, blend: 'lighten', alpha: (m) => RECIPE.lighten * m },
      { backdrop: wide, blend: 'darken', alpha: (m) => RECIPE.darken * m },
    );
  } else {
    out.push({
      backdrop: wide,
      alpha: (m) => {
        const n = RECIPE.normal * m;
        const up = n + RECIPE.lighten * m * (1 - n);
        const down = n + RECIPE.darken * m * (1 - n);
        return (up + down) / 2;
      },
    });
  }
  return out;
}

function buildLayers() {
  const ua = navigator.userAgent;
  const isWebKit =
    ua.includes('AppleWebKit') &&
    !ua.includes('Chrome/') &&
    !ua.includes('Android');

  return layers(isWebKit).map((layer) => {
    const image = gradient(layer.alpha);
    const style: CSSProperties = {
      background: layer.background,
      backdropFilter: layer.backdrop,
      WebkitBackdropFilter: layer.backdrop,
      mixBlendMode: layer.blend,
      maskImage: image,
      WebkitMaskImage: image,
    };
    return { style, isBackdrop: !!layer.backdrop };
  });
}

function ProgressiveBlur() {
  const [list] = useState(buildLayers);

  return list.map(({ style, isBackdrop }, i) => (
    <div
      key={i}
      className={cn(
        'absolute inset-0',
        isBackdrop && '[@media(prefers-reduced-transparency:reduce)]:hidden',
      )}
      style={style}
    />
  ));
}

/** 이 블로그 상단의 blur-layer를 그대로 옮긴 것 */
function SingleBlur() {
  return (
    <div
      className="absolute inset-0 opacity-95 backdrop-blur-[5px]"
      style={{
        maskImage: 'linear-gradient(to bottom, #000000 25%, transparent)',
      }}
    >
      <div className="from-page absolute inset-0 bg-linear-to-b to-transparent" />
    </div>
  );
}

const MODES = ['progressive', 'single'] as const;

const COLORS = [
  'from-rose-400 to-orange-300',
  'from-sky-500 to-indigo-400',
  'from-emerald-400 to-lime-300',
];

export function ProgressiveBlurDemo() {
  const [mode, setMode] = useState<(typeof MODES)[number]>('progressive');

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="bg-page relative h-[420px] w-full max-w-[320px] overflow-hidden rounded-3xl border">
        <div className="h-full overflow-y-auto px-5 pt-16 pb-10">
          <p className="text-xl font-semibold">Lorem ipsum</p>
          {COLORS.map((color, i) => (
            <div key={color}>
              <div
                className={cn('mt-5 h-36 rounded-2xl bg-linear-to-br', color)}
              />
              <p className="mt-4 text-sm leading-relaxed">
                {i % 2 === 0
                  ? 'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.'
                  : 'Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.'}
              </p>
            </div>
          ))}
        </div>
        <div className="pointer-events-none absolute inset-x-0 top-0 h-16">
          {mode === 'single' ? <SingleBlur /> : <ProgressiveBlur />}
          <span className="absolute top-3 left-6 text-sm font-semibold">
            9:41
          </span>
        </div>
      </div>
      <div className="flex gap-1 rounded-full border p-1 text-sm">
        {MODES.map((item) => (
          <button
            key={item}
            type="button"
            className={cn(
              'rounded-full px-3 py-1 capitalize transition-colors',
              mode === item && 'bg-gray-200',
            )}
            onClick={() => setMode(item)}
          >
            {item}
          </button>
        ))}
      </div>
    </div>
  );
}
