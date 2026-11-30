import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lightState, adaptExposure, SUN_ELEVATION_DEG, SUN_AZIMUTH_DEG, EXPOSURE_MIN, EXPOSURE_MAX, EXPOSURE_GLOW_KEY } from '../js/core/light-state.js';
import { luminance, skyRadiance } from '../js/core/atmosphere.js';
import { STAR_MAG_LIMIT_SPACE as STAR_MAG_LIMIT } from '../js/core/starfield.js';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const close = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);

test('the sun stays 9 degrees below the runway horizon and clears the limb only near 80 km', () => {
  assert.equal(SUN_ELEVATION_DEG, -9);
  assert.ok(lightState(0, 0).sunAboveLimbDeg < -8.9);
  assert.ok(lightState(79000, 0).sunAboveLimbDeg < 0);
  assert.ok(lightState(80000, 0).sunAboveLimbDeg > 0);
  close(lightState(100000, 0).sunAboveLimbDeg, 1.086, 0.02);
});

test('the key light is the moon at night and the sun once it is up', () => {
  const night = lightState(0, 0);
  const top = lightState(100000, 0);
  assert.equal(night.sunUp, 0);
  assert.equal(top.sunUp, 1);
  assert.ok(dot(night.keyDir, night.moonDir) > 0.999);
  assert.ok(dot(top.keyDir, top.sunDir) > 0.999);
});

test('exposure falls as the sky brightens with height, inside its rails', () => {
  const e = [0, 40000, 100000].map((h) => lightState(h, 0).exposureTarget);
  assert.ok(e[0] > e[1] && e[1] > e[2], `exposures ${e}`);
  for (const x of e) assert.ok(x >= EXPOSURE_MIN && x <= EXPOSURE_MAX);
});

test('at night the glow lands on the lower shoulder of the curve and the far horizon stays dark', () => {
  const s = lightState(0, 0);
  const D = Math.PI / 180;
  let glow = 0;
  for (const el of [0.5, 1.5, 3, 6]) {
    const d = [Math.sin(SUN_AZIMUTH_DEG * D) * Math.cos(el * D), Math.sin(el * D), -Math.cos(SUN_AZIMUTH_DEG * D) * Math.cos(el * D)];
    glow = Math.max(glow, luminance(skyRadiance(0, d, s.sunDir, 16)));
  }
  assert.ok(EXPOSURE_GLOW_KEY >= 0.4 && EXPOSURE_GLOW_KEY <= 1, 'the key sits on the lower shoulder of the curve');
  close(glow * s.exposureTarget, EXPOSURE_GLOW_KEY, 0.01);
  const far = [-Math.sin(SUN_AZIMUTH_DEG * D) * Math.cos(3 * D), Math.sin(3 * D), Math.cos(SUN_AZIMUTH_DEG * D) * Math.cos(3 * D)];
  assert.ok(luminance(skyRadiance(0, far, s.sunDir)) * s.exposureTarget < 0.1);
});

test('the faintest star on show goes from magnitude 4.8 at the runway, where twilit air hides the rest, to magnitude 7.1 above 40 km', () => {
  assert.equal(lightState(0, 0).starLimit, 4.8);
  close(lightState(40000, 0).starLimit, STAR_MAG_LIMIT, 1e-9);
  close(lightState(100000, 0).starLimit, STAR_MAG_LIMIT, 1e-9);
  const mid = lightState(20000, 0).starLimit;
  assert.ok(mid > 4.8 && mid < STAR_MAG_LIMIT, `at 20 km: ${mid}`);
});

test('stars twinkle only low in the air, and never with reduced motion', () => {
  assert.equal(lightState(0, 0).twinkle, 1);
  assert.equal(lightState(12000, 0).twinkle, 0);
  assert.equal(lightState(0, 0, { reducedMotion: true }).twinkle, 0);
});

test('exposure never strays more than 25% from its target, however fast the target moves', () => {
  assert.equal(adaptExposure(1000, 10, 1 / 60), 12.5);
  assert.equal(adaptExposure(1, 10, 1 / 60), 8);
  assert.equal(adaptExposure(1000, 10, 0), 12.5);
});

test('exposure adapts in about a second and a half, and jumps on a snap', () => {
  let e = 100;
  for (let i = 0; i < 90; i++) e = adaptExposure(e, 1, 1 / 60);
  assert.ok(e > 1 && e < 1.3, `after 1.5 s: ${e}`);
  assert.equal(adaptExposure(100, 1, 1 / 60, true), 1);
  assert.equal(adaptExposure(1.1, 1, 0), 1.1);
});

test('at night the horizon toward the sun is brighter than away from it', () => {
  const toward = lightState(0, (SUN_AZIMUTH_DEG * Math.PI) / 180).horizonRadiance;
  const away = lightState(0, ((SUN_AZIMUTH_DEG + 180) * Math.PI) / 180).horizonRadiance;
  assert.ok(luminance(toward) > luminance(away));
});
