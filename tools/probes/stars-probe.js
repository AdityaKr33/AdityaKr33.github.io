const fl = window.__flightlog;
if (!fl || !fl.world) return { error: 'no window.__flightlog: open the page with ?debug' };
const { world } = fl;
const { generateStars } = await import('/js/core/starfield.js');
const D = Math.PI / 180;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const frames = (n) => new Promise((r) => { const f = () => (--n <= 0 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
const lumaOf = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const canvas = world.renderer.domElement;
const { STAR_MAG_LIMIT_SPACE } = await import('/js/core/starfield.js');
const stars = generateStars(8000, 2030, STAR_MAG_LIMIT_SPACE);

function scrollTo(name, f = 0) {
  const el = document.getElementById(name);
  const range = Math.max(0, el.offsetHeight - innerHeight);
  window.scrollTo(0, Math.round(el.offsetTop + f * range));
  window.dispatchEvent(new Event('scroll'));
}

function grab() {
  const c = document.createElement('canvas');
  c.width = canvas.width;
  c.height = canvas.height;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(canvas, 0, 0);
  return g.getImageData(0, 0, c.width, c.height);
}

function lumaAt(img, x, y) {
  const px = Math.round(x), py = Math.round(y);
  if (px < 0 || py < 0 || px >= img.width || py >= img.height) return null;
  const o = (py * img.width + px) * 4;
  return lumaOf(img.data[o], img.data[o + 1], img.data[o + 2]);
}

function toPixel(d) {
  const c = world.camera;
  const p = c.position.clone().add(c.position.clone().set(d[0], d[1], d[2]).multiplyScalar(100)).project(c);
  if (p.z > 1 || Math.abs(p.x) > 0.95 || Math.abs(p.y) > 0.95) return null;
  return [((p.x + 1) / 2) * canvas.width, ((1 - p.y) / 2) * canvas.height];
}

async function view(name, f, { magBelow, minAbove, maxAbove = 90, awayFromSunDeg, minBg = -1 }) {
  scrollTo(name, f);
  await wait(1200);
  await frames(2);
  const sky = world.parts.sky.mesh.material.uniforms;
  const lit = sky.uLights.value;
  sky.uLights.value = 0;
  world.composer.render(0);
  const img = grab();
  sky.uLights.value = lit;
  const light = world.light;
  const limbEl = -light.dip / D;
  const sun = light.sunDir;
  let candidates = 0, visible = 0;
  for (let i = 0; i < stars.mags.length; i++) {
    if (stars.mags[i] >= magBelow) continue;
    const d = [stars.dirs[i * 3], stars.dirs[i * 3 + 1], stars.dirs[i * 3 + 2]];
    const above = Math.asin(d[1]) / D - limbEl;
    if (above < minAbove || above > maxAbove) continue;
    if (Math.acos(Math.min(1, d[0] * sun[0] + d[1] * sun[1] + d[2] * sun[2])) / D < awayFromSunDeg) continue;
    const at = toPixel(d);
    if (!at) continue;
    let peak = -1;
    for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) peak = Math.max(peak, lumaAt(img, at[0] + k, at[1] + j) ?? -1);
    const ring = [];
    for (let a = 0; a < 8; a++) {
      const v = lumaAt(img, at[0] + 7 * Math.cos((a * Math.PI) / 4), at[1] + 7 * Math.sin((a * Math.PI) / 4));
      if (v !== null) ring.push(v);
    }
    if (peak < 0 || ring.length < 5) continue;
    ring.sort((p, q) => p - q);
    const bg = ring[ring.length >> 1];
    if (bg < minBg) continue;
    candidates++;
    if (peak - bg >= 12) visible++;
  }
  return { altM: Math.round(world.telemetry.altM), candidates, visible, share: candidates ? Math.round((visible / candidates) * 1000) / 1000 : 0 };
}

async function guard(fn) {
  try { return await fn(); } catch (e) { return { error: String(e?.message || e) }; }
}

const result = {};
result.band = await guard(async () => {
  const opts = { magBelow: 6.5, minAbove: 0.2, maxAbove: 6, awayFromSunDeg: 4, minBg: 50 };
  const a = await view('contact', 0.5, opts);
  const b = await view('contact', 0.95, opts);
  const candidates = a.candidates + b.candidates, visible = a.visible + b.visible;
  return { candidates, visible, share: candidates ? Math.round((visible / candidates) * 1000) / 1000 : 0 };
});
result.mid = await guard(() => view('contact', 0.5, { magBelow: 5, minAbove: 6, awayFromSunDeg: 30 }));
result.end = await guard(() => view('contact', 0.95, { magBelow: 5, minAbove: 6, awayFromSunDeg: 30 }));
scrollTo('top');
return result;
