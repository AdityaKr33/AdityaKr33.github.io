import * as THREE from 'three';
import { shared } from './shared.js';
import { ATMOSPHERE_GLSL } from './atmosphere.js';
import { generateStars, STAR_MAG_LIMIT, STAR_MAG_LIMIT_SPACE } from '../core/starfield.js';
import { cityLights, roadSegments } from '../core/night-lights.js';
import { smoothstep } from '../core/math.js';

const MOON_ANGULAR_RADIUS = 0.0045;
const MOON_RADIANCE = 0.05;
const GROUND_ALBEDO = 0.1;
const CITY_DATA = cityLights();
const ROAD_DATA = roadSegments();
const VILLAGE = { cell: 1.6, radius: 0.28, peak: 0.5 };
const TOWN = { cell: 5.5, radius: 0.75, peak: 0.75 };
const RURAL_DENSITY = 0.32;
const ROAD_HALF_WIDTH = 1.5;
const ROAD_SPACING = 4;
const ROAD_LIT = 0.6;
const SIZE = { b0: 0.2, b3: 1.6, r0: 0.6, r1: 0.8 };
const SIZE_MEAN = (() => {
  let s = 0;
  for (let i = 0; i < 1000; i++) {
    const u = (i + 0.5) / 1000;
    s += (SIZE.b0 + SIZE.b3 * u ** 3) * (SIZE.r0 + SIZE.r1 * u) ** 2;
  }
  return s / 1000;
})();
const STAR_COUNT = 8000;
const STAR_SHELL = 3800;

const TONE_GLSL = `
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
  const uniforms = {
    uSkyView: { value: atmosphere.skyView },
    uTransmittance: { value: atmosphere.transmittance },
    uSunDir: { value: new THREE.Vector3(0, -0.156, -0.988) },
    uMoonDir: { value: new THREE.Vector3(0, 1, 0) },
    uExposure: { value: 1 },
    uHeight: { value: 0.001 },
    uLights: { value: 0 },
    uPixelAngle: { value: 0.001 },
    uCities: { value: CITY_DATA },
    uRoads: { value: ROAD_DATA },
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
        uniform vec4 uCities[${CITY_DATA.length / 4}];
        uniform vec4 uRoads[${ROAD_DATA.length / 4}];
        varying vec3 vDir;
        const float MOON_ANGULAR_RADIUS = ${f(MOON_ANGULAR_RADIUS)};
        const float MOON_RADIANCE = ${f(MOON_RADIANCE)};
        const float GROUND_ALBEDO = ${f(GROUND_ALBEDO)};
        const float RURAL_DENSITY = ${f(RURAL_DENSITY)};
        const float ROAD_HALF_WIDTH = ${f(ROAD_HALF_WIDTH)};
        const float ROAD_SPACING = ${f(ROAD_SPACING)};
        const float ROAD_LIT = ${f(ROAD_LIT)};
        const float SIZE_MEAN = ${f(SIZE_MEAN)};
        const vec3 SODIUM = vec3(1.0, 0.4, 0.09);
        const vec3 LED = vec3(1.0, 0.8, 0.58);
        const vec3 CITY_GLOW = vec3(1.0, 0.55, 0.22);

        uint pcg(uint v) {
          uint s = v * 747796405u + 2891336453u;
          uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
          return (w >> 22u) ^ w;
        }
        uint cellHash(ivec2 cell, uint salt) {
          uvec2 c = uvec2(cell + 65536);
          return pcg(c.x + pcg(c.y + salt));
        }
        float toUnit(uint h) { return float(h >> 8u) / 16777216.0; }
        float valueNoise(vec2 p, uint salt) {
          ivec2 c = ivec2(floor(p));
          vec2 w = fract(p);
          w = w * w * (3.0 - 2.0 * w);
          return mix(mix(toUnit(cellHash(c, salt)), toUnit(cellHash(c + ivec2(1, 0), salt)), w.x),
                     mix(toUnit(cellHash(c + ivec2(0, 1), salt)), toUnit(cellHash(c + ivec2(1, 1), salt)), w.x), w.y);
        }

        float blurred(vec2 d, vec2 ur, float wl, float wr, float r) {
          float sl = r * r + 0.25 * wl * wl;
          float sr = r * r + 0.25 * wr * wr;
          float along = dot(d, ur);
          float across = d.x * ur.y - d.y * ur.x;
          return r * r * inversesqrt(sl * sr) * exp(-(along * along / sr + across * across / sl));
        }

        vec3 light(vec2 d, vec2 ur, float wl, float wr, float r, float u, float tint) {
          float bright = ${f(SIZE.b0)} + ${f(SIZE.b3)} * u * u * u;
          return mix(SODIUM, LED, step(0.75, tint)) * bright * blurred(d, ur, wl, wr, r * (${f(SIZE.r0)} + ${f(SIZE.r1)} * u));
        }

        vec3 scatter(vec2 q, vec2 ur, float wl, float wr, float dens, float cell, float r, float peak, uint salt) {
          ivec2 base = ivec2(floor(q / cell - 0.5));
          vec3 sum = vec3(0.0);
          for (int j = 0; j < 2; j++) {
            for (int i = 0; i < 2; i++) {
              ivec2 c = base + ivec2(i, j);
              uint h = cellHash(c, salt);
              if (toUnit(h) >= dens) continue;
              uint h2 = pcg(h);
              vec2 at = (vec2(c) + 0.2 + 0.6 * vec2(toUnit(h2), toUnit(pcg(h2)))) * cell;
              sum += light(q - at, ur, wl, wr, r, toUnit(pcg(h2 + 1u)), toUnit(pcg(h2 + 2u)));
            }
          }
          vec3 mean = mix(SODIUM, LED, 0.25) * SIZE_MEAN * dens * PI * r * r / (cell * cell);
          return peak * mix(sum, mean, smoothstep(0.35, 0.8, wr / cell));
        }

        vec3 nightLights(vec2 q, vec2 ur, float wl, float wr) {
          float glow = 0.0;
          float crowd = 0.0;
          for (int i = 0; i < ${CITY_DATA.length / 4}; i++) {
            vec4 c = uCities[i];
            vec2 d = q - c.xy;
            float reach = 8.0 * c.z + wr;
            if (dot(d, d) > reach * reach) continue;
            glow += c.w * (blurred(d, ur, wl, wr, c.z) + 0.22 * blurred(d, ur, wl, wr, 2.6 * c.z));
            crowd += 0.8 * exp(-length(d) / (2.5 * c.z));
          }
          glow *= mix(0.45 + 1.1 * valueNoise(q / 3.5, 37u), 1.0, smoothstep(1.5, 4.0, wr));

          float road = 0.0;
          vec3 beads = vec3(0.0);
          for (int i = 0; i < ${ROAD_DATA.length / 4}; i++) {
            vec4 s = uRoads[i];
            vec2 ab = s.zw - s.xy;
            float len = length(ab);
            vec2 dir = ab / len;
            vec2 nrm = vec2(-dir.y, dir.x);
            vec2 ap = q - s.xy;
            float along = dot(ap, dir);
            float reach = 6.0 + 0.5 * wr;
            if (abs(dot(ap, nrm)) > reach || along < -reach || along > len + reach) continue;
            vec2 d = ap - dir * clamp(along, 0.0, len);
            float wa = dot(nrm, ur) * wr;
            float wc = (nrm.x * ur.y - nrm.y * ur.x) * wl;
            float s2 = ROAD_HALF_WIDTH * ROAD_HALF_WIDTH + 0.25 * (wa * wa + wc * wc);
            road = max(road, ROAD_HALF_WIDTH * inversesqrt(s2) * exp(-dot(d, d) / s2));
            float k0 = floor(along / ROAD_SPACING);
            for (int k = -1; k <= 1; k++) {
              float kk = k0 + float(k);
              if (kk < 0.0 || kk * ROAD_SPACING > len) continue;
              uint h = pcg(uint(i) * 65537u + uint(kk) + 7u);
              if (toUnit(h) >= ROAD_LIT) continue;
              uint h2 = pcg(h);
              vec2 at = s.xy + dir * ((kk + toUnit(h2)) * ROAD_SPACING) + nrm * (toUnit(pcg(h2)) - 0.5) * 1.6;
              beads += light(q - at, ur, wl, wr, ${f(TOWN.radius)}, toUnit(pcg(h2 + 1u)), toUnit(pcg(h2 + 2u)));
            }
          }

          float region = 0.6 * valueNoise(q / 140.0, 11u) + 0.4 * valueNoise(q / 37.0, 23u);
          float dens = clamp(RURAL_DENSITY * smoothstep(0.25, 0.75, region) + crowd + 0.15 * road, 0.0, 1.0);
          vec3 lights = CITY_GLOW * glow + ${f(TOWN.peak)} * beads;
          lights += scatter(q, ur, wl, wr, dens, ${f(VILLAGE.cell)}, ${f(VILLAGE.radius)}, ${f(VILLAGE.peak)}, 101u);
          lights += scatter(q, ur, wl, wr, dens * 0.65, ${f(TOWN.cell)}, ${f(TOWN.radius)}, ${f(TOWN.peak)}, 202u);
          return lights;
        }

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
              vec2 q = vec2(n.x, -n.z) * EARTH_R;
              float wl = t * uPixelAngle;
              float wr = wl / max(facing, 0.02);
              vec2 ur = dot(q, q) > 1e-6 ? normalize(q) : vec2(0.0, 1.0);
              float night = smoothstep(0.05, -0.1, muSun);
              emit = nightLights(q, ur, wl, wr) * night * uLights * toGround;
            }
          }
          gl_FragColor = vec4(toneMap(L * uExposure + emit), 1.0);
        }`,
    }),
  );
  mesh.renderOrder = -10;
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
    update({ camera, light, exposure, pixelRatio, heightPx, altM }) {
      mesh.position.copy(camera.position);
      stars.position.copy(camera.position);
      uniforms.uSunDir.value.fromArray(light.sunDir);
      uniforms.uMoonDir.value.fromArray(light.moonDir);
      uniforms.uExposure.value = exposure;
      uniforms.uHeight.value = Math.max(0.001, altM / 1000);
      uniforms.uLights.value = smoothstep(15000, 35000, altM);
      uniforms.uPixelAngle.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, heightPx);
      starUniforms.uLimit.value = light.starLimit;
      starUniforms.uTwinkle.value = light.twinkle;
      starUniforms.uPx.value = pixelRatio;
      starUniforms.uLimbSin.value = -Math.sin(light.dip);
    },
  };
}
