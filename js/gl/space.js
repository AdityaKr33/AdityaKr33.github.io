import * as THREE from 'three';
import { shared } from './shared.js';

// Orbit: a planet drawn with contour-line continents and gold city lights, and a glowing limb.
export function createSpace() {
  const R = 1650;
  const center = new THREE.Vector3(0, -1350, -4000);

  const uniforms = {
    uSunDir: shared.uSunDir,
    uOpacity: { value: 0 },
    uSea: { value: new THREE.Color('#02070b') },
    uLand: { value: new THREE.Color('#0a2328') },
    uLine: { value: new THREE.Color('#36e0c8') },
    uLights: { value: new THREE.Color('#ffc46b') },
    uTime: shared.uTime,
  };
  const planet = new THREE.Mesh(
    new THREE.SphereGeometry(R, 128, 96),
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      vertexShader: /* glsl */ `
        varying vec3 vN;
        varying vec3 vP;
        varying vec3 vWorld;
        void main() {
          vN = normalize(mat3(modelMatrix) * normal);
          vP = position / ${R.toFixed(1)};
          vec4 w = modelMatrix * vec4(position, 1.0);
          vWorld = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunDir;
        uniform float uOpacity;
        uniform vec3 uSea, uLand, uLine, uLights;
        varying vec3 vN;
        varying vec3 vP;
        varying vec3 vWorld;
        float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        float vnoise(vec3 p) {
          vec3 i = floor(p); vec3 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float n000 = hash(i), n100 = hash(i + vec3(1,0,0)), n010 = hash(i + vec3(0,1,0)), n110 = hash(i + vec3(1,1,0));
          float n001 = hash(i + vec3(0,0,1)), n101 = hash(i + vec3(1,0,1)), n011 = hash(i + vec3(0,1,1)), n111 = hash(i + vec3(1,1,1));
          return mix(mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y), mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y), f.z);
        }
        float fbm(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p *= 2.03; a *= 0.5; } return s; }
        void main() {
          vec3 n = normalize(vN);
          float h = fbm(vP * 3.2 + 1.7);
          float land = smoothstep(0.5, 0.53, h);
          vec3 col = mix(uSea, uLand, land);
          float f = h * 26.0;
          float g = abs(fract(f) - 0.5);
          float line = 1.0 - smoothstep(0.0, fwidth(f) * 1.2, g);
          col = mix(col, uLine, line * 0.35 * land);
          float coast = 1.0 - smoothstep(0.0, fwidth(h) * 2.0, abs(h - 0.515));
          col = mix(col, uLine, coast * 0.8);
          float day = dot(n, normalize(uSunDir));
          col *= 0.18 + 0.95 * smoothstep(-0.15, 0.6, day);
          // City lights on the night side.
          float city = step(0.86, vnoise(vP * 160.0)) * land * smoothstep(0.1, -0.25, day);
          col += uLights * city * 0.9;
          vec3 v = normalize(cameraPosition - vWorld);
          float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
          vec3 limb = mix(vec3(0.21, 0.88, 0.78), vec3(1.0, 0.77, 0.42), smoothstep(0.1, 0.7, day));
          col += limb * rim * smoothstep(-0.3, 0.4, day) * 0.8;
          gl_FragColor = vec4(col, uOpacity);
        }`,
    }),
  );
  planet.position.copy(center);

  const atmoUniforms = { uSunDir: shared.uSunDir, uOpacity: { value: 0 }, uColor: { value: new THREE.Color('#5fd9e8') } };
  const atmo = new THREE.Mesh(
    new THREE.SphereGeometry(R * 1.045, 96, 64),
    new THREE.ShaderMaterial({
      uniforms: atmoUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      vertexShader: /* glsl */ `
        varying vec3 vN;
        varying vec3 vWorld;
        void main() {
          vN = normalize(mat3(modelMatrix) * normal);
          vec4 w = modelMatrix * vec4(position, 1.0);
          vWorld = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunDir;
        uniform float uOpacity;
        uniform vec3 uColor;
        varying vec3 vN;
        varying vec3 vWorld;
        void main() {
          vec3 n = normalize(vN);
          vec3 v = normalize(cameraPosition - vWorld);
          float edge = 1.0 - abs(dot(n, v));
          float glow = pow(edge, 5.0) * 2.2;
          float lit = smoothstep(-0.35, 0.5, dot(n, normalize(uSunDir)));
          gl_FragColor = vec4(uColor * glow * (0.25 + 0.95 * lit) * uOpacity, 1.0);
        }`,
    }),
  );
  atmo.position.copy(center);

  const group = new THREE.Group();
  group.add(planet, atmo);
  group.visible = false;

  return {
    group,
    center,
    radius: R,
    setOpacity(o) {
      uniforms.uOpacity.value = o;
      atmoUniforms.uOpacity.value = o;
      group.visible = o > 0.005;
      planet.material.depthWrite = o > 0.6;
    },
  };
}
