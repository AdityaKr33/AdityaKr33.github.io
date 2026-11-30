import { RUNWAY } from './terrain-height.js';

export const PAPI_ANGLES = [2.5, 2.83, 3.17, 3.5];
export const APPROACH_BARS = 7;
export const RABBIT_HZ = 2;

const Y = RUNWAY.height + 0.1;
const WHITE = [1, 0.93, 0.82];
const GREEN = [0.25, 1, 0.45];
const RED = [1, 0.12, 0.06];
const BLUE = [0.25, 0.45, 1];
const WARM = [1, 0.72, 0.42];
const EDGE = { spacing: 6, outside: 0.3, peak: 1 };
const ENDS = { spacing: 1, outside: 0.3, peak: 1.2 };
const APPROACH = { spacing: 6, half: 0.4, lights: 5, peak: 1.3 };
const PAPI = { from: 30, inner: 3, spacing: 1.5, peak: 1.6 };
const TAXI = { at: -30, east: 34, to: -70, half: 2.3, from: RUNWAY.halfWidth + 1.5, spacing: 6, peak: 0.7 };
const FLOODS = [[28, -84], [28, -68]];
const FLOOD = { height: 5, peak: 2 };

export function papiColors(elevationDeg) {
  return PAPI_ANGLES.map((angle) => (elevationDeg > angle ? 'white' : 'red'));
}

export const BEACON = { period: 3, flash: 0.15 };

export function beaconColor(timeS, reduced) {
  if (reduced) return 'white';
  const phase = ((timeS % BEACON.period) + BEACON.period) % BEACON.period;
  if (phase < BEACON.flash) return 'white';
  if (phase >= BEACON.period / 2 && phase < BEACON.period / 2 + BEACON.flash) return 'green';
  return 'off';
}

export function rabbitIndex(timeS, reduced) {
  if (reduced) return -1;
  const phase = (((timeS * RABBIT_HZ) % 1) + 1) % 1;
  return APPROACH_BARS - 1 - Math.floor(phase * APPROACH_BARS);
}

export function airfieldLights() {
  const lights = [];
  const add = (kind, x, z, color, peak, extra = {}) => lights.push({ kind, x, y: Y, z, color, peak, ...extra });
  for (let z = RUNWAY.zNear; z >= RUNWAY.zFar - 1e-9; z -= EDGE.spacing) {
    for (const side of [-1, 1]) add('edge', side * (RUNWAY.halfWidth + EDGE.outside), z, WHITE, EDGE.peak);
  }
  for (let x = -RUNWAY.halfWidth; x <= RUNWAY.halfWidth + 1e-9; x += ENDS.spacing) {
    add('threshold', x, RUNWAY.zNear + ENDS.outside, GREEN, ENDS.peak);
    add('end', x, RUNWAY.zFar - ENDS.outside, RED, ENDS.peak);
  }
  for (let bar = 0; bar < APPROACH_BARS; bar++) {
    for (let j = 0; j < APPROACH.lights; j++) {
      const x = -APPROACH.half + (2 * APPROACH.half * j) / (APPROACH.lights - 1);
      add('approach', x, RUNWAY.zNear + (bar + 1) * APPROACH.spacing, WHITE, APPROACH.peak, { bar });
    }
  }
  for (let i = PAPI_ANGLES.length - 1; i >= 0; i--) {
    add('papi', -(RUNWAY.halfWidth + PAPI.inner + i * PAPI.spacing), RUNWAY.zNear - PAPI.from, WHITE, PAPI.peak, { angle: PAPI_ANGLES[PAPI_ANGLES.length - 1 - i] });
  }
  const h = TAXI.half;
  for (const [side, path] of [[1, [[TAXI.from, TAXI.at + h], [TAXI.east + h, TAXI.at + h], [TAXI.east + h, TAXI.to]]], [-1, [[TAXI.from, TAXI.at - h], [TAXI.east - h, TAXI.at - h], [TAXI.east - h, TAXI.to]]]]) {
    for (let k = 1; k < path.length; k++) {
      const [x0, z0] = path[k - 1];
      const [x1, z1] = path[k];
      const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / TAXI.spacing));
      for (let i = k === 1 ? 0 : 1; i <= n; i++) add('taxi', x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n, BLUE, TAXI.peak, { side });
    }
  }
  for (const [x, z] of FLOODS) lights.push({ kind: 'flood', x, y: RUNWAY.height + FLOOD.height, z, color: WARM, peak: FLOOD.peak });
  return lights;
}
