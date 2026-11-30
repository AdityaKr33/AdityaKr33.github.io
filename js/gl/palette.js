import * as THREE from 'three';
import { clamp } from '../core/math.js';

const STOPS = [
  { a: 0.0, near: 110, far: 2000, bloom: 0.62, bloomT: 0.66, cloudLight: '#a9c4e6', cloudShade: '#0f1a30', rim: '#4fd2ff', edgeColor: '#13b8a6', vignette: 0.3, edge: 0.6 },
  { a: 0.18, near: 120, far: 2300, bloom: 0.62, bloomT: 0.66, cloudLight: '#b0cbea', cloudShade: '#12203a', rim: '#4fd2ff', edgeColor: '#1aa8d6', vignette: 0.3, edge: 0.6 },
  { a: 0.32, near: 200, far: 3000, bloom: 0.64, bloomT: 0.68, cloudLight: '#a8c0e8', cloudShade: '#142450', rim: '#6fdcff', edgeColor: '#2f7dff', vignette: 0.3, edge: 0.62 },
  { a: 0.48, near: 240, far: 3100, bloom: 0.66, bloomT: 0.68, cloudLight: '#9fb6e6', cloudShade: '#13235a', rim: '#7fe3ff', edgeColor: '#2f6bff', vignette: 0.31, edge: 0.64 },
  { a: 0.64, near: 280, far: 3400, bloom: 0.66, bloomT: 0.68, cloudLight: '#8aa6d2', cloudShade: '#10203f', rim: '#36e0c8', edgeColor: '#139c90', vignette: 0.32, edge: 0.66 },
  { a: 0.8, near: 320, far: 4200, bloom: 0.64, bloomT: 0.7, cloudLight: '#5a7aa8', cloudShade: '#0f1a34', rim: '#36e0c8', edgeColor: '#0f7f78', vignette: 0.33, edge: 0.64 },
  { a: 1.0, near: 420, far: 6000, bloom: 0.62, bloomT: 0.7, cloudLight: '#3a4a6a', cloudShade: '#0a1022', rim: '#ffa65c', edgeColor: '#2a4a7a', vignette: 0.34, edge: 0.6 },
];

const COLOR_KEYS = ['cloudLight', 'cloudShade', 'rim', 'edgeColor'];
const NUM_KEYS = ['near', 'far', 'bloom', 'bloomT', 'vignette', 'edge'];

const parsed = STOPS.map((s) => {
  const o = { a: s.a };
  for (const k of COLOR_KEYS) o[k] = new THREE.Color(s[k]);
  for (const k of NUM_KEYS) o[k] = s[k];
  return o;
});

export const ACCENT = {
  teal: new THREE.Color('#36e0c8'),
  aqua: new THREE.Color('#9af5e6'),
  lime: new THREE.Color('#d4f56b'),
  cyan: new THREE.Color('#4fd2ff'),
  blue: new THREE.Color('#2f7dff'),
  amber: new THREE.Color('#ffc46b'),
};

export function createPalette() {
  const out = {};
  for (const k of COLOR_KEYS) out[k] = new THREE.Color();
  return {
    out,
    at(alt) {
      const a = clamp(alt);
      let i = 1;
      while (i < parsed.length - 1 && parsed[i].a < a) i++;
      const s0 = parsed[i - 1];
      const s1 = parsed[i];
      const t = clamp((a - s0.a) / (s1.a - s0.a));
      for (const k of COLOR_KEYS) out[k].lerpColors(s0[k], s1[k], t);
      for (const k of NUM_KEYS) out[k] = s0[k] + (s1[k] - s0[k]) * t;
      return out;
    },
  };
}
