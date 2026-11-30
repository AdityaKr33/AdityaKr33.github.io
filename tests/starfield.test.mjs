import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateStars, STAR_MAG_LIMIT_SPACE } from '../js/core/starfield.js';

test('the same seed gives the same sky', () => {
  assert.deepEqual(generateStars(500, 7).mags, generateStars(500, 7).mags);
});

test('directions are unit vectors and colours stay in range', () => {
  const { dirs, colors } = generateStars(2000);
  for (let i = 0; i < 2000; i++) {
    const l = Math.hypot(dirs[i * 3], dirs[i * 3 + 1], dirs[i * 3 + 2]);
    assert.ok(Math.abs(l - 1) < 1e-5);
  }
  assert.ok(colors.every((c) => c >= 0 && c <= 1));
});

test('faint stars far outnumber bright ones, as in the real sky', () => {
  const { mags } = generateStars(4000);
  const share = (m) => mags.filter((x) => x < m).length / mags.length;
  assert.ok(share(2) < 0.02);
  assert.ok(Math.abs(share(4.5) - 0.1) < 0.02);
  assert.ok(Math.max(...mags) <= 6.5 && Math.min(...mags) >= -1.5);
});

test('a deeper limit adds faint stars without adding bright ones', () => {
  const { mags } = generateStars(8000, 2030, STAR_MAG_LIMIT_SPACE);
  const share = (m) => mags.filter((x) => x < m).length / mags.length;
  assert.equal(STAR_MAG_LIMIT_SPACE, 7.1);
  assert.ok(Math.abs(share(4.5) - 0.05) < 0.012, `share brighter than 4.5: ${share(4.5)}`);
  assert.ok(Math.max(...mags) <= 7.1);
});
