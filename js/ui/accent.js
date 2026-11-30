import { clamp, smoothstep } from '../core/math.js';

const STOPS = [
  [0.0, [54, 224, 200]],
  [0.03, [54, 224, 200]],
  [0.15, [79, 210, 255]],
  [0.25, [111, 155, 255]],
  [0.3, [111, 155, 255]],
  [0.55, [63, 227, 207]],
  [0.8, [63, 227, 207]],
  [0.92, [255, 179, 92]],
  [1.0, [255, 179, 92]],
];

export const accent = { rgb: [54, 224, 200] };

let shownKey = '';
let lastWrite = 0;

export function setAltitudeAccent(alt01, now = performance.now()) {
  const a = clamp(alt01);
  let i = 1;
  while (i < STOPS.length - 1 && STOPS[i][0] < a) i++;
  const [a0, c0] = STOPS[i - 1];
  const [a1, c1] = STOPS[i];
  const t = smoothstep(0, 1, (a - a0) / Math.max(1e-6, a1 - a0));
  const rgb = c0.map((v, k) => Math.round((v + (c1[k] - v) * t) / 2) * 2);
  const key = rgb.join(', ');
  if (key === shownKey || now - lastWrite < 50) return;
  shownKey = key;
  lastWrite = now;
  accent.rgb = rgb;
  document.documentElement.style.setProperty('--accent-rgb', key);
}
