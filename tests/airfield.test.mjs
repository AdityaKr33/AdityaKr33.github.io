import { test } from 'node:test';
import assert from 'node:assert/strict';
import { airfieldLights, papiColors, rabbitIndex, beaconColor } from '../js/core/airfield-layout.js';

test('on a 3° approach the PAPI shows two white over two red', () => {
  assert.deepEqual(papiColors(3.0), ['white', 'white', 'red', 'red']);
});

test('too low it is all red, too high all white', () => {
  assert.deepEqual(papiColors(2.0), ['red', 'red', 'red', 'red']);
  assert.deepEqual(papiColors(4.0), ['white', 'white', 'white', 'white']);
});

test('edge lights line both sides of the runway every 6 units', () => {
  const edge = airfieldLights().filter((l) => l.kind === 'edge');
  for (const side of [-1, 1]) {
    const zs = edge.filter((l) => Math.sign(l.x) === side).map((l) => l.z).sort((a, b) => a - b);
    assert.ok(zs.length >= 23, `${zs.length} lights on side ${side}`);
    for (let i = 1; i < zs.length; i++) assert.ok(Math.abs(zs[i] - zs[i - 1] - 6) < 1e-9);
  }
});

test('the beacon flashes white and green every 1.5 s and holds steady white with reduced motion', () => {
  const flashes = [];
  let before = 'off';
  for (let i = 0; i < 600; i++) {
    const t = i * 0.01;
    const now = beaconColor(t, false);
    assert.ok(['white', 'green', 'off'].includes(now), `${now} at ${t}`);
    if (now !== 'off' && before === 'off') flashes.push([Math.round(t * 100) / 100, now]);
    before = now;
  }
  assert.deepEqual(flashes.map(([, c]) => c), ['white', 'green', 'white', 'green']);
  for (let i = 1; i < flashes.length; i++) assert.ok(Math.abs(flashes[i][0] - flashes[i - 1][0] - 1.5) < 0.011, `flash at ${flashes[i][0]}`);
  for (const t of [0, 0.7, 1.55, 2.9]) assert.equal(beaconColor(t, true), 'white');
});

test('the approach flasher runs toward the threshold twice a second and stays dark with reduced motion', () => {
  assert.equal(rabbitIndex(0.1, true), -1);
  assert.ok(rabbitIndex(0.0, false) > rabbitIndex(0.2, false));
});
