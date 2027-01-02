import {
  type Drawing,
  lerp,
  mixColor,
  random,
  type Stage,
  WIDTH,
} from './shared';

interface Point {
  x: number;
  y: number;
}

const SIZE = 17;
const SPEED = 0.013;
const ENTRY_X = -SIZE;
const START_X = 489;
const FLOCK_LENGTH = SIZE * 10;
const ROUTE = WIDTH + FLOCK_LENGTH;
const BEAT_SPEED = 0.0042;
const CAMERA_PITCH = 0.42;
const CLIMB_ANGLE = -0.08;

const FORMATION: Point[] = [
  { x: 0, y: 0 },
  { x: -1.7, y: -0.9 },
  { x: -3.9, y: -1.3 },
  { x: -1.9, y: 0.6 },
  { x: -3.5, y: 1.2 },
  { x: -5.4, y: 1.5 },
  { x: -7, y: 2.2 },
];

const drawBody = (ctx: CanvasRenderingContext2D) => {
  ctx.beginPath();
  ctx.moveTo(0.68, -0.035);
  ctx.quadraticCurveTo(0.6, -0.085, 0.53, -0.05);
  ctx.quadraticCurveTo(0.36, -0.035, 0.2, -0.07);
  ctx.quadraticCurveTo(-0.08, -0.1, -0.44, -0.015);
  ctx.quadraticCurveTo(-0.12, 0.1, 0.16, 0.05);
  ctx.quadraticCurveTo(0.36, 0.01, 0.54, -0.005);
  ctx.closePath();
  ctx.fill();
};

const drawWing = (
  ctx: CanvasRenderingContext2D,
  side: 1 | -1,
  shoulder: number,
  wrist: number,
) => {
  const project = (x: number, reach: number, rise: number): Point => ({
    x: x - side * reach * 0.12,
    y:
      side * reach * Math.sin(CAMERA_PITCH) -
      rise * Math.cos(CAMERA_PITCH) -
      0.03,
  });
  const reach = Math.cos(shoulder) * 0.44;
  const rise = Math.sin(shoulder) * 0.44;
  const tip = project(
    -0.26,
    reach + Math.cos(wrist) * 0.56,
    rise + Math.sin(wrist) * 0.56,
  );
  const front = project(0.3, reach, rise);
  const back = project(-0.05, reach, rise);

  ctx.beginPath();
  ctx.moveTo(0.2, -0.04);
  ctx.quadraticCurveTo(front.x, front.y, tip.x, tip.y);
  ctx.quadraticCurveTo(back.x, back.y, -0.17, -0.01);
  ctx.closePath();
  ctx.fill();
};

const getWingAngles = (order: number, elapsed: number) => {
  const tempo = lerp(0.9, 1.1, random(order, 3));
  const phase = elapsed * BEAT_SPEED * tempo + random(order, 5) * Math.PI * 2;
  const glide = Math.sin(elapsed * 0.00045 * tempo + tempo * 40);
  const effort = Math.min(Math.max(glide + 0.75, 0.15), 1);
  return {
    shoulder: 0.16 + Math.sin(phase) * 0.62 * effort,
    wrist: 0.02 + Math.sin(phase - 0.9) * 0.95 * effort,
  };
};

export const createFlock = ({ ctx, height, ink, page }: Stage): Drawing => {
  const farWingColor = mixColor(page, ink, 0.45);
  const bodyColor = mixColor(page, ink, 0.75);
  const nearWingColor = mixColor(page, ink, 0.66);

  const drawGoose = (x: number, y: number, order: number, elapsed: number) => {
    const { shoulder, wrist } = getWingAngles(order, elapsed);

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(CLIMB_ANGLE);
    ctx.scale(SIZE, SIZE);
    ctx.fillStyle = farWingColor;
    drawWing(ctx, -1, shoulder, wrist);
    ctx.fillStyle = bodyColor;
    drawBody(ctx);
    ctx.fillStyle = nearWingColor;
    drawWing(ctx, 1, shoulder, wrist);
    ctx.restore();
  };

  return ({ elapsed }) => {
    const travelled = START_X - ENTRY_X + elapsed * SPEED;
    const leadX = ENTRY_X + (travelled % ROUTE);
    const leadY = height * 0.25 + Math.sin(elapsed * 0.00025) * height * 0.03;

    FORMATION.forEach((slot, order) => {
      const bob = Math.sin(elapsed * 0.0008 + order * 2) * 0.12;
      drawGoose(
        leadX + slot.x * SIZE,
        leadY + (slot.y + bob) * SIZE,
        order,
        elapsed,
      );
    });
  };
};
