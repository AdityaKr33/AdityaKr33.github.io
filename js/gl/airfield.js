import * as THREE from 'three';
import { RUNWAY } from './shared.js';
import { airfieldLights, papiColors, rabbitIndex, beaconColor } from '../core/airfield-layout.js';
import { ATMOSPHERE_GLSL } from './atmosphere.js';
import { TONE_GLSL } from './sky.js';
import { AERIAL_GLSL, AERIAL_TRANSMITTANCE_GLSL } from './aerial.js';

const TOWER = { x: 44, z: -34, foot: 1.4, cab: 12.3, sink: 1 };
const HANGAR = { x: 50, z: -76, door: [3.6, 1.0], beacon: { x: -5, y: 10.3 } };
const PART = { shaft: 0, cap: 1, cab: 2, walls: 3, roof: 4 };
const SINK = 0.2;
const RIB = 0.25;
const WARM = [1, 0.7, 0.42];
const BEACON_LIGHT = { peak: 2, white: [1, 0.96, 0.9], green: [0.2, 1, 0.45], off: [0, 0, 0] };
const LIFT = 0.1;
const LENS = 0.04;
const MIN_PX = 2;
const SPRITE = 9;
const HALO = { share: 0.12, width: 1.5 };
const STROBE = 3;
const PAPI_RED = [1, 0.08, 0.04];
const PAPI_WHITE = [1, 0.95, 0.88];
const f = (v) => {
  const s = Number(v).toPrecision(9);
  return /[.e]/.test(s) ? s : `${s}.0`;
};

const BUILDING_GLSL = `
  ${ATMOSPHERE_GLSL}
  ${TONE_GLSL}
  ${AERIAL_GLSL}
  uniform vec3 uSkyShown, uMoonShown, uMoonDir;
  uniform float uOpacity, uPart, uAlbedo;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec3 vLocal;
  const vec3 WARM = vec3(${WARM.map(f).join(', ')});

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float rect(vec2 p, vec2 lo, vec2 hi, vec2 fw) {
    vec2 w = fw * 0.75 + 1e-4;
    vec2 a = smoothstep(lo - w, lo + w, p) * (1.0 - smoothstep(hi - w, hi + w, p));
    return a.x * a.y;
  }
  vec3 ribbed(vec3 n, vec3 along, float coord, float fw) {
    float fade = 1.0 - smoothstep(0.3, 0.8, fw / ${f(RIB)});
    return normalize(n + along * 0.35 * sin(coord * ${f((2 * Math.PI) / RIB)}) * fade);
  }

  void main() {
    vec3 p = vWorld;
    vec3 g = normalize(vNormal);
    vec3 n = g;
    vec3 q = vLocal;
    vec3 fq = fwidth(q);
    float sector = atan(q.x, q.z) / ${f(Math.PI / 4)};
    float fs = min(fwidth(sector), 0.2);
    vec3 view = normalize(p - uCameraWorld);
    vec3 albedo = vec3(uAlbedo);
    vec3 glow = vec3(0.0);
    vec3 mirror = vec3(0.0);
    if (uPart > 3.5) {
      n = abs(g.x) > 0.5 ? ribbed(g, vec3(0.0, 0.0, 1.0), q.z, fq.z) : ribbed(g, vec3(1.0, 0.0, 0.0), q.x, fq.x);
    } else if (uPart > 2.5) {
      if (abs(g.y) < 0.5) n = abs(g.x) > 0.5 ? ribbed(g, vec3(0.0, 0.0, 1.0), q.z, fq.z) : ribbed(g, vec3(1.0, 0.0, 0.0), q.x, fq.x);
      if (g.x < -0.5) {
        float door = rect(q.zy, vec2(${f(-HANGAR.door[0])}, -3.0), vec2(${f(HANGAR.door[0])}, ${f(HANGAR.door[1])}), fq.zy);
        albedo = mix(albedo, vec3(0.02), door);
        glow += WARM * mix(0.42, 0.08, smoothstep(-2.25, 1.0, q.y)) * door;
      }
      if (abs(g.z) > 0.5) {
        float x = q.x + 7.0;
        float cell = floor(x / 2.0);
        float pane = rect(vec2(x - 2.0 * cell, q.y), vec2(0.45, 0.55), vec2(1.55, 1.35), fq.xy) * step(0.5, cell) * step(cell, 5.5);
        float side = sign(g.z);
        float on = step(0.3, hash(vec2(cell, side)));
        albedo = mix(albedo, vec3(0.04), pane);
        glow += WARM * (0.3 + 0.25 * hash(vec2(side, cell))) * pane * on;
      }
    } else if (uPart > 1.5) {
      float edge = min(fract(sector), 1.0 - fract(sector));
      float frame = max(1.0 - smoothstep(0.035 - fs, 0.035 + fs, edge), smoothstep(1.08, 1.15, abs(q.y)));
      float band = smoothstep(-1.0, -0.8, q.y) * (1.0 - smoothstep(0.25, 0.45, q.y));
      float fresnel = 0.04 + 0.96 * pow(1.0 - clamp(dot(-view, n), 0.0, 1.0), 5.0);
      albedo = mix(vec3(0.03), vec3(0.08), frame);
      mirror = skyViewRadiance(reflect(view, n)) * uExposure * fresnel * (1.0 - frame);
      glow = WARM * 0.38 * band * (1.0 - frame) * (0.8 + 0.2 * hash(vec2(floor(sector), 3.0)));
    }
    vec3 lit = uMoonShown * max(dot(n, uMoonDir), 0.0) + uSkyShown * (0.5 + 0.5 * n.y);
    gl_FragColor = vec4(toneMap(aerial(albedo * lit + glow + mirror, p)), uOpacity);
  }
`;

export function createAirfield({ heightAt, surfaceAt = heightAt, light }) {
  const group = new THREE.Group();
  const shared = Object.fromEntries(['uSkyShown', 'uMoonShown', 'uMoonDir', 'uSkyView', 'uSunDir', 'uCameraWorld', 'uHeight', 'uExposure', 'uOpacity'].map((k) => [k, light[k]]));
  const material = (part, albedo) => new THREE.ShaderMaterial({
    uniforms: { ...shared, uPart: { value: part }, uAlbedo: { value: albedo } },
    transparent: true,
    vertexShader: `
      varying vec3 vWorld;
      varying vec3 vNormal;
      varying vec3 vLocal;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        vLocal = position;
        vNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: BUILDING_GLSL,
  });
  const add = (geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    group.add(m);
  };
  const lowest = (x, z, rx, rz) => {
    let low = Infinity;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) low = Math.min(low, heightAt(x + (i / 2) * rx, z + (j / 2) * rz));
    return low - SINK;
  };

  const tower = Math.min(RUNWAY.height, lowest(TOWER.x, TOWER.z, TOWER.foot, TOWER.foot)) - TOWER.sink;
  add(new THREE.CylinderGeometry(1.1, 1.4, 11, 8), material(PART.shaft, 0.35), TOWER.x, tower + 5.5, TOWER.z);
  add(new THREE.CylinderGeometry(2.6, 2.0, 2.6, 8), material(PART.cab, 0.03), TOWER.x, tower + TOWER.cab, TOWER.z);
  add(new THREE.ConeGeometry(2.9, 1.2, 8), material(PART.cap, 0.1), TOWER.x, tower + 14.2, TOWER.z);

  const hangar = lowest(HANGAR.x, HANGAR.z, 7, 5.5);
  add(new THREE.BoxGeometry(14, 4.5, 11), material(PART.walls, 0.25), HANGAR.x, hangar + 2.25, HANGAR.z);
  const roof = new THREE.CylinderGeometry(5.5, 5.5, 14, 16, 1, false, 0, Math.PI);
  roof.rotateZ(Math.PI / 2);
  add(roof, material(PART.roof, 0.22), HANGAR.x, hangar + 4.5, HANGAR.z);

  const placed = airfieldLights().map((l) => {
    if (l.kind === 'taxi') return { ...l, y: surfaceAt(l.x, l.z) + LIFT };
    if (l.kind === 'flood') return { ...l, y: surfaceAt(l.x, l.z) + l.y - RUNWAY.height };
    return l;
  });
  placed.push({ kind: 'beacon', x: HANGAR.x + HANGAR.beacon.x, y: hangar + HANGAR.beacon.y, z: HANGAR.z, color: BEACON_LIGHT.white, peak: BEACON_LIGHT.peak });
  const papi = placed.filter((l) => l.kind === 'papi');
  const count = placed.length;
  const attr = { position: new Float32Array(count * 3), aColor: new Float32Array(count * 3), aPeak: new Float32Array(count), aBar: new Float32Array(count), aUnit: new Float32Array(count), aBeacon: new Float32Array(count) };
  placed.forEach((l, i) => {
    attr.position.set([l.x, l.y, l.z], i * 3);
    attr.aColor.set(l.color, i * 3);
    attr.aPeak[i] = l.peak;
    attr.aBar[i] = l.kind === 'approach' ? l.bar : -1;
    attr.aUnit[i] = l.kind === 'papi' ? papi.indexOf(l) : -1;
    attr.aBeacon[i] = l.kind === 'beacon' ? 1 : 0;
  });
  const geo = new THREE.BufferGeometry();
  for (const [name, data] of Object.entries(attr)) geo.setAttribute(name, new THREE.BufferAttribute(data, data.length === count ? 1 : 3));
  const uniforms = {
    uCameraWorld: { value: new THREE.Vector3() },
    uHeight: { value: 0.001 },
    uFocal: { value: 1000 },
    uMinPx: { value: MIN_PX },
    uRabbit: { value: -1 },
    uOpacity: { value: 1 },
    uPapi: { value: new THREE.Vector4(1, 1, 1, 1) },
    uBeacon: { value: new THREE.Vector3(...BEACON_LIGHT.white) },
  };
  const points = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      ${AERIAL_TRANSMITTANCE_GLSL}
      attribute vec3 aColor;
      attribute float aPeak, aBar, aUnit, aBeacon;
      uniform float uFocal, uMinPx, uRabbit, uOpacity;
      uniform vec4 uPapi;
      uniform vec3 uBeacon;
      varying vec3 vColor;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vec4 view = viewMatrix * world;
        float dist = max(length(view.xyz), 1e-3);
        vec3 color = aColor;
        float peak = aPeak;
        if (aUnit >= 0.0) {
          float white = dot(uPapi, vec4(equal(vec4(aUnit), vec4(0.0, 1.0, 2.0, 3.0))));
          color = mix(vec3(${PAPI_RED.map(f).join(', ')}), vec3(${PAPI_WHITE.map(f).join(', ')}), white);
          vec2 toCamera = uCameraWorld.xz - world.xz;
          peak *= smoothstep(0.2, 0.6, toCamera.y / max(length(toCamera), 1e-4));
        }
        if (aBar >= 0.0 && abs(aBar - uRabbit) < 0.5) peak *= ${f(STROBE)};
        if (aBeacon > 0.5) color = uBeacon;
        vec3 air = aerialTransmittance(uHeight, sceneAltKm(world.y), dist * KM_PER_UNIT);
        vColor = color * peak * air * uOpacity;
        gl_PointSize = max(${f(LENS)} * uFocal / dist, uMinPx) * ${f(SPRITE)};
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      varying vec3 vColor;
      void main() {
        vec2 d = (gl_PointCoord - 0.5) * ${f(SPRITE)};
        float r2 = dot(d, d);
        float glow = exp(-4.0 * r2) + ${f(HALO.share)} * exp(-r2 / ${f(HALO.width * HALO.width)});
        if (glow < 0.004) discard;
        gl_FragColor = vec4(vColor * glow, 1.0);
      }`,
  }));
  points.renderOrder = 0.5;
  group.add(points);

  const white = [1, 1, 1, 1];
  return {
    group,
    lights: placed,
    cab: [TOWER.x, tower + TOWER.cab, TOWER.z],
    update({ camera, time, reduced, opacity, altM, pixelAngle, pixelRatio }) {
      const c = camera.position;
      uniforms.uCameraWorld.value.copy(c);
      uniforms.uHeight.value = Math.max(0.001, altM / 1000);
      uniforms.uFocal.value = 1 / pixelAngle;
      uniforms.uMinPx.value = MIN_PX * pixelRatio;
      uniforms.uOpacity.value = opacity;
      uniforms.uRabbit.value = rabbitIndex(time, reduced);
      papi.forEach((u, i) => {
        const elevation = (Math.atan2(c.y - u.y, Math.hypot(c.x - u.x, c.z - u.z)) * 180) / Math.PI;
        white[i] = papiColors(elevation)[i] === 'white' ? 1 : 0;
      });
      uniforms.uPapi.value.fromArray(white);
      uniforms.uBeacon.value.fromArray(BEACON_LIGHT[beaconColor(time, reduced)]);
    },
  };
}
