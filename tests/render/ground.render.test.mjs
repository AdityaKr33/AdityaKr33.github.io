import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runProbe } from './probe-runner.mjs';

const BASELINE_TEXTURES = 24;
const r = await runProbe({ probe: 'tools/probes/ground-probe.js' });
const ok = (part, name) => assert.ok(part && !part.error, `${name}: ${part?.error ?? 'missing'}`);
const VIEWS = { top: 'at the runway', about: 'just after takeoff', work: 'from 10 km up' };

for (const [key, name] of Object.entries(VIEWS)) {
  test(`no neon lines on the ground ${name}`, () => {
    ok(r[key], key);
    assert.ok(r[key].ground > 1000, `${name}: only ${r[key].ground} ground pixels`);
    assert.ok(r[key].neon <= 0.002, `${name}: ${(r[key].neon * 100).toFixed(2)}% of the ground is neon`);
  });
}

for (const key of ['top', 'about']) {
  test(`Bengaluru's lights show on the ground ${VIEWS[key]}`, () => {
    ok(r[key], key);
    assert.ok(r[key].farPixels > 1000, `${VIEWS[key]}: only ${r[key].farPixels} ground pixels 3-15 km out`);
    assert.ok(r[key].warmFar >= 0.02, `${VIEWS[key]}: ${(r[key].warmFar * 100).toFixed(2)}% of the ground 3-15 km out shows a light`);
  });
}

test('the IISc campus around the runway stays dark', () => {
  ok(r.top, 'top');
  assert.ok(r.top.nearPixels > 1000, `only ${r.top.nearPixels} pixels near the runway`);
  assert.ok(r.top.warmFar > 0, 'no lights out in the city to compare with');
  assert.ok(r.top.warmNear <= 0.5 * r.top.warmFar, `campus ${r.top.warmNear} against the city ${r.top.warmFar}`);
});

test('the runway edge lights show from the runway', () => {
  ok(r.top, 'top');
  const l = r.top.lights;
  assert.ok(l && !l.error, l?.error ?? 'no lights');
  assert.ok(l.edgeCount >= 5, `only ${l.edgeCount} edge lights in frame`);
  assert.ok(l.edgeShare >= 0.7, `${(l.edgeShare * 100).toFixed(0)}% of the edge lights show`);
});

test("the PAPI tells the truth about the camera's height", () => {
  ok(r.top, 'top');
  const l = r.top.lights;
  assert.ok(l && !l.error, l?.error ?? 'no lights');
  assert.ok(l.papi.length >= 2, `only ${l.papi.length} PAPI units in frame`);
  for (const u of l.papi) assert.equal(u.observed, u.expected, `unit ${u.unit} at ${u.elevation}°: ${u.observed} (${u.rgb}) should be ${u.expected}`);
});

test('the runway reads as grey asphalt with white paint', () => {
  ok(r.top, 'top');
  const w = r.top.runway;
  assert.ok(w && w.pixels > 1000, `only ${w?.pixels} runway pixels in frame`);
  const [mr, mg, mb] = w.mean;
  assert.ok(Math.abs(mr - mg) <= 8 && Math.abs(mg - mb) <= 12, `the asphalt's mean is ${w.mean}, not grey`);
  const [br, bg, bb] = w.bright;
  const linear = (c) => ((c / 255 + 0.055) / 1.055) ** 2.4;
  const lum = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  assert.ok(lum(w.bright) >= 4 * lum(w.median), `the paint's brightest 3% (${w.bright}) is under 4 times the asphalt (${w.median})`);
  assert.ok(Math.max(br, bg, bb) - Math.min(br, bg, bb) <= 30, `the paint's brightest 3% is ${w.bright}, tinted`);
});

test('the runway markings are painted where the layout puts them', () => {
  ok(r.top, 'top');
  const p = r.top.paint;
  assert.ok(p && !p.error, p?.error ?? 'no paint check');
  assert.ok(p.judged >= 6, `only ${p.judged} markings large enough to judge`);
  assert.ok(p.shown >= 0.85 * p.judged, `${p.shown} of ${p.judged} markings show; missing ${p.missing.join('; ')}`);
});

test('seen from a 3° approach, the PAPI shows two white over two red', () => {
  ok(r.glide, 'glide');
  const units = r.glide.papi;
  assert.equal(units.length, 4, `${units.length} PAPI units in frame`);
  assert.deepEqual(units.map((u) => u.expected), ['white', 'white', 'red', 'red']);
  for (const u of units) assert.equal(u.observed, u.expected, `unit ${u.unit} at ${u.elevation}°: ${u.observed} (${u.rgb})`);
});

test("the tower's cab glows warm", () => {
  ok(r.top, 'top');
  const c = r.top.cab;
  assert.ok(c && !c.error, c?.error ?? 'no cab check');
  const [cr, cg, cb] = c.rgb;
  assert.ok(cr > cg && cg > cb, `the cab is ${c.rgb}, not warm`);
  assert.ok(c.luma >= 40, `the cab's glow is only ${c.luma} levels`);
});

for (const key of ['about', 'work']) {
  test(`highway lights keep their places when the list of roads in reach changes order ${VIEWS[key]}`, () => {
    ok(r[key], key);
    const c = r[key].cullOrder;
    assert.ok(c && !c.error, c?.error ?? 'no check');
    assert.equal(c.changed, 0, `${c.changed} pixels changed (roads in reach: ${c.roads})`);
  });
}

for (const key of ['top', 'about']) {
  test(`the city's glow leaves the ground between lights dark ${VIEWS[key]}`, () => {
    ok(r[key], key);
    const g = r[key].glow;
    assert.ok(g && g.on !== null && g.off !== null, 'no ground 3-15 km out');
    assert.ok(g.on <= g.off + 15, `the ground 3-15 km out reads ${g.on} levels with the lights on, ${g.off} with them off`);
  });
}

test('every taxiway light stands above the ground as drawn', () => {
  ok(r.top, 'top');
  const t = r.top.taxi;
  assert.ok(t.taxi >= 20, `only ${t.taxi} taxiway lights`);
  assert.equal(t.below, 0, `${t.below} of ${t.taxi} taxiway lights are under the drawn ground (worst ${t.worst})`);
});

test('airfield lights stay behind a cloud or panel in front of them', () => {
  ok(r.top, 'top');
  const o = r.top.occluder;
  assert.ok(o && !o.error, o?.error ?? 'no check');
  assert.ok(o.edgeCount >= 5, `only ${o.edgeCount} edge lights to judge`);
  assert.equal(o.edgeShare, 0, `${(o.edgeShare * 100).toFixed(0)}% of the edge lights show through the layer in front`);
});

test('the ground holds still: half a pixel of camera movement changes it little', () => {
  ok(r.top, 'top');
  assert.ok(r.top.shimmer <= 3, `mean change ${r.top.shimmer} levels`);
});

test('no seam where the terrain ends', () => {
  ok(r.work, 'work');
  assert.ok(r.work.seam.samples > 0, "the terrain's edge is not in view");
  assert.ok(r.work.seam.p90 <= 2, `a step of ${r.work.seam.p90} levels along the edge (90th percentile; largest ${r.work.seam.max})`);
});

test('no new heavy memory', () => {
  assert.ok(r.memory.textures <= BASELINE_TEXTURES + 2, `${r.memory.textures} textures against ${BASELINE_TEXTURES}`);
});
