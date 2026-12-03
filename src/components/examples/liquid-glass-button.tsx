import { type CSSProperties, type ReactNode, useState } from 'react';

import { cn } from '~/libs/utils';

import styles from './liquid-glass-button.module.css';

const WIDTH = 180;
const HEIGHT = 56;
const FILTER_ID = 'liquid-glass-refraction';

const frosted = 'blur(14px) saturate(160%)';
const border = '1px solid var(--glass-border)';

// 색 값은 다크 모드 전환을 위해 CSS 모듈의 변수로 둔다
const variants = {
  frosted: {
    border,
    backgroundColor: 'var(--glass-surface)',
    boxShadow: 'var(--glass-top), var(--glass-shadow)',
    backdropFilter: frosted,
    WebkitBackdropFilter: frosted,
  },
  rim: {
    border,
    backgroundColor: 'var(--glass-surface)',
    boxShadow: 'var(--glass-rim), var(--glass-shadow)',
    backdropFilter: frosted,
    WebkitBackdropFilter: frosted,
  },
  refraction: {
    border,
    backgroundColor: 'var(--glass-tint)',
    boxShadow: 'var(--glass-rim), var(--glass-shadow)',
    backdropFilter: `url(#${FILTER_ID})`,
    WebkitBackdropFilter: `url(#${FILTER_ID})`,
  },
} satisfies Record<string, CSSProperties>;

type Variant = keyof typeof variants;

// R은 가로, B는 세로 변위. 가운데를 50% 회색으로 덮어 가장자리만 휘게 한다.
const displacementMap = `data:image/svg+xml,${encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}">
  <defs>
    <linearGradient id="r" x1="100%" y1="0%" x2="0%" y2="0%">
      <stop offset="0%" stop-color="#000"/>
      <stop offset="100%" stop-color="#f00"/>
    </linearGradient>
    <linearGradient id="b" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#000"/>
      <stop offset="100%" stop-color="#00f"/>
    </linearGradient>
  </defs>
  <rect width="100%" height="100%" fill="#000"/>
  <rect width="100%" height="100%" rx="${HEIGHT / 2}" fill="url(#r)"/>
  <rect width="100%" height="100%" rx="${HEIGHT / 2}" fill="url(#b)" style="mix-blend-mode:difference"/>
  <rect x="8" y="8" width="${WIDTH - 16}" height="${HEIGHT - 16}" rx="${HEIGHT / 2 - 8}" fill="#808080" style="filter:blur(6px)"/>
</svg>`)}`;

function RefractionFilter() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden>
      <filter
        id={FILTER_ID}
        x="0"
        y="0"
        width="100%"
        height="100%"
        colorInterpolationFilters="sRGB"
      >
        <feImage
          href={displacementMap}
          x="0"
          y="0"
          width={WIDTH}
          height={HEIGHT}
          preserveAspectRatio="none"
          result="map"
        />
        <feDisplacementMap
          in="SourceGraphic"
          in2="map"
          scale="24"
          xChannelSelector="R"
          yChannelSelector="B"
          result="refracted"
        />
        <feGaussianBlur in="refracted" stdDeviation="1" result="blurred" />
        <feColorMatrix in="blurred" type="saturate" values="1.6" />
      </filter>
    </svg>
  );
}

function GlassButton({
  variant,
  className,
}: {
  variant: Variant;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={cn(
        'relative rounded-full text-sm font-medium',
        styles.glass,
        className,
      )}
      style={{ width: WIDTH, height: HEIGHT, ...variants[variant] }}
    >
      Liquid Glass
    </button>
  );
}

function Toggle<T extends string>({
  items,
  value,
  onChange,
}: {
  items: readonly T[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex gap-1 rounded-full border p-1 text-sm">
      {items.map((item) => (
        <button
          key={item}
          type="button"
          className={cn(
            'rounded-full px-3 py-1 capitalize transition-colors',
            value === item && 'bg-gray-200',
          )}
          onClick={() => onChange(item)}
        >
          {item}
        </button>
      ))}
    </div>
  );
}

function Stripes({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex h-48 w-full items-center justify-center overflow-hidden rounded-3xl border">
      <div className={styles.stripes} />
      {children}
    </div>
  );
}

/** 줄무늬 위에 버튼 하나를 띄운다 */
export function GlassDemo({ variant }: { variant: Variant }) {
  return (
    <Stripes>
      <GlassButton variant={variant} />
    </Stripes>
  );
}

const REFRACTION_MODES = ['frosted', 'refraction'] as const;

export function RefractionDemo() {
  const [mode, setMode] =
    useState<(typeof REFRACTION_MODES)[number]>('refraction');

  return (
    <div className="flex flex-col items-center gap-3">
      <RefractionFilter />
      <Stripes>
        <GlassButton variant={mode} />
      </Stripes>
      <Toggle items={REFRACTION_MODES} value={mode} onChange={setMode} />
    </div>
  );
}

const MODES = ['frosted', 'rim', 'refraction'] as const;

const COLORS = [
  'from-rose-400 to-orange-300',
  'from-sky-500 to-indigo-400',
  'from-emerald-400 to-lime-300',
];

/** 스크롤되는 글 위에 버튼을 띄운다 */
export function GlassPostDemo() {
  const [mode, setMode] = useState<(typeof MODES)[number]>('rim');

  return (
    <div className="flex flex-col items-center gap-3">
      <RefractionFilter />
      <div className="bg-page relative h-[420px] w-full max-w-[320px] overflow-hidden rounded-3xl border">
        <div className="h-full overflow-y-auto px-5 pt-10 pb-28">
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
        <GlassButton
          variant={mode}
          className="absolute bottom-6 left-1/2 -translate-x-1/2"
        />
      </div>
      <Toggle items={MODES} value={mode} onChange={setMode} />
    </div>
  );
}
