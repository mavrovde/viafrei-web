/** Where a position stands on the site's maps: the VG2500 asset's plane, ETRS89 / UTM zone 32N, 1 unit = 1 km, y pointing south. */
import { VG2500 } from "../../generated/vg2500.js";
import type { Pt } from "./geometry.js";

const A = 6_378_137;
const F = 1 / 298.257222101;
const K0 = 0.9996;
const LON0 = (9 * Math.PI) / 180;
const E2 = F * (2 - F);
const EP2 = E2 / (1 - E2);

/** WGS84/ETRS89 degrees → UTM 32N metres (Snyder's series; sub-metre over Germany, far below the asset's 1.2 km). */
export function utm32(lat: number, lon: number): { readonly e: number; readonly n: number } {
  const phi = (lat * Math.PI) / 180;
  const lam = (lon * Math.PI) / 180;
  const sin = Math.sin(phi);
  const cos = Math.cos(phi);
  const tan = Math.tan(phi);
  const N = A / Math.sqrt(1 - E2 * sin * sin);
  const T = tan * tan;
  const C = EP2 * cos * cos;
  const Aa = (lam - LON0) * cos;
  const e4 = E2 * E2;
  const e6 = e4 * E2;
  const M =
    A *
    ((1 - E2 / 4 - (3 * e4) / 64 - (5 * e6) / 256) * phi -
      ((3 * E2) / 8 + (3 * e4) / 32 + (45 * e6) / 1024) * Math.sin(2 * phi) +
      ((15 * e4) / 256 + (45 * e6) / 1024) * Math.sin(4 * phi) -
      ((35 * e6) / 3072) * Math.sin(6 * phi));
  const e = K0 * N * (Aa + ((1 - T + C) * Aa ** 3) / 6 + ((5 - 18 * T + T * T + 72 * C - 58 * EP2) * Aa ** 5) / 120) + 500_000;
  const n = K0 * (M + N * tan * ((Aa * Aa) / 2 + ((5 - T + 9 * C + 4 * C * C) * Aa ** 4) / 24 + ((61 - 58 * T + T * T + 600 * C - 330 * EP2) * Aa ** 6) / 720));
  return { e, n };
}

/** A position in the asset's frame, whose origin is `VG2500.originEKm`/`originNKm`. */
export function frameOf(lat: number, lon: number): Pt {
  const p = utm32(lat, lon);
  return { x: p.e / 1000 - VG2500.originEKm, y: VG2500.originNKm - p.n / 1000 };
}
