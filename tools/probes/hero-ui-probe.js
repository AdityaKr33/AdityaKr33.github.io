const fl = window.__flightlog;
if (!fl || !fl.world || !fl.world.parts) return { error: 'no window.__flightlog.world.parts: open the page with ?debug' };
const THREE = await import('three');
const { world } = fl;
const { renderer, composer, camera, parts } = world;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const frames = (n) => new Promise((r) => { const f = () => (--n <= 0 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
const round = (v, k = 100) => Math.round(v * k) / k;
const linear = (c) => ((c / 255 + 0.055) / 1.055) ** 2.4;
const luminance = (r, g, b) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

window.scrollTo(0, 0);
window.dispatchEvent(new Event('scroll'));
await wait(1600);
await frames(3);
const keep = new Set([parts.terrain.mesh, parts.airfield.group, parts.sky.mesh, parts.sky.stars, camera]);
const hidden = [];
for (const o of world.scene.children) if (o.visible && !keep.has(o)) { o.visible = false; hidden.push(o); }
composer.render(0);
for (const o of hidden) o.visible = true;
const canvas = renderer.domElement;
const W = canvas.width;
const H = canvas.height;
const copy = document.createElement('canvas');
copy.width = W;
copy.height = H;
const g = copy.getContext('2d', { willReadFrequently: true });
g.drawImage(canvas, 0, 0);
const img = g.getImageData(0, 0, W, H).data;
const sx = W / innerWidth;
const sy = H / innerHeight;

function contrastUnder(selector) {
  const el = document.querySelector(selector);
  if (!el) return { selector, error: 'missing' };
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height || r.bottom <= 0 || r.top >= innerHeight) return { selector, error: 'not on screen' };
  const under = [];
  for (let y = Math.max(0, Math.floor(r.top * sy)); y < Math.min(H, Math.ceil(r.bottom * sy)); y += 2) {
    for (let x = Math.max(0, Math.floor(r.left * sx)); x < Math.min(W, Math.ceil(r.right * sx)); x += 2) {
      const i = (y * W + x) * 4;
      under.push(luminance(img[i], img[i + 1], img[i + 2]));
    }
  }
  under.sort((a, b) => a - b);
  const back = under[Math.floor(under.length * 0.95)];
  const [tr, tg, tb, ta = 1] = getComputedStyle(el).color.match(/[\d.]+/g).map(Number);
  const text = ta * luminance(tr, tg, tb) + (1 - ta) * back;
  return { selector, ratio: round((Math.max(text, back) + 0.05) / (Math.min(text, back) + 0.05)), background: round(back, 1000) };
}

function towerClear() {
  const [cx, cy, cz] = parts.airfield.cab ?? [44, 14.1, -34];
  const beacon = (parts.airfield.lights || []).find((l) => l.kind === 'beacon');
  const v = new THREE.Vector3();
  const screen = (x, y, z) => {
    v.set(x, y, z).project(camera);
    return v.z < 1 ? [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight] : null;
  };
  const cab = [];
  for (const dx of [-2.6, 2.6]) for (const dy of [-1.3, 1.3]) for (const dz of [-2.6, 2.6]) cab.push(screen(cx + dx, cy + dy, cz + dz));
  const cap = [];
  const apex = screen(cx, cy + 2.5, cz);
  for (let a = 0; a < 16; a++) {
    const rim = screen(cx + 2.9 * Math.cos((a * Math.PI) / 8), cy + 1.3, cz + 2.9 * Math.sin((a * Math.PI) / 8));
    cap.push(rim);
    if (rim && apex) for (let t = 1; t <= 4; t++) cap.push([rim[0] + ((apex[0] - rim[0]) * t) / 4, rim[1] + ((apex[1] - rim[1]) * t) / 4]);
  }
  const lamp = beacon ? screen(beacon.x, beacon.y, beacon.z) : null;
  const rects = [...document.querySelectorAll('header.hud-top > *')].map((el) => ({ name: el.className || el.tagName, r: el.getBoundingClientRect() })).filter(({ r }) => r.width && r.height);
  const inside = ([x, y], r, pad = 0) => x > r.left - pad && x < r.right + pad && y > r.top - pad && y < r.bottom + pad;
  const hits = (pts, pad = 0) => rects.filter(({ r }) => pts.some((p) => p && inside(p, r, pad))).map(({ name }) => name);
  const shown = cab.filter(Boolean);
  const xs = shown.map((p) => p[0]);
  const ys = shown.map((p) => p[1]);
  return {
    cab: shown.length ? [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map(Math.round) : null,
    overlaps: [...new Set([...hits(cab), ...(lamp ? hits([lamp], 3) : [])])],
    capTouches: hits(cap),
  };
}

const name = document.querySelector('#top .hero-name');
return {
  size: [innerWidth, innerHeight],
  nameShare: name ? round(name.getBoundingClientRect().height / innerHeight, 1000) : null,
  contrast: ['#top .kicker', '#top .hero-meta p', '#top .scroll-cue span'].map(contrastUnder),
  tower: towerClear(),
};
