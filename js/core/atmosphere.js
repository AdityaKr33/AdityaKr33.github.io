export const EARTH_RADIUS_M = 6371000;
export const ATMOSPHERE_TOP_M = 100000;
export const RAYLEIGH_SCATTERING = [5.802e-6, 13.558e-6, 33.1e-6];
export const RAYLEIGH_SCALE_HEIGHT_M = 8000;
export const MIE_SCATTERING = 3.996e-6;
export const MIE_ABSORPTION = 4.4e-6;
export const MIE_SCALE_HEIGHT_M = 1200;
export const MIE_G = 0.8;
export const OZONE_ABSORPTION = [0.65e-6, 1.881e-6, 0.085e-6];
export const OZONE_CENTER_M = 25000;
export const OZONE_HALF_WIDTH_M = 15000;
export const SUN_ANGULAR_RADIUS = 0.004653;

const R = EARTH_RADIUS_M;
const TOP = EARTH_RADIUS_M + ATMOSPHERE_TOP_M;

export function horizonDip(altM) {
  return altM > 0 ? Math.acos(R / (R + altM)) : 0;
}

const radiusAt = (altM) => R + Math.min(Math.max(altM, 0), ATMOSPHERE_TOP_M);

function hitsGround(r, mu) {
  return mu < 0 && r * r * (mu * mu - 1) + R * R >= 0;
}
function distanceToGround(r, mu) {
  return -r * mu - Math.sqrt(Math.max(0, r * r * (mu * mu - 1) + R * R));
}
function distanceToTop(r, mu) {
  return Math.max(0, -r * mu + Math.sqrt(Math.max(0, r * r * (mu * mu - 1) + TOP * TOP)));
}

function extinction(h, out) {
  const rayleigh = Math.exp(-h / RAYLEIGH_SCALE_HEIGHT_M);
  const mie = Math.exp(-h / MIE_SCALE_HEIGHT_M);
  const ozone = Math.max(0, 1 - Math.abs(h - OZONE_CENTER_M) / OZONE_HALF_WIDTH_M);
  for (let i = 0; i < 3; i++) {
    out[i] = RAYLEIGH_SCATTERING[i] * rayleigh + (MIE_SCATTERING + MIE_ABSORPTION) * mie + OZONE_ABSORPTION[i] * ozone;
  }
  return out;
}

function opticalDepth(r, mu, distance, steps) {
  const sum = [0, 0, 0];
  const ext = [0, 0, 0];
  const dt = distance / steps;
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) * dt;
    extinction(Math.sqrt(r * r + t * t + 2 * r * mu * t) - R, ext);
    sum[0] += ext[0] * dt;
    sum[1] += ext[1] * dt;
    sum[2] += ext[2] * dt;
  }
  return sum;
}

function transmittanceFrom(r, mu, steps) {
  if (hitsGround(r, mu)) return [0, 0, 0];
  const od = opticalDepth(r, mu, distanceToTop(r, mu), steps);
  return [Math.exp(-od[0]), Math.exp(-od[1]), Math.exp(-od[2])];
}

export function transmittanceToSpace(altM, mu) {
  return transmittanceFrom(radiusAt(altM), mu, 40);
}

const rayleighPhase = (c) => (3 / (16 * Math.PI)) * (1 + c * c);
function miePhase(c) {
  const g = MIE_G;
  const g2 = g * g;
  return ((3 / (8 * Math.PI)) * ((1 - g2) * (1 + c * c))) / ((2 + g2) * Math.pow(1 + g2 - 2 * g * c, 1.5));
}

export const TRANSMITTANCE_SIZE = [256, 64];
export const MULTI_SCATTER_SIZE = [32, 32];
export const MULTI_SCATTER_DIRECTIONS = 64;
export const MULTI_SCATTER_STEPS = 20;
const H_ATMO = Math.sqrt(TOP * TOP - R * R);

function sampleTable(table, [w, h], u, v, out) {
  const x = Math.min(w - 1, Math.max(0, u * w - 0.5));
  const y = Math.min(h - 1, Math.max(0, v * h - 0.5));
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(w - 1, x0 + 1);
  const y1 = Math.min(h - 1, y0 + 1);
  const fx = x - x0;
  const fy = y - y0;
  for (let k = 0; k < 3; k++) {
    const a = table[(y0 * w + x0) * 3 + k] * (1 - fx) + table[(y0 * w + x1) * 3 + k] * fx;
    const b = table[(y1 * w + x0) * 3 + k] * (1 - fx) + table[(y1 * w + x1) * 3 + k] * fx;
    out[k] = a * (1 - fy) + b * fy;
  }
  return out;
}
const unitToUv = (x, size) => (0.5 + Math.min(1, Math.max(0, x)) * (size - 1)) / size;

let transmittanceTable = null;
function buildTransmittanceTable() {
  const [w, h] = TRANSMITTANCE_SIZE;
  const table = new Float32Array(w * h * 3);
  for (let j = 0; j < h; j++) {
    const rho = (H_ATMO * j) / (h - 1);
    const r = Math.sqrt(rho * rho + R * R);
    const dMin = TOP - r;
    const dMax = rho + H_ATMO;
    for (let i = 0; i < w; i++) {
      const d = dMin + (i / (w - 1)) * (dMax - dMin);
      const mu = d <= 0 ? 1 : Math.min(1, Math.max(-1, (H_ATMO * H_ATMO - rho * rho - d * d) / (2 * r * d)));
      const od = opticalDepth(r, mu, d, 40);
      for (let k = 0; k < 3; k++) table[(j * w + i) * 3 + k] = Math.exp(-od[k]);
    }
  }
  return table;
}
function sampleTransmittance(r, mu, out) {
  if (hitsGround(r, mu)) { out[0] = out[1] = out[2] = 0; return out; }
  transmittanceTable ??= buildTransmittanceTable();
  const rho = Math.sqrt(Math.max(0, r * r - R * R));
  const dMin = TOP - r;
  const dMax = rho + H_ATMO;
  const x = (distanceToTop(r, mu) - dMin) / Math.max(1e-9, dMax - dMin);
  return sampleTable(transmittanceTable, TRANSMITTANCE_SIZE, unitToUv(x, TRANSMITTANCE_SIZE[0]), unitToUv(rho / H_ATMO, TRANSMITTANCE_SIZE[1]), out);
}

export function sphereDirection(i, n) {
  const y = 1 - (2 * (i + 0.5)) / n;
  const r = Math.sqrt(Math.max(0, 1 - y * y));
  const phi = i * 2.399963229728653;
  return [r * Math.cos(phi), y, r * Math.sin(phi)];
}

export const MS_TWILIGHT = [-0.35, 0.15];
export const MS_TWILIGHT_SHARE = 0.6;
const MS_LOW = (1 - MS_TWILIGHT_SHARE) / 2;
const MS_HIGH = 1 - MS_LOW;
export function msSunMu(x) {
  const [a, b] = MS_TWILIGHT;
  if (x < MS_LOW) return -1 + (x / MS_LOW) * (a + 1);
  if (x <= MS_HIGH) return a + ((x - MS_LOW) / (MS_HIGH - MS_LOW)) * (b - a);
  return b + ((x - MS_HIGH) / (1 - MS_HIGH)) * (1 - b);
}
export function msSunU(mu) {
  const [a, b] = MS_TWILIGHT;
  if (mu < a) return ((mu + 1) / (a + 1)) * MS_LOW;
  if (mu <= b) return MS_LOW + ((mu - a) / (b - a)) * (MS_HIGH - MS_LOW);
  return MS_HIGH + ((mu - b) / (1 - b)) * (1 - MS_HIGH);
}
const MS_FLOOR = 1e-30;
export const MULTI_SCATTER_LIFT = { peak: [2.8, 3.2, 3.6], depth: 0.13, width: 0.12 };
export function multiScatterLift(muSun, k) {
  const z = (-muSun - MULTI_SCATTER_LIFT.depth) / MULTI_SCATTER_LIFT.width;
  return 1 + (MULTI_SCATTER_LIFT.peak[k] - 1) * Math.exp(-z * z);
}

let defaultMultiScatter = null;
export function buildMultiScatter({ sunSize = MULTI_SCATTER_SIZE[0], heightSize = MULTI_SCATTER_SIZE[1] } = {}) {
  const [w, h] = [sunSize, heightSize];
  const table = new Float32Array(w * h * 3);
  const dirs = Array.from({ length: MULTI_SCATTER_DIRECTIONS }, (_, i) => sphereDirection(i, MULTI_SCATTER_DIRECTIONS));
  const ext = [0, 0, 0];
  const sun = [0, 0, 0];
  const t3 = [0, 0, 0];
  const iso = 1 / (4 * Math.PI);
  for (let j = 0; j < h; j++) {
    const height = (j / (h - 1)) * ATMOSPHERE_TOP_M;
    const r = R + height;
    for (let i = 0; i < w; i++) {
      const muSun = msSunMu(i / (w - 1));
      sun[0] = Math.sqrt(Math.max(0, 1 - muSun * muSun)); sun[1] = muSun; sun[2] = 0;
      const L2 = [0, 0, 0];
      const F = [0, 0, 0];
      for (const d of dirs) {
        const mu = d[1];
        const dist = hitsGround(r, mu) ? distanceToGround(r, mu) : distanceToTop(r, mu);
        if (!(dist > 0)) continue;
        const dt = dist / MULTI_SCATTER_STEPS;
        const depth = [0, 0, 0];
        for (let s = 0; s < MULTI_SCATTER_STEPS; s++) {
          const t = (s + 0.5) * dt;
          const px = d[0] * t;
          const py = r + d[1] * t;
          const pz = d[2] * t;
          const rp = Math.sqrt(px * px + py * py + pz * pz);
          const hp = rp - R;
          extinction(hp, ext);
          const rayleigh = Math.exp(-hp / RAYLEIGH_SCALE_HEIGHT_M);
          const mie = Math.exp(-hp / MIE_SCALE_HEIGHT_M);
          sampleTransmittance(rp, (px * sun[0] + py * sun[1] + pz * sun[2]) / rp, t3);
          for (let k = 0; k < 3; k++) {
            const view = Math.exp(-(depth[k] + ext[k] * dt * 0.5));
            const scatter = RAYLEIGH_SCATTERING[k] * rayleigh + MIE_SCATTERING * mie;
            F[k] += (view * scatter * dt) / MULTI_SCATTER_DIRECTIONS;
            L2[k] += (view * scatter * t3[k] * iso * dt) / MULTI_SCATTER_DIRECTIONS;
            depth[k] += ext[k] * dt;
          }
        }
      }
      for (let k = 0; k < 3; k++) {
        const value = L2[k] / (1 - F[k]);
        table[(j * w + i) * 3 + k] = Math.log(Math.max(value, MS_FLOOR));
      }
    }
  }
  return { table, size: [w, h] };
}
function sampleMultiScatter(ms, height, muSun, out) {
  const [w, h] = ms.size;
  sampleTable(ms.table, ms.size, unitToUv(msSunU(muSun), w), unitToUv(height / ATMOSPHERE_TOP_M, h), out);
  for (let k = 0; k < 3; k++) out[k] = Math.exp(out[k]) * multiScatterLift(muSun, k);
  return out;
}

export function skyRadiance(altM, viewDir, sunDir, steps = 32, { multiScatter } = {}) {
  const msTable = multiScatter ?? (defaultMultiScatter ??= buildMultiScatter());
  const r = radiusAt(altM);
  const mu = viewDir[1];
  const distance = hitsGround(r, mu) ? distanceToGround(r, mu) : distanceToTop(r, mu);
  const out = [0, 0, 0];
  if (!(distance > 0)) return out;
  const cosTheta = viewDir[0] * sunDir[0] + viewDir[1] * sunDir[1] + viewDir[2] * sunDir[2];
  const pr = rayleighPhase(cosTheta);
  const pm = miePhase(cosTheta);
  const dt = distance / steps;
  const ext = [0, 0, 0];
  const depth = [0, 0, 0];
  const sun = [0, 0, 0];
  const ms = [0, 0, 0];
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) * dt;
    const px = viewDir[0] * t;
    const py = r + viewDir[1] * t;
    const pz = viewDir[2] * t;
    const rp = Math.sqrt(px * px + py * py + pz * pz);
    const h = rp - R;
    extinction(h, ext);
    const muSun = (px * sunDir[0] + py * sunDir[1] + pz * sunDir[2]) / rp;
    sampleTransmittance(rp, muSun, sun);
    sampleMultiScatter(msTable, h, muSun, ms);
    const rayleigh = Math.exp(-h / RAYLEIGH_SCALE_HEIGHT_M);
    const mie = Math.exp(-h / MIE_SCALE_HEIGHT_M);
    for (let k = 0; k < 3; k++) {
      const view = Math.exp(-(depth[k] + ext[k] * dt * 0.5));
      const once = sun[k] * (RAYLEIGH_SCATTERING[k] * rayleigh * pr + MIE_SCATTERING * mie * pm);
      const many = ms[k] * (RAYLEIGH_SCATTERING[k] * rayleigh + MIE_SCATTERING * mie);
      out[k] += view * (once + many) * dt;
      depth[k] += ext[k] * dt;
    }
  }
  return out;
}

const azimuth = (d) => Math.atan2(d[0], -d[2]);
function horizonAngles(altM) {
  const r = R + Math.max(1, altM);
  const beta = Math.acos(Math.sqrt(r * r - R * R) / r);
  return { beta, horizonZenith: Math.PI - beta };
}

export function skyViewUv(viewDir, sunDir, altM) {
  const { beta, horizonZenith } = horizonAngles(altM);
  const v = Math.acos(Math.min(1, Math.max(-1, viewDir[1])));
  let a = Math.abs(azimuth(viewDir) - azimuth(sunDir)) % (2 * Math.PI);
  if (a > Math.PI) a = 2 * Math.PI - a;
  const y = v < horizonZenith
    ? 0.5 * (1 - Math.sqrt(1 - v / horizonZenith))
    : 0.5 + 0.5 * Math.sqrt((v - horizonZenith) / beta);
  return [Math.sqrt(a / Math.PI), Math.min(1, Math.max(0, y))];
}

export function skyViewDir(uv, sunDir, altM) {
  const { beta, horizonZenith } = horizonAngles(altM);
  const [x, y] = uv;
  const v = y < 0.5 ? horizonZenith * (1 - (1 - 2 * y) ** 2) : horizonZenith + beta * (2 * y - 1) ** 2;
  const az = azimuth(sunDir) + x * x * Math.PI;
  const s = Math.sin(v);
  return [Math.sin(az) * s, Math.cos(v), -Math.cos(az) * s];
}

export const luminance = (rgb) => 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];

export function acesFilm(x) {
  const y = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
  return Math.min(1, Math.max(0, y));
}

export function toneMapColor(rgb, exposure) {
  const c = rgb.map((x) => Math.max(0, x * exposure));
  const l = luminance(c);
  if (!(l > 0)) return [0, 0, 0];
  let m = c.map((x) => (x * acesFilm(l)) / l);
  const peak = Math.max(m[0], m[1], m[2]);
  if (peak > 1) m = m.map((x) => x / peak);
  const t = Math.min(1, Math.max(0, (Math.log2(l) - 1) / 4));
  const w = t * t * (3 - 2 * t);
  return m.map((x) => x + (1 - x) * w);
}
