import { useState } from 'react';

import type { ImagePlaceholder } from '~/lib/image-placeholder';
import { cn } from '~/lib/utils';

import { SegmentedControl } from './shared/segmented-control';

const STAGES = ['loading', 'loaded'] as const;

export function LqipComparison({
  src,
  alt,
  width,
  height,
  placeholder,
  labels,
}: ImagePlaceholder & {
  src: string;
  alt: string;
  labels: [without: string, withLqip: string];
}) {
  const [stage, setStage] = useState<(typeof STAGES)[number]>('loading');

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="flex w-full max-w-[440px] gap-4">
        {labels.map((label, i) => (
          <div key={label} className="flex flex-1 flex-col items-center gap-2">
            <div
              className="bg-page relative isolate w-full overflow-hidden rounded-xl border"
              style={{ aspectRatio: `${width} / ${height}` }}
            >
              {i === 1 && (
                <div
                  className="absolute -inset-10 -z-10 blur-xl"
                  style={placeholder}
                />
              )}
              <img
                // medium-zoom이 hydration 전에 클래스를 붙인다
                suppressHydrationWarning
                // .mdx img의 그림자·모서리와 medium-zoom 클릭을 끈다
                className={cn(
                  'pointer-events-none h-full w-full rounded-none! object-cover filter-none! transition-opacity duration-500 ease-out',
                  stage === 'loading' && 'opacity-0 duration-0',
                )}
                src={src}
                alt={alt}
                width={width}
                height={height}
              />
            </div>
            <span className="text-xs opacity-70">{label}</span>
          </div>
        ))}
      </div>
      <SegmentedControl items={STAGES} value={stage} onChange={setStage} />
    </div>
  );
}
