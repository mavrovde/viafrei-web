/** The road map's geometry, in the frame's units (km): the road's runs, its frame or the radius's, the warned part of the line, the labels that fit. */
import type { BlockRead } from "../../blocks/common.js";
import { pathsOf } from "../../blocks/live-map.js";
import { type MapTown, OVERVIEW_LABELS_MAX, OVERVIEW_MIN_POPULATION } from "../../blocks/map-context.js";
import type { PageYou } from "../../blocks/motorway-you.js";
import { frameOf } from "../../blocks/state-map.js";
import { VG2500 } from "../../generated/vg2500.js";
import { arr, isObj, objOf } from "../../shared/json.js";

export const r1 = (n: number): string => String(Math.round(n * 10) / 10);

export type FramePoint = { readonly x: number; readonly y: number };

/**
 * M25 (today's page's `warnedRuns`): the road's line under each DWD warning in force, between the junctions its stretch
 * names (each end the line's point nearest its junction), as runs of the line's points — a single point a dot. The
 * warning's own point stands in for a warning with no stretch. Only the line's points are marked: never a warn cell.
 */
export function warnedPath(chains: readonly (readonly FramePoint[])[], warnings: BlockRead | null | undefined, shown: (p: FramePoint) => boolean = () => true): string {
  if (warnings === null || warnings === undefined || !isObj(warnings.data) || !Array.isArray(warnings.data["warnings"])) return "";
  const flat = chains.flat();
  if (flat.length === 0) return "";
  const nearest = (lat: unknown, lon: unknown): number | null => {
    if (typeof lat !== "number" || typeof lon !== "number") return null;
    const p = frameOf(lat, lon);
    let best = 0;
    flat.forEach((q, k) => {
      const b = flat[best]!;
      if ((q.x - p.x) ** 2 + (q.y - p.y) ** 2 < (b.x - p.x) ** 2 + (b.y - p.y) ** 2) best = k;
    });
    return best;
  };
  const warned = new Set<number>();
  for (const x of warnings.data["warnings"]) {
    if (!isObj(x) || !isObj(x["warning"]) || x["warning"]["inForce"] !== true) continue;
    const s = isObj(x["stretch"]) ? x["stretch"] : null;
    const a = s !== null && isObj(s["from"]) ? nearest(s["from"]["lat"], s["from"]["lon"]) : null;
    const b = s !== null && isObj(s["to"]) ? nearest(s["to"]["lat"], s["to"]["lon"]) : null;
    const at = isObj(x["location"]) ? nearest(x["location"]["lat"], x["location"]["lon"]) : null;
    const [lo, hi] = a !== null && b !== null ? [Math.min(a, b), Math.max(a, b)] : at !== null ? [at, at] : [null, null];
    if (lo === null || hi === null) continue;
    for (let k = lo; k <= hi; k += 1) warned.add(k);
  }
  if (warned.size === 0) return "";
  const out: string[] = [];
  let k = 0;
  for (const chain of chains) {
    let run: FramePoint[] = [];
    const flush = (): void => {
      if (run.length === 1) out.push(`M${r1(run[0]!.x)} ${r1(run[0]!.y)}h0`);
      else if (run.length > 1) out.push(`M${run.map((q) => `${r1(q.x)} ${r1(q.y)}`).join("L")}`);
      run = [];
    };
    for (const q of chain) {
      // in a radius's frame only the points it shows (today's `shown`), so the legend keys no mark off the map
      if (warned.has(k) && shown(q)) run.push(q);
      else flush();
      k += 1;
    }
    flush();
  }
  return out.join("");
}

/** The scale bar's length: the 1–2–5 step nearest below a fifth of the frame's width, km (today's `scaleKm`). */
export function scaleKm(widthKm: number): number {
  const target = widthKm / 5;
  const p = 10 ** Math.floor(Math.log10(target));
  const m = target / p;
  if (m >= 5) return 5 * p;
  return (m >= 2 ? 2 : 1) * p;
}

/** At most this many context labels on the road's map (today's `OVERVIEW_LABELS_MAX`). */
export const MAP_LABELS_MAX = OVERVIEW_LABELS_MAX;

type Rect = { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number };

const overlaps = (a: Rect, b: Rect): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

export const pointBox = (p: { readonly x: number; readonly y: number }, half: number): Rect => ({ x0: p.x - half, y0: p.y - half, x1: p.x + half, y1: p.y + half });

/**
 * The jams' delay labels that may be printed (the digest's `placeDelayLabels`, 2.1.16, #716 F3; prod 0.11.7 draws them):
 * taken LARGEST DELAY FIRST (then north to south, then west to east, so a tie never depends on the input's order), and
 * a label whose box — `DELAY_CHAR_EM` of the font size per character, one font size high, `DELAY_PAD_EM` around it —
 * would overlap one already taken is left out; its jam keeps its mark and its row. Frame units throughout.
 */
const DELAY_CHAR_EM = 0.6;

const DELAY_PAD_EM = 0.25;

type DelayLabel = { readonly x: number; readonly y: number; readonly text: string; readonly box: Rect };

export function placeDelayLabels(marks: readonly { readonly x: number; readonly y: number; readonly delayMin: number }[], text: (m: number) => string, u: number): DelayLabel[] {
  const size = u * 1.9;
  const pad = size * DELAY_PAD_EM;
  const order = [...marks].sort((a, b) => b.delayMin - a.delayMin || a.y - b.y || a.x - b.x);
  const taken: DelayLabel[] = [];
  for (const m of order) {
    const t = text(m.delayMin);
    const x = m.x + u * 1.6;
    const y = m.y + u * 0.6;
    // the baseline is at y: the glyphs stand above it
    const box = { x0: x - pad, y0: y - size - pad, x1: x + t.length * size * DELAY_CHAR_EM + pad, y1: y + pad };
    if (taken.some((b) => overlaps(box, b.box))) continue;
    taken.push({ x, y, text: t, box });
  }
  return taken;
}

/** The other motorways' runs (the lines read), by road, this road left out: the context's network. */
export function networkOf(lines: BlockRead, road: string): ReadonlyMap<string, readonly (readonly FramePoint[])[]> {
  const out = new Map<string, readonly (readonly FramePoint[])[]>();
  for (const [r, d] of pathsOf(lines.data)) if (r !== road && d !== "") out.set(r, chainsOfPath(d));
  return out;
}

/**
 * The towns of `getMapTowns` (GN250 Gemeinden, the largest first, as GeoJSON points) in the map's frame. The answer
 * ranks by population without stating it, and it was asked for the overview's towns alone (`min_population`), so each
 * keeps its rank as a figure at or above `OVERVIEW_MIN_POPULATION` (the context draws them in that order). None when
 * the read failed or holds no feature collection.
 */
export function townsOf(r: BlockRead | null | undefined): readonly MapTown[] {
  const features = arr(objOf(r?.data)?.["features"]);
  return features.flatMap((f, i): MapTown[] => {
    const g = objOf(objOf(f)?.["geometry"]);
    const c = arr(g?.["coordinates"]);
    const name = objOf(objOf(f)?.["properties"])?.["name"];
    if (typeof name !== "string" || name.trim() === "" || typeof c[0] !== "number" || typeof c[1] !== "number") return [];
    return [{ name: name.trim(), ...frameOf(c[1], c[0]), pop: OVERVIEW_MIN_POPULATION + features.length - i }];
  });
}

/**
 * The road's own frame (0.11.7's `viewBoxOf`): its line's extent with a margin, at least 60 km across; a north-south
 * road a portrait box, an east-west one a landscape box (never thinner than 3:4). Germany whole when nothing is drawn.
 */
export function roadFrame(pts: readonly FramePoint[]): { readonly x: number; readonly y: number; readonly w: number; readonly h: number } {
  if (pts.length === 0) return { x: 0, y: 0, w: VG2500.width, h: VG2500.height };
  const x0 = Math.min(...pts.map((p) => p.x));
  const x1 = Math.max(...pts.map((p) => p.x));
  const y0 = Math.min(...pts.map((p) => p.y));
  const y1 = Math.max(...pts.map((p) => p.y));
  const size = Math.max(60, x1 - x0, y1 - y0) * 1.12;
  const w = Math.max(size * (x1 - x0 >= y1 - y0 ? 1 : 0.75), x1 - x0 + 20);
  const h = Math.max(size * (y1 - y0 > x1 - x0 ? 1 : 0.75), y1 - y0 + 20);
  return { x: (x0 + x1) / 2 - w / 2, y: (y0 + y1) / 2 - h / 2, w, h };
}

/**
 * The road's map (today's page's `motorwayMapHtml`): Germany's outline and Länder, the other motorways, the road's line,
 * its two ends and its junctions, the scale, the north arrow and the Land names, the parking sites, the chargers and the
 * road-weather stations, and a mark at each closure, roadworks and jam that carries a point, every mark linked to its
 * row. "" when the lines are not read or hold no line of the road: today's page draws no map for a road whose course it
 * does not hold, and its heading goes with it.
 */
/** The points of a road's path ("M x y L x y … M x y …", as `pathsOf` writes it), in order, one list per run (`M`). */
export function chainsOfPath(d: string): FramePoint[][] {
  return d
    .split("M")
    .map((run) =>
      run.split("L").flatMap((pair) => {
        const xy = pair.trim().split(" ");
        return xy.length === 2 && xy[0] !== "" && xy[1] !== "" ? [{ x: Number(xy[0]), y: Number(xy[1]) }] : [];
      }),
    )
    .filter((run) => run.length > 0);
}

/** The around block's margin round its radius (0.11.7's `AROUND_MARGIN`). */
const RADIUS_MARGIN = 0.1;

/**
 * The radius's frame (0.11.7's `aroundBox`): a square round the anchor, the radius plus its margin each way; off the
 * road widened to hold the position too. Frame units (km).
 */
export function radiusFrame(you: PageYou): { readonly x: number; readonly y: number; readonly w: number; readonly h: number } {
  const c = frameOf(you.anchor.lat, you.anchor.lon);
  const km = you.radiusM / 1000;
  const half = km * (1 + RADIUS_MARGIN);
  let [x0, y0, x1, y1] = [c.x - half, c.y - half, c.x + half, c.y + half];
  if (!you.onRoad) {
    const y = frameOf(you.at.lat, you.at.lon);
    const pad = km * RADIUS_MARGIN;
    [x0, y0, x1, y1] = [Math.min(x0, y.x - pad), Math.min(y0, y.y - pad), Math.max(x1, y.x + pad), Math.max(y1, y.y + pad)];
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
