import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RUNWAY } from '../js/core/terrain-height.js';
import { RUNWAY_METRE, HALF_LENGTH, DESIGNATIONS, GLYPHS, paintMarks, designation } from '../js/core/runway-paint.js';

const m = (x) => x * RUNWAY_METRE;
const near = (a, b) => Math.abs(a - b) < 1e-9;
const both = (k) => (k.mirrored ? [k, { ...k, u: [-k.u[1], -k.u[0]] }] : [k]);
const all = () => paintMarks().flatMap(both);
const of = (kind) => all().filter((k) => k.kind === kind).sort((a, b) => a.u[0] - b.u[0] || a.v[0] - b.v[0]);
const overlap = (a, b) => a.u[0] < b.u[1] - 1e-9 && b.u[0] < a.u[1] - 1e-9 && a.v[0] < b.v[1] - 1e-9 && b.v[0] < a.v[1] - 1e-9;

test('the paint is laid out as on a 60 m wide runway', () => {
  assert.ok(near(RUNWAY_METRE, (2 * RUNWAY.halfWidth) / 60));
  assert.ok(near(HALF_LENGTH, (RUNWAY.zNear - RUNWAY.zFar) / 2));
});

test('every mark lies on the runway, inside its unbroken edge lines', () => {
  const edges = of('edge');
  assert.equal(edges.length, 2);
  for (const e of edges) assert.ok(near(e.v[0], 0) && near(e.v[1], 2 * HALF_LENGTH), `edge line ${e.v}`);
  const inner = RUNWAY.halfWidth - (edges[1].u[1] - edges[1].u[0]);
  const marks = [...all(), ...designation('south'), ...designation('north')];
  for (const k of marks) {
    assert.ok(k.u[0] < k.u[1] && k.v[0] < k.v[1], `${k.kind} is empty`);
    assert.ok(k.v[0] >= 0 && k.v[1] <= 2 * HALF_LENGTH + 1e-9, `${k.kind ?? 'digit'} at v ${k.v}`);
    const limit = k.kind === 'edge' ? RUNWAY.halfWidth : inner;
    assert.ok(Math.max(Math.abs(k.u[0]), Math.abs(k.u[1])) <= limit + 1e-9, `${k.kind ?? 'digit'} at u ${k.u}`);
  }
});

test('sixteen threshold stripes for a 60 m runway, eight each side of a double gap', () => {
  const keys = of('key');
  assert.equal(keys.length, 16);
  for (const k of keys) assert.ok(near(k.v[0], m(6)) && near(k.v[1], m(36)), `stripe from ${k.v[0]} to ${k.v[1]}`);
  const right = keys.filter((k) => k.u[0] > 0);
  assert.equal(right.length, 8);
  const spacing = right[1].u[0] - right[0].u[1];
  const middle = right[0].u[0] - -right[0].u[0];
  assert.ok(middle / spacing > 1.8 && middle / spacing < 2.2, `middle gap ${middle} against ${spacing}`);
  assert.ok(right[7].u[1] <= m(27) + 1e-9, `stripes reach ${right[7].u[1]}`);
});

test('the numbers read 36 from the south and 18 from the north, first digit on the left', () => {
  assert.deepEqual(DESIGNATIONS, { south: '36', north: '18' });
  for (const [end, number] of Object.entries(DESIGNATIONS)) {
    const bars = designation(end);
    assert.equal(bars.filter((b) => b.u[1] <= 0).length, GLYPHS[number[0]].length, `${end}: left digit`);
    assert.equal(bars.filter((b) => b.u[0] >= 0).length, GLYPHS[number[1]].length, `${end}: right digit`);
  }
});

test('each digit is drawn on a 3 by 5 grid, and no two digits look alike', () => {
  const seen = new Set();
  for (const [digit, bars] of Object.entries(GLYPHS)) {
    const cells = new Set();
    for (const [c0, r0, c1, r1] of bars) {
      assert.ok(c0 >= 0 && c1 <= 3 && r0 >= 0 && r1 <= 5 && c0 < c1 && r0 < r1, `${digit}: bar ${[c0, r0, c1, r1]}`);
      for (let c = c0; c < c1; c++) for (let r = r0; r < r1; r++) {
        assert.ok(!cells.has(`${c},${r}`), `${digit}: bars overlap at ${c},${r}`);
        cells.add(`${c},${r}`);
      }
    }
    const shape = [...cells].sort().join(' ');
    assert.ok(!seen.has(shape), `${digit} looks like another digit`);
    seen.add(shape);
  }
});

test('the numbers are tall and narrow, 18 m by 5.4 m a digit, to stay legible from a low approach', () => {
  const bars = designation('south');
  const height = Math.max(...bars.map((b) => b.v[1])) - Math.min(...bars.map((b) => b.v[0]));
  const width = Math.max(...bars.map((b) => b.u[1])) - Math.min(...bars.map((b) => b.u[0]));
  assert.ok(near(height, m(18)), `numbers ${height / RUNWAY_METRE} m tall`);
  assert.ok(near(width, 2 * m(5.4) + m(3)), `36 is ${width / RUNWAY_METRE} m wide`);
});

test('the numbers stand 12 m past the stripes and well before the aiming point', () => {
  const keysEnd = of('key')[0].v[1];
  const aiming = of('aiming')[0].v[0];
  for (const end of ['south', 'north']) {
    const bars = designation(end);
    const from = Math.min(...bars.map((b) => b.v[0]));
    const to = Math.max(...bars.map((b) => b.v[1]));
    assert.ok(near(from - keysEnd, m(12)), `${end}: ${from - keysEnd} past the stripes`);
    assert.ok(aiming - to >= m(12), `${end}: ${aiming - to} before the aiming point`);
  }
});

test('the aiming point starts 150 m in and the touchdown bars 300 m in', () => {
  const aiming = of('aiming');
  assert.equal(aiming.length, 2);
  for (const a of aiming) assert.ok(near(a.v[0], m(150)), `aiming point at ${a.v[0]}`);
  const touchdown = of('touchdown');
  assert.ok(touchdown.length >= 4 && touchdown.length % 2 === 0, `${touchdown.length} touchdown bars`);
  for (const t of touchdown) assert.ok(near(t.v[0], m(300)), `touchdown bar at ${t.v[0]}`);
});

test('the centreline dashes are 30 m with 20 m gaps, the middle gap too, starting clear of the numbers', () => {
  const dashes = of('centre').sort((a, b) => a.v[0] - b.v[0]);
  assert.ok(dashes.length >= 4, `${dashes.length} dashes`);
  for (const d of dashes) assert.ok(near(d.v[1] - d.v[0], m(30)) && near(d.u[0], -d.u[1]), `dash ${d.v} ${d.u}`);
  for (let i = 1; i < dashes.length; i++) assert.ok(near(dashes[i].v[0] - dashes[i - 1].v[1], m(20)), `gap before dash ${i}`);
  assert.ok(near(2 * (HALF_LENGTH - dashes.at(-1).v[1]), m(20)), `the middle gap is ${2 * (HALF_LENGTH - dashes.at(-1).v[1]) / RUNWAY_METRE} m`);
  const numbersEnd = Math.max(...designation('south').map((b) => b.v[1]));
  assert.ok(dashes[0].v[0] - numbersEnd >= m(12) - 1e-9, `the first dash starts ${(dashes[0].v[0] - numbersEnd) / RUNWAY_METRE} m past the numbers`);
});

test('no two marks overlap', () => {
  const marks = [...all(), ...designation('south')];
  for (let i = 0; i < marks.length; i++) {
    for (let j = i + 1; j < marks.length; j++) {
      assert.ok(!overlap(marks[i], marks[j]), `${marks[i].kind ?? 'digit'} ${marks[i].u},${marks[i].v} overlaps ${marks[j].kind ?? 'digit'} ${marks[j].u},${marks[j].v}`);
    }
  }
});
