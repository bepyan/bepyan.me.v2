import { useReducedMotion } from 'motion/react';
import { useLayoutEffect, useRef, useState } from 'react';

import type { ImagePlaceholder } from '~/lib/image-placeholder';
import { cn } from '~/lib/utils';

import { SegmentedControl } from './shared/segmented-control';

const STAGES = ['original', '4×4', 'blur', 'loaded'] as const;
type Stage = (typeof STAGES)[number];

const MOSAIC_SIZES = [64, 32, 16, 8];
const MOSAIC_STEP_MS = 110;

const isImageStage = (stage: Stage) =>
  stage === 'original' || stage === 'loaded';

function drawMosaic(
  canvas: HTMLCanvasElement,
  image: HTMLImageElement,
  size: number,
) {
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) return;
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, size, size);
}

export function BlurPlaceholderDemo({
  src,
  alt,
  width,
  height,
  placeholder,
}: ImagePlaceholder & { src: string; alt: string }) {
  const [{ stage, from }, setState] = useState<{ stage: Stage; from: Stage }>({
    stage: 'original',
    from: 'original',
  });
  const imageRef = useRef<HTMLImageElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduceMotion = useReducedMotion();

  const isPixelated = stage === '4×4';
  const isShrinking = isPixelated && isImageStage(from);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    const image = imageRef.current;
    if (!isShrinking || reduceMotion || !canvas || !image?.naturalWidth) return;

    drawMosaic(canvas, image, MOSAIC_SIZES[0]);
    canvas.hidden = false;

    const timers = MOSAIC_SIZES.slice(1).map((size, i) =>
      setTimeout(
        () => drawMosaic(canvas, image, size),
        MOSAIC_STEP_MS * (i + 1),
      ),
    );
    timers.push(
      setTimeout(() => {
        canvas.hidden = true;
      }, MOSAIC_STEP_MS * MOSAIC_SIZES.length),
    );

    return () => {
      timers.forEach(clearTimeout);
      canvas.hidden = true;
    };
  }, [isShrinking, reduceMotion]);

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="bg-page relative isolate aspect-square w-full max-w-[320px] overflow-hidden rounded-3xl border">
        <div
          className="absolute inset-0 [image-rendering:pixelated]"
          style={placeholder}
        />
        <canvas
          ref={canvasRef}
          className="absolute inset-0 h-full w-full [image-rendering:pixelated]"
          aria-hidden
          hidden
        />
        <div
          className={cn(
            'absolute -inset-10 blur-xl transition-opacity duration-500 ease-out',
            isPixelated && 'opacity-0',
            isShrinking && 'duration-0',
          )}
          style={placeholder}
        />
        <img
          ref={imageRef}
          // medium-zoom이 hydration 전에 클래스를 붙인다
          suppressHydrationWarning
          // .mdx img의 그림자·모서리와 medium-zoom 클릭을 끈다
          className={cn(
            'pointer-events-none absolute inset-0 h-full w-full rounded-none! object-cover filter-none! transition-opacity duration-500 ease-out',
            !isImageStage(stage) && 'opacity-0',
            isPixelated && 'duration-0',
          )}
          src={src}
          alt={alt}
          width={width}
          height={height}
        />
      </div>
      <SegmentedControl
        items={STAGES}
        value={stage}
        onChange={(next) => {
          if (next !== stage) setState({ stage: next, from: stage });
        }}
      />
    </div>
  );
}
