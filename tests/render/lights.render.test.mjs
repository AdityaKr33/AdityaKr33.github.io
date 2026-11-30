import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runProbe } from './probe-runner.mjs';

const r = await runProbe({ probe: 'tools/probes/lights-probe.js' });
const ok = (part, name) => assert.ok(part && !part.error, `${name}: ${part?.error ?? 'missing'}`);

for (const [key, name] of [['mid', 'halfway up the last section'], ['end', 'at the Kármán line']]) {
  test(`${name} at least 1 in 100 pixels of the night side shows a warm light`, () => {
    ok(r[key], key);
    assert.ok(r[key].ground > 2000, `${name}: only ${r[key].ground} ground pixels in view`);
    assert.ok(r[key].warm >= 0.01, `${name}: ${(r[key].warm * 100).toFixed(2)}% of the night side is lit`);
  });
}

test('at the Kármán line Hyderabad glows on the horizon ahead, well above the ground around it', () => {
  ok(r.end, 'end');
  const h = r.end.hyd;
  assert.ok(h, 'Hyderabad is not in the frame');
  assert.ok(h.luma >= 25, `Hyderabad's luma is ${h.luma} of 255`);
  assert.ok(h.luma >= 3 * Math.max(h.around, 1), `Hyderabad ${h.luma} against ${h.around} around it`);
});

test('from space Hyderabad keeps the brightness Aditya approved, within a fifth', () => {
  ok(r.end, 'end');
  assert.ok(r.end.hyd, 'Hyderabad is not in the frame');
  assert.ok(Math.abs(r.end.hyd.luma / 161.4 - 1) <= 0.2, `Hyderabad's luma is ${r.end.hyd.luma}, approved 161.4`);
});
