/**
 * The live map from viafrei-api (viafrei-web#97): the main app's ONE live map component (its `liveMapHtml`, the overlay
 * `overlayPayload` and the two geometry layers), written here from the API's answers instead of asked of the digest.
 *
 *  - the lines: `/v1/map/layers/motorways`, every motorway's chains of BASt LCL points at full resolution, drawn in the
 *    VG2500 asset's frame and simplified here as the main app simplifies them (Douglas–Peucker 2 km, whole kilometres);
 *  - the states: `/v1/map/motorway-states[?hour]`, each road's state (a closure over a jam over roadworks, else free),
 *    its roadworks flag and its counts, now or at a past full hour of today; the hours the slider offers;
 *  - Bahn: the site's DB InfraGO lines (`generated/rail-infrago.ts`) and the stations of `/v1/map/layers/rail-stations`;
 *  - Wetterwarnungen: the site's VG2500 Kreise (`generated/vg2500-kreise.ts`) coloured by `/v1/map/layers/weather-districts`.
 *
 * The markup and the payloads are the main app's, so the one browser script (`lib/live-map.ts`) makes either live. The
 * credit lines: the base's and the rail lines' are the site's own assets' lines; every other one is the answer's
 * `meta.attribution`, printed as it arrives, and only under the toggles that draw its element (M32/R3).
 * Pure but the reads; every value is escaped here.
 */
import { esc } from "@viafrei/design";
import type { ApiCache } from "../api/cache.js";
import catalogue from "../generated/catalogue.json" with { type: "json" };
import { RAIL_INFRAGO } from "../generated/rail-infrago.js";
import { VG2500, VG2500_CREDIT_DE } from "../generated/vg2500.js";
import { VG2500_KREISE } from "../generated/vg2500-kreise.js";
import { metaOf } from "../home/germany-now.js";
import { creditLine } from "../home/tiles-render.js";
import { dateTimeFormat } from "../lib/intl-formats.js";
import { datedCredit } from "../site/attribution-year.js";
import { compareMotorways, motorwayPath } from "../site/motorways.js";
import type { Lang } from "../site/pages.js";
import { stationPath } from "../site/stations.js";
import { contextOf, readBlock, type BlockRead } from "./common.js";
import { BLOCKS_COPY, fill, plural } from "./copy.js";
import { frameOf } from "./state-map.js";
import { SETTINGS } from "../lib/settings.js";
import { apiLangOf } from "../api/client.js";

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const n1 = (n: number): string => String(Math.round(n * 10) / 10);

/** The simplification tolerance, km in the asset's frame (the main app's `OVERVIEW_TOLERANCE_KM`). */
export const MAP_TOLERANCE_KM = 2;
/** The no-script figure's stroke widths, in the asset's units. */
export const MAP_LINE_W = 2.4;
export const MAP_HOT_W = 4;
/** The live map's figure id on the motorway index; every other placement names its own. */
export const LIVE_MAP_INDEX_ID = "lmap";
/** The home's figure id. */
export const HOME_LIVE_MAP_ID = "lmap-home";
/** A Land page's figure id. */
export const STATE_LIVE_MAP_ID = "lmap-land";
/** A road page's live map's figure id (one per page; the index's is `lmap`). */
export const ROAD_LIVE_MAP_ID = "lmap-road";
/** The shortest side of a frame cropped to points (km; the main app's `LIVE_MAP_MIN_SIDE_KM`). */
export const LIVE_MAP_MIN_SIDE_KM = 60;
/** The margin around the points, a share of the frame's longer side (the main app's `CROP_PAD`). */
const LIVE_MAP_CROP_PAD = 0.1;

/**
 * The frame of a live map cropped to points (the main app's `liveFrameOf`): their box, at least `LIVE_MAP_MIN_SIDE_KM`
 * a side, with the margin, in the asset's aspect; never wider than Germany. Null with no point.
 */
export function liveFrameOf(points: readonly { readonly lat: number; readonly lon: number }[]): MapFrame | null {
  const ps = points.filter((p) => fin(p.lat) && fin(p.lon)).map((p) => frameOf(p.lat, p.lon));
  if (ps.length === 0) return null;
  const x0 = Math.min(...ps.map((p) => p.x));
  const x1 = Math.max(...ps.map((p) => p.x));
  const y0 = Math.min(...ps.map((p) => p.y));
  const y1 = Math.max(...ps.map((p) => p.y));
  const side = Math.max(x1 - x0, y1 - y0, LIVE_MAP_MIN_SIDE_KM);
  const a = VG2500.height / VG2500.width;
  let w = Math.max(x1 - x0, LIVE_MAP_MIN_SIDE_KM) + 2 * side * LIVE_MAP_CROP_PAD;
  let h = Math.max(y1 - y0, LIVE_MAP_MIN_SIDE_KM) + 2 * side * LIVE_MAP_CROP_PAD;
  if (h / w > a) w = h / a;
  else h = w * a;
  // never wider than Germany: a road across the whole country is the national frame, cropped to nothing
  if (w > VG2500.width) {
    w = VG2500.width;
    h = VG2500.height;
  }
  return { x: (x0 + x1) / 2 - w / 2, y: (y0 + y1) / 2 - h / 2, w, h };
}

/** How far outside its frame a cropped map still draws a road (km). */
export const LIVE_MAP_FRAME_MARGIN_KM = 15;
/** How long a Land page waits for the live map's reads before it draws the base map instead (the main app's `LIVE_MAP_READ_MS`). */
export const LIVE_MAP_READ_MS = SETTINGS.liveMapReadMs;

type Pt = { readonly x: number; readonly y: number };

/** Douglas–Peucker over a polyline (iterative, so a long chain cannot overflow the stack). */
export function simplify(pts: readonly Pt[], tol: number): Pt[] {
  if (pts.length <= 2) return [...pts];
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
      const r = pts[k]!;
      const d = len === 0 ? Math.hypot(r.x - p.x, r.y - p.y) : Math.abs(dy * r.x - dx * r.y + q.x * p.y - q.y * p.x) / len;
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

/** One chain of `[lon, lat]` positions as a path in the asset's frame; "" when fewer than two whole-km points remain. */
function chainPath(coords: unknown): string {
  if (!Array.isArray(coords)) return "";
  const full = coords.flatMap((c) => (Array.isArray(c) && fin(c[0]) && fin(c[1]) ? [frameOf(c[1], c[0])] : []));
  const q = simplify(full, MAP_TOLERANCE_KM).map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
  const dedup = q.filter((p, i) => i === 0 || p.x !== q[i - 1]!.x || p.y !== q[i - 1]!.y);
  return dedup.length < 2 ? "" : `M${dedup.map((p) => `${String(p.x)} ${String(p.y)}`).join("L")}`;
}

const pathMemo = new WeakMap<object, ReadonlyMap<string, string>>();

/**
 * Every motorway's path from the lines answer's `data` (a FeatureCollection of MultiLineStrings keyed by
 * `properties.road`), built once per answer the site holds. A road with no drawable chain is left out.
 */
export function pathsOf(data: unknown): ReadonlyMap<string, string> {
  if (!isObj(data)) return new Map();
  const held = pathMemo.get(data);
  if (held !== undefined) return held;
  const out = new Map<string, string>();
  const features = Array.isArray(data["features"]) ? data["features"] : [];
  for (const f of features) {
    if (!isObj(f) || !isObj(f["properties"]) || !isObj(f["geometry"])) continue;
    const road = f["properties"]["road"];
    const g = f["geometry"];
    if (typeof road !== "string" || !/^A\d{1,3}$/u.test(road) || g["type"] !== "MultiLineString" || !Array.isArray(g["coordinates"])) continue;
    const d = g["coordinates"].map(chainPath).join("");
    if (d !== "") out.set(road, (out.get(road) ?? "") + d);
  }
  pathMemo.set(data, out);
  return out;
}

export type MapState = "free" | "roadworks" | "jam" | "closure";
type Counts = { readonly closures: number; readonly jams: number; readonly warnings: number; readonly roadworks: number };
/** One road on the map: its state now (or at the frame's hour), whether it has roadworks, the words it is named by. */
export type MapRoad = { readonly road: string; readonly state: MapState | null; readonly works: boolean; readonly label: string };

const STATES: readonly string[] = ["free", "roadworks", "jam", "closure"];

function countsOf(v: unknown): Counts | null {
  if (!isObj(v)) return null;
  const { closures, jams, warnings, roadworks } = v;
  return fin(closures) && fin(jams) && fin(warnings) && fin(roadworks) ? { closures, jams, warnings, roadworks } : null;
}

/** The main app's `motorwayCountsText`: "2 Sperrungen · 1 Stau · 4 Baustellen", warnings only when there are some. */
function countsWords(lang: Lang, c: Counts): string {
  const w = BLOCKS_COPY[lang].counts;
  return [plural(lang, w.closures, c.closures), plural(lang, w.jams, c.jams), ...(c.warnings > 0 ? [plural(lang, w.warnings, c.warnings)] : []), plural(lang, w.roadworks, c.roadworks)].join(" · ");
}

/** The words a line is named by: "A2 · 6 Sperrungen · 3 Staus · 0 Baustellen"; the road alone without a count. */
export function roadLabel(lang: Lang, road: string, c: Counts | null): string {
  if (c === null) return road;
  const none = c.closures + c.jams + c.warnings + c.roadworks === 0;
  return `${road} · ${none ? BLOCKS_COPY[lang].lmap.nothing : countsWords(lang, c)}`;
}

/**
 * The roads on the map, by number: every road drawn, its state from the states answer's `data.roads` (null: no state
 * read, a line coloured by nothing — never free).
 */
export function roadsOnMap(lang: Lang, drawn: Iterable<string>, states: unknown): MapRoad[] {
  const byRoad = new Map<string, Record<string, unknown>>();
  const rows = isObj(states) && Array.isArray(states["roads"]) ? states["roads"] : [];
  for (const r of rows) if (isObj(r) && typeof r["road"] === "string") byRoad.set(r["road"], r);
  return [...drawn].sort(compareMotorways).map((road) => {
    const r = byRoad.get(road);
    const s = r?.["state"];
    const state = typeof s === "string" && STATES.includes(s) ? (s as MapState) : null;
    const c = state === null ? null : countsOf(r?.["counts"]);
    return { road, state, works: state !== null && r?.["works"] === true, label: roadLabel(lang, road, c) };
  });
}

/** The past full hours of today the states answer offers, as the overlay carries them: `[hour, "HH:00"]`. */
export function hoursOf(states: unknown): [number, string][] {
  const hs = isObj(states) && Array.isArray(states["hours"]) ? states["hours"] : [];
  return hs.flatMap((h) => (isObj(h) && fin(h["hour"]) && Number.isInteger(h["hour"]) && h["hour"] >= 0 && h["hour"] <= 23 ? [[h["hour"], `${String(h["hour"]).padStart(2, "0")}:00`] as [number, string]] : []));
}

/** A frame of a cropped map, in the asset's units. */
export type MapFrame = { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
/**
 * Where a figure stands: its id, its frame (null: the national map), its title, whether it carries its own heading;
 * `order`: the roads in the order of the list the figure stands beside (the index's rows), which its lines and so its
 * Tab order follow, a road the list lacks after them by number.
 */
export type LiveMapPlace = { readonly id: string; readonly frame: MapFrame | null; readonly title: string; readonly heading: boolean; readonly order?: readonly string[] };

/** Whether a road's path has a vertex inside the frame widened by the margin — the roads a cropped map draws. */
export function pathInFrame(d: string, f: MapFrame): boolean {
  const m = LIVE_MAP_FRAME_MARGIN_KM;
  for (const p of d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/gu)) {
    const x = Number(p[1]);
    const y = Number(p[2]);
    if (x >= f.x - m && x <= f.x + f.w + m && y >= f.y - m && y <= f.y + f.h + m) return true;
  }
  return false;
}

/** A road's path id: the figure's id and the road number, nothing else. */
export const roadPathId = (road: string, id: string): string => `${id}-${road.replace(/[^A-Za-z0-9]/gu, "")}`;

/** The live map's reads: the lines (the figure stands or falls with them) and the states (null: lines coloured by nothing). */
export type LiveMapReads = { readonly lines: BlockRead; readonly states: BlockRead | null };

/** The register's lines for a summary of a source's values (`altered`, the DWD's "Datenbasis: …, zusammengefasst"), by register id. */
const ALTERED: readonly (readonly [string, string])[] = catalogue.credits
  .flatMap((c) => (c.altered === null ? [] : [[c.id, c.altered] as const]))
  .sort((a, b) => b[0].length - a[0].length);

/** The `altered` line of the register entry a family belongs to (`dwd_warnings` → `dwd`, `dwd_road_forecast` → `dwd_road`), or null. */
export function alteredLineOf(family: string): string | null {
  return ALTERED.find(([id]) => family === id || family.startsWith(`${id}_`))?.[1] ?? null;
}

/**
 * The attributions of `r`, each once, as credit lines; `skip` names families printed elsewhere. `summarised`: what is
 * drawn is our summary of the source's values (the weather per Kreis), so a source whose register entry prescribes a
 * line for that case is credited by it, never by its "Quelle:" line (data-steward C1, as `creditHtml` does); its
 * licence link stays.
 */
function creditsOfRead(lang: Lang, r: BlockRead | null, skip: ReadonlySet<string> = new Set(), summarised = false, now: Date = new Date()): string {
  if (r === null) return "";
  const c = contextOf(lang, r);
  const seen = new Set(skip);
  return r.meta.attribution
    .filter((a) => {
      if (seen.has(a.family)) return false;
      seen.add(a.family);
      return true;
    })
    .map((a) => {
      const own = summarised ? alteredLineOf(a.family) : null;
      return creditLine(c, own === null ? a : { ...a, text: datedCredit(own, now) });
    })
    // Two families of one register entry (`dwd_warnings`, `dwd_warnings_en`) give one summary line: print it once.
    .filter((line, i, all) => all.indexOf(line) === i)
    .join("");
}

const familiesOf = (r: BlockRead): ReadonlySet<string> => new Set(r.meta.attribution.map((a) => a.family));

/** The lines' credit (the BASt LCL) and the states' own beyond it (Autobahn GmbH). */
function roadCredits(lang: Lang, x: LiveMapReads): { readonly lines: string; readonly states: string } {
  return { lines: creditsOfRead(lang, x.lines), states: creditsOfRead(lang, x.states, familiesOf(x.lines)) };
}

/**
 * THE live map's figure, as the main app writes it: the base, every road in the frame a path inside a link to its page,
 * the hot ones (a closure or a jam) drawn again on top by reference, the controls `hidden` until the script shows them,
 * the legend and the credit lines of what is drawn. "" when no road is drawn.
 */
export function liveMapHtml(lang: Lang, x: LiveMapReads, at: LiveMapPlace): string {
  const paths = pathsOf(x.lines.data);
  const f = at.frame;
  const keys = [...paths.keys()].filter((r) => f === null || pathInFrame(paths.get(r)!, f));
  if (keys.length === 0) return "";
  const t = BLOCKS_COPY[lang].lmap;
  const byNumber = roadsOnMap(lang, keys, x.states?.data);
  const rank = (road: string): number => {
    const i = at.order?.indexOf(road) ?? -1;
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  const roads = at.order === undefined ? byNumber : [...byNumber].sort((a, b) => rank(a.road) - rank(b.road));
  const lines = roads.map((r) => `<a href="${esc(motorwayPath(lang, r.road))}" aria-label="${esc(r.label)}"><path id="${roadPathId(r.road, at.id)}" d="${paths.get(r.road)!}"/></a>`).join("");
  const warm = roads
    .filter((r) => r.state === "closure" || r.state === "jam")
    .map((r) => `<use href="#${roadPathId(r.road, at.id)}"/>`)
    .join("");
  const ids = at.id === LIVE_MAP_INDEX_ID ? { t: "mw-ov-t", d: "mw-ov-d", g: "mw-ov-g", h: "mw-ov-h" } : { t: `${at.id}-t`, d: `${at.id}-d`, g: `${at.id}-g`, h: `${at.id}-h` };
  const k = f === null ? 1 : Math.sqrt(Math.min(1, f.w / VG2500.width));
  const vb = f === null ? `0 0 ${String(VG2500.width)} ${String(VG2500.height)}` : `${n1(f.x)} ${n1(f.y)} ${n1(f.w)} ${n1(f.h)}`;
  const lineW = f === null ? String(MAP_LINE_W) : n1(MAP_LINE_W * k);
  const hotW = f === null ? String(MAP_HOT_W) : n1(MAP_HOT_W * k);
  const svg =
    `<svg class="motorway__svg motorway-overview__svg" viewBox="${vb}" role="group" aria-labelledby="${ids.t}" aria-describedby="${ids.d}" preserveAspectRatio="xMidYMid meet">` +
    `<title id="${ids.t}">${esc(at.title)}</title><desc id="${ids.d}">${esc(t.mapDesc)}</desc>` +
    `<g id="${ids.g}"><path class="mw-land" d="${VG2500.outline}"/><path class="mw-borders" d="${VG2500.borders}"/>` +
    `<g class="mw-line lmap__roads" stroke-width="${lineW}">${lines}</g>` +
    `<g class="mw-hot lmap__hot" stroke-width="${hotW}">${warm}</g>` +
    `</g></svg>`;
  const legend = [`<li><span class="mw-key mw-key--line" aria-hidden="true"></span>${esc(t.mapLine)}</li>`, ...(warm === "" ? [] : [`<li><span class="mw-key mw-key--hot" aria-hidden="true"></span>${esc(t.mapHot)}</li>`])];
  const cr = roadCredits(lang, x);
  const credits = VG2500_CREDIT_DE + cr.lines + (warm === "" ? "" : cr.states);
  const scale = f === null ? "" : ` data-gw="${String(VG2500.width)}"`;
  const head = at.heading ? `<h2 class="motorway__h2" id="${ids.h}">${esc(t.mapHead)}</h2>` : "";
  return (
    `<figure class="motorway__map motorway-overview lmap" id="${at.id}" aria-labelledby="${at.heading ? ids.h : ids.t}"${scale}>${head}` +
    liveBarHtml(lang) +
    `<div class="lmap__view">${svg}<p class="lmap__tip" aria-hidden="true" hidden></p></div>` +
    `<figcaption><ul class="motorway__legend">${legend.join("")}</ul>${liveLegendHtml(lang)}<div class="motorway__mapsrc">${credits}</div><ul class="lmap__twin" hidden></ul><div class="lmap__sasrc" hidden></div></figcaption></figure>`
  );
}

/** The main app's rail Ampel rule, its figures as the delay layer's legend names them (`RAIL_AMPEL_RULE`, unchanged). */
export const RAIL_AMPEL_FIGURES = { minTrips: 3, lateOverMin: 5, redCancelledPct: 20, redLatePct: 40, yellowLatePct: 10 } as const;

/** The delay layer's legend: what yellow and red mean by the rail Ampel's rule. Plain text: the caller escapes it. */
export function saLegendOf(lang: Lang): { readonly late: string; readonly bad: string; readonly share: string } {
  const t = BLOCKS_COPY[lang].lmap;
  const R = RAIL_AMPEL_FIGURES;
  return {
    late: fill(t.saLateKey, { latePct: R.yellowLatePct, min: R.lateOverMin }),
    bad: fill(t.saBadKey, { cancelledPct: R.redCancelledPct, redLatePct: R.redLatePct, min: R.lateOverMin }),
    share: fill(t.saShareKey, { n: R.minTrips }),
  };
}

/** The controls, `hidden` until the script shows them; the words the script needs ride in a `<template>`. */
function liveBarHtml(lang: Lang): string {
  const t = BLOCKS_COPY[lang].lmap;
  const sa = saLegendOf(lang);
  return (
    `<div class="lmap__bar" hidden>` +
    `<fieldset class="lmap__layers"><legend>${esc(t.layers)}</legend>` +
    `<label><input type="checkbox" name="roads" checked> ${esc(t.roads)}</label>` +
    `<label><input type="checkbox" name="works" checked> ${esc(t.works)}</label>` +
    `<label><input type="checkbox" name="rail"> ${esc(t.rail)}</label>` +
    `<label class="lmap__sub"><input type="checkbox" name="sa" disabled> ${esc(t.sa)}</label>` +
    `<label><input type="checkbox" name="warn"> ${esc(t.warn)}</label></fieldset>` +
    `<div class="lmap__zoom" role="group" aria-label="${esc(t.zoom)}">` +
    `<button type="button" name="in" aria-label="${esc(t.zoomIn)}">+</button>` +
    `<button type="button" name="out" aria-label="${esc(t.zoomOut)}">−</button>` +
    `<button type="button" name="reset">${esc(t.reset)}</button></div>` +
    `<label class="lmap__time">${esc(t.time)} <input type="range" name="t" min="0" max="0" value="0" step="1"></label>` +
    `<output class="lmap__when">${esc(t.now)}</output>` +
    `<p class="lmap__hint">${esc(t.hint)}</p>` +
    `<p class="lmap__status" role="status"></p>` +
    `<template class="lmap__tpl"><span class="lmap__now">${esc(t.now)}</span><span class="lmap__asof">${esc(t.asOf)}</span><span class="lmap__loading">${esc(t.loading)}</span><span class="lmap__none">${esc(t.none)}</span><span class="lmap__warnpast">${esc(t.warnPast)}</span><span class="lmap__salate">${esc(sa.late)}</span><span class="lmap__sabad">${esc(sa.bad)}</span></template>` +
    `</div>`
  );
}

/** The four states' legend and the layers' keys, shown by the script in place of the no-script one. */
function liveLegendHtml(lang: Lang): string {
  const t = BLOCKS_COPY[lang].lmap;
  const k = (cls: string, word: string): string => `<li><span class="mw-key ${cls}" aria-hidden="true"></span>${esc(word)}</li>`;
  const lk = (layer: string, cls: string, word: string): string => `<li class="lmap__lg lmap__lg--${layer}" hidden><span class="mw-key ${cls}" aria-hidden="true"></span>${esc(word)}</li>`;
  const ln = (layer: string, word: string): string => `<li class="lmap__lg lmap__lg--${layer}" hidden>${esc(word)}</li>`;
  const sa = saLegendOf(lang);
  return (
    `<ul class="motorway__legend lmap__legend" hidden>${k("mw-key--line", t.free)}${k("lmap__key--works", t.roadworks)}${k("mw-key--jam", t.jam)}${k("mw-key--closure", t.closure)}` +
    `${lk("rail", "lmap__key--rail", t.railLegend)}${lk("rail", "lmap__key--station", t.station)}${lk("warn", "lmap__key--warn", t.warnLegend)}` +
    `${lk("sa", "lmap__key--sa-late", sa.late)}${lk("sa", "lmap__key--sa-bad", sa.bad)}${ln("sa", sa.share)}</ul>`
  );
}

// ---------------------------------------------------------------------------
// The overlay: a class and the words per road, the credit lines of every toggle combination, the hours on offer
// ---------------------------------------------------------------------------

/** Every combination of the toggles (16): roads, works, rail, warn — one bit each. */
export const LAYER_KEYS: readonly string[] = Array.from({ length: 16 }, (_, i) => (15 - i).toString(2).padStart(4, "0"));
type Layers = { readonly roads: boolean; readonly works: boolean; readonly rail: boolean; readonly warn: boolean };
const layersOf = (k: string): Layers => ({ roads: k[0] === "1", works: k[1] === "1", rail: k[2] === "1", warn: k[3] === "1" });

/** How one road is drawn under the toggles — the script's rule too: null not drawn, "line" drawn and coloured by nothing. */
export function drawnAs(r: Pick<MapRoad, "state" | "works">, l: Layers): MapState | "line" | null {
  if (l.roads) {
    if (r.state === null || r.state === "free" || (r.state === "roadworks" && !l.works)) return "line";
    return r.state;
  }
  return l.works && r.works ? "roadworks" : null;
}

/** DB InfraGO's credit line for the rail lines, the year stored with the asset at download (never a clock's). */
export const RAIL_INFRAGO_CREDIT_DE =
  `<p class="credit" lang="de"><a href="https://registry.gdi-de.org/id/de.bund.dbinfragoag/DE.DBINFRAGOAG.STRECKENNETZ" rel="license noopener noreferrer">` +
  `Datenquelle: DB InfraGO AG, Bahn-Geodaten / ${String(RAIL_INFRAGO.year)}, CC BY 4.0, bearbeitet</a></p>`;

/** The credit lines each source prints, read once per overlay. */
export type OverlayCredits = { readonly lines: string; readonly states: string; readonly stations: string; readonly warn: string };

/** The figure's credit lines for each combination of the toggles: a line exactly when an element of its source is drawn. */
export function overlayCredits(roads: readonly MapRoad[], c: OverlayCredits, stations: number, kreise: number | null): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of LAYER_KEYS) {
    const l = layersOf(key);
    const drawn = roads.map((r) => drawnAs(r, l)).filter((d) => d !== null);
    out[key] =
      VG2500_CREDIT_DE +
      (drawn.length > 0 ? c.lines : "") +
      (drawn.some((d) => d !== "line") ? c.states : "") +
      (l.rail && RAIL_INFRAGO.d !== "" ? RAIL_INFRAGO_CREDIT_DE : "") +
      (l.rail && stations > 0 ? c.stations : "") +
      (l.warn && kreise !== null && kreise > 0 ? c.warn : "");
  }
  return out;
}

/** The Kreise's names by AGS (VG2500 `GEN`, the same file and credit). */
export const KREIS_NAMES: ReadonlyMap<string, string> = new Map(VG2500_KREISE.kreise.map(([ags, name]) => [ags, name]));

/** A DWD Warnstufe's name: the German name exact; elsewhere with our gloss, marked as ours. */
export function warnLevelText(lang: Lang, level: number): string {
  const i = String(Math.min(4, Math.max(1, level))) as "1" | "2" | "3" | "4";
  const de = BLOCKS_COPY.de.place.warnings.level[i];
  if (lang === "de") return de;
  return `${de} (${fill(BLOCKS_COPY[lang].mw.weather.gloss, { g: BLOCKS_COPY[lang].place.warnings.level[i] })})`;
}

/** The warned Kreise: `[ags, level, words]` per Kreis with a level 1 or above and a VG2500 Kreis, the highest first. */
export function kreiseOnMap(lang: Lang, data: unknown): [string, number, string][] {
  const features = isObj(data) && Array.isArray(data["features"]) ? data["features"] : [];
  return features
    .flatMap((f): [string, number, string][] => {
      if (!isObj(f) || typeof f["id"] !== "string" || !isObj(f["properties"])) return [];
      const ags = f["id"];
      const level = f["properties"]["level"];
      const name = KREIS_NAMES.get(ags);
      if (!fin(level) || level < 1 || name === undefined) return [];
      const ev = (Array.isArray(f["properties"]["events"]) ? f["properties"]["events"] : []).filter((e): e is string => typeof e === "string" && e !== "");
      return [[ags, Math.min(4, Math.floor(level)), `${name} · ${warnLevelText(lang, level)}${ev.length > 0 ? ` · ${ev.join(", ")}` : ""}`]];
    })
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
}

const berlinHm = (d: Date): string => dateTimeFormat("en-GB", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);

export type OverlayReads = LiveMapReads & { readonly states: BlockRead; readonly stations: BlockRead | null; readonly warn: BlockRead | null; readonly hour: number | null };

/**
 * The overlay the script applies: `[road, state, works, label]` per road drawn, the warned Kreise (null at a past hour:
 * the weather layer is not replayed), the credits of every combination, the hours on offer and, for a kept copy of the
 * warnings past its life, the Berlin time it was read at.
 */
export function overlayPayload(lang: Lang, x: OverlayReads): { at: string | null; roads: [string, string, 0 | 1, string][]; kreise: [string, number, string][] | null; credits: Record<string, string>; hours: [number, string][]; warnAt: string | null } {
  const roads = roadsOnMap(lang, pathsOf(x.lines.data).keys(), x.states.data);
  const hours = hoursOf(x.states.data);
  const kreise = x.hour !== null ? null : x.warn === null ? [] : kreiseOnMap(lang, x.warn.data);
  const stations = x.stations === null ? 0 : stationsOf(x.stations.data).length;
  const cr = roadCredits(lang, x);
  const credits = overlayCredits(roads, { ...cr, stations: creditsOfRead(lang, x.stations), warn: creditsOfRead(lang, x.warn, new Set(), true) }, stations, kreise === null ? null : kreise.length);
  const at = x.hour === null ? null : (hours.find(([h]) => h === x.hour)?.[1] ?? `${String(x.hour).padStart(2, "0")}:00`);
  const warnAt = kreise === null || x.warn === null || !x.warn.stale ? null : berlinHm(new Date(Date.parse(x.warn.meta.generatedAt)));
  return { at, roads: roads.map((r) => [r.road, r.state ?? "", r.works ? 1 : 0, r.label]), kreise, credits, hours, warnAt };
}

// ---------------------------------------------------------------------------
// The two geometry layers
// ---------------------------------------------------------------------------

type Station = { readonly slug: string; readonly name: string; readonly lat: number; readonly lon: number };

/** The stations of the rail-stations answer: a Point, a slug of the id alphabet and a name each. */
export function stationsOf(data: unknown): Station[] {
  const features = isObj(data) && Array.isArray(data["features"]) ? data["features"] : [];
  return features.flatMap((f) => {
    if (!isObj(f) || !isObj(f["geometry"]) || !isObj(f["properties"])) return [];
    const c = f["geometry"]["coordinates"];
    const { slug, name } = f["properties"];
    if (f["geometry"]["type"] !== "Point" || !Array.isArray(c) || !fin(c[0]) || !fin(c[1]) || typeof slug !== "string" || !/^[a-z0-9-]+$/u.test(slug) || typeof name !== "string") return [];
    return [{ slug, name, lat: c[1], lon: c[0] }];
  });
}

/** A station dot's id: our slug (no provider id, no coordinate). */
export const stationDotId = (slug: string): string => `lms-${slug.replace(/[^a-z0-9-]/gu, "")}`;

/** The rail layer: DB InfraGO's lines, then one dot per station on top, each a link to its station page. */
export function railLayerSvg(lang: Lang, data: unknown): string {
  const dots = stationsOf(data)
    .map((s) => {
      const p = frameOf(s.lat, s.lon);
      return `<a href="${esc(stationPath(lang, s.slug))}" aria-label="${esc(s.name)}"><circle id="${stationDotId(s.slug)}" cx="${n1(p.x)}" cy="${n1(p.y)}" r="2.2"/></a>`;
    })
    .join("");
  return `<g class="lmap__rail"><path class="lmap__rail-line" d="${RAIL_INFRAGO.d}"/><g class="lmap__stations">${dots}</g></g>`;
}

/** The weather layer's Kreise, every one, none coloured: the script colours the ones the overlay names. */
export function kreiseLayerSvg(): string {
  return `<g class="lmap__kreise" aria-hidden="true">${VG2500_KREISE.kreise.map(([ags, , d]) => `<path id="lmk-${ags}" d="${d}"/>`).join("")}</g>`;
}

// ---------------------------------------------------------------------------
// The reads
// ---------------------------------------------------------------------------

type Timeout = { readonly timeoutMs?: number };

/** The figure's reads: the lines (null without them) and the states now beside them (null when they fail). */
export async function readLiveMap(cache: ApiCache, lang: Lang, o: Timeout = {}): Promise<LiveMapReads | null> {
  const [lines, states] = await Promise.all([readBlock(cache, lang, "/v1/map/layers/motorways", undefined, o), readBlock(cache, lang, "/v1/map/motorway-states", undefined, o)]);
  return lines === null ? null : { lines, states };
}

/**
 * The figure's reads, or null past `ms` (the page's budget for its map): a late or failed read drops only the live map,
 * and the page draws its base map instead.
 */
export async function readLiveMapWithin(cache: ApiCache, lang: Lang, ms: number, o: Timeout = {}): Promise<LiveMapReads | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((r) => (timer = setTimeout(() => r(null), ms)));
  try {
    return await Promise.race([readLiveMap(cache, lang, o).catch(() => null), late]);
  } finally {
    clearTimeout(timer);
  }
}

/** The overlay's reads; null when the lines or the states (now or at the hour) are not read. */
export async function readOverlay(cache: ApiCache, lang: Lang, hour: number | null, o: Timeout = {}): Promise<OverlayReads | "no-hour" | null> {
  const hp = hour === null ? undefined : { hour };
  const [lines, statesAnswer, stations, warn] = await Promise.all([
    readBlock(cache, lang, "/v1/map/layers/motorways", undefined, o),
    cache.get<unknown>("/v1/map/motorway-states", hp, { apiLang: apiLangOf(lang), ...o }),
    readBlock(cache, lang, "/v1/map/layers/rail-stations", undefined, o),
    hour === null ? readBlock(cache, lang, "/v1/map/layers/weather-districts", undefined, o) : Promise.resolve(null),
  ]);
  if (statesAnswer.state === "not-found") return "no-hour";
  if (lines === null || (statesAnswer.state !== "fresh" && statesAnswer.state !== "stale")) return null;
  const e: unknown = statesAnswer.envelope;
  const meta = isObj(e) && isObj(e["meta"]) ? metaOf(e["meta"]) : null;
  if (meta === null || !isObj(e)) return null;
  const states: BlockRead = { data: e["data"], meta, heldMs: statesAnswer.ageMs, stale: statesAnswer.state === "stale" };
  return { lines, states, stations, warn, hour };
}
