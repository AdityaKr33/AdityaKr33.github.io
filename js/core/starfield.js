import { mulberry32 } from './math.js';

export const STAR_MAG_LIMIT = 6.5;
export const STAR_MAG_LIMIT_SPACE = 7.1;
const MAG_BRIGHTEST = -1.5;

const BV_STOPS = [
  [-0.3, [0.62, 0.74, 1.0]],
  [0.0, [0.8, 0.87, 1.0]],
  [0.6, [1.0, 0.96, 0.88]],
  [1.2, [1.0, 0.9, 0.78]],
  [1.8, [1.0, 0.82, 0.66]],
];

function colorFromBV(bv, out, o) {
  let i = 1;
  while (i < BV_STOPS.length - 1 && BV_STOPS[i][0] < bv) i++;
  const [b0, c0] = BV_STOPS[i - 1];
  const [b1, c1] = BV_STOPS[i];
  const t = Math.min(1, Math.max(0, (bv - b0) / (b1 - b0)));
  for (let k = 0; k < 3; k++) out[o + k] = c0[k] + (c1[k] - c0[k]) * t;
}

export function generateStars(count = 4000, seed = 2030, magLimit = STAR_MAG_LIMIT) {
  const rand = mulberry32(seed);
  const dirs = new Float32Array(count * 3);
  const mags = new Float32Array(count);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const y = rand() * 2 - 1;
    const th = rand() * Math.PI * 2;
    const r = Math.sqrt(1 - y * y);
    dirs[i * 3] = r * Math.cos(th);
    dirs[i * 3 + 1] = y;
    dirs[i * 3 + 2] = r * Math.sin(th);
    const u = 1 - rand();
    mags[i] = Math.max(MAG_BRIGHTEST, magLimit + 2 * Math.log10(u));
    const normal = Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
    colorFromBV(Math.min(1.8, Math.max(-0.3, 0.6 + 0.35 * normal)), colors, i * 3);
  }
  return { dirs, mags, colors };
}
