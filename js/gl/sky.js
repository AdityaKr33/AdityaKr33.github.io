import * as THREE from 'three';
import { shared } from './shared.js';
import { ATMOSPHERE_GLSL } from './atmosphere.js';
import { generateStars, STAR_MAG_LIMIT, STAR_MAG_LIMIT_SPACE } from '../core/starfield.js';
import { NIGHT_LIGHTS_GLSL, createNightLights } from './night-lights.js';
import { smoothstep } from '../core/math.js';
import { MOON_ANGULAR_RADIUS, MOON_RADIANCE, MOON_ELEVATION_DEG } from '../core/light-state.js';
import { KM_PER_UNIT, skyIrradiance, moonIrradiance, groundGain, nightVision, GROUND_KEY, GROUND_KEYS, GROUND_REFERENCE_ALBEDO } from '../core/ground-light.js';

const GROUND_ALBEDO = 0.1;
const LIGHTS_ALL_ABOVE_M = 30000;
const ORIGIN_FOLLOW_UNTIL_M = 12000;
const ORIGIN_HOME_BY_M = 30000;
const STAR_COUNT = 8000;
const STAR_SHELL = 3800;

export const TONE_GLSL = `
  float acesCurve(float x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
  vec3 toneMap(vec3 c) {
    c = max(c, 0.0);
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    if (l <= 0.0) return vec3(0.0);
    vec3 m = c * (acesCurve(l) / l);
    float peak = max(m.r, max(m.g, m.b));
    if (peak > 1.0) m /= peak;
    float t = clamp((log2(l) - 1.0) / 4.0, 0.0, 1.0);
    return mix(m, vec3(1.0), t * t * (3.0 - 2.0 * t));
  }
`;

export function createSky({ atmosphere }) {
  const nightLights = createNightLights();
  const skyE = nightVision(skyIrradiance());
  const moonE = nightVision(moonIrradiance());
  const moonUp = Math.sin((MOON_ELEVATION_DEG * Math.PI) / 180);
  const groundShown = new THREE.Vector3();
  function setGroundKey(name) {
    const k = (groundGain(name in GROUND_KEYS ? name : GROUND_KEY) * GROUND_REFERENCE_ALBEDO) / Math.PI;
    groundShown.set((skyE[0] + moonE[0] * moonUp) * k, (skyE[1] + moonE[1] * moonUp) * k, (skyE[2] + moonE[2] * moonUp) * k);
  }
  setGroundKey(GROUND_KEY);
  const uniforms = {
    ...nightLights.uniforms,
    uSkyView: { value: atmosphere.skyView },
    uTransmittance: { value: atmosphere.transmittance },
    uSunDir: { value: new THREE.Vector3(0, -0.156, -0.988) },
    uMoonDir: { value: new THREE.Vector3(0, 1, 0) },
    uExposure: { value: 1 },
    uHeight: { value: 0.001 },
    uLights: { value: 0 },
    uPixelAngle: { value: 0.001 },
    uOriginKm: { value: new THREE.Vector2() },
    uGroundShown: { value: new THREE.Vector3() },
  };
  const f = (v) => v.toFixed(6);
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(4000, 64, 32),
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        ${ATMOSPHERE_GLSL}
        ${TONE_GLSL}
        uniform sampler2D uSkyView;
        uniform sampler2D uTransmittance;
        uniform vec3 uSunDir, uMoonDir;
        uniform float uExposure, uHeight, uLights, uPixelAngle;
        uniform vec2 uOriginKm;
        uniform vec3 uGroundShown;
        varying vec3 vDir;
        const float MOON_ANGULAR_RADIUS = ${f(MOON_ANGULAR_RADIUS)};
        const float MOON_RADIANCE = ${f(MOON_RADIANCE)};
        const float GROUND_ALBEDO = ${f(GROUND_ALBEDO)};
        ${NIGHT_LIGHTS_GLSL}

        void main() {
          vec3 v = normalize(vDir);
          float h = uHeight;
          float r = EARTH_R + h;

          float flat_ = length(v.xz);
          float a = 0.0;
          if (flat_ > 1e-5) {
            float d = atan(v.x, -v.z) - atan(uSunDir.x, -uSunDir.z);
            a = abs(mod(d + PI, 2.0 * PI) - PI);
          }
          vec2 uv = skyViewUv(acos(clamp(v.y, -1.0, 1.0)), a, h);
          vec3 L = texture2D(uSkyView, uv).rgb / SKY_VIEW_SCALE;
          vec3 emit = vec3(0.0);

          if (!hitsGround(r, h, v.y)) {
            vec3 toSpace = sampleTransmittance(uTransmittance, r, v.y);
            float cs = dot(v, uSunDir);
            float ang = acos(clamp(cs, -1.0, 1.0));
            if (ang < SUN_ANGULAR_RADIUS * 1.5) {
              float k = clamp(ang / SUN_ANGULAR_RADIUS, 0.0, 1.0);
              float limb = 1.0 - 0.6 * (1.0 - sqrt(max(0.0, 1.0 - k * k)));
              float edge = 1.0 - smoothstep(0.85, 1.15, ang / SUN_ANGULAR_RADIUS);
              L += toSpace * limb * edge / (PI * SUN_ANGULAR_RADIUS * SUN_ANGULAR_RADIUS);
            }
            float cm = dot(v, uMoonDir);
            vec3 off = v - uMoonDir * cm;
            float rr = length(off) / MOON_ANGULAR_RADIUS;
            if (cm > 0.0 && rr < 1.0) {
              vec3 n = normalize(off / MOON_ANGULAR_RADIUS - uMoonDir * sqrt(max(0.0, 1.0 - rr * rr)));
              float lit = max(dot(n, uSunDir), 0.0) + 0.01;
              float edge = 1.0 - smoothstep(0.92, 1.0, rr);
              L += toSpace * MOON_RADIANCE * lit * edge;
            }
          } else {
            float t = distanceToGround(r, h, v.y);
            vec3 p = vec3(0.0, r, 0.0) + v * t;
            vec3 n = normalize(p);
            float muSun = dot(n, uSunDir);
            vec3 sunlit = sampleTransmittance(uTransmittance, EARTH_R + 0.001, muSun) * max(muSun, 0.0) * GROUND_ALBEDO / PI;
            float facing = dot(n, -v);
            vec3 up = sampleTransmittance(uTransmittance, EARTH_R + 0.001, facing);
            vec3 top = sampleTransmittance(uTransmittance, r, -v.y);
            vec3 toGround = clamp(up / max(top, vec3(1e-6)), 0.0, 1.0);
            L += sunlit * toGround;
            if (uLights > 0.0) {
              vec2 local = vec2(n.x, -n.z) * EARTH_R;
              vec2 q = local + uOriginKm;
              float wl = t * uPixelAngle;
              float wr = wl / max(facing, 0.02);
              vec2 ur = dot(local, local) > 1e-6 ? normalize(local) : vec2(0.0, 1.0);
              float night = smoothstep(0.05, -0.1, muSun);
              emit = (nightLights(q, ur, wl, wr, 1.0) * night * uLights + uGroundShown) * toGround;
            }
          }
          gl_FragColor = vec4(toneMap(L * uExposure + emit), 1.0);
        }`,
    }),
  );
  mesh.renderOrder = 100;
  mesh.frustumCulled = false;

  const { dirs, mags, colors } = generateStars(STAR_COUNT, 2030, STAR_MAG_LIMIT_SPACE);
  const pos = new Float32Array(STAR_COUNT * 3);
  const seeds = new Float32Array(STAR_COUNT);
  for (let i = 0; i < STAR_COUNT; i++) {
    pos[i * 3] = dirs[i * 3] * STAR_SHELL;
    pos[i * 3 + 1] = dirs[i * 3 + 1] * STAR_SHELL;
    pos[i * 3 + 2] = dirs[i * 3 + 2] * STAR_SHELL;
    seeds[i] = (i * 0.6180339887) % 1;
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  sg.setAttribute('aMag', new THREE.BufferAttribute(mags, 1));
  sg.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  sg.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  const starUniforms = {
    uTransmittance: { value: atmosphere.transmittance },
    uSkyView: { value: atmosphere.skyView },
    uSunDir: uniforms.uSunDir,
    uExposure: uniforms.uExposure,
    uHeight: uniforms.uHeight,
    uLimit: { value: 4.8 },
    uTwinkle: { value: 1 },
    uPx: { value: 1 },
    uLimbSin: { value: 0 },
    uTime: shared.uTime,
  };
  const stars = new THREE.Points(
    sg,
    new THREE.ShaderMaterial({
      uniforms: starUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        ${ATMOSPHERE_GLSL}
        ${TONE_GLSL}
        attribute float aMag;
        attribute vec3 aColor;
        attribute float aSeed;
        uniform sampler2D uTransmittance;
        uniform sampler2D uSkyView;
        uniform vec3 uSunDir;
        uniform float uExposure, uHeight, uLimit, uTwinkle, uPx, uLimbSin, uTime;
        varying vec3 vColor;
        void main() {
          vec3 d = normalize(position);
          float r = EARTH_R + uHeight;
          float visible = d.y > uLimbSin ? 1.0 : 0.0;
          vec3 air = sampleTransmittance(uTransmittance, r, d.y);
          float airLum = max(dot(air, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
          vec3 redden = mix(vec3(1.0), air / max(max(air.r, max(air.g, air.b)), 1e-4), 0.5);
          float twinkle = 1.0 - uTwinkle * 0.35 * (0.5 + 0.5 * sin(uTime * (0.6 + aSeed * 2.0) + aSeed * 100.0));
          float az = 0.0;
          if (length(d.xz) > 1e-5) {
            float da = atan(d.x, -d.z) - atan(uSunDir.x, -uSunDir.z);
            az = abs(mod(da + PI, 2.0 * PI) - PI);
          }
          vec3 sky = texture2D(uSkyView, skyViewUv(acos(clamp(d.y, -1.0, 1.0)), az, uHeight)).rgb / SKY_VIEW_SCALE;
          float behind = dot(toneMap(sky * uExposure), vec3(0.2126, 0.7152, 0.0722));
          float washout = 1.0 - smoothstep(0.02, 0.12, behind);
          float m = aMag - 2.5 * 0.30103 * log2(airLum);
          float level = clamp((uLimit - m) / 4.5, 0.0, 1.0);
          float shown = mix(0.25, 1.0, level) * smoothstep(0.0, 0.05, level);
          vColor = aColor * redden * pow(shown, 2.2) * twinkle * washout * visible;
          gl_PointSize = visible * clamp(1.4 + (${STAR_MAG_LIMIT.toFixed(1)} - aMag) * 0.4, 1.4, 4.5) * uPx;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        varying vec3 vColor;
        void main() {
          float a = 1.0 - smoothstep(0.2, 0.5, length(gl_PointCoord - 0.5));
          gl_FragColor = vec4(vColor * a, 1.0);
        }`,
    }),
  );
  stars.renderOrder = -9;
  stars.frustumCulled = false;

  return {
    mesh,
    stars,
    setGroundKey,
    update({ camera, light, exposure, pixelRatio, heightPx, altM, urbanGround }) {
      mesh.position.copy(camera.position);
      stars.position.copy(camera.position);
      uniforms.uSunDir.value.fromArray(light.sunDir);
      uniforms.uMoonDir.value.fromArray(light.moonDir);
      uniforms.uExposure.value = exposure;
      uniforms.uHeight.value = Math.max(0.001, altM / 1000);
      uniforms.uLights.value = 1;
      const lift = 1 - smoothstep(ORIGIN_FOLLOW_UNTIL_M, ORIGIN_HOME_BY_M, altM);
      uniforms.uGroundShown.value.copy(groundShown).multiplyScalar(lift);
      const follow = 1 - smoothstep(ORIGIN_FOLLOW_UNTIL_M, ORIGIN_HOME_BY_M, altM);
      uniforms.uOriginKm.value.set(camera.position.x * KM_PER_UNIT * follow, -camera.position.z * KM_PER_UNIT * follow);
      const origin = uniforms.uOriginKm.value;
      nightLights.cull(origin.x, origin.y, altM > LIGHTS_ALL_ABOVE_M ? 1e5 : Math.sqrt(2 * 6371 * Math.max(0, altM) / 1000) + 60);
      nightLights.setAltitude(altM, urbanGround);
      uniforms.uPixelAngle.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, heightPx);
      starUniforms.uLimit.value = light.starLimit;
      starUniforms.uTwinkle.value = light.twinkle;
      starUniforms.uPx.value = pixelRatio;
      starUniforms.uLimbSin.value = -Math.sin(light.dip);
    },
  };
}
