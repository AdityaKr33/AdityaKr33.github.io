import * as THREE from 'three';
import {
  EARTH_RADIUS_M, ATMOSPHERE_TOP_M, RAYLEIGH_SCATTERING, RAYLEIGH_SCALE_HEIGHT_M, MIE_SCATTERING, MIE_ABSORPTION,
  MIE_SCALE_HEIGHT_M, MIE_G, OZONE_ABSORPTION, OZONE_CENTER_M, OZONE_HALF_WIDTH_M, SUN_ANGULAR_RADIUS,
  TRANSMITTANCE_SIZE, MULTI_SCATTER_SIZE, MULTI_SCATTER_DIRECTIONS, MULTI_SCATTER_STEPS,
  MS_TWILIGHT, MS_TWILIGHT_SHARE, MULTI_SCATTER_LIFT,
} from '../core/atmosphere.js';
import { SUN_ELEVATION_DEG } from '../core/light-state.js';

export { TRANSMITTANCE_SIZE, MULTI_SCATTER_SIZE };
export const SKY_VIEW_SIZE = [200, 100];
export const SKY_VIEW_SCALE = 1e4;
export const MULTI_SCATTER_SCALE = 1e4;

const f = (x) => {
  const s = Number(x).toPrecision(9);
  return /[.e]/.test(s) ? s : `${s}.0`;
};
const v3 = (a) => `vec3(${a.map(f).join(', ')})`;
const KM = 1000;
const EARTH_R = EARTH_RADIUS_M / KM;
const ATMO_R = (EARTH_RADIUS_M + ATMOSPHERE_TOP_M) / KM;

export const ATMOSPHERE_GLSL = `
  const float PI = 3.141592653589793;
  const float EARTH_R = ${f(EARTH_R)};
  const float ATMO_R = ${f(ATMO_R)};
  const float H_ATMO = ${f(Math.sqrt(ATMO_R * ATMO_R - EARTH_R * EARTH_R))};
  const vec3 RAYLEIGH_SCAT = ${v3(RAYLEIGH_SCATTERING.map((x) => x * KM))};
  const float RAYLEIGH_H = ${f(RAYLEIGH_SCALE_HEIGHT_M / KM)};
  const float MIE_SCAT = ${f(MIE_SCATTERING * KM)};
  const float MIE_EXT = ${f((MIE_SCATTERING + MIE_ABSORPTION) * KM)};
  const float MIE_H = ${f(MIE_SCALE_HEIGHT_M / KM)};
  const float MIE_G = ${f(MIE_G)};
  const vec3 OZONE_ABS = ${v3(OZONE_ABSORPTION.map((x) => x * KM))};
  const float OZONE_C = ${f(OZONE_CENTER_M / KM)};
  const float OZONE_W = ${f(OZONE_HALF_WIDTH_M / KM)};
  const float SUN_ANGULAR_RADIUS = ${f(SUN_ANGULAR_RADIUS)};
  const float SKY_VIEW_SCALE = ${f(SKY_VIEW_SCALE)};
  const float MULTI_SCATTER_SCALE = ${f(MULTI_SCATTER_SCALE)};
  const vec2 TRANSMITTANCE_SIZE = vec2(${f(TRANSMITTANCE_SIZE[0])}, ${f(TRANSMITTANCE_SIZE[1])});
  const vec2 MULTI_SCATTER_SIZE = vec2(${f(MULTI_SCATTER_SIZE[0])}, ${f(MULTI_SCATTER_SIZE[1])});

  bool hitsGround(float r, float h, float mu) { return mu < 0.0 && r * r * mu * mu - h * (2.0 * EARTH_R + h) >= 0.0; }
  float distanceToGround(float r, float h, float mu) { return -r * mu - sqrt(max(0.0, r * r * mu * mu - h * (2.0 * EARTH_R + h))); }
  float distanceToTop(float r, float mu) { return max(0.0, -r * mu + sqrt(max(0.0, r * r * mu * mu + (ATMO_R - r) * (ATMO_R + r)))); }

  vec3 extinctionAt(float h) {
    float rayleigh = exp(-h / RAYLEIGH_H);
    float mie = exp(-h / MIE_H);
    float ozone = max(0.0, 1.0 - abs(h - OZONE_C) / OZONE_W);
    return RAYLEIGH_SCAT * rayleigh + MIE_EXT * mie + OZONE_ABS * ozone;
  }
  float rayleighPhase(float c) { return 3.0 / (16.0 * PI) * (1.0 + c * c); }
  float miePhase(float c) {
    float g2 = MIE_G * MIE_G;
    return 3.0 / (8.0 * PI) * ((1.0 - g2) * (1.0 + c * c)) / ((2.0 + g2) * pow(1.0 + g2 - 2.0 * MIE_G * c, 1.5));
  }

  vec2 transmittanceUv(float r, float mu) {
    float rho = sqrt(max(0.0, r * r - EARTH_R * EARTH_R));
    float d = distanceToTop(r, mu);
    float dMin = ATMO_R - r;
    float dMax = rho + H_ATMO;
    vec2 unit = vec2((d - dMin) / max(1e-6, dMax - dMin), rho / H_ATMO);
    return (0.5 + clamp(unit, 0.0, 1.0) * (TRANSMITTANCE_SIZE - 1.0)) / TRANSMITTANCE_SIZE;
  }
  vec3 sampleTransmittance(sampler2D table, float r, float mu) {
    if (hitsGround(r, r - EARTH_R, mu)) return vec3(0.0);
    return texture2D(table, transmittanceUv(r, mu)).rgb;
  }

  const vec2 MS_TWILIGHT = vec2(${f(MS_TWILIGHT[0])}, ${f(MS_TWILIGHT[1])});
  const float MS_LOW = ${f((1 - MS_TWILIGHT_SHARE) / 2)};
  const float MS_HIGH = ${f(1 - (1 - MS_TWILIGHT_SHARE) / 2)};
  float msSunMu(float x) {
    if (x < MS_LOW) return -1.0 + (x / MS_LOW) * (MS_TWILIGHT.x + 1.0);
    if (x <= MS_HIGH) return MS_TWILIGHT.x + ((x - MS_LOW) / (MS_HIGH - MS_LOW)) * (MS_TWILIGHT.y - MS_TWILIGHT.x);
    return MS_TWILIGHT.y + ((x - MS_HIGH) / (1.0 - MS_HIGH)) * (1.0 - MS_TWILIGHT.y);
  }
  float msSunU(float mu) {
    if (mu < MS_TWILIGHT.x) return ((mu + 1.0) / (MS_TWILIGHT.x + 1.0)) * MS_LOW;
    if (mu <= MS_TWILIGHT.y) return MS_LOW + ((mu - MS_TWILIGHT.x) / (MS_TWILIGHT.y - MS_TWILIGHT.x)) * (MS_HIGH - MS_LOW);
    return MS_HIGH + ((mu - MS_TWILIGHT.y) / (1.0 - MS_TWILIGHT.y)) * (1.0 - MS_HIGH);
  }
  vec3 multiScatterLift(float muSun) {
    float z = (-muSun - ${f(MULTI_SCATTER_LIFT.depth)}) / ${f(MULTI_SCATTER_LIFT.width)};
    return 1.0 + ${v3(MULTI_SCATTER_LIFT.peak.map((p) => p - 1))} * exp(-z * z);
  }
  vec3 sampleMultiScatter(sampler2D table, float h, float muSun) {
    vec2 unit = clamp(vec2(msSunU(muSun), h / (ATMO_R - EARTH_R)), 0.0, 1.0);
    vec3 logged = texture2D(table, (0.5 + unit * (MULTI_SCATTER_SIZE - 1.0)) / MULTI_SCATTER_SIZE).rgb;
    return exp(logged) / MULTI_SCATTER_SCALE * multiScatterLift(muSun);
  }
  vec3 scatteringAt(float h) { return RAYLEIGH_SCAT * exp(-h / RAYLEIGH_H) + MIE_SCAT * exp(-h / MIE_H); }

  vec2 skyViewUv(float v, float a, float h) {
    float r = EARTH_R + max(h, 0.001);
    float beta = acos(clamp(sqrt(max(0.0, h * (2.0 * EARTH_R + h))) / r, 0.0, 1.0));
    float horizonZenith = PI - beta;
    float y = v < horizonZenith ? 0.5 * (1.0 - sqrt(max(0.0, 1.0 - v / horizonZenith)))
                                : 0.5 + 0.5 * sqrt(max(0.0, (v - horizonZenith) / beta));
    return vec2(sqrt(clamp(a / PI, 0.0, 1.0)), clamp(y, 0.0, 1.0));
  }
`;

const quadVertex = `
  void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const transmittanceFragment = `
  ${ATMOSPHERE_GLSL}
  void main() {
    vec2 unit = (gl_FragCoord.xy - 0.5) / (TRANSMITTANCE_SIZE - 1.0);
    float rho = H_ATMO * unit.y;
    float r = sqrt(rho * rho + EARTH_R * EARTH_R);
    float dMin = ATMO_R - r;
    float dMax = rho + H_ATMO;
    float d = dMin + unit.x * (dMax - dMin);
    float mu = d <= 0.0 ? 1.0 : clamp((H_ATMO * H_ATMO - rho * rho - d * d) / (2.0 * r * d), -1.0, 1.0);
    vec3 depth = vec3(0.0);
    float dt = d / 40.0;
    for (int i = 0; i < 40; i++) {
      float t = (float(i) + 0.5) * dt;
      depth += extinctionAt(sqrt(r * r + t * t + 2.0 * r * mu * t) - EARTH_R) * dt;
    }
    gl_FragColor = vec4(exp(-depth), 1.0);
  }
`;

const multiScatterFragment = `
  ${ATMOSPHERE_GLSL}
  uniform sampler2D uTransmittance;
  void main() {
    vec2 unit = (gl_FragCoord.xy - 0.5) / (MULTI_SCATTER_SIZE - 1.0);
    float muSun = msSunMu(unit.x);
    float h = max(unit.y * (ATMO_R - EARTH_R), 0.0);
    float r = EARTH_R + h;
    vec3 sun = vec3(sqrt(max(0.0, 1.0 - muSun * muSun)), muSun, 0.0);
    vec3 L2 = vec3(0.0);
    vec3 F = vec3(0.0);
    const int DIRS = ${MULTI_SCATTER_DIRECTIONS};
    const int STEPS = ${MULTI_SCATTER_STEPS};
    for (int i = 0; i < DIRS; i++) {
      float y = 1.0 - 2.0 * (float(i) + 0.5) / float(DIRS);
      float rr = sqrt(max(0.0, 1.0 - y * y));
      float phi = float(i) * 2.399963229728653;
      vec3 d = vec3(rr * cos(phi), y, rr * sin(phi));
      float dist = hitsGround(r, h, d.y) ? distanceToGround(r, h, d.y) : distanceToTop(r, d.y);
      if (dist <= 0.0) continue;
      float dt = dist / float(STEPS);
      vec3 depth = vec3(0.0);
      for (int s = 0; s < STEPS; s++) {
        float t = (float(s) + 0.5) * dt;
        vec3 p = vec3(0.0, r, 0.0) + d * t;
        float rp = length(p);
        float hp = rp - EARTH_R;
        vec3 ext = extinctionAt(hp);
        vec3 view = exp(-(depth + ext * dt * 0.5));
        vec3 scatter = scatteringAt(hp);
        vec3 sunT = sampleTransmittance(uTransmittance, rp, dot(p, sun) / rp);
        F += view * scatter * dt / float(DIRS);
        L2 += view * scatter * sunT * (dt / (4.0 * PI)) / float(DIRS);
        depth += ext * dt;
      }
    }
    gl_FragColor = vec4(log(max(L2 / (1.0 - F) * MULTI_SCATTER_SCALE, vec3(1e-30))), 1.0);
  }
`;

const skyViewFragment = `
  ${ATMOSPHERE_GLSL}
  uniform sampler2D uTransmittance;
  uniform sampler2D uMultiScatter;
  uniform float uHeight;
  uniform vec3 uSun;
  uniform vec2 uSize;
  void main() {
    vec2 uv = gl_FragCoord.xy / uSize;
    float h = max(uHeight, 0.001);
    float r = EARTH_R + h;
    float beta = acos(clamp(sqrt(h * (2.0 * EARTH_R + h)) / r, 0.0, 1.0));
    float horizonZenith = PI - beta;
    float v = uv.y < 0.5 ? horizonZenith * (1.0 - (1.0 - 2.0 * uv.y) * (1.0 - 2.0 * uv.y))
                         : horizonZenith + beta * (2.0 * uv.y - 1.0) * (2.0 * uv.y - 1.0);
    float az = uv.x * uv.x * PI;
    vec3 dir = vec3(sin(az) * sin(v), cos(v), -cos(az) * sin(v));

    float mu = dir.y;
    float dist = hitsGround(r, h, mu) ? distanceToGround(r, h, mu) : distanceToTop(r, mu);
    vec3 radiance = vec3(0.0);
    if (dist > 0.0) {
      float c = dot(dir, uSun);
      float pr = rayleighPhase(c);
      float pm = miePhase(c);
      float dt = dist / 30.0;
      vec3 depth = vec3(0.0);
      for (int i = 0; i < 30; i++) {
        float t = (float(i) + 0.5) * dt;
        vec3 p = vec3(0.0, r, 0.0) + dir * t;
        float rp = length(p);
        float hp = rp - EARTH_R;
        vec3 ext = extinctionAt(hp);
        vec3 toHere = depth + ext * dt * 0.5;
        depth += ext * dt;
        float muSun = dot(p, uSun) / rp;
        vec3 sunT = sampleTransmittance(uTransmittance, rp, muSun);
        vec3 once = sunT * (RAYLEIGH_SCAT * exp(-hp / RAYLEIGH_H) * pr + MIE_SCAT * exp(-hp / MIE_H) * pm);
        vec3 many = sampleMultiScatter(uMultiScatter, hp, muSun) * scatteringAt(hp);
        radiance += exp(-toHere) * (once + many) * dt;
      }
    }
    gl_FragColor = vec4(radiance * SKY_VIEW_SCALE, 1.0);
  }
`;

function table([w, h]) {
  return new THREE.WebGLRenderTarget(w, h, {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    magFilter: THREE.LinearFilter,
    minFilter: THREE.LinearFilter,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    generateMipmaps: false,
    depthBuffer: false,
    stencilBuffer: false,
  });
}

export function createAtmosphere(renderer) {
  const transmittanceRT = table(TRANSMITTANCE_SIZE);
  const multiScatterRT = table(MULTI_SCATTER_SIZE);
  const skyViewRT = table(SKY_VIEW_SIZE);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);

  const el = (SUN_ELEVATION_DEG * Math.PI) / 180;
  const transmittanceMaterial = new THREE.ShaderMaterial({ vertexShader: quadVertex, fragmentShader: transmittanceFragment, depthTest: false, depthWrite: false });
  const multiScatterMaterial = new THREE.ShaderMaterial({
    vertexShader: quadVertex,
    fragmentShader: multiScatterFragment,
    depthTest: false,
    depthWrite: false,
    uniforms: { uTransmittance: { value: transmittanceRT.texture } },
  });
  const skyViewMaterial = new THREE.ShaderMaterial({
    vertexShader: quadVertex,
    fragmentShader: skyViewFragment,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uTransmittance: { value: transmittanceRT.texture },
      uMultiScatter: { value: multiScatterRT.texture },
      uHeight: { value: 0.001 },
      uSun: { value: new THREE.Vector3(0, Math.sin(el), -Math.cos(el)) },
      uSize: { value: new THREE.Vector2(SKY_VIEW_SIZE[0], SKY_VIEW_SIZE[1]) },
    },
  });

  function draw(material, target) {
    const previous = renderer.getRenderTarget();
    quad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(previous);
  }

  draw(transmittanceMaterial, transmittanceRT);
  draw(multiScatterMaterial, multiScatterRT);
  let lastAltM = NaN;
  const half = new Uint16Array(4);

  return {
    transmittance: transmittanceRT.texture,
    multiScatter: multiScatterRT.texture,
    skyView: skyViewRT.texture,
    update(r, altM) {
      if (Math.abs(altM - lastAltM) < 0.5) return;
      lastAltM = altM;
      skyViewMaterial.uniforms.uHeight.value = Math.max(0.001, altM / KM);
      draw(skyViewMaterial, skyViewRT);
    },
    readSkyView(r, uv) {
      const x = Math.min(SKY_VIEW_SIZE[0] - 1, Math.floor(uv[0] * SKY_VIEW_SIZE[0]));
      const y = Math.min(SKY_VIEW_SIZE[1] - 1, Math.floor(uv[1] * SKY_VIEW_SIZE[1]));
      r.readRenderTargetPixels(skyViewRT, x, y, 1, 1, half);
      return [0, 1, 2].map((i) => THREE.DataUtils.fromHalfFloat(half[i]) / SKY_VIEW_SCALE);
    },
    dispose() {
      transmittanceRT.dispose();
      multiScatterRT.dispose();
      skyViewRT.dispose();
      transmittanceMaterial.dispose();
      multiScatterMaterial.dispose();
      skyViewMaterial.dispose();
      quad.geometry.dispose();
    },
  };
}
