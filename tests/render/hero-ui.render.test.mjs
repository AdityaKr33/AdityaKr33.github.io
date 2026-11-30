import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runProbe } from './probe-runner.mjs';

const SCREENS = {
  'a phone': { mobile: true },
  'a 1200 by 553 window': { size: [1200, 553] },
  'a 1280 by 650 window': {},
  'a 1366 by 768 laptop': { size: [1366, 768] },
  'a 1536 by 864 laptop': { size: [1536, 864] },
};
const results = {};
for (const [name, options] of Object.entries(SCREENS)) results[name] = await runProbe({ probe: 'tools/probes/hero-ui-probe.js', ...options });

for (const [name, r] of Object.entries(results)) {
  test(`the hero's words stay readable over the runway on ${name}`, () => {
    assert.ok(!r.error, r.error);
    for (const c of r.contrast) {
      assert.ok(!c.error, `${c.selector}: ${c.error}`);
      assert.ok(c.ratio >= 4.5, `${c.selector} reads at ${c.ratio}:1 over the scene (background luminance ${c.background})`);
    }
  });

  test(`the name leaves the scene room, at most 30% of the screen's height, on ${name}`, () => {
    assert.ok(!r.error, r.error);
    assert.ok(r.nameShare !== null && r.nameShare <= 0.3, `the name is ${Math.round(r.nameShare * 100)}% of the screen's height`);
  });

  test(`the tower's lit cab and any beacon stay clear of the top bar on ${name}`, () => {
    assert.ok(!r.error, r.error);
    assert.deepEqual(r.tower.overlaps, [], `the cab (${r.tower.cab}) or a beacon sits behind ${r.tower.overlaps.join(', ')}`);
  });
}
