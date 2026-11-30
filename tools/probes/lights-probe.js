const fl = window.__flightlog;
if (!fl || !fl.world) return { error: 'no window.__flightlog: open the page with ?debug' };
const { world } = fl;
const lights = await import('/js/core/night-lights.js');
const D = Math.PI / 180;
const R = 6371;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const frames = (n) => new Promise((r) => { const f = () => (--n <= 0 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
const round = (v, k = 10) => Math.round(v * k) / k;
const lumaOf = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const canvas = world.renderer.domElement;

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

function patchLuma(img, x, y, n) {
  let sum = 0, k = 0;
  for (let j = -(n >> 1); j <= n >> 1; j++) {
    for (let i = -(n >> 1); i <= n >> 1; i++) {
      const px = Math.round(x) + i, py = Math.round(y) + j;
      if (px < 0 || py < 0 || px >= img.width || py >= img.height) continue;
      const o = (py * img.width + px) * 4;
      sum += lumaOf(img.data[o], img.data[o + 1], img.data[o + 2]);
      k++;
    }
  }
  return k ? sum / k : 0;
}

function groundDir(e, n, altM) {
  const h = altM / 1000;
  const up = Math.sqrt(Math.max(0, 1 - (e * e + n * n) / (R * R)));
  const p = [e, R * up, -n];
  const d = [p[0], p[1] - (R + h), p[2]];
  const len = Math.hypot(...d);
  const facing = (p[0] * -d[0] + p[1] * -d[1] + p[2] * -d[2]) > 0;
  return facing ? d.map((c) => c / len) : null;
}

function toPixel(dir) {
  const c = world.camera;
  const p = c.position.clone().add(c.position.clone().set(dir[0], dir[1], dir[2]).multiplyScalar(100)).project(c);
  if (p.z > 1 || Math.abs(p.x) > 0.98 || Math.abs(p.y) > 0.98) return null;
  return [((p.x + 1) / 2) * canvas.width, ((1 - p.y) / 2) * canvas.height];
}

async function view(name, f) {
  scrollTo(name, f);
  await wait(1200);
  await frames(2);
  const altM = world.telemetry.altM;
  const dip = world.light.dip;
  const img = grab();

  const [, lat, lon] = lights.CITIES.find((c) => c[0] === 'Hyderabad');
  const [e, n] = lights.eastNorthKm(lat, lon);
  const dir = groundDir(e, n, altM);
  const at = dir && toPixel(dir);
  let hyd = null;
  if (at) {
    const pxPerDeg = canvas.height / world.camera.fov;
    const around = [];
    for (const k of [-9, -8, -7, -6, 6, 7, 8, 9]) around.push(patchLuma(img, at[0] + k * pxPerDeg, at[1], 5));
    around.sort((a, b) => a - b);
    const median = (around[3] + around[4]) / 2;
    hyd = { x: round(at[0] / canvas.width, 1000), y: round(at[1] / canvas.height, 1000), luma: round(patchLuma(img, at[0], at[1], 5)), around: round(median) };
  }

  const c = world.camera;
  const v = c.position.clone();
  const limbSin = Math.sin(-(dip + 1.5 * D));
  let ground = 0, warm = 0;
  for (let y = 0; y < img.height; y += 2) {
    for (let x = 0; x < img.width; x += 2) {
      v.set((x / img.width) * 2 - 1, 1 - (y / img.height) * 2, 0.5).unproject(c).sub(c.position).normalize();
      if (v.y > limbSin) continue;
      ground++;
      const o = (y * img.width + x) * 4;
      const r = img.data[o], g = img.data[o + 1], b = img.data[o + 2];
      if (lumaOf(r, g, b) >= 40 && r - b >= 20) warm++;
    }
  }
  return { altM: Math.round(altM), hyd, ground, warm: round(warm / Math.max(1, ground), 10000) };
}

async function guard(fn) {
  try { return await fn(); } catch (e) { return { error: String(e?.message || e) }; }
}

const result = {};
result.mid = await guard(() => view('contact', 0.5));
result.end = await guard(() => view('contact', 0.95));
scrollTo('top');
return result;
