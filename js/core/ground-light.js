import {
  skyRadiance, transmittanceToSpace, luminance,
  RAYLEIGH_SCATTERING, RAYLEIGH_SCALE_HEIGHT_M, MIE_SCATTERING, MIE_ABSORPTION, MIE_SCALE_HEIGHT_M,
} from './atmosphere.js';
import {
  directionFromAngles, SUN_ELEVATION_DEG, SUN_AZIMUTH_DEG, MOON_ELEVATION_DEG, MOON_RADIANCE, MOON_ANGULAR_RADIUS,
} from './light-state.js';

export const KM_PER_UNIT = 11.8 / 249.8;
export const GROUND_KEYS = { dim: 0.02, mid: 0.035, bright: 0.06 };
export const GROUND_KEY = 'mid';
export const GROUND_REFERENCE_ALBEDO = 0.15;
export const MOON_LIT_FRACTION = 0.5;
export const NIGHT_SATURATION = 0.2;

export function nightVision(rgb) {
  const l = luminance(rgb);
  return rgb.map((c) => l + NIGHT_SATURATION * (c - l));
}

const SUN = directionFromAngles(SUN_ELEVATION_DEG, SUN_AZIMUTH_DEG);
const KM = 1000;
export const RAYLEIGH_PER_KM = RAYLEIGH_SCATTERING.map((x) => x * KM);
export const MIE_EXTINCTION_PER_KM = (MIE_SCATTERING + MIE_ABSORPTION) * KM;
export const RAYLEIGH_HEIGHT_KM = RAYLEIGH_SCALE_HEIGHT_M / KM;
export const MIE_HEIGHT_KM = MIE_SCALE_HEIGHT_M / KM;

let sky = null;
export function skyIrradiance() {
  if (!sky) {
    const e = [0, 0, 0];
    const rows = 12;
    const columns = 24;
    for (let i = 0; i < rows; i++) {
      const el = ((i + 0.5) / rows) * (Math.PI / 2);
      for (let j = 0; j < columns; j++) {
        const az = ((j + 0.5) / columns) * 2 * Math.PI;
        const d = [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)];
        const L = skyRadiance(0, d, SUN, 12);
        const w = Math.sin(el) * Math.cos(el) * (Math.PI / 2 / rows) * ((2 * Math.PI) / columns);
        for (let k = 0; k < 3; k++) e[k] += L[k] * w;
      }
    }
    sky = e;
  }
  return sky.slice();
}

export function moonIrradiance() {
  const air = transmittanceToSpace(0, Math.sin((MOON_ELEVATION_DEG * Math.PI) / 180));
  const e = MOON_RADIANCE * Math.PI * MOON_ANGULAR_RADIUS * MOON_ANGULAR_RADIUS * MOON_LIT_FRACTION;
  return air.map((t) => t * e);
}

export function groundGain(key = GROUND_KEY) {
  const flat = luminance(skyIrradiance().map((c) => (GROUND_REFERENCE_ALBEDO * c) / Math.PI));
  return GROUND_KEYS[key] / flat;
}

function column(fromKm, toKm, distanceKm, heightKm) {
  const a = Math.max(0, fromKm);
  const b = Math.max(0, toKm);
  if (Math.abs(b - a) < 1e-6) return distanceKm * Math.exp(-a / heightKm);
  return (distanceKm * heightKm * (Math.exp(-a / heightKm) - Math.exp(-b / heightKm))) / (b - a);
}

export function transmittanceBetween(camAltKm, pointAltKm, distanceKm) {
  const rayleigh = column(camAltKm, pointAltKm, distanceKm, RAYLEIGH_HEIGHT_KM);
  const mie = column(camAltKm, pointAltKm, distanceKm, MIE_HEIGHT_KM);
  return RAYLEIGH_PER_KM.map((b) => Math.exp(-(b * rayleigh + MIE_EXTINCTION_PER_KM * mie)));
}
