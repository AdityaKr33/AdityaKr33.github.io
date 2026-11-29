// Route height (scene units) → altitude in metres: 0 on the runway, 11.8 km at cruise, 100 km at the end.
export function altitudeMeters(y) {
  if (y <= 2.2) return 0;
  if (y <= 252) return ((y - 2.2) / (252 - 2.2)) * 11800;
  const t = Math.min(1, (y - 252) / (860 - 252));
  return 11800 * Math.pow(100000 / 11800, t);
}
