import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createNoise2D, mulberry32, smoothstep, lerp } from '../js/core/math.js';
import { createHeight, RUNWAY } from '../js/core/terrain-height.js';

const route = {
  trackAt(z) {
    if (z > 90 || z < -620) return null;
    return { x: 12 * Math.sin(z / 140), y: 2.1 + Math.max(0, -z - 40) * 0.3 };
  },
};

function referenceHeight(route) {
  const RUNWAY_THEN = { halfWidth: 6, zNear: 46, zFar: -96, height: 1.8 };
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
    const dx = Math.max(0, Math.abs(x) - (RUNWAY_THEN.halfWidth + 3));
    const dz = Math.max(0, RUNWAY_THEN.zFar - 4 - z, z - (RUNWAY_THEN.zNear + 4));
    const flat = 1 - smoothstep(0, 48, Math.hypot(dx, dz));
    h = lerp(h, RUNWAY_THEN.height, flat);
    const t = route.trackAt(z);
    if (t) {
      const d = Math.abs(x - t.x);
      const cap = t.y - 12 + Math.max(0, d - 24) * 0.85;
      h = lerp(Math.min(h, cap), h, flat);
    }
    return h;
  };
}

test("the terrain's height is exactly what it was, everywhere free flight can go", () => {
  const before = referenceHeight(route);
  const now = createHeight(route);
  const rand = mulberry32(2026);
  for (let i = 0; i < 2000; i++) {
    const x = -900 + rand() * 1800;
    const z = -1320 + rand() * 1800;
    assert.equal(now(x, z), before(x, z), `at ${x}, ${z}`);
  }
});

test('the runway is where it was', () => {
  assert.deepEqual(RUNWAY, { halfWidth: 6, zNear: 46, zFar: -96, height: 1.8 });
});
