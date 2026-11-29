import * as THREE from 'three';
import { clamp } from '../core/math.js';

// Night, after Active Theory: deep navy-black with colour carried by light. The horizon glow walks
// teal → cyan → electric blue as you climb, turns to the teal airglow of the upper atmosphere, and
// ends on a thin amber sunrise at the planet's limb. Clouds are moonlit blue-grey with a cyan silver
// lining. No violet, magenta or lavender anywhere.
// Clarity rules: fog takes the colour of the horizon it fades into (no dark band where the cloud sea
// meets the sky), cloud tops stay below the bloom threshold (no white slabs), and bloom is reserved
// for real lights. Vignette and grain are in display space (see post.js).
const STOPS = [
  { a: 0.0, zenith: '#04060f', horizon: '#0c2236', glow: '#19c9b2', glowI: 0.5, ground: '#04060f', fog: '#0b1a36', near: 110, far: 2000, sun: '#d9ecff', sunI: 0.6, stars: 0.75, aurora: 0.75, bloom: 0.62, bloomT: 0.66, cloudLight: '#a9c4e6', cloudShade: '#0f1a30', rim: '#4fd2ff', edgeColor: '#13b8a6', grain: 0.02, vignette: 0.3, edge: 0.6 },
  { a: 0.18, zenith: '#050a1c', horizon: '#10294a', glow: '#22b4d6', glowI: 0.48, ground: '#05070f', fog: '#123a5c', near: 120, far: 2300, sun: '#dcefff', sunI: 0.65, stars: 0.7, aurora: 0.8, bloom: 0.62, bloomT: 0.66, cloudLight: '#b0cbea', cloudShade: '#12203a', rim: '#4fd2ff', edgeColor: '#1aa8d6', grain: 0.02, vignette: 0.3, edge: 0.6 },
  { a: 0.32, zenith: '#060a22', horizon: '#17305f', glow: '#2f7dff', glowI: 0.5, ground: '#060814', fog: '#1f3d7c', near: 200, far: 3000, sun: '#e2f0ff', sunI: 0.7, stars: 0.75, aurora: 0.85, bloom: 0.64, bloomT: 0.68, cloudLight: '#a8c0e8', cloudShade: '#142450', rim: '#6fdcff', edgeColor: '#2f7dff', grain: 0.02, vignette: 0.3, edge: 0.62 },
  { a: 0.48, zenith: '#050a24', horizon: '#132c66', glow: '#3d6bff', glowI: 0.52, ground: '#060818', fog: '#1d3a86', near: 240, far: 3100, sun: '#e8f0ff', sunI: 0.75, stars: 0.8, aurora: 1.0, bloom: 0.66, bloomT: 0.68, cloudLight: '#9fb6e6', cloudShade: '#13235a', rim: '#7fe3ff', edgeColor: '#2f6bff', grain: 0.02, vignette: 0.31, edge: 0.64 },
  { a: 0.64, zenith: '#03061a', horizon: '#0b1d46', glow: '#1fd1c0', glowI: 0.5, ground: '#04071a', fog: '#0f2f5a', near: 280, far: 3400, sun: '#eef6ff', sunI: 0.85, stars: 0.95, aurora: 1.0, bloom: 0.66, bloomT: 0.68, cloudLight: '#8aa6d2', cloudShade: '#10203f', rim: '#36e0c8', edgeColor: '#139c90', grain: 0.02, vignette: 0.32, edge: 0.66 },
  { a: 0.8, zenith: '#020310', horizon: '#081430', glow: '#36e0c8', glowI: 0.3, ground: '#030614', fog: '#081a32', near: 320, far: 4200, sun: '#ffe9c4', sunI: 0.9, stars: 1.0, aurora: 0.3, bloom: 0.64, bloomT: 0.7, cloudLight: '#5a7aa8', cloudShade: '#0f1a34', rim: '#36e0c8', edgeColor: '#0f7f78', grain: 0.02, vignette: 0.33, edge: 0.64 },
  { a: 1.0, zenith: '#010208', horizon: '#050a18', glow: '#36e0c8', glowI: 0.06, ground: '#010208', fog: '#05070f', near: 420, far: 6000, sun: '#ffd49a', sunI: 1.0, stars: 1.0, aurora: 0, bloom: 0.62, bloomT: 0.7, cloudLight: '#3a4a6a', cloudShade: '#0a1022', rim: '#ffa65c', edgeColor: '#2a4a7a', grain: 0.02, vignette: 0.34, edge: 0.6 },
];

const COLOR_KEYS = ['zenith', 'horizon', 'glow', 'ground', 'fog', 'sun', 'cloudLight', 'cloudShade', 'rim', 'edgeColor'];
const NUM_KEYS = ['glowI', 'near', 'far', 'sunI', 'stars', 'aurora', 'bloom', 'bloomT', 'grain', 'vignette', 'edge'];

const parsed = STOPS.map((s) => {
  const o = { a: s.a };
  for (const k of COLOR_KEYS) o[k] = new THREE.Color(s[k]);
  for (const k of NUM_KEYS) o[k] = s[k];
  return o;
});

// Accent colours shared by shaders (linear space once set through THREE.Color).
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
