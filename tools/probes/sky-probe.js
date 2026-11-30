const fl = window.__flightlog;
if (!fl || !fl.world) return { error: 'no window.__flightlog: open the page with ?debug' };
const { world } = fl;
const atmo = await import('/js/core/atmosphere.js');
const ls = await import('/js/core/light-state.js');
const D = Math.PI / 180;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const frames = (n) => new Promise((r) => { const f = () => (--n <= 0 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
const need = (cond, msg) => { if (!cond) throw new Error(msg); };
const round = (v, k = 10) => Math.round(v * k) / k;
const lumaOf = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const canvas = world.renderer.domElement;

function grab() {
  const c = document.createElement('canvas');
  c.width = canvas.width;
  c.height = canvas.height;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(canvas, 0, 0);
  return g;
}

function patch(g, fx, fy, n) {
  const x0 = Math.round(fx * canvas.width) - (n >> 1);
  const y0 = Math.round(fy * canvas.height) - (n >> 1);
  const d = g.getImageData(x0, y0, n, n).data;
  let r = 0, gr = 0, b = 0, min = Infinity, max = -Infinity;
  for (let i = 0; i < d.length; i += 4) {
    r += d[i]; gr += d[i + 1]; b += d[i + 2];
    const l = lumaOf(d[i], d[i + 1], d[i + 2]);
    min = Math.min(min, l); max = Math.max(max, l);
  }
  const k = d.length / 4;
  return { rgb: [round(r / k), round(gr / k), round(b / k)], luma: round(lumaOf(r / k, gr / k, b / k)), spread: round(max - min) };
}

const vec = (d) => world.camera.position.clone().set(d[0], d[1], d[2]);
function forwardAzimuthDeg() {
  const f = world.camera.getWorldDirection(world.camera.position.clone());
  return Math.atan2(f.x, -f.z) / D;
}
function project(d) {
  const c = world.camera;
  const p = c.position.clone().addScaledVector(vec(d), 100).project(c);
  if (p.z > 1 || Math.abs(p.x) > 0.97 || Math.abs(p.y) > 0.97) return null;
  return [(p.x + 1) / 2, (1 - p.y) / 2];
}
function sample(g, d) {
  const at = project(d);
  if (!at) return null;
  return { x: round(at[0], 1000), y: round(at[1], 1000), ...patch(g, at[0], at[1], 3) };
}
function scrollTo(name, f = 0) {
  const el = document.getElementById(name);
  const range = Math.max(0, el.offsetHeight - innerHeight);
  window.scrollTo(0, Math.round(el.offsetTop + f * range));
  window.dispatchEvent(new Event('scroll'));
}
function throughFrame(x, y) {
  const c = world.camera;
  const p = c.position.clone().set(x, y, 0.5).unproject(c).sub(c.position).normalize();
  return [p.x, p.y, p.z];
}
function views() {
  const light = world.light;
  need(light, 'world.light is undefined');
  const dipDeg = light.dip / D;
  const fa = forwardAzimuthDeg();
  const sa = ls.SUN_AZIMUTH_DEG;
  return {
    altM: Math.round(world.telemetry.altM),
    dirs: {
      zenithward: throughFrame(-0.85, 0.9),
      sunHorizon: ls.directionFromAngles(-dipDeg + 9, sa),
      antiHorizon: ls.directionFromAngles(-dipDeg + 9, fa - 30),
      space: ls.directionFromAngles(-dipDeg + 12, fa),
      sunDisc: light.sunDir,
      limb: ls.directionFromAngles(-dipDeg + 0.3, sa),
    },
  };
}
async function at(name, f, ms) {
  scrollTo(name, f);
  await wait(ms);
  await frames(1);
  const v = views();
  const g = grab();
  const out = { altM: v.altM };
  for (const [k, d] of Object.entries(v.dirs)) out[k] = sample(g, d);
  return out;
}
async function guard(fn) {
  try { return await fn(); } catch (e) { return { error: String(e?.message || e) }; }
}

const result = {};

result.parity = await guard(async () => {
  need(world.atmosphere, 'world.atmosphere is undefined');
  scrollTo('top');
  await wait(600);
  await frames(1);
  const altM = world.telemetry.altM;
  const sun = ls.directionFromAngles(ls.SUN_ELEVATION_DEG, ls.SUN_AZIMUTH_DEG);
  const W = 200, H = 100;
  const samples = [];
  for (const [el, az] of [[5, 0], [10, 30], [20, 60], [40, 90], [70, 150]]) {
    const uv0 = atmo.skyViewUv(ls.directionFromAngles(el, ls.SUN_AZIMUTH_DEG + az), sun, altM);
    const uv = [(Math.min(W - 1, Math.floor(uv0[0] * W)) + 0.5) / W, (Math.min(H - 1, Math.floor(uv0[1] * H)) + 0.5) / H];
    const cpu = atmo.skyRadiance(altM, atmo.skyViewDir(uv, sun, altM), sun, 30);
    const gpu = world.atmosphere.readSkyView(world.renderer, uv);
    const relErr = Math.max(...cpu.map((c, i) => Math.abs(gpu[i] - c) / Math.max(c, 1e-6)));
    samples.push({ el, az, cpu, gpu, relErr: round(relErr, 1000) });
  }
  return { altM: Math.round(altM), samples };
});

result.top = await guard(() => at('top', 0, 900));
result.contact = await guard(() => at('contact', 0.95, 900));

result.jump = await guard(async () => {
  scrollTo('top');
  await wait(1500);
  scrollTo('contact', 0.95);
  await wait(50);
  await frames(1);
  const v = views();
  const g = grab();
  const ratio = round(world.exposure / world.light.exposureTarget, 1000);
  return { altM: v.altM, space: sample(g, v.dirs.space), sunDisc: sample(g, v.dirs.sunDisc), ratio };
});

result.resized = await guard(async () => {
  scrollTo('top');
  await wait(900);
  const before = world.quality.dpr;
  world.quality.dpr = 1;
  world.resize();
  await wait(300);
  await frames(1);
  const v = views();
  const g = grab();
  const out = { dpr: 1, zenithward: sample(g, v.dirs.zenithward) };
  world.quality.dpr = before;
  world.resize();
  return out;
});

result.poles = await guard(async () => {
  scrollTo('top');
  await wait(900);
  need(world.composer, 'world.composer is undefined');
  need(world.light, 'world.light is undefined');
  const c = world.camera;
  c.lookAt(c.position.clone().add(vec([0.001, 1, 0])));
  world.composer.render(0);
  const g = grab();
  const p = patch(g, 0.5, 0.5, 9);
  const k = (1.5 / (c.fov / 2)) * 0.5;
  let ring = 0;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ring += patch(g, 0.5 + (Math.cos(a) * k) / c.aspect, 0.5 + Math.sin(a) * k, 3).luma / 8;
  }
  return { luma: p.luma, spread: p.spread, ring: round(ring) };
});

scrollTo('top');
return result;
