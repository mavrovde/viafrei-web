/**
 * A port of the platform's map context (`presentation/map-context.ts`), so the around map draws here what the platform
 * drew. Two changes: the small-radius borders (VG250) come in the answer, already cut to the frame (`vg250`), as the
 * 1.5 MB asset stays on the platform; and the towns arrive as frame points (no statement rows here).
 *
 * The motorway maps' CONTEXT (data-steward ruling 2026-10-24, layers 1–4 and amendment M32): what makes the two
 * server-rendered SVGs read as maps — towns with their names, the other motorways with their number shields, Land
 * borders with the Land names, a frame fill, a scale bar and a north arrow — drawn from data we already hold and from
 * nothing else. No tile, no script, no third-party reference.
 *
 * The one rule of what may be drawn is `MAP_CONTEXT_LAYERS`: every context group in an SVG is one of its keys, and the
 * figcaption carries a layer's register line EXACTLY when that layer has at least one element (`contextSources`).
 *  - towns → `bkg_gvisys` (GN250 Gemeinden, kind city; never GeoNames dots, never StaDa/zHV/autobahn rows);
 *  - other motorways and their shields → `bast_lcl` (chain order, a break wherever the chain breaks — M3; the shield
 *    text is the LCL road number only);
 *  - outline fill, Land borders and Land names → `bkg_vg2500` (the committed asset), on the zoomed map only at a
 *    radius of `VG2500_MIN_RADIUS_KM` or more, because VG2500 is heavily generalised; the overview always draws them;
 *  - (data-steward ruling 2026-10-25, M33): BELOW that radius, the national, Land and Kreis border LINES →
 *    `bkg_vg250` (the committed VG250 asset, `generated/vg250.ts`) — lines only, no fill, no names, credited exactly
 *    when a line of it is in the frame;
 *  - the frame fill, the scale bar and the north arrow → our own drawing, no source;
 *  - (owner 2026-10-28, "OpenStreetMap streets, drawn by us"): the STREETS → `osm_streets` (OpenStreetMap, ODbL
 *    1.0, a share-alike database of its own — `platform/odbl.ts`), thin muted strokes under everything but the ground,
 *    read per frame (`queries/map-streets.sql.ts`, never cached), cut to the frame, inside a byte budget, and credited
 *    exactly when a line of it is drawn. The map is a Produced Work (ODbL § 4.3): the credit names OpenStreetMap and
 *    its licence, and the database is offered whole (§ 4.6, `scripts/osm-streets-export.sh`). No other OpenStreetMap
 *    table is drawn (`osm_boundary_de` is a filter, M1/M4).
 *
 * Labels (M32): at most `ZOOM_LABELS_MAX` on the zoomed map and `OVERVIEW_LABELS_MAX` on the overview, chosen by
 * population alone (never by nearness to the person's pin — there is no "you are in X"), collision-free, in `<text>`
 * only, with no `data-*`, no AGS and no population in the markup. The frame is cut per request from a national cache
 * keyed by nothing finer than the data version (T5).
 */
import { VG2500 } from "../generated/vg2500.js";
import { SETTINGS } from "../lib/settings.js";

/** The platform's `safe` without its mask: the five entities, every string (an empty one stays empty). */
const ESCAPES: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const safe = (v: string | number): string => String(v).replace(/[&<>"']/gu, (c) => ESCAPES[c] ?? c);

/** Each context group's class → the register id whose line it needs (null: our own drawing, no source). */
export const MAP_CONTEXT_LAYERS = {
  "mwc-fill": null,
  "mwc-land": "bkg_vg2500",
  "mwc-borders": "bkg_vg2500",
  "mwc-vg250": "bkg_vg250",
  "mwc-streets": "osm_streets",
  "mwc-lands": "bkg_vg2500",
  "mwc-roads": "bast_lcl",
  "mwc-shields": "bast_lcl",
  "mwc-links": "bast_lcl",
  "mwc-towns": "bkg_gvisys",
  "mwc-scale": null,
  "mwc-north": null,
} as const satisfies Readonly<Record<string, string | null>>;
export type MapContextLayer = keyof typeof MAP_CONTEXT_LAYERS;

/** The zoomed map draws VG2500 (outline, borders, Land names) only from this radius on (ruling, layer 3). */
export const VG2500_MIN_RADIUS_KM = 25;
/**
 * M32: at most this many context LABELS on the zoomed map — every `<text>` a context layer writes as a name: the
 * motorway shields, the Land names and the towns (the scale bar's figure is a measure, not a label). Shields are placed
 * first and the names share what is left …
 */
export const ZOOM_LABELS_MAX = 12;
/** … and on the overview, where the towns are the Gemeinden of `OVERVIEW_MIN_POPULATION` or more. */
export const OVERVIEW_LABELS_MAX = 40;
export const OVERVIEW_MIN_POPULATION = 100_000;
/** 2.4.6: the zoomed maps' town labels may stand this many label gaps from their dot (1: beside it). */
export const ZOOM_LABEL_RINGS: readonly number[] = [1, 2.5, 4, 6, 8];
/** At most this many number shields of other motorways on one map (and never more than the label cap). */
export const SHIELDS_MAX = 6;
/** A label's box: its text's width at this share of the font size per character, padded around. */
export const CTX_CHAR_EM = 0.6;
export const CTX_PAD_EM = 0.3;

export type Pt = { readonly x: number; readonly y: number };
export type Box = { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
/** A placed box, x0/y0 the top left, x1/y1 the bottom right. */
export type Rect = { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number };

/** A Gemeinde in the asset's frame (km, y south), with its population for the RANK only. */
export type MapTown = { readonly name: string; readonly x: number; readonly y: number; readonly pop: number };

/**
 * The national context, held once (`MotorwayService.mapContext`): the towns largest first, and every motorway's LCL
 * chains. `streets`, the OpenStreetMap streets of ONE frame — never part of the held context: a request reads
 * them for its own frame and hands them in on a copy of it (`withStreets`), and they are forgotten with the render.
 */
export type MapContext = { readonly towns: readonly MapTown[]; readonly network: ReadonlyMap<string, readonly (readonly Pt[])[]>; readonly streets?: StreetLayer | null };

/** one frame's streets as read (`readStreets`): per class (1 motorway … 6 residential), absolute frame path data. */
export type StreetLayer = { readonly classes: readonly { readonly cls: number; readonly d: string }[] };

/** the held context with one frame's streets on a COPY of it (the held object is never written). */
export function withStreets(ctx: MapContext | null, streets: StreetLayer | null): MapContext | null {
  if (streets === null || streets.classes.length === 0) return ctx;
  return { towns: ctx?.towns ?? [], network: ctx?.network ?? new Map(), streets };
}

/** The base map the borders and Land names come from: the VG2500 asset, or a test's. */
export type BaseMap = {
  readonly outline: string;
  readonly borders: string;
  /** VG2500_LAN `GEN` at a label point inside each Land (the asset's build script, sha256 recorded). Absent: an asset built before the context layers. */
  readonly lands?: readonly { readonly name: string; readonly x: number; readonly y: number }[];
  /** Per border arc of `borders`, in its order: the index into `lands` of the Land on its left and on its right (−1: none). */
  readonly borderLands?: readonly (readonly [number, number])[];
};

/** The committed asset, read through the optional fields a build before the context layers does not carry. */
export const VG2500_BASE: BaseMap = VG2500;

// ---------------------------------------------------------------------------
// Geometry: paths, clipping, simplification
// ---------------------------------------------------------------------------

/** An SVG path of the shape the asset writes (`M`, `m`, `L`, `l`, `z`; numbers only) as absolute polylines. */
export function parsePath(d: string): { readonly pts: Pt[]; readonly closed: boolean }[] {
  const out: { pts: Pt[]; closed: boolean }[] = [];
  const tok = d.match(/[MmLlZz]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) ?? [];
  let cmd = "M";
  let x = 0;
  let y = 0;
  let cur: { pts: Pt[]; closed: boolean } | null = null;
  for (let i = 0; i < tok.length; ) {
    const t = tok[i]!;
    if (/^[MmLlZz]$/.test(t)) {
      cmd = t;
      i += 1;
      if (t === "z" || t === "Z") {
        if (cur !== null) cur.closed = true;
        cur = null;
      }
      continue;
    }
    const a = Number(t);
    const b = Number(tok[i + 1]);
    i += 2;
    const rel = cmd === "m" || cmd === "l";
    x = rel ? x + a : a;
    y = rel ? y + b : b;
    if (cmd === "M" || cmd === "m") {
      cur = { pts: [], closed: false };
      out.push(cur);
      cmd = cmd === "M" ? "L" : "l";
    }
    cur?.pts.push({ x, y });
  }
  return out;
}

/** One segment cut to a box (Liang–Barsky): the kept part and where along the segment it starts and ends, or null. */
function clipSegment(a: Pt, b: Pt, r: Rect): { readonly a: Pt; readonly b: Pt; readonly t0: number; readonly t1: number } | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  const p = [-dx, dx, -dy, dy];
  const q = [a.x - r.x0, r.x1 - a.x, a.y - r.y0, r.y1 - a.y];
  for (let k = 0; k < 4; k += 1) {
    if (p[k] === 0) {
      if (q[k]! < 0) return null;
      continue;
    }
    const t = q[k]! / p[k]!;
    if (p[k]! < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) return null;
  }
  return { a: { x: a.x + t0 * dx, y: a.y + t0 * dy }, b: { x: a.x + t1 * dx, y: a.y + t1 * dy }, t0, t1 };
}

/**
 * A polyline cut to a box: the runs inside it, each broken where the line leaves the box. A chain's own breaks are
 * the caller's (one call per chain), so a break of the LCL chain is never bridged (M3).
 */
export function clipPolyline(pts: readonly Pt[], r: Rect): Pt[][] {
  const out: Pt[][] = [];
  let run: Pt[] = [];
  const flush = (): void => {
    if (run.length > 1) out.push(run);
    run = [];
  };
  for (let i = 0; i + 1 < pts.length; i += 1) {
    const s = clipSegment(pts[i]!, pts[i + 1]!, r);
    if (s === null) {
      flush();
      continue;
    }
    if (run.length === 0 || s.t0 > 0) {
      flush();
      run.push(s.a);
    }
    run.push(s.b);
    if (s.t1 < 1) flush();
  }
  flush();
  return out;
}

/** A closed ring cut to a box (Sutherland–Hodgman): the part inside, empty when none is. */
export function clipRing(ring: readonly Pt[], r: Rect): Pt[] {
  type Edge = { inside: (p: Pt) => boolean; cut: (a: Pt, b: Pt) => Pt };
  const at = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  const edges: Edge[] = [
    { inside: (p) => p.x >= r.x0, cut: (a, b) => at(a, b, (r.x0 - a.x) / (b.x - a.x)) },
    { inside: (p) => p.x <= r.x1, cut: (a, b) => at(a, b, (r.x1 - a.x) / (b.x - a.x)) },
    { inside: (p) => p.y >= r.y0, cut: (a, b) => at(a, b, (r.y0 - a.y) / (b.y - a.y)) },
    { inside: (p) => p.y <= r.y1, cut: (a, b) => at(a, b, (r.y1 - a.y) / (b.y - a.y)) },
  ];
  let poly: Pt[] = [...ring];
  for (const e of edges) {
    if (poly.length === 0) break;
    const next: Pt[] = [];
    for (let i = 0; i < poly.length; i += 1) {
      const cur = poly[i]!;
      const prev = poly[(i + poly.length - 1) % poly.length]!;
      if (e.inside(cur)) {
        if (!e.inside(prev)) next.push(e.cut(prev, cur));
        next.push(cur);
      } else if (e.inside(prev)) next.push(e.cut(prev, cur));
    }
    poly = next;
  }
  return poly.length >= 3 ? poly : [];
}

/** Douglas–Peucker over frame points (iterative); the first and last are kept. */
export function simplifyPts(pts: readonly Pt[], tol: number): Pt[] {
  if (pts.length <= 2 || tol <= 0) return [...pts];
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length > 0) {
    const [a, b] = stack.pop()!;
    const p = pts[a]!;
    const q = pts[b]!;
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const len = Math.hypot(dx, dy);
    let best = -1;
    let at = -1;
    for (let k = a + 1; k < b; k += 1) {
      const s = pts[k]!;
      const d = len === 0 ? Math.hypot(s.x - p.x, s.y - p.y) : Math.abs(dy * s.x - dx * s.y + q.x * p.y - q.y * p.x) / len;
      if (d > best) {
        best = d;
        at = k;
      }
    }
    if (best > tol && at > 0) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  return pts.filter((_, i) => keep[i] === 1);
}

/**
 * Polylines as RELATIVE path data at `step` (1: whole km, 0.1: a tenth), the asset's own form: an absolute move, then
 * each point's offset from the last ROUNDED one, so the rounding never accumulates. `close`: each run a ring.
 */
export function relPath(runs: readonly (readonly Pt[])[], step: number, close = false): string {
  const q = (v: number): number => Math.round(v / step) * step;
  const n = (v: number): string => {
    // a hundredth of a km for the VG250 borders of a small frame; a tenth or a whole km as before.
    const s = step >= 1 ? String(Math.round(v)) : step >= 0.1 ? (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, "") : String(Math.round(v * 100) / 100);
    return s === "-0" ? "0" : s;
  };
  let d = "";
  for (const r of runs) {
    if (r.length < 2) continue;
    let x = q(r[0]!.x);
    let y = q(r[0]!.y);
    let s = `M${n(x)} ${n(y)}`;
    let moved = false;
    for (let i = 1; i < r.length; i += 1) {
      const nx = q(r[i]!.x);
      const ny = q(r[i]!.y);
      const dx = nx - x;
      const dy = ny - y;
      if (Math.abs(dx) < step / 2 && Math.abs(dy) < step / 2) continue;
      s += `l${n(dx)}${dy < 0 ? "" : " "}${n(dy)}`;
      x = nx;
      y = ny;
      moved = true;
    }
    if (moved) d += close ? `${s}z` : s;
  }
  return d;
}

const lengthOf = (r: readonly Pt[]): number => r.reduce((s, p, i) => (i === 0 ? 0 : s + Math.hypot(p.x - r[i - 1]!.x, p.y - r[i - 1]!.y)), 0);
const rectOf = (b: Box, inset = 0): Rect => ({ x0: b.x + inset, y0: b.y + inset, x1: b.x + b.w - inset, y1: b.y + b.h - inset });
const overlaps = (a: Rect, b: Rect): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const within = (a: Rect, f: Rect): boolean => a.x0 >= f.x0 && a.x1 <= f.x1 && a.y0 >= f.y0 && a.y1 <= f.y1;

/**
 * 2.4.6 (the owner's A4 near Aachen): THE one rule of a number's precision in every server-drawn map — a fifth
 * of the map's mark unit `u` (`max(w, h) / 110`) or finer, and never coarser than a tenth. A fixed tenth of a km wrote
 * the place map's road width (0.45 u of an 11.5 km frame, u ≈ 0.1) as "0" and drew no motorway, and the 5 km zoom's
 * marks as wide as the line under them; a size of half a step or more can no longer round to nothing. A frame of
 * u ≥ 0.5 (every overview, the 25 km zoom) keeps the tenth it always had, so its markup is unchanged.
 */
export function frameDecimals(u: number): number {
  return Math.max(1, Math.min(6, Math.ceil(Math.log10(5 / u) - 1e-9)));
}
/** A number's text at `frameDecimals(u)`: trailing zeros dropped, never "-0". */
export function frameNum(u: number): (v: number) => string {
  const d = frameDecimals(u);
  const f = 10 ** d;
  return (v: number): string => {
    const s = (Math.round(v * f) / f).toFixed(d).replace(/\.?0+$/, "");
    return s === "-0" ? "0" : s;
  };
}
/**
 * The step of a path's coordinates for a frame (`relPath`): whole km above 200 km across, a tenth above 20 km, a
 * hundredth below — so a 5 km place map's lines are not drawn on a grid a hundredth of its width wide.
 */
export const pathStep = (vb: { readonly w: number; readonly h: number }): number => (Math.max(vb.w, vb.h) > 200 ? 1 : Math.max(vb.w, vb.h) > 20 ? 0.1 : 0.01);

// ---------------------------------------------------------------------------
// the streets (OpenStreetMap, ODbL 1.0)
// ---------------------------------------------------------------------------

/**
 * Each class's stroke width in mark units `u` (1 motorway … 6 residential): thinner than the other motorways (0.45 u)
 * and far thinner than the page's own line (0.7 u), so the streets read as ground and every mark stays on top.
 */
export const STREET_W_U: Readonly<Record<number, number>> = { 1: 0.36, 2: 0.32, 3: 0.28, 4: 0.22, 5: 0.17, 6: 0.12 };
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
export const STREET_MIN_RUN_U = 0.4;
/** How many bytes of absolute path a class may bring per byte of budget left before it is not even parsed. */
export const STREET_RAW_FACTOR = 4;

/** A stroke width at the frame's precision, never "0": at least one step of `frameDecimals(u)` (the 2.4.6 `r1` defect). */
export function strokeWidth(u: number, k: number): string {
  const step = 10 ** -frameDecimals(u);
  return frameNum(u)(Math.max(u * k, step));
}

/**
 * Polylines as RELATIVE path data at the frame's own precision (`frameDecimals(u)`): an absolute move, then each point's
 * offset from the last ROUNDED one, so the rounding never accumulates; a point that rounds onto the last is skipped.
 */
export function framePath(runs: readonly (readonly Pt[])[], u: number): string {
  const d = frameDecimals(u);
  const f = 10 ** d;
  const q = (v: number): number => Math.round(v * f);
  const n = (i: number): string => {
    const s = (i / f).toFixed(d).replace(/\.?0+$/, "");
    return s === "-0" ? "0" : s;
  };
  let out = "";
  for (const r of runs) {
    if (r.length < 2) continue;
    let x = q(r[0]!.x);
    let y = q(r[0]!.y);
    let s = `M${n(x)} ${n(y)}`;
    let moved = false;
    for (let i = 1; i < r.length; i += 1) {
      const nx = q(r[i]!.x);
      const ny = q(r[i]!.y);
      if (nx === x && ny === y) continue;
      s += `l${n(nx - x)}${ny - y < 0 ? "" : " "}${n(ny - y)}`;
      x = nx;
      y = ny;
      moved = true;
    }
    if (moved) out += s;
  }
  return out;
}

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

/** A small box around a point, an obstacle the labels keep clear of (an event mark, a point of the route line). */
export const pointBox = (p: Pt, half: number): Rect => ({ x0: p.x - half, y0: p.y - half, x1: p.x + half, y1: p.y + half });

// ---------------------------------------------------------------------------
// Labels
// ---------------------------------------------------------------------------

/** A label to place: its anchor point, its text and its font size (frame units). */
export type LabelAsk = { readonly x: number; readonly y: number; readonly text: string; readonly size: number; readonly dot: boolean };
export type PlacedLabel = { readonly x: number; readonly y: number; readonly anchor: "start" | "middle" | "end"; readonly text: string; readonly size: number; readonly box: Rect; readonly at: Pt };

/** A label's box for a baseline at (x, y) with the given anchor. */
export function labelBox(x: number, y: number, text: string, size: number, anchor: "start" | "middle" | "end"): Rect {
  const w = [...text].length * size * CTX_CHAR_EM;
  const pad = size * CTX_PAD_EM;
  const x0 = anchor === "start" ? x : anchor === "middle" ? x - w / 2 : x - w;
  return { x0: x0 - pad, y0: y - size - pad, x1: x0 + w + pad, y1: y + size * 0.25 + pad };
}

/** A point's distance from a box (0 inside it). */
const boxDist = (b: Rect, p: Pt): number => Math.hypot(Math.max(b.x0 - p.x, 0, p.x - b.x1), Math.max(b.y0 - p.y, 0, p.y - b.y1));

/**
 * Place labels in the order asked (the caller ranks them — by population, never by the pin), each at the first of its
 * candidate positions (right of its dot, left, above, below — and, with `rings`, those four on rings further out while
 * the label stays nearer its own dot than any other; a label with no dot centred on its point) whose box lies
 * inside the frame and overlaps no box already taken. At most `cap` are placed; `taken` is extended with each one.
 */
export function placeLabels(asks: readonly LabelAsk[], frame: Rect, taken: Rect[], cap: number, rings: readonly number[] = [1]): PlacedLabel[] {
  const out: PlacedLabel[] = [];
  for (const a of asks) {
    if (out.length >= cap) break;
    const g = a.size * 0.55;
    // 2.4.6: on a zoomed map, then the same four on rings further out (`ZOOM_LABEL_RINGS`) — on a place map the
    // reasons' marks crowd the place's own dot (Hamburg's name had no room beside its four marks and the map named no
    // town at all); the dot stays where it is. The overview keeps its one ring: its 40 labels need no more reach.
    const cands: [number, number, PlacedLabel["anchor"], number][] = a.dot
      ? rings.flatMap((k): [number, number, PlacedLabel["anchor"], number][] => [
          [a.x + g * k, a.y + a.size * 0.35, "start", k],
          [a.x - g * k, a.y + a.size * 0.35, "end", k],
          [a.x, a.y - g * k, "middle", k],
          [a.x, a.y + g * k + a.size, "middle", k],
          // off the first ring the four diagonals too (a dot ringed by marks on its four sides)
          ...(k > 1
            ? ([
                [a.x + g * k * 0.7, a.y - g * k * 0.7, "start", k],
                [a.x - g * k * 0.7, a.y - g * k * 0.7, "end", k],
                [a.x + g * k * 0.7, a.y + g * k * 0.7 + a.size, "start", k],
                [a.x - g * k * 0.7, a.y + g * k * 0.7 + a.size, "end", k],
              ] as [number, number, PlacedLabel["anchor"], number][])
            : []),
        ])
      : [[a.x, a.y + a.size * 0.35, "middle", 1]];
    for (const [x, y, anchor, k] of cands) {
      const box = labelBox(x, y, a.text, a.size, anchor);
      if (!within(box, frame) || taken.some((t) => overlaps(t, box))) continue;
      // …but a label off the first ring must still be nearer its own dot than any other dot asked, or it would name the wrong one
      if (k > 1 && asks.some((o) => o !== a && o.dot && boxDist(box, o) <= boxDist(box, a))) continue;
      taken.push(box);
      // the dot itself is kept clear by every later label (a town ON the motorway keeps its dot: the line is no label)
      if (a.dot) taken.push(pointBox(a, a.size * 0.3));
      out.push({ x, y, anchor, text: a.text, size: a.size, box, at: { x: a.x, y: a.y } });
      break;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Scale bar and north arrow (our own drawing)
// ---------------------------------------------------------------------------

/** The scale bar's length: the 1–2–5 step nearest below a fifth of the frame's width, in km. */
export function scaleKm(widthKm: number): number {
  const target = widthKm / 5;
  const p = 10 ** Math.floor(Math.log10(target));
  const m = target / p;
  return (m >= 5 ? 5 : m >= 2 ? 2 : 1) * p;
}

/** A km figure as the scale bar prints it (a tenth below 1 km). */
const kmText = (km: number): string => (km >= 1 ? String(km) : String(Math.round(km * 10) / 10));

// ---------------------------------------------------------------------------
// The layers
// ---------------------------------------------------------------------------

export type ContextAsk = {
  /** The frame (the SVG's view box), km in the asset's frame. */
  readonly vb: Box;
  /** The map's mark unit (`max(w, h) / 110`). */
  readonly u: number;
  /** "zoomed": the around map (VG2500 only from `VG2500_MIN_RADIUS_KM`); "overview": the motorway's own map. */
  readonly mode: "zoomed" | "overview";
  /** The zoomed map's radius, km (VG2500's gate). */
  readonly radiusKm?: number;
  /** The page's own motorway: never drawn as context (it is the route line). */
  readonly road: string;
  readonly context: MapContext | null;
  readonly base?: BaseMap;
  /** the small-radius borders by kind, as the answer carries them (frame km); cut to the frame here again. */
  readonly vg250?: readonly { readonly kind: string; readonly runs: readonly (readonly Pt[])[] }[];
  /** Boxes the labels keep clear of: the event and item marks, the route line's points — never the person's position. */
  readonly avoid?: readonly Rect[];
  /** Drop the frame fill (the overview has its own ground, the VG2500 outline). */
  readonly fill?: boolean;
  /**
   * the shields that are LINKS at a point of this road — each Kreuz or Dreieck (and each related motorway's
   * contact) in the frame, to the other motorway's page there, with that page's lamp. Placed before every other shield.
   */
  readonly shieldLinks?: readonly ShieldLink[];
  /**
   * a plain shield's road page (href and accessible name). Given, EVERY shield of the map is a link — a road
   * without a page gets no shield — and they are drawn in the reachable `mwc-links` group; absent, the shields stay
   * decorative (`mwc-shields`, aria-hidden), as on the overview.
   */
  readonly roadLink?: (road: string) => { readonly href: string; readonly label: string } | null;
};

/** one linked shield — the other road's number at `at`, to `href`, named `label`, with its lamp's colour. */
export type ShieldLink = { readonly road: string; readonly at: Pt; readonly href: string; readonly label: string; readonly lamp: "red" | "yellow" | "green" | "grey" };

/** What the context adds to an SVG: the parts under the route line, the parts over it, and the groups drawn. */
export type ContextRender = {
  /** Fill, land, borders, the other motorways: drawn before the route line. */
  readonly under: string;
  /** Shields, towns, Land names, the scale and the north arrow: after the line, before the marks. */
  readonly over: string;
  /** Each context group drawn (non-empty), in drawing order. */
  readonly drawn: readonly MapContextLayer[];
  /** The context labels placed (shields, Land names and towns), for the caps and the tests. */
  readonly labels: number;
  /**
   * the linked shields (`mwc-links`), apart from `over` — the caller draws them where a reader reaches them, outside
   * any aria-hidden group, before its own topmost mark. "" when none.
   */
  readonly linkedShields: string;
};

/**
 * One context group. `names`: it carries proper names (towns, Länder, road numbers), which a browser's translator must
 * leave alone — `translate="no"`, as the page marks every name.
 */
const g = (cls: MapContextLayer, body: string, decorative = true, names = false): string =>
  `<g class="${cls}"${decorative ? ' aria-hidden="true"' : ""}${names ? ' translate="no"' : ""}>${body}</g>`;

/** The register ids a set of drawn context groups needs, each once, in `MAP_CONTEXT_LAYERS` order. */
export function contextSources(drawn: readonly MapContextLayer[]): string[] {
  const out: string[] = [];
  for (const k of Object.keys(MAP_CONTEXT_LAYERS) as MapContextLayer[]) {
    const id = MAP_CONTEXT_LAYERS[k];
    if (id !== null && drawn.includes(k) && !out.includes(id)) out.push(id);
  }
  return out;
}

/** Whether a frame point lies inside the box (with a margin). */
const inside = (p: Pt, r: Rect): boolean => p.x >= r.x0 && p.x <= r.x1 && p.y >= r.y0 && p.y <= r.y1;

/**
 * The context of one frame. Every element is cut to the frame here, per request, from the national `MapContext`; the
 * caller emits `under` before its route line and `over` after it, and credits `contextSources(drawn)`.
 */
export function renderContext(ask: ContextAsk): ContextRender {
  const { vb, u, mode } = ask;
  const r1 = frameNum(u);
  const base = ask.base ?? VG2500_BASE;
  const frame = rectOf(vb);
  const drawn: MapContextLayer[] = [];
  const under: string[] = [];
  const over: string[] = [];
  const taken: Rect[] = [...(ask.avoid ?? [])];
  const step = pathStep(vb);
  const vgOk = mode === "overview" || (ask.radiusKm ?? 0) >= VG2500_MIN_RADIUS_KM;
  const add = (layer: MapContextLayer, where: string[], body: string, decorative = true, names = false): void => {
    if (body === "") return;
    where.push(g(layer, body, decorative, names));
    drawn.push(layer);
  };

  // 1. The ground. Zoomed: a square of our own fill below VG2500's radius; from it, the land as the asset's outline cut
  // to the frame (VG2500 data, credited). The overview keeps its own VG2500 ground (`mw-land`) and adds no fill.
  if (mode === "zoomed") {
    if (!vgOk) {
      if (ask.fill !== false) add("mwc-fill", under, `<rect x="${r1(vb.x)}" y="${r1(vb.y)}" width="${r1(vb.w)}" height="${r1(vb.h)}"/>`);
      // (M33): under VG2500's radius, VG250's border lines — the national border, the Land and the Kreis borders,
      // each kind one path of its own class — at a hundredth of a km, cut to the frame and credited when drawn.
      const runs = (ask.vg250 ?? []).map((x) => ({ kind: x.kind, runs: x.runs.flatMap((r) => clipPolyline(r, frame)) })).filter((x) => x.runs.length > 0);
      add("mwc-vg250", under, runs.map((x) => `<path class="mwc-vg250--${x.kind}" d="${relPath(x.runs.map((r) => simplifyPts(r, Math.max(vb.w, vb.h) / 1000)), 0.01)}"/>`).join(""));
    } else {
      const rings = parsePath(base.outline)
        .filter((r) => r.closed)
        .map((r) => clipRing(r.pts, frame))
        .filter((r) => r.length >= 3);
      add("mwc-land", under, rings.length === 0 ? "" : `<path d="${relPath(rings, 0.1, true)}"/>`);
      const arcs = parsePath(base.borders).flatMap((a) => clipPolyline(a.pts, frame));
      add("mwc-borders", under, arcs.length === 0 ? "" : `<path d="${relPath(arcs, 0.1)}"/>`);
    }
  }

  // 1b. the streets (OpenStreetMap), on the ground and under everything else — this frame's own, if read.
  const st = streetsSvg(ask.context?.streets, frame, u, mode === "overview" ? STREETS_BYTES_OVERVIEW : STREETS_BYTES_ZOOMED);
  add("mwc-streets", under, st.svg);

  // 2. The other motorways: the LCL chains cut to the frame, thin and grey under the route line.
  const roads: { road: string; runs: Pt[][] }[] = [];
  const tol = mode === "overview" ? Math.max(vb.w, vb.h) / 300 : Math.max(vb.w, vb.h) / 800;
  for (const [road, chains] of ask.context?.network ?? new Map<string, readonly (readonly Pt[])[]>()) {
    if (road === ask.road) continue;
    const runs = chains.flatMap((ch) => clipPolyline(ch, frame)).map((r) => simplifyPts(r, tol));
    if (runs.length > 0) roads.push({ road, runs });
  }
  roads.sort((a, b) => (a.road < b.road ? -1 : a.road > b.road ? 1 : 0));
  const roadD = relPath(roads.flatMap((x) => x.runs), step);
  add("mwc-roads", under, roadD === "" ? "" : `<path d="${roadD}" stroke-width="${r1(u * (mode === "overview" ? 0.35 : 0.45))}"/>`);

  // 3. The scale bar (bottom left) and the north arrow (top left): ours, placed first so no label covers them.
  const km = scaleKm(vb.w);
  const sx = vb.x + u * 2.5;
  const sy = vb.y + vb.h - u * 2.5;
  const tick = u * 0.9;
  const fs = u * 1.6;
  add(
    "mwc-scale",
    over,
    `<path d="M${r1(sx)} ${r1(sy - tick)}v${r1(tick)}h${r1(km)}v${r1(-tick)}"/><text x="${r1(sx)}" y="${r1(sy - tick - u * 0.5)}" font-size="${r1(fs)}">${kmText(km)} km</text>`,
  );
  taken.push({ x0: sx - u, y0: sy - tick - u * 0.5 - fs * 1.3, x1: sx + Math.max(km, 6 * fs * CTX_CHAR_EM) + u, y1: sy + u });
  const nx = vb.x + u * 3;
  const ny = vb.y + u * 3.5;
  add("mwc-north", over, `<path d="M${r1(nx)} ${r1(ny - u * 2)}L${r1(nx + u)} ${r1(ny + u)}L${r1(nx)} ${r1(ny + u * 0.3)}L${r1(nx - u)} ${r1(ny + u)}Z"/>`);
  taken.push({ x0: nx - u * 1.5, y0: ny - u * 2.5, x1: nx + u * 1.5, y1: ny + u * 1.5 });

  // One cap over every context label (M32): the shields first, the Land names and the towns share what is left.
  const cap = mode === "overview" ? OVERVIEW_LABELS_MAX : ZOOM_LABELS_MAX;
  // 4. The shields of the other motorways: the LCL road number only, at the middle of its longest run in the frame.
  const shieldSize = u * (mode === "overview" ? 1.4 : 1.6);
  const shields: string[] = [];
  const linked: string[] = [];
  const shieldCap = Math.min(SHIELDS_MAX, cap);
  const boxAt = (p: Pt, w: number, h: number): Rect => ({ x0: p.x - w / 2, y0: p.y - h / 2, x1: p.x + w / 2, y1: p.y + h / 2 });
  /** One shield's markup at `p`: its box, (a lamp dot,) the number. */
  const shieldSvg = (road: string, p: Pt, w: number, h: number, lamp: ShieldLink["lamp"] | null): string => {
    const b = boxAt(p, w, h);
    const dot = lamp === null ? "" : `<circle class="mwc-lamp mwc-lamp--${lamp}" cx="${r1(b.x0 + shieldSize * 0.55)}" cy="${r1(p.y)}" r="${r1(shieldSize * 0.3)}"/>`;
    const tx = lamp === null ? p.x : p.x + shieldSize * 0.45;
    return `<rect x="${r1(b.x0)}" y="${r1(b.y0)}" width="${r1(w)}" height="${r1(h)}" rx="${r1(shieldSize * 0.3)}"/>${dot}<text x="${r1(tx)}" y="${r1(p.y + shieldSize * 0.36)}" font-size="${r1(shieldSize)}">${safe(road)}</text>`;
  };
  const anchor = (href: string, label: string, body: string): string => `<a href="${safe(href)}" aria-label="${safe(label)}">${body}</a>`;
  // the shields at this road's own interchanges (and related contacts) first, each a link beside its point
  const linkedRoads = new Set<string>();
  for (const l of mode === "overview" ? [] : (ask.shieldLinks ?? [])) {
    if (shields.length + linked.length >= shieldCap) break;
    if (!inside(l.at, frame)) continue;
    const w = ([...l.road].length * CTX_CHAR_EM + 0.8 + 0.9) * shieldSize;
    const h = shieldSize * 1.35;
    // beside its point: the eight spots around it, then two wider rings (a junction where several roads meet is crowded)
    const spots = [1, 2, 3].flatMap((k) => ([[0, -1], [0, 1], [1, 0], [-1, 0], [1, -1], [-1, -1], [1, 1], [-1, 1]] as const).map(([dx, dy]) => [dx * k, dy * k] as const));
    for (const [dx, dy] of spots) {
      const p = { x: l.at.x + dx * (w / 2 + u * 0.8), y: l.at.y + dy * (h / 2 + u * 0.8) };
      const b = boxAt(p, w, h);
      if (!within(b, frame) || taken.some((t) => overlaps(t, b))) continue;
      taken.push(b);
      linked.push(anchor(l.href, l.label, shieldSvg(l.road, p, w, h, l.lamp)));
      linkedRoads.add(l.road);
      break;
    }
  }
  const longestOf = (runs: readonly Pt[][]): Pt[] => runs.reduce((m, r) => (lengthOf(r) > lengthOf(m) ? r : m), [] as Pt[]);
  // the roads with the most of themselves in the frame first, then by number (a stable order)
  const byLength = mode === "overview" ? [] : roads.map((x) => ({ road: x.road, longest: longestOf(x.runs) })).sort((a, b) => lengthOf(b.longest) - lengthOf(a.longest));
  for (const { road, longest } of byLength) {
    if (shields.length + linked.length >= shieldCap) break;
    // a road already linked at its interchange gets no second shield; with links, a road without a page gets none
    if (linkedRoads.has(road)) continue;
    const to = ask.roadLink === undefined ? null : ask.roadLink(road);
    if (ask.roadLink !== undefined && to === null) continue;
    const total = lengthOf(longest);
    for (const share of [0.5, 0.3, 0.7]) {
      let left = total * share;
      let p = longest[0]!;
      for (let i = 1; i < longest.length; i += 1) {
        const seg = Math.hypot(longest[i]!.x - longest[i - 1]!.x, longest[i]!.y - longest[i - 1]!.y);
        if (seg >= left) {
          const t = seg === 0 ? 0 : left / seg;
          p = { x: longest[i - 1]!.x + (longest[i]!.x - longest[i - 1]!.x) * t, y: longest[i - 1]!.y + (longest[i]!.y - longest[i - 1]!.y) * t };
          break;
        }
        left -= seg;
      }
      const w = ([...road].length * CTX_CHAR_EM + 0.8) * shieldSize;
      const h = shieldSize * 1.35;
      const box: Rect = { x0: p.x - w / 2, y0: p.y - h / 2, x1: p.x + w / 2, y1: p.y + h / 2 };
      if (!within(box, frame) || taken.some((t) => overlaps(t, box))) continue;
      taken.push(box);
      const body = shieldSvg(road, p, w, h, null);
      if (to === null) shields.push(body);
      else linked.push(anchor(to.href, to.label, body));
      break;
    }
  }
  add("mwc-shields", over, shields.join(""), true, true);
  // the linked shields: a group a reader reaches (never aria-hidden), handed back apart for the caller to place
  const links: string[] = [];
  add("mwc-links", links, linked.join(""), false, true);

  // 5. Place labels under one cap: the Land names first (VG2500, where allowed), then the towns by population.
  const landSize = u * (mode === "overview" ? 1.7 : 1.8);
  const landAsks: LabelAsk[] = [];
  const lands = base.lands ?? [];
  if (vgOk && lands.length > 0) {
    if (mode === "overview") {
      for (const l of lands) if (inside(l, frame)) landAsks.push({ x: l.x, y: l.y, text: l.name, size: landSize, dot: false });
    } else {
      // Zoomed: where a border crosses the frame, each Land's name on its own side of it.
      const sides = base.borderLands ?? [];
      const seen = new Set<number>();
      parsePath(base.borders).forEach((arc, i) => {
        const pair = sides[i];
        if (pair === undefined) return;
        for (const run of clipPolyline(arc.pts, frame)) {
          if (lengthOf(run) < Math.min(vb.w, vb.h) * 0.2) continue;
          const mid = Math.floor(run.length / 2);
          const a = run[Math.max(0, mid - 1)]!;
          const b = run[Math.min(run.length - 1, mid)]!;
          const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
          // the left normal of the arc's direction (y south): the build script's own convention
          const n = { x: (b.y - a.y) / len, y: -(b.x - a.x) / len };
          const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          for (const [k, sgn] of [[pair[0], 1], [pair[1], -1]] as const) {
            if (k < 0 || seen.has(k) || lands[k] === undefined) continue;
            seen.add(k);
            // clear of the border by a gap plus half the name's extent along the normal, so the two names never meet
            const w = [...lands[k].name].length * landSize * CTX_CHAR_EM;
            const off = landSize * 1.2 + Math.abs(n.x) * (w / 2) + Math.abs(n.y) * landSize * 0.6;
            landAsks.push({ x: m.x + n.x * off * sgn, y: m.y + n.y * off * sgn + landSize * 0.35, text: lands[k].name, size: landSize, dot: false });
          }
        }
      });
    }
  }
  const landPlaced = placeLabels(landAsks, rectOf(vb, u * 0.5), taken, cap - shields.length - linked.length);
  add("mwc-lands", over, landPlaced.map((l) => `<text x="${r1(l.x)}" y="${r1(l.y)}" font-size="${r1(l.size)}">${safe(l.text)}</text>`).join(""), false, true);

  const townSize = u * (mode === "overview" ? 1.6 : 1.9);
  const minPop = mode === "overview" ? OVERVIEW_MIN_POPULATION : 0;
  const townAsks: LabelAsk[] = [];
  for (const t of ask.context?.towns ?? []) {
    if (t.pop < minPop) break; // largest first: nothing after this one qualifies
    if (!inside(t, rectOf(vb, u))) continue;
    townAsks.push({ x: t.x, y: t.y, text: t.name, size: townSize, dot: true });
    if (townAsks.length >= 400) break; // a bound on the work, far above any cap
  }
  const towns = placeLabels(townAsks, rectOf(vb, u * 0.5), taken, cap - shields.length - linked.length - landPlaced.length, mode === "zoomed" ? ZOOM_LABEL_RINGS : [1]);
  add(
    "mwc-towns",
    over,
    towns.length === 0
      ? ""
      : `<path d="${towns.map((t) => `M${r1(t.at.x)} ${r1(t.at.y)}h0`).join("")}" stroke-width="${r1(townSize * 0.42)}"/>` +
          towns.map((t) => `<text x="${r1(t.x)}" y="${r1(t.y)}" font-size="${r1(t.size)}"${t.anchor === "start" ? "" : ` text-anchor="${t.anchor}"`}>${safe(t.text)}</text>`).join(""),
    false,
    true,
  );
  return { under: under.join(""), over: over.join(""), drawn, labels: shields.length + linked.length + landPlaced.length + towns.length, linkedShields: links.join("") };
}
