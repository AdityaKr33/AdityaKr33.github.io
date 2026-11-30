import { createNoise2D, mulberry32, smoothstep, lerp } from './math.js';

export const RUNWAY = { halfWidth: 6, zNear: 46, zFar: -96, height: 1.8 };

export function createHeight(route) {
  const noiseA = createNoise2D(mulberry32(1909));
  const noiseB = createNoise2D(mulberry32(77));

  function base(x, z) {
    let f = 1 / 300;
    let amp = 1;
    let sum = 0;
    let norm = 0;
    for (let o = 0; o < 5; o++) {
      sum += amp * noiseA(x * f, z * f);
      norm += amp;
      amp *= 0.5;
      f *= 2.07;
    }
    let h = (sum / norm) * 0.5 + 0.5;
    const ridge = 1 - Math.abs(noiseB(x / 560, z / 560));
    h = Math.pow(Math.max(h, 0), 1.45) * 0.78 + ridge * ridge * 0.34;
    return h * 112 - 20;
  }

  return function heightAt(x, z) {
    let h = base(x, z);
    const dPlain = Math.hypot(x * 0.9, (z + 20) * 0.55);
    h = lerp(4 + (h + 20) * 0.06, h, smoothstep(70, 380, dPlain));
    const dx = Math.max(0, Math.abs(x) - (RUNWAY.halfWidth + 3));
    const dz = Math.max(0, RUNWAY.zFar - 4 - z, z - (RUNWAY.zNear + 4));
    const flat = 1 - smoothstep(0, 48, Math.hypot(dx, dz));
    h = lerp(h, RUNWAY.height, flat);
    const t = route.trackAt(z);
    if (t) {
      const d = Math.abs(x - t.x);
      const cap = t.y - 12 + Math.max(0, d - 24) * 0.85;
      h = lerp(Math.min(h, cap), h, flat);
    }
    return h;
  };
}
