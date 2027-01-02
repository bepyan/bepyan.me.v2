import {
  type Drawing,
  fract,
  lerp,
  random,
  type Stage,
  WIDTH,
  withAlpha,
} from './shared';

const RIDGE_COUNT = 6;
const PEAKS_PER_RIDGE = 6;
const SAMPLE_STEP = 2;
const PARALLAX = 12;
const EDGE = PARALLAX + SAMPLE_STEP;

const RISE_DISTANCE = 20;
const RISE_MS = 1200;
const RISE_STAGGER_MS = 90;
export const RISEN_MS = RISE_MS + RIDGE_COUNT * RISE_STAGGER_MS;

const MIST_PER_RIDGE = 2;
const MIST_SPEED = 0.012;
const MIST_ALPHA = 0.6;
const MIST_STOPS = 8;

const smoothNoise = (x: number, seed: number) => {
  const i = Math.floor(x);
  const t = x - i;
  return lerp(random(i, seed), random(i + 1, seed), t * t * (3 - 2 * t));
};

const roughness = (x: number, seed: number) => {
  let sum = 0;
  let amplitude = 1;
  for (let octave = 0; octave < 6; octave++) {
    sum += (smoothNoise(x * 2 ** octave, seed + octave) - 0.5) * amplitude;
    amplitude *= 0.5;
  }
  return sum;
};

const createMassif = (seed: number) => {
  const peaks = Array.from({ length: PEAKS_PER_RIDGE }, (_, i) => ({
    at: random(i, seed),
    spread: lerp(0.04, 0.1, random(i + 0.25, seed)),
    rise: lerp(0.35, 0.85, random(i + 0.5, seed)),
  }));

  return (x: number) => {
    const valley = peaks.reduce((rest, { at, spread, rise }) => {
      const gap = Math.abs(fract(x) - at);
      const distance = Math.min(gap, 1 - gap) / spread;
      return rest * (1 - rise * Math.exp(-(distance ** 1.3)));
    }, 1);
    return 1 - valley;
  };
};

const createSilhouette = (height: number, depth: number, seed: number) => {
  const base = height * lerp(0.5, 0.1, depth);
  const rise = height * lerp(0.24, 0.3, depth);
  const jag = height * lerp(0.07, 0.14, depth);
  const grain = lerp(190, 260, depth);
  const massif = createMassif(seed);

  const path = new Path2D();
  let top = height;
  path.moveTo(-EDGE, height + RISE_DISTANCE);
  for (let x = -EDGE; x <= WIDTH + EDGE; x += SAMPLE_STEP) {
    const mass = massif(x / WIDTH);
    const rough = roughness(x / grain, seed);
    const y = height - base - rise * mass - jag * rough * (0.5 + mass);
    top = Math.min(top, y);
    path.lineTo(x, y);
  }
  path.lineTo(WIDTH + EDGE, height + RISE_DISTANCE);
  path.closePath();

  return { path, top, mistY: height - base * 0.8 };
};

const createMist = (
  { ctx, height, page }: Stage,
  depth: number,
  y: number,
): Drawing => {
  const radiusX = WIDTH * 0.2;
  const radiusY = height * 0.16;
  const span = WIDTH + radiusX * 2;
  const speed = MIST_SPEED * lerp(0.5, 1.5, depth);
  const starts = Array.from(
    { length: MIST_PER_RIDGE },
    (_, i) => random(i, depth + 1) * span,
  );

  const puff = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  for (let i = 0; i <= MIST_STOPS; i++) {
    const reach = i / MIST_STOPS;
    const density = (1 - reach ** 2) ** 2;
    puff.addColorStop(reach, withAlpha(page, MIST_ALPHA * density));
  }

  return ({ elapsed }) => {
    ctx.fillStyle = puff;
    starts.forEach((start) => {
      ctx.save();
      ctx.translate(((start + elapsed * speed) % span) - radiusX, y);
      ctx.scale(radiusX, radiusY);
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    });
  };
};

const createRidge = (stage: Stage, order: number): Drawing => {
  const { ctx, height, ink, page, tone } = stage;
  const depth = order / (RIDGE_COUNT - 1);
  const { path, top, mistY } = createSilhouette(height, depth, order + 11);
  const drawMist = createMist(stage, depth, mistY);

  const strength = lerp(tone.farRidge, tone.nearRidge, depth);
  const shade = ctx.createLinearGradient(0, top, 0, height);
  shade.addColorStop(0, withAlpha(ink, strength));
  shade.addColorStop(1, withAlpha(ink, strength * lerp(0, 0.45, depth)));

  return (motion) => {
    const age = motion.elapsed - order * RISE_STAGGER_MS;
    if (age <= 0) return;
    const risen = 1 - (1 - Math.min(age / RISE_MS, 1)) ** 3;

    ctx.save();
    ctx.globalAlpha = risen;

    ctx.save();
    ctx.translate(
      -motion.sway * PARALLAX * depth ** 2,
      (1 - risen) * RISE_DISTANCE,
    );
    ctx.fillStyle = page;
    ctx.fill(path);
    ctx.fillStyle = shade;
    ctx.fill(path);
    ctx.restore();

    drawMist(motion);
    ctx.restore();
  };
};

export const createRidges = (stage: Stage): Drawing[] =>
  Array.from({ length: RIDGE_COUNT }, (_, order) => createRidge(stage, order));
