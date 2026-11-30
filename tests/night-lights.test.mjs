import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ORIGIN, CITIES, ROADS, CAMPUS, eastNorthKm, cityLights, roadSegments, cullNightLights, CITY_REACH_RADII, ROAD_REACH_KM, urbanGain, URBAN_GROUND_GAIN } from '../js/core/night-lights.js';

test("the city's glow is turned down near the ground and full from the hand-over up, smoothly", () => {
  assert.ok(URBAN_GROUND_GAIN > 0 && URBAN_GROUND_GAIN < 0.5, `${URBAN_GROUND_GAIN}`);
  assert.equal(urbanGain(0), URBAN_GROUND_GAIN);
  for (const altM of [12000, 30000, 100000]) assert.equal(urbanGain(altM), 1);
  let before = urbanGain(0);
  for (let altM = 250; altM <= 12000; altM += 250) {
    const now = urbanGain(altM);
    assert.ok(now >= before && now - before < 0.08, `${before} to ${now} at ${altM} m`);
    before = now;
  }
});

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

test('Yelahanka and the airport lie north of the runway, within 30 km', () => {
  for (const name of ['Yelahanka', 'Kempegowda International Airport']) {
    const c = CITIES.find((x) => x[0] === name);
    assert.ok(c, `${name} is not on the list`);
    const [e, n] = eastNorthKm(c[1], c[2]);
    assert.ok(n > 5 && Math.hypot(e, n) < 30, `${name} at ${e}, ${n}`);
  }
  for (const name of ['Hebbal', 'Whitefield', 'Electronic City']) assert.ok(CITIES.some((x) => x[0] === name), `${name} is not on the list`);
});

test('the IISc campus keeps a tenth of the lights within 1.5 km of the runway', () => {
  assert.deepEqual(CAMPUS, { radiusKm: 1.5, share: 0.1 });
});

test('culling keeps every city and highway leg within reach and nothing else', () => {
  const source = { cities: cityLights(), roads: roadSegments() };
  const out = cullNightLights(source, 0, 0, 40);
  const cities = [];
  for (let i = 0; i < source.cities.length; i += 4) {
    if (Math.hypot(source.cities[i], source.cities[i + 1]) <= 40 + CITY_REACH_RADII * source.cities[i + 2]) cities.push(...source.cities.slice(i, i + 4));
  }
  const roads = [];
  for (let i = 0; i < source.roads.length; i += 4) {
    const [ax, ay, bx, by] = source.roads.slice(i, i + 4);
    const t = Math.min(1, Math.max(0, -(ax * (bx - ax) + ay * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
    if (Math.hypot(ax + (bx - ax) * t, ay + (by - ay) * t) <= 40 + ROAD_REACH_KM) roads.push(...source.roads.slice(i, i + 4));
  }
  assert.ok(cities.length > 0 && cities.length < source.cities.length);
  assert.ok(roads.length > 0 && roads.length < source.roads.length);
  assert.equal(out.cityCount * 4, cities.length);
  assert.equal(out.roadCount * 4, roads.length);
  assert.deepEqual([...out.cities.slice(0, cities.length)], cities);
  assert.deepEqual([...out.roads.slice(0, roads.length)], roads);
});
