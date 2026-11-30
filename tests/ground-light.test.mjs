import { test } from 'node:test';
import assert from 'node:assert/strict';
import { luminance } from '../js/core/atmosphere.js';
import { KM_PER_UNIT, GROUND_KEYS, GROUND_KEY, groundGain, skyIrradiance, moonIrradiance, transmittanceBetween, nightVision } from '../js/core/ground-light.js';
import { MOON_ELEVATION_DEG } from '../js/core/light-state.js';

const flatLight = () => {
  const up = Math.sin((MOON_ELEVATION_DEG * Math.PI) / 180);
  const moon = moonIrradiance();
  return skyIrradiance().map((c, k) => c + moon[k] * up);
};

test('one scene unit is 47.238 m, the scale of the climb below cruise', () => {
  assert.ok(Math.abs(KM_PER_UNIT - 11.8 / 249.8) < 1e-6);
});

test('the twilit sky lights the ground with bluish light', () => {
  const e = skyIrradiance();
  assert.ok(e[2] > 1.5 * e[1], `${e}`);
  for (const c of e) assert.ok(c > 1e-7 && c < 1e-4, `${e}`);
});

test("the half moon adds a directional light, weaker than the sky's but not lost in it", () => {
  const r = luminance(moonIrradiance()) / luminance(skyIrradiance());
  assert.ok(r > 0.2 && r < 1.0, `moon/sky ${r}`);
});

test('flat ground of albedo 0.15 shows at the ground key', () => {
  assert.ok(GROUND_KEY in GROUND_KEYS);
  for (const [name, key] of Object.entries(GROUND_KEYS)) {
    const shown = luminance(skyIrradiance().map((c) => ((0.15 * c) / Math.PI) * groundGain(name)));
    assert.ok(Math.abs(shown / key - 1) < 0.01, `${name}: ${shown}`);
  }
});

test("the eye sees the night's light on the ground as silver: little colour, a hint of blue", () => {
  const [r, g, b] = nightVision(flatLight());
  assert.ok(b / g > 1.05 && b / g < 1.35, `blue/green ${b / g}`);
  assert.ok(r / g > 0.95 && r / g < 1.12, `red/green ${r / g}`);
  const moon = nightVision(moonIrradiance());
  assert.ok(Math.max(...moon) / Math.min(...moon) < 1.1, `the moon's light ${moon}`);
});

test('seeing the light as silver keeps its brightness, and adds up like light', () => {
  const e = flatLight();
  assert.ok(Math.abs(luminance(nightVision(e)) / luminance(e) - 1) < 1e-9);
  const sum = nightVision(skyIrradiance()).map((c, k) => c + nightVision(moonIrradiance())[k]);
  const whole = nightVision(skyIrradiance().map((c, k) => c + moonIrradiance()[k]));
  for (let k = 0; k < 3; k++) assert.ok(Math.abs(sum[k] / whole[k] - 1) < 1e-9);
});

test('haze grows with distance and is thinner from above', () => {
  assert.ok(transmittanceBetween(0, 0, 0.2).every((t) => t > 0.99), `${transmittanceBetween(0, 0, 0.2)}`);
  const far = transmittanceBetween(0, 0, 40);
  assert.ok(far[1] > 0.3 && far[1] < 0.7 && far[2] < far[0], `${far}`);
  assert.ok(transmittanceBetween(10, 0, 20)[1] > transmittanceBetween(0, 0, 20)[1]);
});
