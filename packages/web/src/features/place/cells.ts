/** Points and grid cells: a read shared by every point of a cell, and the distances of its rows from the page's own point. */
import { isObj, num } from "../../shared/json.js";

export type Point = { readonly lat: number; readonly lon: number };

export const pointAt = (x: Readonly<Record<string, unknown>>): Point | null => {
  const l = isObj(x["location"]) ? x["location"] : {};
  const lat = num(l["lat"]);
  const lon = num(l["lon"]);
  return lat === null || lon === null ? null : { lat, lon };
};

/** The point of a "lat,lon" text; null when it is none. */
export function pointOf(at: string): Point | null {
  const [lat, lon] = at.split(",").map(Number);
  return lat === undefined || lon === undefined || !Number.isFinite(lat) || !Number.isFinite(lon) ? null : { lat, lon };
}

/** The centre of the grid cell of `deg` degrees that `at` lies in. */
export function cellCentreOf(at: Point, deg: number): Point {
  const centre = (v: number): number => Number(((Math.floor(v / deg) + 0.5) * deg).toFixed(4));
  return { lat: centre(at.lat), lon: centre(at.lon) };
}

export const atText = (p: Point): string => `${String(p.lat)},${String(p.lon)}`;

/**
 * Metres between two points on the WGS 84 ellipsoid (Vincenty's inverse formula), the distance the API measures and
 * rounds into `distanceM`: on every recorded answer, `Math.round` of it is the API's figure to the metre, so a row
 * read at a cell's centre is given the distance a read at the page's own point gives it.
 */
export function geodesicMetres(p: Point, q: Point): number {
  const a = 6_378_137;
  const f = 1 / 298.257223563;
  const b = a * (1 - f);
  const rad = Math.PI / 180;
  const L = (q.lon - p.lon) * rad;
  const U1 = Math.atan((1 - f) * Math.tan(p.lat * rad));
  const U2 = Math.atan((1 - f) * Math.tan(q.lat * rad));
  const [sU1, cU1, sU2, cU2] = [Math.sin(U1), Math.cos(U1), Math.sin(U2), Math.cos(U2)];
  let lambda = L;
  let sinS = 0;
  let cosS = 1;
  let sigma = 0;
  let cos2A = 1;
  let cos2M = 0;
  for (let i = 0; i < 200; i++) {
    const sinL = Math.sin(lambda);
    const cosL = Math.cos(lambda);
    sinS = Math.sqrt((cU2 * sinL) ** 2 + (cU1 * sU2 - sU1 * cU2 * cosL) ** 2);
    if (sinS === 0) return 0;
    cosS = sU1 * sU2 + cU1 * cU2 * cosL;
    sigma = Math.atan2(sinS, cosS);
    const sinA = (cU1 * cU2 * sinL) / sinS;
    cos2A = 1 - sinA * sinA;
    cos2M = cos2A === 0 ? 0 : cosS - (2 * sU1 * sU2) / cos2A;
    const C = (f / 16) * cos2A * (4 + f * (4 - 3 * cos2A));
    const prev = lambda;
    lambda = L + (1 - C) * f * sinA * (sigma + C * sinS * (cos2M + C * cosS * (-1 + 2 * cos2M * cos2M)));
    if (Math.abs(lambda - prev) < 1e-12) break;
  }
  const u2 = (cos2A * (a * a - b * b)) / (b * b);
  const A = 1 + (u2 / 16_384) * (4_096 + u2 * (-768 + u2 * (320 - 175 * u2)));
  const B = (u2 / 1_024) * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
  const dS = B * sinS * (cos2M + (B / 4) * (cosS * (-1 + 2 * cos2M * cos2M) - (B / 6) * cos2M * (-3 + 4 * sinS * sinS) * (-3 + 4 * cos2M * cos2M)));
  return b * A * (sigma - dS);
}
