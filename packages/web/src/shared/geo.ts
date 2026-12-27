/** Distances on the earth. */
export type Point = { readonly lat: number; readonly lon: number };

/** The eighth of the compass `to` lies in, seen from `from`: 0 north, then clockwise to 7. */
export function compassEighth(from: Point, to: Point): number {
  const dx = (to.lon - from.lon) * Math.cos((from.lat * Math.PI) / 180);
  const deg = ((Math.atan2(dx, to.lat - from.lat) * 180) / Math.PI + 360) % 360;
  return Math.round(deg / 45) % 8;
}

const EARTH_RADIUS_M = 6_371_000;
const RAD = Math.PI / 180;

/** The great-circle metres between two points. */
export function metresBetween(a: Point, b: Point): number {
  const dLat = (b.lat - a.lat) * RAD;
  const dLon = (b.lon - a.lon) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}
