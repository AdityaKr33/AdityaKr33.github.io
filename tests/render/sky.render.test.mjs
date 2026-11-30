import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runProbe } from './probe-runner.mjs';

const desk = await runProbe();
const phone = await runProbe({ mobile: true });
const ok = (part, name) => assert.ok(part && !part.error, `${name}: ${part?.error ?? 'missing'}`);

test('the GPU sky table matches the JavaScript model', () => {
  ok(desk.parity, 'parity');
  for (const s of desk.parity.samples) assert.ok(s.relErr < 0.2, `relErr ${s.relErr}`);
});

test('runway at night: dark blue overhead, a brighter twilight glow under the sun', () => {
  ok(desk.top, 'top');
  const t = desk.top;
  assert.ok(t.zenithward && t.sunHorizon && t.antiHorizon, 'probe directions on screen');
  assert.ok(t.zenithward.luma >= 8 && t.zenithward.luma <= 70, `zenithward ${t.zenithward.luma}`);
  assert.ok(t.zenithward.rgb[2] > t.zenithward.rgb[0]);
  assert.ok(t.sunHorizon.luma > 1.3 * t.antiHorizon.luma);
  assert.ok(t.sunHorizon.luma > t.zenithward.luma);
});

test('the Kármán line: black space, the sun up over a glowing limb', () => {
  ok(desk.contact, 'contact');
  const c = desk.contact;
  assert.ok(c.altM > 80000, `altM ${c.altM}`);
  assert.ok(c.space.luma < 12);
  assert.ok(c.sunDisc && c.sunDisc.luma > 230, 'sun disc on screen and bright');
  assert.ok(c.limb.luma > c.space.luma + 40);
});

test('jumping straight to the end lands on the right exposure at once', () => {
  ok(desk.jump, 'jump');
  assert.ok(desk.jump.space.luma < 12 && desk.jump.sunDisc.luma > 230);
  assert.ok(Math.abs(Math.log(desk.jump.ratio)) <= Math.log(1.25) + 1e-6, `exposure is ${desk.jump.ratio}x its target`);
});

test('a resolution drop keeps the sky intact', () => {
  ok(desk.resized, 'resized');
  assert.ok(Math.abs(desk.resized.zenithward.luma - desk.top.zenithward.luma) <= 6);
});

test('looking straight up shows no hole or seam', () => {
  ok(desk.poles, 'poles');
  const { luma, spread, ring } = desk.poles;
  assert.ok(spread <= 6, `seam: spread ${spread}`);
  assert.ok(Math.abs(luma - ring) <= 3 && luma >= ring * 0.5, `hole: pole ${luma} against the sky around it ${ring}`);
});

test('on a phone the glow and the sunrise are on screen', () => {
  ok(phone.top, 'phone top');
  ok(phone.contact, 'phone contact');
  assert.ok(phone.top.sunHorizon, 'twilight glow on screen');
  assert.ok(phone.contact.sunDisc && phone.contact.sunDisc.luma > 230, 'sunrise on screen');
});
