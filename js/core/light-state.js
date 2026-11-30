import { clamp, smoothstep } from './math.js';
import { horizonDip, skyRadiance, luminance } from './atmosphere.js';
import { STAR_MAG_LIMIT_SPACE } from './starfield.js';

export const SUN_ELEVATION_DEG = -9;
export const SUN_AZIMUTH_DEG = 10;
export const MOON_ELEVATION_DEG = 50;
export const MOON_AZIMUTH_DEG = -105;
export const MOON_ANGULAR_RADIUS = 0.0045;
export const MOON_RADIANCE = 0.05;
export const EXPOSURE_GLOW_KEY = 0.5;
export const EXPOSURE_MIN = 0.5;
export const EXPOSURE_MAX = 200000;
export const EXPOSURE_TAU_S = 0.5;
export const EXPOSURE_BAND = 1.25;
export const STAR_LIMIT_RUNWAY = 4.8;

const D = Math.PI / 180;

export function directionFromAngles(elevDeg, azDeg) {
  const e = elevDeg * D;
  const a = azDeg * D;
  return [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)];
}

export const azimuthOf = (dir) => Math.atan2(dir[0], -dir[2]);

const SUN_DIR = directionFromAngles(SUN_ELEVATION_DEG, SUN_AZIMUTH_DEG);
const MOON_DIR = directionFromAngles(MOON_ELEVATION_DEG, MOON_AZIMUTH_DEG);

export function lightState(altM, viewAzimuthRad, { reducedMotion = false } = {}) {
  const dip = horizonDip(altM);
  const dipDeg = dip / D;
  const sunAboveLimbDeg = SUN_ELEVATION_DEG + dipDeg;
  const sunUp = smoothstep(-0.5, 1.0, sunAboveLimbDeg);

  const key = MOON_DIR.map((m, i) => m + (SUN_DIR[i] - m) * sunUp);
  const len = Math.hypot(key[0], key[1], key[2]) || 1;
  const keyDir = key.map((c) => c / len);

  const twinkle = reducedMotion ? 0 : 1 - smoothstep(2000, 10000, altM);
  const starLimit = STAR_LIMIT_RUNWAY + (STAR_MAG_LIMIT_SPACE - STAR_LIMIT_RUNWAY) * smoothstep(5000, 40000, altM);

  let glow = 0;
  for (const above of [0.5, 1.5, 3, 6]) {
    const dir = directionFromAngles(-dipDeg + above, SUN_AZIMUTH_DEG);
    glow = Math.max(glow, luminance(skyRadiance(altM, dir, SUN_DIR, 16)));
  }
  const exposureTarget = clamp(glow > 0 ? EXPOSURE_GLOW_KEY / glow : EXPOSURE_MAX, EXPOSURE_MIN, EXPOSURE_MAX);

  const horizonRadiance = skyRadiance(altM, directionFromAngles(-dipDeg + 1, viewAzimuthRad / D), SUN_DIR, 16);

  return { sunDir: SUN_DIR.slice(), moonDir: MOON_DIR.slice(), keyDir, dip, sunAboveLimbDeg, sunUp, twinkle, starLimit, exposureTarget, horizonRadiance };
}

export function adaptExposure(current, target, dt, snap = false) {
  if (snap) return target;
  let e = current;
  if (dt > 0) {
    const k = 1 - Math.exp(-dt / EXPOSURE_TAU_S);
    e = Math.exp(Math.log(current) + (Math.log(target) - Math.log(current)) * k);
  }
  return Math.min(target * EXPOSURE_BAND, Math.max(target / EXPOSURE_BAND, e));
}
