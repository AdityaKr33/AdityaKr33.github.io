import { clamp, smoothstep } from '../core/math.js';

// One accent colour on screen at a time, and the flight sets it: teal on the runway, cyan in the
// climb, blue at cruise, the teal airglow of the upper atmosphere, amber at the Kármán line.
// Buttons, lines, figures and card trims read it through the --accent CSS variables; the cursor
// trail and the waypoint rings read `accent.rgb`.
const STOPS = [
  [0.0, [54, 224, 200]], // #36e0c8 teal: runway
  [0.03, [54, 224, 200]],
  [0.15, [79, 210, 255]], // #4fd2ff cyan: the climb
  [0.25, [111, 155, 255]], // #6f9bff blue: cruise
  [0.3, [111, 155, 255]],
  [0.55, [63, 227, 207]], // #3fe3cf teal airglow: the stratosphere
  [0.8, [63, 227, 207]],
  [0.92, [255, 179, 92]], // #ffb35c amber: sunrise at the Kármán line
  [1.0, [255, 179, 92]],
];

export const accent = { rgb: [54, 224, 200] };

let shownKey = '';
let lastWrite = 0;

// Called every frame with the current altitude (0 = runway, 1 = 100 km). The CSS variable is written
// only when the colour has moved by a visible step and at most twenty times a second, because every
// write restyles the page.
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
