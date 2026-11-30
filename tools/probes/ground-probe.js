const fl = window.__flightlog;
if (!fl || !fl.world || !fl.world.parts) return { error: 'no window.__flightlog.world.parts: open the page with ?debug' };
const { world } = fl;
const THREE = await import('three');
const { KM_PER_UNIT } = await import('/js/core/ground-light.js');
let layout = null;
try { layout = await import('/js/core/airfield-layout.js'); } catch { layout = null; }
let paint = null;
try { paint = await import('/js/core/runway-paint.js'); } catch { paint = null; }
const { RUNWAY: STRIP } = await import('/js/core/terrain-height.js');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const frames = (n) => new Promise((r) => { const f = () => (--n <= 0 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
const round = (v, k = 1000) => Math.round(v * k) / k;
const lumaOf = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const { renderer, scene, camera, composer, parts } = world;
const canvas = renderer.domElement;
const W = canvas.width;
const H = canvas.height;
const MESH = { x0: -900, x1: 900, z0: -1320, z1: 480 };
const RUNWAY = { x: 6, z0: -96, z1: 46 };
const STEP = 3;
const memory = { ...renderer.info.memory };

function scrollTo(name, f = 0) {
  const el = document.getElementById(name);
  const range = Math.max(0, el.offsetHeight - innerHeight);
  window.scrollTo(0, Math.round(el.offsetTop + f * range));
  window.dispatchEvent(new Event('scroll'));
}

function grab() {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(canvas, 0, 0);
  return g.getImageData(0, 0, W, H).data;
}

const positionMaterial = new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  vertexShader: `
    varying vec3 vWorld;
    void main() {
      vec4 p = vec4(position, 1.0);
      #ifdef USE_INSTANCING
        p = instanceMatrix * p;
      #endif
      vec4 w = modelMatrix * p;
      vWorld = w.xyz;
      gl_PointSize = 1.0;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: `
    varying vec3 vWorld;
    void main() { gl_FragColor = vec4(vWorld, 1.0); }`,
});
const target = new THREE.WebGLRenderTarget(W, H, { type: THREE.FloatType, format: THREE.RGBAFormat, depthBuffer: true, stencilBuffer: false });

function positions(keep) {
  const hidden = [];
  for (const o of scene.children) if (o.visible && !keep.includes(o)) { o.visible = false; hidden.push(o); }
  const previous = renderer.getRenderTarget();
  const clear = renderer.getClearColor(new THREE.Color());
  const alpha = renderer.getClearAlpha();
  scene.overrideMaterial = positionMaterial;
  renderer.setRenderTarget(target);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.render(scene, camera);
  const out = new Float32Array(W * H * 4);
  renderer.readRenderTargetPixels(target, 0, 0, W, H, out);
  scene.overrideMaterial = null;
  renderer.setRenderTarget(previous);
  renderer.setClearColor(clear, alpha);
  for (const o of hidden) o.visible = true;
  return out;
}

const at = (x, y) => ((H - 1 - y) * W + x) * 4;
function isGround(all, base, x, y) {
  const o = at(x, y);
  if (base[o + 3] < 0.5 || all[o + 3] < 0.5) return false;
  const dx = all[o] - base[o];
  const dy = all[o + 1] - base[o + 1];
  const dz = all[o + 2] - base[o + 2];
  return dx * dx + dy * dy + dz * dz < 0.25;
}

function hueOf(r, g, b) {
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d === 0) return 0;
  let h;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h *= 60;
  return h < 0 ? h + 360 : h;
}

function runwayKm(x, z) {
  const dx = Math.max(0, Math.abs(x) - RUNWAY.x);
  const dz = Math.max(0, RUNWAY.z0 - z, z - RUNWAY.z1);
  return Math.hypot(dx, dz) * KM_PER_UNIT;
}

function warmPoint(img, x, y, l, r, b) {
  if (l < 40 || r - b < 20) return false;
  const ring = [];
  for (let a = 0; a < 8; a++) {
    const v = lumaAt(img, Math.round(x + 5 * Math.cos((a * Math.PI) / 4)), Math.round(y + 5 * Math.sin((a * Math.PI) / 4)));
    ring.push(v === null ? 0 : v);
  }
  const sorted = [...ring].sort((p, q) => p - q);
  if (l < sorted[4] + 20) return false;
  const bright = ring.map((v) => v >= l - 25);
  for (let a = 0; a < 8; a++) if (bright[a] && (bright[(a + 3) % 8] || bright[(a + 4) % 8] || bright[(a + 5) % 8])) return false;
  return true;
}

function measure(img, all, base) {
  let ground = 0;
  let neon = 0;
  let nearN = 0;
  let nearW = 0;
  let farN = 0;
  let farW = 0;
  for (let y = 0; y < H; y += STEP) {
    for (let x = 0; x < W; x += STEP) {
      if (!isGround(all, base, x, y)) continue;
      ground++;
      const i = (y * W + x) * 4;
      const r = img[i];
      const g = img[i + 1];
      const b = img[i + 2];
      const l = lumaOf(r, g, b);
      const max = Math.max(r, g, b);
      const sat = max > 0 ? (max - Math.min(r, g, b)) / max : 0;
      const h = hueOf(r, g, b);
      if (l > 40 && sat > 0.45 && h >= 60 && h <= 200) neon++;
      const o = at(x, y);
      const km = runwayKm(base[o], base[o + 2]);
      const warm = warmPoint(img, x, y, l, r, b);
      if (km <= 1.5) { nearN++; if (warm) nearW++; }
      else if (km >= 3 && km <= 15) { farN++; if (warm) farW++; }
    }
  }
  return {
    ground,
    neon: round(ground ? neon / ground : 0, 100000),
    warmNear: round(nearN ? nearW / nearN : 0, 100000),
    warmFar: round(farN ? farW / farN : 0, 100000),
    nearPixels: nearN,
    farPixels: farN,
  };
}

function runwayStats(img, base) {
  const px = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = at(x, y);
      if (base[o + 3] < 0.5 || Math.abs(base[o]) > RUNWAY.x || base[o + 2] < RUNWAY.z0 || base[o + 2] > RUNWAY.z1 || base[o + 1] > 2.1) continue;
      const i = (y * W + x) * 4;
      px.push([img[i], img[i + 1], img[i + 2]]);
    }
  }
  if (!px.length) return { pixels: 0 };
  const meanOf = (list) => [0, 1, 2].map((k) => round(list.reduce((s, c) => s + c[k], 0) / list.length, 10));
  px.sort((a, b) => lumaOf(...b) - lumaOf(...a));
  return { pixels: px.length, mean: meanOf(px), median: px[px.length >> 1], bright: meanOf(px.slice(0, Math.max(1, Math.round(px.length * 0.03)))) };
}

function paintCheck(img, median) {
  if (!paint) return { error: 'no runway paint layout yet' };
  const floor = lumaOf(...median) + 25;
  const world = (end, u, v) => (end === 'south' ? [u, STRIP.height, STRIP.zNear - v] : [-u, STRIP.height, STRIP.zFar + v]);
  const marks = [];
  for (const end of ['south', 'north']) {
    for (const k of paint.paintMarks()) {
      if (k.kind === 'edge' && end === 'north') continue;
      marks.push({ end, ...k });
      if (k.mirrored) marks.push({ end, ...k, u: [-k.u[1], -k.u[0]] });
    }
    for (const b of paint.designation(end)) marks.push({ end, kind: 'digit', ...b });
  }
  let judged = 0;
  let shown = 0;
  const missing = [];
  for (const k of marks) {
    const cu = (k.u[0] + k.u[1]) / 2;
    const cv = (k.v[0] + k.v[1]) / 2;
    const half = Math.min((k.v[1] - k.v[0]) / 2, 2);
    const ends = [pixelOf(world(k.end, cu, cv)), pixelOf(world(k.end, k.u[0], cv)), pixelOf(world(k.end, k.u[1], cv)), pixelOf(world(k.end, cu, cv - half)), pixelOf(world(k.end, cu, cv + half))];
    if (ends.some((e) => !e)) continue;
    const [c, a, b, d, e] = ends;
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 4 || Math.hypot(d[0] - e[0], d[1] - e[1]) < 4) continue;
    judged++;
    let sum = 0;
    let n = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const l = lumaAt(img, c[0] + i, c[1] + j); if (l !== null) { sum += l; n++; } }
    const l = n ? sum / n : 0;
    if (l >= floor) shown++;
    else missing.push(`${k.end} ${k.kind} at ${round(cu, 100)},${round(cv, 100)}: ${round(l, 10)}`);
  }
  return { judged, shown, missing: missing.slice(0, 8) };
}

function pixelOf(p) {
  const v = new THREE.Vector3(p[0], p[1], p[2]).project(camera);
  if (v.z > 1 || Math.abs(v.x) > 0.98 || Math.abs(v.y) > 0.98) return null;
  return [Math.round(((v.x + 1) / 2) * W), Math.round(((1 - v.y) / 2) * H)];
}

function lumaAt(img, x, y) {
  if (x < 0 || y < 0 || x >= W || y >= H) return null;
  const i = (y * W + x) * 4;
  return lumaOf(img[i], img[i + 1], img[i + 2]);
}

function brightest(img, px) {
  let best = null;
  for (let j = -1; j <= 1; j++) {
    for (let k = -1; k <= 1; k++) {
      const x = px[0] + k;
      const y = px[1] + j;
      const l = lumaAt(img, x, y);
      if (l !== null && (!best || l > best.l)) { const i = (y * W + x) * 4; best = { l, rgb: [img[i], img[i + 1], img[i + 2]] }; }
    }
  }
  return best;
}

function occluded(all, px, p) {
  const o = at(px[0], px[1]);
  if (all[o + 3] < 0.5) return false;
  const c = camera.position;
  const surface = Math.hypot(all[o] - c.x, all[o + 1] - c.y, all[o + 2] - c.z);
  return surface < Math.hypot(p[0] - c.x, p[1] - c.y, p[2] - c.z) - 3;
}

function lightsCheck(img, all) {
  if (!layout) return { error: 'no airfield layout yet' };
  const c = camera.position;
  const reach = 4 / KM_PER_UNIT;
  const lights = layout.airfieldLights();
  let edgeCount = 0;
  let edgeShown = 0;
  for (const l of lights.filter((x) => x.kind === 'edge')) {
    const p = [l.x, l.y, l.z];
    if (Math.hypot(p[0] - c.x, p[1] - c.y, p[2] - c.z) > reach) continue;
    const px = pixelOf(p);
    if (!px || occluded(all, px, p)) continue;
    const peak = brightest(img, px);
    const ring = [];
    for (let a = 0; a < 8; a++) {
      const v = lumaAt(img, Math.round(px[0] + 5 * Math.cos((a * Math.PI) / 4)), Math.round(px[1] + 5 * Math.sin((a * Math.PI) / 4)));
      if (v !== null) ring.push(v);
    }
    if (!peak || ring.length < 5) continue;
    ring.sort((a, b) => a - b);
    edgeCount++;
    if (peak.l - ring[ring.length >> 1] >= 25) edgeShown++;
  }
  const papi = [];
  lights.filter((x) => x.kind === 'papi').forEach((u, i) => {
    const p = [u.x, u.y, u.z];
    const px = pixelOf(p);
    if (!px || occluded(all, px, p)) return;
    const elev = (Math.atan2(c.y - u.y, Math.hypot(c.x - u.x, c.z - u.z)) * 180) / Math.PI;
    const expected = layout.papiColors(elev)[i];
    const peak = brightest(img, px);
    const [r, g] = peak.rgb;
    const observed = r > g + 40 ? 'red' : g > 150 && Math.abs(r - g) < 40 ? 'white' : 'unclear';
    papi.push({ unit: i, elevation: round(elev, 100), expected, observed, rgb: peak.rgb });
  });
  return { edgeCount, edgeShare: round(edgeCount ? edgeShown / edgeCount : 0, 1000), papi };
}

function shimmer(all, base) {
  const view = camera.view && camera.view.enabled ? { ...camera.view } : null;
  const fw = view ? view.fullWidth : innerWidth;
  const fh = view ? view.fullHeight : innerHeight;
  composer.render(0);
  const a = grab();
  camera.setViewOffset(fw, fh, (view ? view.offsetX : 0) + 0.5, view ? view.offsetY : 0, view ? view.width : fw, view ? view.height : fh);
  composer.render(0);
  const b = grab();
  if (view) camera.setViewOffset(view.fullWidth, view.fullHeight, view.offsetX, view.offsetY, view.width, view.height);
  else camera.clearViewOffset();
  composer.render(0);
  let sum = 0;
  let n = 0;
  for (let y = 0; y < H; y += STEP) {
    for (let x = 0; x < W; x += STEP) {
      if (!isGround(all, base, x, y)) continue;
      const i = (y * W + x) * 4;
      sum += Math.abs(lumaOf(a[i], a[i + 1], a[i + 2]) - lumaOf(b[i], b[i + 1], b[i + 2]));
      n++;
    }
  }
  return round(n ? sum / n : 0, 100);
}

function patchMean(img, cx, cy) {
  let sum = 0;
  let n = 0;
  for (let j = -2; j <= 2; j++) {
    for (let k = -2; k <= 2; k++) {
      const l = lumaAt(img, cx + k, cy + j);
      if (l !== null) { sum += l; n++; }
    }
  }
  return n ? sum / n : 0;
}

function seam(img, all, base) {
  const limbSin = -Math.sin(world.light.dip);
  const v = new THREE.Vector3();
  const steps = [];
  for (let y = 8; y < H - 8; y += 2) {
    for (let x = 8; x < W - 8; x += 2) {
      if (!isGround(all, base, x, y)) continue;
      const o = at(x, y);
      const px = base[o];
      const pz = base[o + 2];
      if (!(px < MESH.x0 + 6 || px > MESH.x1 - 6 || pz < MESH.z0 + 6 || pz > MESH.z1 - 6)) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + 3 * dx;
        const ny = y + 3 * dy;
        if (all[at(nx, ny) + 3] > 0.5) continue;
        v.set((nx / W) * 2 - 1, 1 - (ny / H) * 2, 0.5).unproject(camera).sub(camera.position).normalize();
        if (v.y >= limbSin) continue;
        steps.push(Math.abs(patchMean(img, x - 3 * dx, y - 3 * dy) - patchMean(img, x + 5 * dx, y + 5 * dy)));
      }
    }
  }
  steps.sort((a, b) => a - b);
  const p90 = steps.length ? steps[Math.floor(steps.length * 0.9)] : 0;
  return { p90: round(p90, 10), max: round(steps.length ? steps[steps.length - 1] : 0, 10), samples: steps.length };
}

const keepGround = [parts.terrain.mesh, parts.airfield.group];
const scenery = new Set([...keepGround, parts.sky.mesh, parts.sky.stars, camera]);

const textShade = composer.passes.find((p) => p.uniforms && p.uniforms.uShade)?.uniforms.uShade.value;

function groundOnly(fn) {
  const hidden = [];
  for (const o of scene.children) if (o.visible && !scenery.has(o)) { o.visible = false; hidden.push(o); }
  const shade = textShade ? textShade.slice() : null;
  if (textShade) textShade.fill(0);
  try {
    return fn();
  } finally {
    for (const o of hidden) o.visible = true;
    if (textShade) shade.forEach((v, i) => { textShade[i] = v; });
  }
}

async function view(name, f, { withShimmer = false, withSeam = false, withRunway = false, withCull = false, withGlow = false } = {}) {
  scrollTo(name, f);
  await wait(1400);
  await frames(2);
  return groundOnly(() => {
    composer.render(0);
    const img = grab();
    const base = positions(keepGround);
    const out = { altM: Math.round(world.telemetry.altM), ...measure(img, base, base), lights: lightsCheck(img, base) };
    if (withShimmer) out.shimmer = shimmer(base, base);
    if (withSeam) out.seam = seam(img, base, base);
    if (withRunway) {
      out.runway = runwayStats(img, base);
      out.paint = out.runway.median ? paintCheck(img, out.runway.median) : { error: 'no runway in frame' };
      out.cab = cabCheck(img);
      out.taxi = buriedCheck();
      out.occluder = occluderCheck();
    }
    if (withCull) out.cullOrder = cullOrderCheck(img);
    if (withGlow) out.glow = glowCheck(img, base);
    return out;
  });
}

function cabCheck(img) {
  const centre = parts.airfield.cab ?? [44, STRIP.height + 12.3, -34];
  const px = pixelOf([centre[0], centre[1] - 0.5, centre[2]]);
  if (!px) return { error: 'the tower cab is out of frame' };
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const x = px[0] + i;
      const y = px[1] + j;
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const k = (y * W + x) * 4;
      r += img[k];
      g += img[k + 1];
      b += img[k + 2];
      n++;
    }
  }
  return { rgb: [round(r / n, 10), round(g / n, 10), round(b / n, 10)], luma: round(lumaOf(r / n, g / n, b / n), 10) };
}

function lightUniforms() {
  return [parts.terrain.uniforms, parts.sky.mesh.material.uniforms];
}

function changedPixels(a, b) {
  let n = 0;
  for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) >= 30) n++;
  return n;
}

function cullOrderCheck(img) {
  const restore = lightUniforms().map((u) => {
    const n = u.uRoadCount.value;
    const roads = u.uRoads.value;
    const saved = roads.slice(0, n * 4);
    for (let i = 0; i < n; i++) roads.set(saved.subarray((n - 1 - i) * 4, (n - i) * 4), i * 4);
    return () => roads.set(saved, 0);
  });
  try {
    composer.render(0);
    return { changed: changedPixels(img, grab()), roads: lightUniforms().map((u) => u.uRoadCount.value) };
  } finally {
    for (const back of restore) back();
  }
}

function glowCheck(img, base) {
  const median = (im) => {
    const ls = [];
    for (let y = 0; y < H; y += STEP) {
      for (let x = 0; x < W; x += STEP) {
        if (!isGround(base, base, x, y)) continue;
        const o = at(x, y);
        const km = runwayKm(base[o], base[o + 2]);
        if (km < 3 || km > 15) continue;
        const i = (y * W + x) * 4;
        ls.push(lumaOf(im[i], im[i + 1], im[i + 2]));
      }
    }
    ls.sort((p, q) => p - q);
    return ls.length ? round(ls[ls.length >> 1], 10) : null;
  };
  const saved = lightUniforms().map((u) => u.uLights.value);
  for (const u of lightUniforms()) u.uLights.value = 0;
  try {
    composer.render(0);
    return { on: median(img), off: median(grab()) };
  } finally {
    lightUniforms().forEach((u, i) => { u.uLights.value = saved[i]; });
  }
}

function buriedCheck() {
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const taxi = (parts.airfield.lights || []).filter((l) => l.kind === 'taxi');
  let below = 0;
  let worst = Infinity;
  for (const l of taxi) {
    ray.set(new THREE.Vector3(l.x, l.y + 50, l.z), down);
    const hit = ray.intersectObject(parts.terrain.mesh, false)[0];
    if (!hit) continue;
    const gap = l.y - hit.point.y;
    if (gap < 0.05) below++;
    worst = Math.min(worst, gap);
  }
  return { taxi: taxi.length, below, worst: round(worst, 1000) };
}

function occluderCheck() {
  const cover = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshBasicMaterial({ color: 0x5a6470, transparent: true, opacity: 1, depthWrite: false }));
  cover.renderOrder = 1;
  const ahead = new THREE.Vector3();
  camera.getWorldDirection(ahead);
  cover.position.copy(camera.position).addScaledVector(ahead, 2);
  cover.quaternion.copy(camera.quaternion);
  scene.add(cover);
  try {
    composer.render(0);
    const lights = lightsCheck(grab(), positions(keepGround));
    return lights.error ? lights : { edgeCount: lights.edgeCount, edgeShare: lights.edgeShare };
  } finally {
    scene.remove(cover);
    cover.geometry.dispose();
    cover.material.dispose();
  }
}

function glide() {
  if (!layout) return { error: 'no airfield layout yet' };
  const units = layout.airfieldLights().filter((l) => l.kind === 'papi');
  const cx = units.reduce((s, u) => s + u.x, 0) / units.length;
  const { y, z } = units[0];
  const back = 50;
  const saved = { p: camera.position.clone(), q: camera.quaternion.clone() };
  camera.position.set(0, y + Math.hypot(cx, back) * Math.tan((3 * Math.PI) / 180), z + back);
  camera.lookAt(cx, y, z);
  camera.updateMatrixWorld();
  parts.airfield.update({ camera, time: 0, reduced: true, opacity: 1, altM: 0, pixelAngle: (2 * Math.tan((camera.fov * Math.PI) / 360)) / H, pixelRatio: renderer.getPixelRatio() });
  try {
    return groundOnly(() => {
      composer.render(0);
      const lights = lightsCheck(grab(), positions(keepGround));
      return lights.error ? lights : { papi: lights.papi };
    });
  } finally {
    camera.position.copy(saved.p);
    camera.quaternion.copy(saved.q);
    camera.updateMatrixWorld();
  }
}

async function guard(fn) {
  try { return await fn(); } catch (e) { return { error: String(e?.message || e) }; }
}

const result = { memory };
result.top = await guard(() => view('top', 0, { withShimmer: true, withRunway: true, withGlow: true }));
result.about = await guard(() => view('about', 0.1, { withCull: true, withGlow: true }));
result.work = await guard(() => view('work', 0.08, { withSeam: true, withCull: true }));
scrollTo('top');
await wait(800);
await frames(2);
result.glide = await guard(() => glide());
target.dispose();
positionMaterial.dispose();
scrollTo('top');
return result;
