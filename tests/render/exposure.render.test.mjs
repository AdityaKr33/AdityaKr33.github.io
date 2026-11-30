import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runProbe } from './probe-runner.mjs';

const r = await runProbe({ probe: 'tools/probes/exposure-probe.js', still: false });
const ok = (part, name) => assert.ok(part && !part.error, `${name}: ${part?.error ?? 'missing'}`);

for (const [key, name] of [['contact', 'the Contact pill'], ['again', 'Fly again']]) {
  test(`after ${name} the exposure stays within 25% of its target, with no pop`, () => {
    ok(r[key], key);
    assert.ok(r[key].worstRatio <= 1.25 + 1e-6, `${name}: exposure up to ${r[key].worstRatio}x its target`);
    assert.ok(r[key].worstExcess < 1.3, `${name}: exposure lurched ${r[key].worstExcess}x in one frame beyond what its target did`);
  });
}
