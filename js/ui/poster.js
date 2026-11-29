import { createNoise2D, mulberry32 } from '../core/math.js';

// Canvas drawings shared by the 3D waypoint panels and the flight-card overlay.

export function loadImage(src) {
  return new Promise((resolve) => {
    if (!src) { resolve(null); return; }
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

const pad2 = (n) => String(n).padStart(2, '0');

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function setSpacing(ctx, px) {
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${px}px`;
}

function fit(ctx, text, max) {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t}…`;
}

function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// A typographic poster with contour lines, used when a project has no screenshot.
export function drawPoster(ctx, x, y, w, h, project) {
  const rand = mulberry32(hashString(project.slug));
  const noise = createNoise2D(rand);
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, '#0b1430');
  g.addColorStop(1, '#04070f');
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);

  // Contour rings around a hill somewhere on the right.
  const cx = x + w * (0.62 + rand() * 0.2);
  const cy = y + h * (0.35 + rand() * 0.3);
  ctx.lineWidth = 1.2;
  for (let k = 1; k < 26; k++) {
    const r = k * Math.max(w, h) * 0.035;
    ctx.strokeStyle = k % 5 === 0 ? 'rgba(168,198,255,0.6)' : (k % 2 ? 'rgba(111,155,255,0.26)' : 'rgba(79,210,255,0.2)');
    ctx.beginPath();
    for (let a = 0; a <= 64; a++) {
      const th = (a / 64) * Math.PI * 2;
      const wob = 1 + noise(Math.cos(th) * 1.3 + k * 0.08, Math.sin(th) * 1.3) * 0.22;
      const px = cx + Math.cos(th) * r * wob * 1.25;
      const py = cy + Math.sin(th) * r * wob * 0.85;
      if (a === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  const s = w / 968;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#e9f4f1';
  ctx.font = `700 ${Math.round(88 * s)}px "Hubot Sans", system-ui, sans-serif`;
  setSpacing(ctx, -2 * s);
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(fit(ctx, project.name, w * 0.86), x + 40 * s, y + h - 108 * s);
  ctx.font = `400 ${Math.round(28 * s)}px "IBM Plex Sans", system-ui, sans-serif`;
  setSpacing(ctx, 0);
  ctx.fillStyle = 'rgba(233,244,241,0.72)';
  ctx.fillText(fit(ctx, project.pitch, w * 0.86), x + 42 * s, y + h - 56 * s);
}

// Re-colour a region as a navy → blue → ice-blue tritone with faint scanlines. Light screenshots would
// otherwise bloom into white slabs in the night scene; this keeps them readable, in the site's colours,
// and the brightest tone stays just under the bloom threshold so the picture stays sharp.
function toHologram(ctx, x, y, w, h) {
  const img = ctx.getImageData(x, y, w, h);
  const d = img.data;
  const dark = [6, 10, 30];
  const mid = [40, 86, 200];
  const light = [168, 198, 255];
  for (let p = 0; p < d.length; p += 4) {
    const l = (0.2126 * d[p] + 0.7152 * d[p + 1] + 0.0722 * d[p + 2]) / 255;
    const t = Math.pow(l, 1.15);
    const a = t < 0.5 ? dark : mid;
    const b = t < 0.5 ? mid : light;
    const k = t < 0.5 ? t * 2 : (t - 0.5) * 2;
    const row = Math.floor(p / 4 / w);
    const scan = row % 3 === 0 ? 0.9 : 1;
    d[p] = (a[0] + (b[0] - a[0]) * k) * scan;
    d[p + 1] = (a[1] + (b[1] - a[1]) * k) * scan;
    d[p + 2] = (a[2] + (b[2] - a[2]) * k) * scan;
  }
  ctx.putImageData(img, x, y);
}

// The waypoint panel: 1024×640, dark glass card with teal ticks, header, picture and footer.
export function drawPanel(canvas, { project, index, total, image, hologram = true }) {
  const W = canvas.width;
  const H = canvas.height;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, W, H);

  roundRect(ctx, 0, 0, W, H, 18);
  ctx.fillStyle = '#081417';
  ctx.fill();
  roundRect(ctx, 10, 10, W - 20, H - 20, 12);
  ctx.strokeStyle = 'rgba(111,155,255,0.5)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Corner ticks.
  ctx.strokeStyle = '#6f9bff';
  ctx.lineWidth = 3;
  const t = 22;
  for (const [cx, cy, sx, sy] of [[18, 18, 1, 1], [W - 18, 18, -1, 1], [18, H - 18, 1, -1], [W - 18, H - 18, -1, -1]]) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + sy * t);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + sx * t, cy);
    ctx.stroke();
  }

  ctx.textBaseline = 'middle';
  ctx.font = '700 22px "B612 Mono", ui-monospace, monospace';
  setSpacing(ctx, 3);
  ctx.fillStyle = '#e9f4f1';
  ctx.textAlign = 'left';
  ctx.fillText(fit(ctx, `WPT ${pad2(index + 1)}/${pad2(total)} · ${project.name.toUpperCase()}`, W * 0.62), 40, 46);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#9dbbff';
  ctx.fillText(`● ${project.status.toUpperCase()}`, W - 40, 46);

  const ix = 30;
  const iy = 74;
  const iw = W - 60;
  const ih = H - 74 - 72;
  ctx.save();
  roundRect(ctx, ix, iy, iw, ih, 8);
  ctx.clip();
  if (image) {
    const ar = image.naturalWidth / image.naturalHeight;
    let dw = iw;
    let dh = iw / ar;
    if (dh < ih) { dh = ih; dw = ih * ar; }
    ctx.drawImage(image, ix + (iw - dw) / 2, iy, dw, dh);
    if (hologram) {
      try { toHologram(ctx, ix, iy, iw, ih); } catch { /* cross-origin image: keep it in full colour */ }
    }
    const shade = ctx.createLinearGradient(0, iy + ih * 0.7, 0, iy + ih);
    shade.addColorStop(0, 'rgba(8,20,23,0)');
    shade.addColorStop(1, 'rgba(8,20,23,0.6)');
    ctx.fillStyle = shade;
    ctx.fillRect(ix, iy, iw, ih);
  } else {
    drawPoster(ctx, ix, iy, iw, ih, project);
  }
  ctx.restore();
  roundRect(ctx, ix, iy, iw, ih, 8);
  ctx.strokeStyle = 'rgba(154,245,230,0.3)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.font = '400 17px "B612 Mono", ui-monospace, monospace';
  setSpacing(ctx, 2);
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(233,244,241,0.6)';
  ctx.fillText(fit(ctx, project.stack.join(' · ').toUpperCase(), W * 0.72), 40, H - 38);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#6f9bff';
  ctx.fillText(project.year, W - 40, H - 38);
  setSpacing(ctx, 0);
  ctx.textAlign = 'left';
}

export function posterCanvas(project, w = 1200, h = 750) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  drawPoster(c.getContext('2d'), 0, 0, w, h, project);
  return c;
}
