import { type Drawing, type Stage, WIDTH, withAlpha } from './shared';

export const createSky = ({ ctx, height, ink, tone }: Stage): Drawing => {
  const wash = ctx.createLinearGradient(0, 0, 0, height * 0.6);
  wash.addColorStop(0, withAlpha(ink, tone.sky));
  wash.addColorStop(1, withAlpha(ink, 0));

  return () => {
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, WIDTH, height);
  };
};

export const createOrb = ({ ctx, height, ink, tone }: Stage): Drawing => {
  const color = withAlpha(ink, tone.orb);

  return () => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(WIDTH * 0.79, height * 0.27, height * 0.085, 0, Math.PI * 2);
    ctx.fill();
  };
};
