import * as THREE from 'three';
import { mulberry32, smoothstep } from '../core/math.js';
import { ACCENT } from './palette.js';

// Soft bokeh specks that wrap around the camera, in Active Theory's colours:
// teal and lime near the ground, blue and aqua at cruise, cyan and amber up high.
export function createDust({ count = 700, size = 150 } = {}) {
  const rand = mulberry32(99);
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = rand() * size;
    pos[i * 3 + 1] = rand() * size;
    pos[i * 3 + 2] = rand() * size;
    seed[i] = rand();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const uniforms = {
    uCam: { value: new THREE.Vector3() },
    uSize: { value: size },
    uPx: { value: 1 },
    uColorA: { value: new THREE.Color() },
    uColorB: { value: new THREE.Color() },
    uOpacity: { value: 0.85 },
  };
  const points = new THREE.Points(
    geo,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute float aSeed;
        uniform vec3 uCam;
        uniform float uSize;
        uniform float uPx;
        varying float vA;
        varying float vSeed;
        void main() {
          vec3 p = mod(position - uCam, uSize) - uSize * 0.5 + uCam;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float d = -mv.z;
          vSeed = aSeed;
          vA = smoothstep(uSize * 0.5, uSize * 0.18, d) * smoothstep(1.5, 8.0, d);
          // Close specks grow into soft out-of-focus discs.
          gl_PointSize = (1.2 + aSeed * 2.4) * uPx * clamp(46.0 / d, 0.7, 3.2);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        uniform float uOpacity;
        varying float vA;
        varying float vSeed;
        void main() {
          float r = length(gl_PointCoord - 0.5);
          float disc = smoothstep(0.5, 0.38, r) * 0.7 + smoothstep(0.5, 0.0, r) * 0.3;
          float a = disc * vA * uOpacity;
          if (a < 0.01) discard;
          vec3 c = mix(uColorA, uColorB, step(0.62, vSeed));
          gl_FragColor = vec4(c * a, 1.0);
        }`,
    }),
  );
  points.frustumCulled = false;
  points.renderOrder = 4;

  const tmp = new THREE.Color();
  return {
    points,
    update(camera, pixelRatio, alt) {
      uniforms.uCam.value.copy(camera.position);
      uniforms.uPx.value = pixelRatio;
      // Two colours per altitude band, blended so the change is gradual.
      const mid = smoothstep(0.22, 0.42, alt);
      const high = smoothstep(0.55, 0.78, alt);
      uniforms.uColorA.value.copy(ACCENT.teal).lerp(ACCENT.blue, mid).lerp(tmp.copy(ACCENT.cyan), high);
      uniforms.uColorB.value.copy(ACCENT.lime).lerp(ACCENT.aqua, mid).lerp(tmp.copy(ACCENT.amber), high);
    },
  };
}
