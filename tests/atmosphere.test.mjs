import { test } from 'node:test';
import assert from 'node:assert/strict';
import { horizonDip, transmittanceToSpace, skyRadiance, skyViewUv, skyViewDir, luminance, acesFilm, toneMapColor } from '../js/core/atmosphere.js';

const D = Math.PI / 180;
const dir = (el, az) => [Math.sin(az * D) * Math.cos(el * D), Math.sin(el * D), -Math.cos(az * D) * Math.cos(el * D)];
const close = (a, b, tol, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} is not within ${tol} of ${b}`);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const SUN = dir(-9, 15);

test('the horizon dips by acos(R / (R + h))', () => {
  close(horizonDip(0), 0, 1e-12);
  close(horizonDip(10000) / D, 3.2081, 0.005);
  close(horizonDip(100000) / D, 10.086, 0.01);
});

test('air dims light more near the horizon, and blue more than red', () => {
  const up = transmittanceToSpace(0, 1);
  const low = transmittanceToSpace(0, Math.sin(2 * D));
  for (let i = 0; i < 3; i++) assert.ok(low[i] < up[i]);
  assert.ok(up[2] < up[0]);
  assert.ok(up[0] > 0.9 && up[0] <= 1);
  assert.deepEqual(transmittanceToSpace(0, -0.1), [0, 0, 0]);
  for (const c of transmittanceToSpace(60000, 1)) assert.ok(c > 0.98);
});

test('a daytime sky is blue overhead', () => {
  const z = skyRadiance(0, [0, 1, 0], dir(40, 0));
  assert.ok(z[2] > z[1] && z[1] > z[0]);
});

test('in nautical twilight the horizon under the sun glows brighter than the far side and the zenith', () => {
  const toward = luminance(skyRadiance(0, dir(3, 15), SUN));
  const away = luminance(skyRadiance(0, dir(3, 195), SUN));
  const up = luminance(skyRadiance(0, [0, 1, 0], SUN));
  assert.ok(toward > 3 * away);
  assert.ok(toward > up);
  assert.ok(up > 0);
});

test('light scattered more than once keeps the twilight zenith within 200x of the glow under the sun', () => {
  const glow = luminance(skyRadiance(0, dir(3, 15), SUN));
  const up = luminance(skyRadiance(0, [0, 1, 0], SUN));
  assert.ok(up * 200 > glow, `zenith ${up} vs glow ${glow}`);
});

test('from the Kármán line space is black and the limb under the sun glows warm', () => {
  const h = 100000;
  const dip = horizonDip(h) / D;
  const limb = skyRadiance(h, dir(-dip + 0.5, 15), SUN);
  const space = skyRadiance(h, dir(30, 15), SUN);
  assert.ok(luminance(space) < 0.01 * luminance(limb));
  assert.ok(limb[0] > limb[2]);
});

test('the sky-view table maps directions to uv and back', () => {
  for (const h of [0, 12000, 80000]) {
    for (const [el, az] of [[60, 0], [5, 40], [-2, 120], [-30, 170]]) {
      const v = dir(el, 15 + az);
      const uv = skyViewUv(v, SUN, h);
      assert.ok(uv.every((c) => c >= 0 && c <= 1), `uv in range at h=${h} el=${el}`);
      assert.ok(dot(skyViewDir(uv, SUN, h), v) > 0.9999, `round trip at h=${h} el=${el} az=${az}`);
    }
  }
});

test('the tone curve is the ACES fit', () => {
  assert.equal(acesFilm(0), 0);
  close(acesFilm(0.18), 0.267, 0.002);
  assert.ok(acesFilm(100) <= 1 && acesFilm(100) > 0.99);
  for (const c of toneMapColor([0.09, 0.09, 0.09], 2)) close(c, acesFilm(0.18), 1e-12);
});

test('tone mapping keeps a bright orange glow orange, and only the sun goes white', () => {
  const [r, g, b] = toneMapColor([3.3, 1.43, 0.9], 1);
  assert.ok(r > g && g > b);
  assert.ok(g / r < 0.75 && b / r < 0.6, `glow came out ${[r, g, b]}`);
  for (const c of toneMapColor([5000, 3000, 2000], 1)) assert.ok(c > 0.98);
});
