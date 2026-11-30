import { cityLights, roadSegments, CAMPUS, cullNightLights, urbanGain, CITY_REACH_RADII, ROAD_REACH_KM } from '../core/night-lights.js';
import { KM_PER_UNIT } from '../core/ground-light.js';
import { RUNWAY } from './shared.js';

const CITY_DATA = cityLights();
const ROAD_DATA = roadSegments();
const CITY_MAX = CITY_DATA.length / 4;
const ROAD_MAX = ROAD_DATA.length / 4;
const VILLAGE = { cell: 1.6, radius: 0.28, peak: 0.5 };
const TOWN = { cell: 5.5, radius: 0.75, peak: 0.75 };
const STREET = { cell: 0.08, radius: 0.012, share: 0.6 };
const BLOCK = { cell: 0.35, radius: 0.04, share: 0.4 };
const URBAN_PEAK = 1.8;
const URBAN_LED = 0.33;
const RURAL_LED = 0.25;
const RURAL_DENSITY = 0.32;
const ROAD_HALF_WIDTH = 1.5;
const ROAD_SPACING = 4;
const ROAD_LIT = 0.6;
const SIZE = { b0: 0.2, b3: 1.6, r0: 0.6, r1: 0.8 };
const POINT_PX = 3;
const SIZE_MEAN = (() => {
  let s = 0;
  for (let i = 0; i < 1000; i++) {
    const u = (i + 0.5) / 1000;
    s += (SIZE.b0 + SIZE.b3 * u ** 3) * (SIZE.r0 + SIZE.r1 * u) ** 2;
  }
  return s / 1000;
})();
const urbanPeak = (o) => (URBAN_PEAK * o.share) / (SIZE_MEAN * Math.PI * (o.radius / o.cell) ** 2);
const RUNWAY_KM = {
  east: RUNWAY.halfWidth * KM_PER_UNIT,
  south: -RUNWAY.zNear * KM_PER_UNIT,
  north: -RUNWAY.zFar * KM_PER_UNIT,
};

const f = (v) => {
  const s = Number(v).toPrecision(9);
  return /[.e]/.test(s) ? s : `${s}.0`;
};

export const NIGHT_LIGHTS_GLSL = `
  uniform vec4 uCities[${CITY_MAX}];
  uniform vec4 uRoads[${ROAD_MAX}];
  uniform int uCityCount, uRoadCount;
  uniform float uUrban;
  const vec3 SODIUM = vec3(1.0, 0.4, 0.09);
  const vec3 LED = vec3(1.0, 0.8, 0.58);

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

  vec3 light(vec2 d, vec2 ur, float wl, float wr, float r, float u, float tint, float led) {
    float bright = ${f(SIZE.b0)} + ${f(SIZE.b3)} * u * u * u;
    float radius = min(r * (${f(SIZE.r0)} + ${f(SIZE.r1)} * u), ${f(POINT_PX)} * wl);
    return mix(SODIUM, LED, step(1.0 - led, tint)) * bright * blurred(d, ur, wl, wr, radius);
  }

  vec3 scatter(vec2 q, vec2 ur, float wl, float wr, float dens, float cell, float r, float peak, float led, uint salt) {
    float rm = min(r, ${f(POINT_PX)} * wl);
    vec3 mean = mix(SODIUM, LED, led) * ${f(SIZE_MEAN)} * dens * ${f(Math.PI)} * rm * rm / (cell * cell);
    float far = smoothstep(0.35, 0.8, wr / cell);
    if (far >= 1.0 || dens <= 0.0) return peak * mean;
    ivec2 base = ivec2(floor(q / cell - 0.5));
    vec3 sum = vec3(0.0);
    for (int j = 0; j < 2; j++) {
      for (int i = 0; i < 2; i++) {
        ivec2 c = base + ivec2(i, j);
        uint h = cellHash(c, salt);
        if (toUnit(h) >= dens) continue;
        uint h2 = pcg(h);
        vec2 at = (vec2(c) + 0.2 + 0.6 * vec2(toUnit(h2), toUnit(pcg(h2)))) * cell;
        sum += light(q - at, ur, wl, wr, r, toUnit(pcg(h2 + 1u)), toUnit(pcg(h2 + 2u)), led);
      }
    }
    return peak * mix(sum, mean, far);
  }

  float campus(vec2 q) {
    vec2 d = max(vec2(abs(q.x) - ${f(RUNWAY_KM.east)}, max(${f(RUNWAY_KM.south)} - q.y, q.y - ${f(RUNWAY_KM.north)})), 0.0);
    return mix(${f(CAMPUS.share)}, 1.0, smoothstep(${f(CAMPUS.radiusKm - 0.4)}, ${f(CAMPUS.radiusKm)}, length(d)));
  }

  vec3 nightLights(vec2 q, vec2 ur, float wl, float wr, float flatness) {
    if (flatness <= 0.0) return vec3(0.0);
    float urban = 0.0;
    float crowd = 0.0;
    for (int i = 0; i < ${CITY_MAX}; i++) {
      if (i >= uCityCount) break;
      vec4 c = uCities[i];
      vec2 d = q - c.xy;
      float reach = ${f(CITY_REACH_RADII)} * c.z + wr;
      if (dot(d, d) > reach * reach) continue;
      urban += c.w * (blurred(d, ur, wl, wr, c.z) + 0.22 * blurred(d, ur, wl, wr, 2.6 * c.z));
      crowd += 0.8 * exp(-length(d) / (2.5 * c.z));
    }
    urban *= mix(0.45 + 1.1 * valueNoise(q / 3.5, 37u), 1.0, smoothstep(1.5, 4.0, wr));

    float road = 0.0;
    vec3 beads = vec3(0.0);
    for (int i = 0; i < ${ROAD_MAX}; i++) {
      if (i >= uRoadCount) break;
      vec4 s = uRoads[i];
      vec2 ab = s.zw - s.xy;
      float len = length(ab);
      vec2 dir = ab / len;
      vec2 nrm = vec2(-dir.y, dir.x);
      vec2 ap = q - s.xy;
      float along = dot(ap, dir);
      float reach = ${f(ROAD_REACH_KM)} + 0.5 * wr;
      if (abs(dot(ap, nrm)) > reach || along < -reach || along > len + reach) continue;
      uint leg = pcg(floatBitsToUint(s.x) ^ pcg(floatBitsToUint(s.y) ^ pcg(floatBitsToUint(s.z) ^ pcg(floatBitsToUint(s.w)))));
      vec2 d = ap - dir * clamp(along, 0.0, len);
      float wa = dot(nrm, ur) * wr;
      float wc = (nrm.x * ur.y - nrm.y * ur.x) * wl;
      float s2 = ${f(ROAD_HALF_WIDTH * ROAD_HALF_WIDTH)} + 0.25 * (wa * wa + wc * wc);
      road = max(road, ${f(ROAD_HALF_WIDTH)} * inversesqrt(s2) * exp(-dot(d, d) / s2));
      float k0 = floor(along / ${f(ROAD_SPACING)});
      for (int k = -1; k <= 1; k++) {
        float kk = k0 + float(k);
        if (kk < 0.0 || kk * ${f(ROAD_SPACING)} > len) continue;
        uint h = pcg(leg + uint(kk) + 7u);
        if (toUnit(h) >= ${f(ROAD_LIT)}) continue;
        uint h2 = pcg(h);
        vec2 at = s.xy + dir * ((kk + toUnit(h2)) * ${f(ROAD_SPACING)}) + nrm * (toUnit(pcg(h2)) - 0.5) * 1.6;
        beads += light(q - at, ur, wl, wr, ${f(TOWN.radius)}, toUnit(pcg(h2 + 1u)), toUnit(pcg(h2 + 2u)), ${f(RURAL_LED)});
      }
    }

    float keep = campus(q);
    float region = 0.6 * valueNoise(q / 140.0, 11u) + 0.4 * valueNoise(q / 37.0, 23u);
    float dens = clamp(${f(RURAL_DENSITY)} * smoothstep(0.25, 0.75, region) + crowd + 0.15 * road, 0.0, 1.0) * keep;
    float urbanDens = clamp(urban / ${f(URBAN_PEAK)}, 0.0, 1.0) * keep;
    vec3 lights = ${f(TOWN.peak)} * beads * keep;
    lights += uUrban * scatter(q, ur, wl, wr, urbanDens, ${f(STREET.cell)}, ${f(STREET.radius)}, ${f(urbanPeak(STREET))}, ${f(URBAN_LED)}, 303u);
    lights += uUrban * scatter(q, ur, wl, wr, urbanDens, ${f(BLOCK.cell)}, ${f(BLOCK.radius)}, ${f(urbanPeak(BLOCK))}, ${f(URBAN_LED)}, 404u);
    lights += scatter(q, ur, wl, wr, dens, ${f(VILLAGE.cell)}, ${f(VILLAGE.radius)}, ${f(VILLAGE.peak)}, ${f(RURAL_LED)}, 101u);
    lights += scatter(q, ur, wl, wr, dens * 0.65, ${f(TOWN.cell)}, ${f(TOWN.radius)}, ${f(TOWN.peak)}, ${f(RURAL_LED)}, 202u);
    return lights * flatness;
  }
`;

export function createNightLights() {
  const source = { cities: CITY_DATA, roads: ROAD_DATA };
  const uniforms = {
    uCities: { value: new Float32Array(CITY_DATA) },
    uRoads: { value: new Float32Array(ROAD_DATA) },
    uCityCount: { value: CITY_MAX },
    uRoadCount: { value: ROAD_MAX },
    uUrban: { value: 1 },
  };
  const out = { cities: uniforms.uCities.value, roads: uniforms.uRoads.value };
  return {
    uniforms,
    cull(eastKm, northKm, reachKm) {
      cullNightLights(source, eastKm, northKm, reachKm, out);
      uniforms.uCityCount.value = out.cityCount;
      uniforms.uRoadCount.value = out.roadCount;
    },
    setAltitude(altM, ground) {
      uniforms.uUrban.value = urbanGain(altM, ground);
    },
  };
}
