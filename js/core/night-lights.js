export const ORIGIN = { lat: 13.0219, lon: 77.5671 };
const EARTH_RADIUS_KM = 6371;
const D = Math.PI / 180;

const CITY_RADIUS_KM = 3.3;
const CITY_PEAK = 1.0;
const CITY_PEAK_EXPONENT = 0.12;

export const CITIES = [
  ['Bengaluru', 12.972, 77.594, 13],
  ['Mumbai', 19.076, 72.878, 21],
  ['Chennai', 13.083, 80.271, 11.5],
  ['Hyderabad', 17.385, 78.487, 10.5],
  ['Pune', 18.52, 73.857, 7.2],
  ['Nagpur', 21.146, 79.088, 2.9],
  ['Coimbatore', 11.017, 76.956, 2.2],
  ['Kochi', 9.931, 76.267, 2.1],
  ['Visakhapatnam', 17.687, 83.219, 2.0],
  ['Kozhikode', 11.259, 75.78, 2.0],
  ['Thiruvananthapuram', 8.524, 76.937, 1.7],
  ['Nashik', 20.0, 73.79, 1.6],
  ['Madurai', 9.925, 78.12, 1.5],
  ['Vijayawada', 16.506, 80.648, 1.5],
  ['Aurangabad', 19.876, 75.343, 1.2],
  ['Mysuru', 12.296, 76.639, 1.2],
  ['Raipur', 21.251, 81.63, 1.2],
  ['Tiruchirappalli', 10.79, 78.705, 1.0],
  ['Solapur', 17.66, 75.906, 1.0],
  ['Hubballi-Dharwad', 15.365, 75.124, 1.0],
  ['Salem', 11.664, 78.146, 0.9],
  ['Thrissur', 10.527, 76.214, 0.9],
  ['Warangal', 17.969, 79.594, 0.8],
  ['Guntur', 16.307, 80.437, 0.75],
  ['Mangaluru', 12.914, 74.856, 0.7],
  ['Puducherry', 11.934, 79.83, 0.7],
  ['Kolhapur', 16.705, 74.243, 0.6],
  ['Belagavi', 15.85, 74.498, 0.6],
  ['Kalaburagi', 17.33, 76.834, 0.6],
  ['Nellore', 14.443, 79.987, 0.6],
  ['Nanded', 19.138, 77.321, 0.55],
  ['Kurnool', 15.828, 78.037, 0.5],
  ['Tirupati', 13.629, 79.419, 0.5],
  ['Vellore', 12.917, 79.133, 0.5],
  ['Ballari', 15.139, 76.921, 0.5],
  ['Davanagere', 14.464, 75.922, 0.5],
  ['Rajahmundry', 17.0, 81.804, 0.5],
  ['Erode', 11.341, 77.717, 0.5],
  ['Panaji', 15.491, 73.828, 0.4],
  ['Latur', 18.409, 76.56, 0.4],
  ['Vijayapura', 16.83, 75.71, 0.4],
  ['Ahmednagar', 19.095, 74.749, 0.35],
  ['Anantapur', 14.682, 77.601, 0.35],
  ['Kadapa', 14.467, 78.824, 0.35],
  ['Nizamabad', 18.673, 78.094, 0.35],
  ['Tumakuru', 13.341, 77.101, 0.35],
  ['Hosur', 12.741, 77.825, 0.35],
  ['Shivamogga', 13.93, 75.568, 0.35],
  ['Karimnagar', 18.439, 79.129, 0.3],
  ['Khammam', 17.247, 80.151, 0.3],
  ['Ongole', 15.506, 80.049, 0.25],
  ['Raichur', 16.208, 77.346, 0.25],
  ['Hassan', 13.007, 76.096, 0.2],
  ['Chitradurga', 14.225, 76.398, 0.2],
  ['Hebbal', 13.0358, 77.597, 0.3],
  ['Yelahanka', 13.1007, 77.5963, 0.4],
  ['Kempegowda International Airport', 13.1986, 77.7066, 0.2],
  ['Whitefield', 12.9698, 77.75, 0.6],
  ['Electronic City', 12.8452, 77.6602, 0.4],
];

export const CAMPUS = { radiusKm: 1.5, share: 0.1 };
export const CITY_REACH_RADII = 8;
export const ROAD_REACH_KM = 6;
export const URBAN_GROUND_GAIN = 0.1;
export const URBAN_FULL_FROM_M = 12000;

export function urbanGain(altM, ground = URBAN_GROUND_GAIN) {
  const t = Math.min(1, Math.max(0, altM / URBAN_FULL_FROM_M));
  return t >= 1 ? 1 : ground + (1 - ground) * t * t * (3 - 2 * t);
}

export const ROADS = [
  ['Bengaluru', 'Anantapur', 'Kurnool', 'Hyderabad', 'Nizamabad', 'Nagpur'],
  ['Bengaluru', 'Tumakuru', 'Chitradurga', 'Davanagere', 'Hubballi-Dharwad', 'Belagavi', 'Kolhapur', 'Pune', 'Mumbai'],
  ['Bengaluru', 'Hosur', 'Vellore', 'Chennai'],
  ['Pune', 'Solapur', 'Hyderabad', 'Vijayawada'],
  ['Chennai', 'Nellore', 'Ongole', 'Guntur', 'Vijayawada', 'Rajahmundry', 'Visakhapatnam'],
  ['Hosur', 'Salem', 'Madurai'],
  ['Salem', 'Erode', 'Coimbatore', 'Thrissur', 'Kochi'],
  ['Mumbai', 'Panaji', 'Mangaluru', 'Kozhikode', 'Kochi', 'Thiruvananthapuram'],
  ['Bengaluru', 'Mysuru'],
  ['Bengaluru', 'Hassan', 'Mangaluru'],
  ['Hyderabad', 'Warangal'],
  ['Kurnool', 'Kadapa', 'Tirupati', 'Chennai'],
  ['Solapur', 'Vijayapura', 'Hubballi-Dharwad'],
  ['Hubballi-Dharwad', 'Ballari', 'Anantapur'],
  ['Pune', 'Ahmednagar', 'Aurangabad'],
  ['Mumbai', 'Nashik'],
  ['Nagpur', 'Raipur'],
  ['Chennai', 'Tiruchirappalli', 'Madurai'],
];

export function eastNorthKm(lat, lon, origin = ORIGIN) {
  const p = lat * D;
  const p0 = origin.lat * D;
  const dl = (lon - origin.lon) * D;
  const east = EARTH_RADIUS_KM * Math.cos(p) * Math.sin(dl);
  const north = EARTH_RADIUS_KM * (Math.sin(p) * Math.cos(p0) - Math.cos(p) * Math.sin(p0) * Math.cos(dl));
  return [east, north];
}

const placeOf = new Map(CITIES.map(([name, lat, lon]) => [name, eastNorthKm(lat, lon)]));

export function cityLights() {
  const out = new Float32Array(CITIES.length * 4);
  CITIES.forEach(([name, , , pop], i) => {
    const [e, n] = placeOf.get(name);
    out.set([e, n, CITY_RADIUS_KM * Math.sqrt(pop), CITY_PEAK * pop ** CITY_PEAK_EXPONENT], i * 4);
  });
  return out;
}

export function roadSegments() {
  const legs = [];
  for (const chain of ROADS) {
    for (let i = 1; i < chain.length; i++) legs.push(...placeOf.get(chain[i - 1]), ...placeOf.get(chain[i]));
  }
  return new Float32Array(legs);
}

function segmentDistance(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(ax + dx * t - px, ay + dy * t - py);
}

export function cullNightLights(source, eastKm, northKm, reachKm, out = { cities: new Float32Array(source.cities.length), roads: new Float32Array(source.roads.length) }) {
  let cities = 0;
  for (let i = 0; i < source.cities.length; i += 4) {
    const reach = reachKm + CITY_REACH_RADII * source.cities[i + 2];
    if (Math.hypot(source.cities[i] - eastKm, source.cities[i + 1] - northKm) <= reach) out.cities.set(source.cities.subarray(i, i + 4), 4 * cities++);
  }
  let roads = 0;
  for (let i = 0; i < source.roads.length; i += 4) {
    const r = source.roads;
    if (segmentDistance(eastKm, northKm, r[i], r[i + 1], r[i + 2], r[i + 3]) <= reachKm + ROAD_REACH_KM) out.roads.set(r.subarray(i, i + 4), 4 * roads++);
  }
  out.cityCount = cities;
  out.roadCount = roads;
  return out;
}
