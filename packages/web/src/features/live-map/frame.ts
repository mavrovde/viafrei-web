/** The part of Germany a live map shows. */
import { VG2500 } from "../../generated/vg2500.js";
import { isNum } from "../../shared/json.js";
import type { Box } from "../map/geometry.js";
import { frameOf } from "../map/projection.js";
import { LIVE_MAP_CROP_PAD, LIVE_MAP_FRAME_MARGIN_KM, LIVE_MAP_MIN_SIDE_KM } from "./rules.js";

/**
 * The frame around points: their box with a margin, no side shorter than the least, in Germany's aspect and never
 * wider than Germany (a road across the whole country is the national frame). Null with no point.
 */
export function liveFrameOf(points: readonly { readonly lat: number | null; readonly lon: number | null }[]): Box | null {
  const ps = points.flatMap(({ lat, lon }) => (isNum(lat) && isNum(lon) ? [frameOf(lat, lon)] : []));
  if (ps.length === 0) return null;
  const [x0, x1] = [Math.min(...ps.map((p) => p.x)), Math.max(...ps.map((p) => p.x))];
  const [y0, y1] = [Math.min(...ps.map((p) => p.y)), Math.max(...ps.map((p) => p.y))];
  const margin = 2 * Math.max(x1 - x0, y1 - y0, LIVE_MAP_MIN_SIDE_KM) * LIVE_MAP_CROP_PAD;
  const w = Math.max(x1 - x0, LIVE_MAP_MIN_SIDE_KM) + margin;
  const h = Math.max(y1 - y0, LIVE_MAP_MIN_SIDE_KM) + margin;
  const aspect = VG2500.height / VG2500.width;
  const fit = h / w > aspect ? { w: h / aspect, h } : { w, h: w * aspect };
  const size = fit.w > VG2500.width ? { w: VG2500.width, h: VG2500.height } : fit;
  return { x: (x0 + x1) / 2 - size.w / 2, y: (y0 + y1) / 2 - size.h / 2, ...size };
}

/** Whether a path has a vertex inside the frame widened by the margin: the roads a cropped map draws. */
export function pathInFrame(d: string, f: Box): boolean {
  const m = LIVE_MAP_FRAME_MARGIN_KM;
  return [...d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/gu)].some((p) => {
    const [x, y] = [Number(p[1]), Number(p[2])];
    return x >= f.x - m && x <= f.x + f.w + m && y >= f.y - m && y <= f.y + f.h + m;
  });
}
