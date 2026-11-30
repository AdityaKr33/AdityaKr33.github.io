import * as THREE from 'three';
import { createHeight, RUNWAY } from '../core/terrain-height.js';
import { KM_PER_UNIT, skyIrradiance, moonIrradiance, groundGain, nightVision, GROUND_KEY, GROUND_KEYS } from '../core/ground-light.js';
import { ATMOSPHERE_GLSL } from './atmosphere.js';
import { TONE_GLSL } from './sky.js';
import { AERIAL_GLSL, aerialUniforms, updateAerial } from './aerial.js';
import { NIGHT_LIGHTS_GLSL, createNightLights } from './night-lights.js';
import { RUNWAY_GLSL } from './runway.js';

const LIGHTS_REACH_KM = 80;
const RIM_UNITS = 120;

export function createTerrain({ route, atmosphere, size = 1800, segments = 220, centerZ = -420 }) {
  const heightAt = createHeight(route);

  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, centerZ);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  const cell = size / segments;
  const row = segments + 1;
  const vertexY = (i, j) => pos.getY(j * row + i);
  function surfaceAt(x, z) {
    const fx = (x + size / 2) / cell;
    const fz = (z - centerZ + size / 2) / cell;
    const i = Math.min(segments - 1, Math.max(0, Math.floor(fx)));
    const j = Math.min(segments - 1, Math.max(0, Math.floor(fz)));
    const u = fx - i;
    const v = fz - j;
    if (u + v <= 1) return vertexY(i, j) + u * (vertexY(i + 1, j) - vertexY(i, j)) + v * (vertexY(i, j + 1) - vertexY(i, j));
    const far = vertexY(i + 1, j + 1);
    return far + (1 - u) * (vertexY(i, j + 1) - far) + (1 - v) * (vertexY(i + 1, j) - far);
  }

  const lights = createNightLights();
  const sky = nightVision(skyIrradiance());
  const moon = nightVision(moonIrradiance());
  const uniforms = {
    ...aerialUniforms(atmosphere),
    ...lights.uniforms,
    uSkyShown: { value: new THREE.Vector3() },
    uMoonShown: { value: new THREE.Vector3() },
    uMoonDir: { value: new THREE.Vector3(0, 1, 0) },
    uPixelAngle: { value: 0.001 },
    uLights: { value: 1 },
    uOpacity: { value: 1 },
    uRunway: { value: new THREE.Vector4(RUNWAY.halfWidth, RUNWAY.zNear, RUNWAY.zFar, RUNWAY.height) },
  };

  function setGroundKey(name) {
    const k = groundGain(name in GROUND_KEYS ? name : GROUND_KEY) / Math.PI;
    uniforms.uSkyShown.value.set(sky[0] * k, sky[1] * k, sky[2] * k);
    uniforms.uMoonShown.value.set(moon[0] * k, moon[1] * k, moon[2] * k);
  }
  setGroundKey(GROUND_KEY);

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    vertexShader: `
      varying vec3 vWorld;
      varying vec3 vNormal;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      ${ATMOSPHERE_GLSL}
      ${TONE_GLSL}
      ${NIGHT_LIGHTS_GLSL}
      ${AERIAL_GLSL}
      uniform vec3 uSkyShown, uMoonShown, uMoonDir;
      uniform float uPixelAngle, uLights, uOpacity;
      uniform vec4 uRunway;
      varying vec3 vWorld;
      varying vec3 vNormal;

      float box(vec2 p, vec2 lo, vec2 hi, vec2 fw) {
        vec2 w = fw * 0.75;
        vec2 a = smoothstep(lo - w, lo + w, p) * (1.0 - smoothstep(hi - w, hi + w, p));
        return a.x * a.y;
      }
      float settle(float n, float scale, float w) { return mix(n, 0.5, smoothstep(0.5, 1.5, w / scale)); }
      ${RUNWAY_GLSL}

      void main() {
        vec3 p = vWorld;
        vec3 n = normalize(vNormal);
        vec2 fw = fwidth(p.xz);
        float w = max(fw.x, fw.y);
        vec3 view = normalize(p - uCameraWorld);
        float slope = 1.0 - n.y;

        float regional = settle(valueNoise(p.xz / 40.0, 51u), 40.0, w);
        float patchy = settle(valueNoise(p.xz / 6.0, 52u), 6.0, w);
        float fine = settle(valueNoise(p.xz / 1.2, 53u), 1.2, w);
        vec3 albedo = mix(vec3(0.24, 0.17, 0.12), vec3(0.1, 0.11, 0.07), smoothstep(0.35, 0.65, regional * 0.6 + patchy * 0.4));
        albedo = mix(albedo, vec3(0.21, 0.2, 0.19), smoothstep(0.25, 0.5, slope + (patchy - 0.5) * 0.2));
        albedo *= 0.8 + 0.4 * fine;

        vec3 lit = uMoonShown * max(dot(n, uMoonDir), 0.0) + uSkyShown * (0.5 + 0.5 * n.y);
        vec3 shown = albedo * lit;

        float water = 1.0 - smoothstep(-0.6, 0.4, p.y);
        if (water > 0.0) {
          vec3 r = reflect(view, vec3(0.0, 1.0, 0.0));
          float c = clamp(-view.y, 0.0, 1.0);
          float fresnel = 0.02 + 0.98 * pow(1.0 - c, 5.0);
          shown = mix(shown, skyViewRadiance(r) * uExposure * fresnel + 0.15 * shown, water);
        }

        float runway = box(p.xz, vec2(-uRunway.x, uRunway.z), vec2(uRunway.x, uRunway.y), fw);
        if (runway > 0.0) shown = mix(shown, runwaySurface(p, fw, w, uRunway) * lit, runway);

        if (uLights > 0.0) {
          vec2 q = vec2(p.x, -p.z) * KM_PER_UNIT;
          vec2 d = q - vec2(uCameraWorld.x, -uCameraWorld.z) * KM_PER_UNIT;
          vec2 ur = dot(d, d) > 1e-10 ? normalize(d) : vec2(0.0, 1.0);
          float wl = length(p - uCameraWorld) * KM_PER_UNIT * uPixelAngle;
          float wr = wl / max(dot(n, -view), 0.02);
          float flatness = smoothstep(0.906, 0.966, n.y) * (1.0 - smoothstep(32.0, 40.0, p.y)) * (1.0 - water) * (1.0 - runway);
          shown += nightLights(q, ur, wl, wr, flatness) * uLights;
        }

        float rim = min(${(size / 2).toFixed(1)} - abs(p.x), min(p.z - ${(centerZ - size / 2).toFixed(1)}, ${(centerZ + size / 2).toFixed(1)} - p.z));
        gl_FragColor = vec4(toneMap(aerial(shown, p)), uOpacity * smoothstep(0.0, ${RIM_UNITS.toFixed(1)}, rim));
      }`,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -2;

  return {
    mesh,
    heightAt,
    surfaceAt,
    uniforms,
    setGroundKey,
    setOpacity(o) {
      uniforms.uOpacity.value = o;
      mesh.visible = o > 0.01;
    },
    update({ camera, light, exposure, altM, pixelAngle, urbanGround }) {
      updateAerial(uniforms, { camera, light, exposure, altM });
      uniforms.uMoonDir.value.fromArray(light.moonDir);
      uniforms.uPixelAngle.value = pixelAngle;
      lights.cull(camera.position.x * KM_PER_UNIT, -camera.position.z * KM_PER_UNIT, LIGHTS_REACH_KM);
      lights.setAltitude(altM, urbanGround);
    },
  };
}
