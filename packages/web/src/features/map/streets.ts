/** The streets of one frame (OpenStreetMap, ODbL 1.0), inside a byte budget. */
import { SETTINGS } from "../../lib/settings.js";
import { clipPolyline, lengthOf, type Rect } from "./geometry.js";
import type { StreetLayer } from "./layers.js";
import { framePath, parsePath, strokeWidth } from "./path.js";

/**
 * Each class's stroke width in mark units `u` (1 motorway … 6 residential): thinner than the other motorways (0.45 u)
 * and far thinner than the page's own line (0.7 u), so the streets read as ground and every mark stays on top.
 */
const STREET_W_U: Readonly<Record<number, number>> = { 1: 0.36, 2: 0.32, 3: 0.28, 4: 0.22, 5: 0.17, 6: 0.12 };
/**
 * The most bytes the streets may add to one map's markup (their path data and attributes). Classes are taken most
 * important first and a class that would pass the budget is left out WITH every class after it, so a map never shows
 * residential streets without its tertiaries. The zoomed maps (the place map, a radius) and the motorway's own map.
 *
 * Sized against the home, which embeds a located visitor's place map: the place-less home is measured at 241 487 B
 * against its 250 000 B bound (2.4.6), and a located one may carry at most this much more — ~11 KB gzip.
 */
export const STREETS_BYTES_ZOOMED = SETTINGS.mapStreetsBytesZoomed;
export const STREETS_BYTES_OVERVIEW = SETTINGS.mapStreetsBytesOverview;
/**
 * the most one map may weigh on the wire — its whole `<figure>`, gzip-compressed — on the largest page of
 * each type (a motorway, a busy exit, a large city, a main station). The measure: `web/test/map-budget-1114.test.ts`.
 */
export const MAP_GZIP_MAX = 60 * 1024;
/** A run shorter than this many mark units is not drawn (a stub at the frame's edge, a fraction of a pixel). */
const STREET_MIN_RUN_U = 0.4;
/** How many bytes of absolute path a class may bring per byte of budget left before it is not even parsed. */
const STREET_RAW_FACTOR = 4;

/**
 * The streets of a frame as SVG: one path per class, the most important drawn LAST (on top), each cut to the frame,
 * its stubs dropped, inside `budget` bytes. "" when nothing is drawn — no class, no line in the frame, or not even the
 * first class within the budget. `classes`: the classes drawn, most important first.
 */
export function streetsSvg(layer: StreetLayer | null | undefined, frame: Rect, u: number, budget: number): { readonly svg: string; readonly classes: readonly number[] } {
  if (layer === null || layer === undefined) return { svg: "", classes: [] };
  const parts: { cls: number; path: string }[] = [];
  let bytes = 0;
  for (const c of [...layer.classes].sort((a, b) => a.cls - b.cls)) {
    const k = STREET_W_U[c.cls];
    if (k === undefined) continue;
    // never parse what could not fit: absolute path data is at most a few times its relative form, so a class far over
    // the bytes left ends the list BEFORE it becomes points (the parse is what costs heap: ~80 B of points a byte)
    if (c.d.length > (budget - bytes) * STREET_RAW_FACTOR) break;
    const runs = parsePath(c.d)
      .flatMap((r) => clipPolyline(r.pts, frame))
      .filter((r) => lengthOf(r) >= u * STREET_MIN_RUN_U);
    const d = framePath(runs, u);
    if (d === "") continue;
    const path = `<path class="mwc-st mwc-st--${String(c.cls)}" d="${d}" stroke-width="${strokeWidth(u, k)}"/>`;
    // a class that does not fit ends the list: the classes after it are less important still
    if (bytes + path.length > budget) break;
    bytes += path.length;
    parts.push({ cls: c.cls, path });
  }
  return { svg: [...parts].reverse().map((p) => p.path).join(""), classes: parts.map((p) => p.cls) };
}
