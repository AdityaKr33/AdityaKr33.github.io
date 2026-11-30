import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runProbe } from './probe-runner.mjs';

const r = await runProbe({ probe: 'tools/probes/stars-probe.js' });
const ok = (part, name) => assert.ok(part && !part.error, `${name}: ${part?.error ?? 'missing'}`);

for (const [key, name] of [['mid', 'at 72 km'], ['end', 'at the Kármán line']]) {
  test(`${name} most stars brighter than magnitude 5 show in the black sky above the limb`, () => {
    ok(r[key], key);
    assert.ok(r[key].candidates >= 8, `${name}: only ${r[key].candidates} bright stars in frame`);
    assert.ok(r[key].share >= 0.6, `${name}: ${r[key].visible} of ${r[key].candidates} bright stars show`);
  });
}

test('no star shows over the bright air along the limb: stars belong to space', () => {
  ok(r.band, 'band');
  assert.ok(r.band.candidates >= 3, `only ${r.band.candidates} stars over bright air`);
  assert.ok(r.band.share <= 0.25, `${r.band.visible} of ${r.band.candidates} stars show over the glowing air`);
});
