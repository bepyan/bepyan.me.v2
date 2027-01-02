import { createFlock } from './geese';
import { createRidges, RISEN_MS } from './ridges';
import { createStage, type Drawing, type Stage, WIDTH } from './shared';
import { createOrb, createSky } from './sky';

const SWAY_EASE_MS = 300;

const createScene = (stage: Stage): Drawing => {
  const backToFront = [
    createSky(stage),
    createOrb(stage),
    ...createRidges(stage),
    createFlock(stage),
  ];

  return (motion) => {
    stage.ctx.clearRect(0, 0, WIDTH, stage.height);
    backToFront.forEach((draw) => draw(motion));
  };
};

export const initLandscape = (canvas: HTMLCanvasElement): void => {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let drawScene: Drawing | undefined;
  let frame = 0;
  let isVisible = false;
  let lastTime: number | undefined;
  let elapsed = 0;
  let sway = 0;
  let swayTarget = 0;

  const render = () => {
    drawScene?.(
      reducedMotion.matches
        ? { elapsed: RISEN_MS, sway: 0 }
        : { elapsed, sway },
    );
  };

  const tick = (time: number) => {
    const delta = Math.min(time - (lastTime ?? time), 100);
    lastTime = time;
    elapsed += delta;
    sway += (swayTarget - sway) * (1 - Math.exp(-delta / SWAY_EASE_MS));
    render();
    frame = requestAnimationFrame(tick);
  };

  const updatePlayback = () => {
    cancelAnimationFrame(frame);
    lastTime = undefined;
    if (isVisible && !reducedMotion.matches) {
      frame = requestAnimationFrame(tick);
    } else {
      render();
    }
  };

  const rebuild = () => {
    const ratio = Math.min(devicePixelRatio, 2);
    canvas.width = Math.round(canvas.clientWidth * ratio);
    canvas.height = Math.round(canvas.clientHeight * ratio);
    const scale = canvas.width / WIDTH;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    drawScene = createScene(createStage(ctx, canvas.height / scale));
    render();
  };

  new ResizeObserver(rebuild).observe(canvas);
  new MutationObserver(rebuild).observe(document.documentElement, {
    attributeFilter: ['class'],
  });
  new IntersectionObserver(([entry]) => {
    isVisible = entry?.isIntersecting ?? false;
    updatePlayback();
  }).observe(canvas);
  reducedMotion.addEventListener('change', updatePlayback);
  window.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType === 'mouse') {
        swayTarget = (e.clientX / innerWidth) * 2 - 1;
      }
    },
    { passive: true },
  );
};
