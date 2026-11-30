import * as THREE from 'three';
import { KM_PER_UNIT, RAYLEIGH_PER_KM, MIE_EXTINCTION_PER_KM, RAYLEIGH_HEIGHT_KM, MIE_HEIGHT_KM } from '../core/ground-light.js';

const HAZE_MIN_AZIMUTH = Math.PI / 3;

const f = (v) => {
  const s = Number(v).toPrecision(9);
  return /[.e]/.test(s) ? s : `${s}.0`;
};

export const AERIAL_TRANSMITTANCE_GLSL = `
  uniform vec3 uCameraWorld;
  uniform float uHeight;
  const float KM_PER_UNIT = ${f(KM_PER_UNIT)};
  const vec3 AERIAL_RAYLEIGH = vec3(${RAYLEIGH_PER_KM.map(f).join(', ')});
  const float AERIAL_MIE = ${f(MIE_EXTINCTION_PER_KM)};

  float aerialColumn(float a, float b, float d, float scale) {
    a = max(a, 0.0);
    b = max(b, 0.0);
    if (abs(b - a) < 1e-4) return d * exp(-a / scale);
    return d * scale * (exp(-a / scale) - exp(-b / scale)) / (b - a);
  }
  vec3 aerialTransmittance(float fromKm, float toKm, float distanceKm) {
    float r = aerialColumn(fromKm, toKm, distanceKm, ${f(RAYLEIGH_HEIGHT_KM)});
    float m = aerialColumn(fromKm, toKm, distanceKm, ${f(MIE_HEIGHT_KM)});
    return exp(-(AERIAL_RAYLEIGH * r + AERIAL_MIE * m));
  }
  float sceneAltKm(float y) { return max(0.0, y - 2.2) * KM_PER_UNIT; }
`;

export const AERIAL_GLSL = `
  ${AERIAL_TRANSMITTANCE_GLSL}
  uniform sampler2D uSkyView;
  uniform vec3 uSunDir;
  uniform float uExposure;
  vec3 skyViewRadiance(vec3 dir) {
    float a = 0.0;
    if (length(dir.xz) > 1e-5) {
      float d = atan(dir.x, -dir.z) - atan(uSunDir.x, -uSunDir.z);
      a = abs(mod(d + PI, 2.0 * PI) - PI);
    }
    return texture2D(uSkyView, skyViewUv(acos(clamp(dir.y, -1.0, 1.0)), a, uHeight)).rgb / SKY_VIEW_SCALE;
  }
  vec3 hazeRadiance(vec3 dir) {
    float a = ${f(HAZE_MIN_AZIMUTH)};
    if (length(dir.xz) > 1e-5) {
      float d = atan(dir.x, -dir.z) - atan(uSunDir.x, -uSunDir.z);
      a = max(abs(mod(d + PI, 2.0 * PI) - PI), ${f(HAZE_MIN_AZIMUTH)});
    }
    return texture2D(uSkyView, skyViewUv(acos(clamp(dir.y, -1.0, 1.0)), a, uHeight)).rgb / SKY_VIEW_SCALE;
  }
  vec3 aerial(vec3 surfaceShown, vec3 worldPos) {
    vec3 toPoint = worldPos - uCameraWorld;
    float distanceKm = length(toPoint) * KM_PER_UNIT;
    vec3 t = aerialTransmittance(uHeight, sceneAltKm(worldPos.y), distanceKm);
    return surfaceShown * t + hazeRadiance(normalize(toPoint)) * (1.0 - t) * uExposure;
  }
`;

export function aerialUniforms(atmosphere) {
  return {
    uSkyView: { value: atmosphere.skyView },
    uSunDir: { value: new THREE.Vector3(0, -0.156, -0.988) },
    uCameraWorld: { value: new THREE.Vector3() },
    uHeight: { value: 0.001 },
    uExposure: { value: 1 },
  };
}

export function updateAerial(uniforms, { camera, light, exposure, altM }) {
  uniforms.uSunDir.value.fromArray(light.sunDir);
  uniforms.uCameraWorld.value.copy(camera.position);
  uniforms.uHeight.value = Math.max(0.001, altM / 1000);
  uniforms.uExposure.value = exposure;
}
