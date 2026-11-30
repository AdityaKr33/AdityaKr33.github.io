import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ORIGIN, CITIES, ROADS, eastNorthKm, cityLights, roadSegments } from '../js/core/night-lights.js';

const close = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);
const find = (name) => CITIES.find((c) => c[0] === name);

test('the runway is the origin, at IISc Bengaluru as the HUD says', () => {
  close(ORIGIN.lat, 13.02, 0.005);
  close(ORIGIN.lon, 77.57, 0.005);
  assert.deepEqual(eastNorthKm(ORIGIN.lat, ORIGIN.lon).map((v) => Math.round(v * 1000) / 1000), [0, 0]);
});

test('Hyderabad sits about 485 km north and 98 km east of the runway, on the horizon ahead', () => {
  const [, lat, lon] = find('Hyderabad');
  const [e, n] = eastNorthKm(lat, lon);
  close(e, 97.6, 1.5);
  close(n, 484.9, 1.5);
});

test('east is +x and west is -x: Pune lies north-west, Chennai east', () => {
  const [pe, pn] = eastNorthKm(find('Pune')[1], find('Pune')[2]);
  const [ce, cn] = eastNorthKm(find('Chennai')[1], find('Chennai')[2]);
  assert.ok(pe < -350 && pn > 550, `Pune at ${pe}, ${pn}`);
  assert.ok(ce > 280 && Math.abs(cn) < 20, `Chennai at ${ce}, ${cn}`);
});

test('every city is inside the horizon seen from 100 km, so none is wasted', () => {
  for (const [name, lat, lon] of CITIES) {
    const d = Math.hypot(...eastNorthKm(lat, lon));
    assert.ok(d < 1130, `${name} is ${Math.round(d)} km away`);
  }
});

test('the highways join cities on the list', () => {
  for (const chain of ROADS) {
    assert.ok(chain.length >= 2);
    for (const name of chain) assert.ok(find(name), `${name} is not a listed city`);
  }
});

test('the shader gets one vec4 per city (east, north, radius, peak) and per highway leg', () => {
  const lights = cityLights();
  assert.equal(lights.length, CITIES.length * 4);
  const legs = ROADS.reduce((k, chain) => k + chain.length - 1, 0);
  assert.equal(roadSegments().length, legs * 4);
  const i = CITIES.indexOf(find('Hyderabad'));
  close(lights[i * 4], 97.6, 1.5);
  close(lights[i * 4 + 1], 484.9, 1.5);
});

test('a bigger city spreads wider and burns a little brighter, within sane limits', () => {
  const lights = cityLights();
  const byPop = CITIES.map((c, i) => ({ pop: c[3], r: lights[i * 4 + 2], peak: lights[i * 4 + 3] })).sort((a, b) => a.pop - b.pop);
  for (let i = 1; i < byPop.length; i++) {
    assert.ok(byPop[i].r >= byPop[i - 1].r, 'radius grows with population');
    assert.ok(byPop[i].peak >= byPop[i - 1].peak, 'peak grows with population');
  }
  for (const c of byPop) {
    assert.ok(c.r > 1 && c.r < 20, `radius ${c.r} km`);
    assert.ok(c.peak > 0.5 && c.peak < 2, `peak ${c.peak}`);
  }
});
