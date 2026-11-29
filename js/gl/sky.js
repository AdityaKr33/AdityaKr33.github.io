import * as THREE from 'three';
import { mulberry32 } from '../core/math.js';
import { shared } from './shared.js';
import { ACCENT } from './palette.js';

// A night sky that follows the camera: a coloured horizon glow, a moon (the sun, by orbit),
// teal-to-cyan aurora curtains, and stars.
export function createSky() {
  const uniforms = {
    uZenith: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uGround: { value: new THREE.Color() },
    uSun: { value: new THREE.Color() },
    uSunI: { value: 1 },
    uGlow: { value: new THREE.Color() },
    uGlowI: { value: 0 },
    uAurora: { value: 0 },
    uTeal: { value: ACCENT.teal.clone() },
    uCyan: { value: ACCENT.cyan.clone() },
    uTime: shared.uTime,
    uSunDir: shared.uSunDir,
  };
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(4000, 48, 24),
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uZenith, uHorizon, uGround, uSun, uGlow;
        uniform float uSunI, uGlowI, uAurora, uTime;
        uniform vec3 uSunDir, uTeal, uCyan;
        varying vec3 vDir;
        float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        float vnoise(vec3 p) {
          vec3 i = floor(p); vec3 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
        }
        float fbm(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p *= 2.03; a *= 0.5; } return s; }
        void main() {
          vec3 d = normalize(vDir);
          float e = d.y;
          vec3 col = mix(uHorizon, uZenith, pow(clamp(e, 0.0, 1.0), 0.42));
          col = mix(col, uGround, smoothstep(0.0, -0.18, e));
          // A coloured band of light along the horizon that walks the spectrum as you climb.
          col += uGlow * uGlowI * (exp(-abs(e - 0.015) * 11.0) * 0.8 + exp(-abs(e) * 3.5) * 0.25);
          float s = max(dot(d, normalize(uSunDir)), 0.0);
          // A crisp disc with a tight halo: a wide one would wash out any text that sits over it.
          col += uSun * (pow(s, 1400.0) * 3.5 + pow(s, 160.0) * 0.14 + pow(s, 10.0) * 0.035) * uSunI;
          // Curtains rise straight off the horizon so they show above the hills from the runway.
          float mask = smoothstep(0.0, 0.12, e) * (1.0 - smoothstep(0.42, 0.85, e));
          if (uAurora > 0.001 && mask > 0.001) {
            // Curtains: a slow warp field folding thin vertical bands.
            float warp = fbm(d * 2.4 + vec3(0.0, uTime * 0.015, 0.0));
            // Fast across the sky, slow up it: the noise stretches into tall folds, not flat stripes.
            float bands = fbm(vec3(d.x * 9.0, d.y * 1.8 - uTime * 0.05, d.z * 9.0) + warp * 1.8);
            float curtain = smoothstep(0.5, 0.82, bands) * mask;
            // Brightest along the lower hem, as real curtains are.
            curtain *= 0.55 + 0.45 * (1.0 - smoothstep(0.04, 0.4, e));
            vec3 ac = mix(uTeal, uCyan, smoothstep(0.1, 0.5, e));
            col += ac * curtain * uAurora * 0.6;
          }
          gl_FragColor = vec4(col, 1.0);
        }`,
    }),
  );
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;

  // Stars on a far shell.
  const rand = mulberry32(2030);
  const COUNT = 2600;
  const pos = new Float32Array(COUNT * 3);
  const data = new Float32Array(COUNT * 2);
  for (let i = 0; i < COUNT; i++) {
    const u = rand() * 2 - 1;
    const th = rand() * Math.PI * 2;
    const r = Math.sqrt(1 - u * u);
    pos[i * 3] = r * Math.cos(th) * 3800;
    pos[i * 3 + 1] = Math.abs(u) * 3800 * (rand() < 0.85 ? 1 : -0.4);
    pos[i * 3 + 2] = r * Math.sin(th) * 3800;
    data[i * 2] = 0.6 + Math.pow(rand(), 6) * 3.2;
    data[i * 2 + 1] = rand() * 100;
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  sg.setAttribute('aData', new THREE.BufferAttribute(data, 2));
  const starUniforms = { uStars: { value: 0 }, uTime: shared.uTime, uPx: { value: 1 } };
  const stars = new THREE.Points(
    sg,
    new THREE.ShaderMaterial({
      uniforms: starUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec2 aData;
        uniform float uTime;
        uniform float uPx;
        varying float vTw;
        void main() {
          vTw = 0.65 + 0.35 * sin(uTime * (0.6 + fract(aData.y) * 2.0) + aData.y);
          gl_PointSize = aData.x * uPx;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uStars;
        varying float vTw;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float a = smoothstep(0.5, 0.0, length(c));
          gl_FragColor = vec4(vec3(0.86, 0.97, 1.0) * a * uStars * vTw * 1.4, 1.0);
        }`,
    }),
  );
  stars.renderOrder = -9;
  stars.frustumCulled = false;

  return {
    mesh,
    stars,
    apply(env, pixelRatio) {
      uniforms.uZenith.value.copy(env.zenith);
      uniforms.uHorizon.value.copy(env.horizon);
      uniforms.uGround.value.copy(env.ground);
      uniforms.uSun.value.copy(env.sun);
      uniforms.uSunI.value = env.sunI;
      uniforms.uGlow.value.copy(env.glow);
      uniforms.uGlowI.value = env.glowI;
      uniforms.uAurora.value = env.aurora;
      starUniforms.uStars.value = env.stars;
      starUniforms.uPx.value = pixelRatio;
      stars.visible = env.stars > 0.01;
    },
    follow(camera) {
      mesh.position.copy(camera.position);
      stars.position.copy(camera.position);
    },
  };
}
