/**
 * The motorway page's sections beside its live cards, as today's page (the main app's road page) writes them, in its
 * order: the map (`mw-map-h`), the rules of every motorway (`mw-rules`), the road's questions (`mw-faq-h`) and the
 * assistant block (`motorway-ask-t`). Each is written from the answers the page already reads and nothing else:
 *
 *  - the map: the road's line of `/v1/map/layers/motorways` (the BASt LCL chains the live map draws), its junctions of
 *    `listMotorways` and the reports of `getMotorwayConditions` that carry a point, each mark linked to its row;
 *  - the rules: today's page's own curated lines (the speed, the rescue lane, the emergency numbers), their review
 *    date and their credit line from the site's register (`viafrei_rules`); above them the lorry ban's outlook over the
 *    road's Länder (an exit page: its junction's Land), from viafrei-api's `getLorryBanOutlook`, as today's page says it;
 *  - the questions: the road-wide counts of the conditions, and the junctions the reports are placed on;
 *  - the assistant block: the connect button, the endpoint chip and up to three example questions answered from this
 *    page's rows (`ASK_EXAMPLES`), each with its source and the connect note.
 *
 * Pure; every value is escaped here.
 */
import { creditLine as creditFrame, esc, raw } from "@viafrei/design";
import { sourceCredit } from "../site/source-list.js";
import { VG2500, VG2500_CREDIT_DE } from "../generated/vg2500.js";
import type { Attribution } from "../home/germany-now.js";
import { hatchedHtml } from "./hatched-marks.js";
import { creditLine, creditNotesHtml } from "../home/tiles-render.js";
import { wayOf } from "../home/report-text.js";
import { connectNoteLineHtml, endpointChipHtml } from "../lib/connect-note.js";
import { dateTimeFormat } from "../lib/intl-formats.js";
import { TAGS } from "../lib/dates.js";
import { motorwayExitPath } from "../site/motorways.js";
import { pathFor, type Lang } from "../site/pages.js";
import { entryLinkHtml, withEntryLink } from "../site/source-entry.js";
import { exitSlug } from "../site/slug.js";
import { atOf, berlinDayOf, berlinWhen, contextOf, sourcesFoot, type BlockRead } from "./common.js";
import { BLOCKS_COPY, fill, plural } from "./copy.js";
import { closureIdle, directionHtml, familiesOfSituation, ownHeadline, phaseOf, publishedHeadline, titleHtml, whereHtml, type Situation } from "./entry.js";
import { frameOf } from "./state-map.js";
import { pathsOf } from "./live-map.js";
import { alteredLineOf, creditTextOf, isWarningsFamily } from "../site/summary-credit.js";
import { amenityLabel, creditLinesFor, FAST_KW, type fastChargingOf, type truckSpaceOf } from "./motorway-layers.js";
import { distanceText } from "./place-fuel.js";
import { aheadBehind, youMapLegendHtml, youMapSvg, type PageYou } from "./motorway-you.js";
import { roadGaps } from "./motorway-first.js";
import { junctionLinkHtml, junctionNameHtml, wholeJunction } from "./junction-name.js";
import { facilityName } from "./motorway-around.js";
import { contextSources, OVERVIEW_LABELS_MAX, OVERVIEW_MIN_POPULATION, renderContext, type MapTown } from "./map-context.js";
import { showsOriginal } from "../i18n/original.js";

/** A junction of the road, as `listMotorways` states it. */
export type RoadJunction = { readonly id: string; readonly number: string | null; readonly name: string; readonly kind: string; readonly state: string | null; readonly lat: number; readonly lon: number; readonly km?: number | null; readonly order?: number | null };
/** A report of the conditions, with the card it is listed in (`closures`, `jams`, `roadworks`, `warnings`) and its row's anchor. */
export type PlacedReport = { readonly s: Situation & { readonly kind: string }; readonly card: "closures" | "jams" | "roadworks" | "warnings"; readonly anchor: string };
/** A planned full closure of the coming days (`roadStatus`, status planned). */
type PlannedItem = { readonly term?: string; readonly sourceFamily?: string; readonly title: string | null; readonly subtitle: string | null; readonly from: string | null; readonly wordsPhase?: Situation["wordsPhase"] };

const nameHtml = (n: string): string => `<span translate="no">${esc(n)}</span>`;
const svgName = (n: string): string => `<tspan translate="no">${esc(n)}</tspan>`;
/** A junction named in the SVG's words, as {@link junctionNameHtml} names it, its name a `tspan`. */
const svgJunction = (lang: Lang, n: string): string => junctionNameHtml(lang, n).replace(/<span translate="no">/gu, '<tspan translate="no">').replace(/<\/span>/gu, "</tspan>");
const r1 = (n: number): string => String(Math.round(n * 10) / 10);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** A template with HTML slots: the template escaped, the slots put in as given. */
function fillHtml(template: string, slots: Readonly<Record<string, string>>, vars: Readonly<Record<string, string | number>> = {}): string {
  const keys = Object.keys(slots);
  let out: string = esc(fill(template, { ...vars, ...Object.fromEntries(keys.map((k, i) => [k, `\u0000${String(i)}\u0000`])) }));
  keys.forEach((k, i) => {
    out = out.replace(`\u0000${String(i)}\u0000`, () => slots[k] ?? "");
  });
  return out;
}

/** The junction's own name without the register's type word ("AS Pocking" → "Pocking"), the form a report is placed by. */
const bareName = (n: string): string => n.replace(/^(?:AS|AK|AD|AD\.|AK\.)\s+/u, "").trim();

/** The exit page of a junction, as the route's strip links it. */
const exitHref = (lang: Lang, road: string, j: RoadJunction): string => motorwayExitPath(lang, road, exitSlug({ no: j.number, name: bareName(j.name) }));

// ---------------------------------------------------------------------------
// The map
// ---------------------------------------------------------------------------


type MarkKind = "closure" | "roadworks" | "jam";
const MARK_OF: Readonly<Record<PlacedReport["card"], MarkKind | null>> = { closures: "closure", roadworks: "roadworks", jams: "jam", warnings: null };

type RoadMapInput = {
  readonly lines: BlockRead | null;
  /** A render for a radius: the position, drawn on top with its legend line (and off the road the entry and the way to it). */
  readonly you?: PageYou | null;
  /** Whether the page renders the row of an anchor (`mw-pk3`): a mark links only to a row the page holds (#1085 AC 2). */
  readonly linkable?: (anchor: string) => boolean;
  readonly junctions: readonly RoadJunction[] | null;
  readonly reports: readonly PlacedReport[];
  readonly cond: BlockRead;
  readonly parking?: BlockRead | null;
  readonly charging?: BlockRead | null;
  readonly roadWeather?: BlockRead | null;
  /** The DWD warnings on the road (`listMotorwayWeatherWarnings`): those in force are a mark on the line (M25). */
  readonly warnings?: BlockRead | null;
  /** The towns of the map's context (`getMapTowns`, the overview's): named on the map, credited when drawn. */
  readonly towns?: BlockRead | null;
};

type FramePoint = { readonly x: number; readonly y: number };

/** The register's line for our summary of the DWD warnings' areas ("Datenbasis: …, zusammengefasst"): the M25 marks' credit. */
const DWD_SUMMARY = alteredLineOf("dwd_warnings");

/** The credit of the warning marks: what they show, the summary line, the link to the source's entry and the notes the warnings' answer owes. */
export function marksCreditHtml(lang: Lang, shows: string, warnings: BlockRead | null): string {
  if (DWD_SUMMARY === null) return "";
  const by = warnings?.meta.attribution.find((a) => isWarningsFamily(a.family));
  const notes = warnings === null || by === undefined ? "" : creditNotesHtml(contextOf(lang, warnings), by.family);
  const after = by === undefined ? "" : entryLinkHtml(lang, by) + notes;
  return creditFrame({ body: raw(`<span lang="${lang}">${esc(shows)}</span> ${esc(DWD_SUMMARY)}`), after: raw(after), ...(notes === "" ? {} : { modifier: "credit--note" }) });
}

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

/** A point mark of a service layer: its frame point, the row it links to, the link's name and its publisher's family. */
type PointMark = { readonly p: { readonly x: number; readonly y: number }; readonly anchor: string; readonly label: string; readonly family: string; readonly amen?: string | null };

const objOf = (v: unknown): Record<string, unknown> | null => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const listOf = (v: unknown): readonly unknown[] => (Array.isArray(v) ? (v as unknown[]) : []);
const textOf = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);
function latLonOf(v: unknown): { readonly lat: number; readonly lon: number } | null {
  const o = objOf(v);
  const lat = o?.["lat"];
  const lon = o?.["lon"];
  return typeof lat === "number" && typeof lon === "number" && Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null;
}

/** The map's point layers (today's M6 marks): the parking sites, the chargers and the road-weather stations, each linked to its row. */
function pointMarks(lang: Lang, i: RoadMapInput): { readonly parking: PointMark[]; readonly charging: PointMark[]; readonly weather: PointMark[] } {
  const c = BLOCKS_COPY[lang].mw.map;
  const named = (kind: string, n: string | null): string => (n === null ? esc(kind) : `${esc(kind)} · ${svgName(n)}`);
  // a road-weather station named after its junction ("AK Regensburg") says the junction type in the page's words (#449)
  const weatherName = (n: string | null): string => (n === null ? esc(c.weather) : `${esc(c.weather)} · ${svgJunction(lang, n)}`);
  const parking = listOf(i.parking?.data).flatMap((v, k) => {
    const o = objOf(v);
    const at = latLonOf(o?.["location"]);
    // a site whose reading is given only after the terms are accepted is never marked (today's `neverMarked`), nor a
    // share-alike database's site (M11: those stand in their own block beside the list, never on the map)
    if (o === null || at === null || o["termsRequired"] === true) return [];
    const family = textOf(o["sourceFamily"]) ?? "";
    if (i.parking?.meta.attribution.some((a) => a.family === family && a.shareAlike === true) === true) return [];
    return [{ p: frameOf(at.lat, at.lon), anchor: `mw-pk${String(k)}`, label: named(c.parking, facilityName(lang, textOf(o["name"]))), family, amen: amenityLabel(lang, o["amenities"]) }];
  });
  const charging = listOf(objOf(i.charging?.data)?.["sites"]).flatMap((v, k) => {
    const o = objOf(v);
    const at = latLonOf(o?.["location"]);
    const family = textOf(o?.["sourceFamily"]);
    if (o === null || at === null || textOf(o["siteId"]) === null || family === null) return [];
    return [{ p: frameOf(at.lat, at.lon), anchor: `mw-ch${String(k)}`, label: named(c.charging, textOf(o["name"]) ?? textOf(o["operator"])), family }];
  });
  const rw = objOf(i.roadWeather?.data);
  // the card's own rows: a station with its next hour, in its order (`mw-rw<i>`)
  const stations = rw === null || rw["available"] === false ? [] : listOf(rw["stations"]).filter((v) => listOf(objOf(v)?.["hours"]).length > 0);
  const weather = stations.flatMap((v, k) => {
    const o = objOf(v);
    const at = latLonOf(o?.["location"]);
    return o === null || at === null ? [] : [{ p: frameOf(at.lat, at.lon), anchor: `mw-rw${String(k)}`, label: weatherName(textOf(o["name"])), family: "" }];
  });
  return { parking, charging, weather };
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
const pointBox = (p: { readonly x: number; readonly y: number }, half: number): Rect => ({ x0: p.x - half, y0: p.y - half, x1: p.x + half, y1: p.y + half });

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
function networkOf(lines: BlockRead, road: string): ReadonlyMap<string, readonly (readonly FramePoint[])[]> {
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
  const features = listOf(objOf(r?.data)?.["features"]);
  return features.flatMap((f, i): MapTown[] => {
    const g = objOf(objOf(f)?.["geometry"]);
    const c = listOf(g?.["coordinates"]);
    const name = objOf(objOf(f)?.["properties"])?.["name"];
    if (typeof name !== "string" || name.trim() === "" || typeof c[0] !== "number" || typeof c[1] !== "number") return [];
    return [{ name: name.trim(), ...frameOf(c[1], c[0]), pop: OVERVIEW_MIN_POPULATION + features.length - i }];
  });
}

/**
 * The road's own frame (0.11.7's `viewBoxOf`): its line's extent with a margin, at least 60 km across; a north-south
 * road a portrait box, an east-west one a landscape box (never thinner than 3:4). Germany whole when nothing is drawn.
 */
function roadFrame(pts: readonly FramePoint[]): { readonly x: number; readonly y: number; readonly w: number; readonly h: number } {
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
function chainsOfPath(d: string): FramePoint[][] {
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
function radiusFrame(you: PageYou): { readonly x: number; readonly y: number; readonly w: number; readonly h: number } {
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

export function roadMapHtml(lang: Lang, road: string, i: RoadMapInput, now: Date): string {
  const { lines, junctions, reports, cond } = i;
  if (lines === null) return "";
  const d = pathsOf(lines.data).get(road);
  if (d === undefined || d === "") return "";
  const c = BLOCKS_COPY[lang].mw.map;
  const js = junctions ?? [];
  const chains = chainsOfPath(d);
  const pts = chains.flat();
  const jp = js.map((j) => frameOf(j.lat, j.lon));
  // with a position the map is drawn in the radius's frame (0.11.7's `aroundBox`), else the road's own box
  const zoom = i.you == null ? null : radiusFrame(i.you);
  const vb = zoom ?? roadFrame(pts.length === 0 ? jp : pts);
  const u = Math.max(vb.w, vb.h) / 110;
  // in the radius's frame a point is drawn (and keyed in the legend) only where the frame shows it
  const shown = (p: FramePoint): boolean => zoom === null || (p.x >= zoom.x && p.x <= zoom.x + zoom.w && p.y >= zoom.y && p.y <= zoom.y + zoom.h);
  const marks = reports.flatMap((r) => {
    const k = MARK_OF[r.card];
    if (k === null || r.s.location === null) return [];
    const p = frameOf(r.s.location.lat, r.s.location.lon);
    return shown(p) ? [{ r, k, p }] : [];
  });
  const of = (k: MarkKind): typeof marks => marks.filter((m) => m.k === k);
  const dot = (p: { readonly x: number; readonly y: number }): string => `M${r1(p.x)} ${r1(p.y)}h0`;
  const first = jp[0];
  const last = jp.at(-1);
  const all0 = pointMarks(lang, i);
  const layer = { parking: all0.parking.filter((m) => shown(m.p)), charging: all0.charging.filter((m) => shown(m.p)), weather: all0.weather.filter((m) => shown(m.p)) };
  const warnD = warnedPath(chains, i.warnings, shown);
  // D13: with a direction the stretch ahead of the person and behind them shaded (off the road, cut at the entry)
  const cut = i.you == null ? null : i.you.entry !== null && !i.you.onRoad ? i.you.entry.j : i.you.anchor;
  const sides = i.you == null || cut === null ? null : aheadBehind(chains, frameOf(cut.lat, cut.lon), i.you.dir);
  const runsD = (runs: readonly (readonly FramePoint[])[]): string => runs.map((run) => `M${run.map((q) => `${r1(q.x)} ${r1(q.y)}`).join("L")}`).join("");
  const delays = placeDelayLabels(
    of("jam").flatMap((m) => (m.r.s.delayMin === null || m.r.s.delayMin <= 0 ? [] : [{ x: m.p.x, y: m.p.y, delayMin: m.r.s.delayMin }])),
    (m) => fill(BLOCKS_COPY[lang].mw.messages.delay, { m }),
    u,
  );
  const avoid = [...pts.map((p) => pointBox(p, u * 0.6)), ...marks.map((m) => pointBox(m.p, u * 1.2)), ...delays.map((l) => l.box)];
  // #984: the context (the Land names, the Großstädte of `getMapTowns`, the other motorways, the scale and the north
  // arrow), as 0.11.7's overview draws it (`renderContext`), its labels kept clear of the line and the marks
  const ctx = renderContext({ vb, u, mode: "overview", road, context: { towns: townsOf(i.towns), network: networkOf(lines, road) }, avoid });
  const dots = (cls: string, ms: readonly PointMark[], size: number): string[] => (ms.length === 0 ? [] : [`<path class="${cls}" d="${ms.map((m) => dot(m.p)).join("")}" stroke-width="${r1(u * size)}"/>`]);
  const parts = [
    `<path class="mw-land" d="${VG2500.outline}"/>`,
    `<path class="mw-borders" d="${VG2500.borders}"/>`,
    ctx.under,
    ...(sides === null || sides.behind.length === 0 ? [] : [`<path class="mw-behind" d="${runsD(sides.behind)}" stroke-width="${r1(u * 3)}"/>`]),
    ...(sides === null || sides.ahead.length === 0 ? [] : [`<path class="mw-ahead" d="${runsD(sides.ahead)}" stroke-width="${r1(u * 3)}"/>`]),
    // M25: the DWD mark on the line, under it
    ...(warnD === "" ? [] : [`<path class="mw-warn" d="${warnD}" stroke-width="${r1(u * 2.2)}"/>`]),
    `<path class="mw-line" d="${d}" stroke-width="${r1(u * 0.7)}"/>`,
    // F4b: each chain's two ends capped in the line's colour, so a break reads as one
    ...(chains.length === 0 ? [] : [`<path class="mw-ends" d="${chains.flatMap((ch) => [dot(ch[0]!), dot(ch.at(-1)!)]).join("")}" stroke-width="${r1(u * 1.3)}"/>`]),
    ...(jp.length === 0 ? [] : [`<path class="mw-junctions" d="${jp.map(dot).join("")}" stroke-width="${r1(u / 3)}"/>`]),
    ctx.over,
    // #891 (K1–K6): a ring on a drawn site's own point for what its publisher states present, under the site's dot
    ...layer.parking.flatMap((m) => (m.amen == null ? [] : [`<path class="mw-amen" d="${dot(m.p)}" stroke-width="${r1(u * 2)}"><title>${esc(m.amen)}</title></path>`])),
    ...dots("mw-parking", layer.parking, 0.8),
    ...dots("mw-charging", layer.charging, 0.7),
    ...dots("mw-weather", layer.weather, 0.8),
    ...(["roadworks", "jam", "closure"] as const).flatMap((k) => (of(k).length === 0 ? [] : [`<path class="mw-${k}" d="${of(k).map((m) => dot(m.p)).join("")}" stroke-width="${r1(u * 1.5)}"/>${k === "roadworks" ? hatchedHtml("mw-hatch", of(k).map((m) => dot(m.p)).join(""), u * 1.5) : ""}`])),
    ...(delays.length === 0 ? [] : [`<g class="mw-delay">${delays.map((l) => `<text x="${r1(l.x)}" y="${r1(l.y)}" font-size="${r1(u * 1.9)}">${esc(l.text)}</text>`).join("")}</g>`]),
  ];
  const word: Readonly<Record<MarkKind, string>> = { closure: c.closure, roadworks: c.roadworks, jam: c.jam };
  // a report's mark is named by its stretch in the page's words (#449), never by the publisher's German title; the German
  // page keeps the title; a report without its publisher's title is named by its stretch there too
  const markWhere = (s: PlacedReport["s"]): string => {
    const title = publishedHeadline(s);
    if (showsOriginal(lang) && title !== "") return ` · ${svgName(title)}`;
    const ends = [s.position?.junctionFrom ?? null, s.position?.junctionTo ?? null].filter((n): n is string => n !== null && n.trim() !== "");
    return ends.length === 0 ? "" : ` · ${[...new Set(ends)].map((n) => svgJunction(lang, n)).join(" – ")}`;
  };
  const linkOf = (anchor: string, label: string, p: { readonly x: number; readonly y: number }): string => `<a class="map-link" href="#${esc(anchor)}"><title>${label}</title><path class="map-hit" d="${dot(p)}"/></a>`;
  // the reports' links last: an SVG has no z-index, and a report's target must lie above a site's at the same spot
  // 2.4.8 (#1085 AC 2): every mark whose row this render holds links to it; a row the page does not render, no link
  const linkable = i.linkable ?? ((): boolean => true);
  const links = [...[...layer.parking, ...layer.charging, ...layer.weather].filter((m) => linkable(m.anchor)).map((m) => linkOf(m.anchor, m.label, m.p)), ...marks.filter((m) => linkable(m.r.anchor)).map((m) => linkOf(m.r.anchor, `${esc(word[m.k])}${markWhere(m.r.s)}`, m.p))];
  const stand = fill(c.stand, { t: berlinWhen(lang, atOf(cond), now) });
  const counted = (t: string, n: number): string => `${t} (${String(n)})`;
  const kinds = (["closure", "roadworks", "jam"] as const).filter((k) => of(k).length > 0);
  const countsDesc = kinds.map((k) => counted(word[k], of(k).length)).join(", ");
  const ja = js[0];
  const jb = js.at(-1);
  const countedPart = countsDesc === "" ? "" : " " + esc(countsDesc) + ".";
  const desc = first === undefined || last === undefined || ja === undefined || jb === undefined ? "" : `${fillHtml(c.desc, { a: svgJunction(lang, ja.name), b: svgJunction(lang, jb.name) }, { road })}${countedPart} ${esc(stand)}.`;
  const svg =
    `<svg class="motorway__svg" viewBox="${r1(vb.x)} ${r1(vb.y)} ${r1(vb.w)} ${r1(vb.h)}" role="${links.length > 0 ? "group" : "img"}" aria-labelledby="mw-map-t${desc === "" ? "" : " mw-map-d"}" preserveAspectRatio="xMidYMid meet">` +
    `<title id="mw-map-t">${esc(fill(c.title, { road }))}</title>` +
    (desc === "" ? "" : `<desc id="mw-map-d">${desc}</desc>`) +
    `<g id="mw-map-g">${parts.join("")}</g>` +
    (links.length === 0 ? "" : `<g class="map-links">${links.join("")}</g>`) +
    // the position last, above every mark and every mark's link (#1085 AC 2), outside the drawn group (the thumbnail's)
    (i.you == null ? "" : youMapSvg(i.you, u, frameOf, r1)) +
    `<text class="mw-stand" x="${r1(vb.x + u)}" y="${r1(vb.y + vb.h - u)}" font-size="${r1(u * 1.9)}">${esc(stand)}</text>` +
    `</svg>`;
  // the keys in today's tier order: the line, the reports, then the parking, the chargers and the stations
  const key = (cls: string, t: string): string => `<li><span class="mw-key mw-key--${cls}" aria-hidden="true"></span>${esc(t)}</li>`;
  const keys = [
    key("line", c.junction),
    ...kinds.map((k) => key(k, counted(word[k], of(k).length))),
    ...(warnD === "" ? [] : [key("warn", c.warning)]),
    ...(sides === null || sides.ahead.length === 0 ? [] : [key("ahead", BLOCKS_COPY[lang].mw.you.mapAhead)]),
    ...(sides === null || sides.behind.length === 0 ? [] : [key("behind", BLOCKS_COPY[lang].mw.you.mapBehind)]),
    ...(layer.parking.length === 0 ? [] : [key("parking", c.parking)]),
    ...(layer.parking.some((m) => m.amen != null) ? [key("amen", c.amenities)] : []),
    ...(layer.charging.length === 0 ? [] : [key("charging", c.charging)]),
    ...(layer.weather.length === 0 ? [] : [key("weather", c.weather)]),
  ];
  const notDrawn = reports.filter((r) => MARK_OF[r.card] !== null && r.s.location === null).length;
  // the sources of what is drawn: the base map, the lines' own line (the BASt LCL), the reports' publishers, and each
  // drawn layer's own publishers
  const drawnFamilies = new Set(marks.flatMap((m) => familiesOfSituation(m.r.s)));
  const layerCredits = (r: BlockRead | null | undefined, ms: readonly PointMark[], all = false): string[] => (r === undefined || r === null || ms.length === 0 ? [] : creditsOf(lang, r, (a) => all || ms.some((m) => m.family === a.family)));
  const credits = [
    ...creditsOf(lang, lines, () => true),
    // the towns' GN250 line exactly when towns are drawn (M32)
    ...(i.towns == null || !ctx.drawn.includes("mwc-towns") ? [] : creditsOf(lang, i.towns, (a) => contextSources(ctx.drawn).includes(a.family))),
    ...creditsOf(lang, cond, (a) => drawnFamilies.has(a.family)),
    ...layerCredits(i.parking, layer.parking),
    ...layerCredits(i.charging, layer.charging),
    ...layerCredits(i.roadWeather, layer.weather, true),
    // the warning marks are our summary of the DWD's areas: its "Datenbasis: …, zusammengefasst" line, never its Quelle line
    ...(warnD === "" ? [] : [marksCreditHtml(lang, c.marksCredit, i.warnings ?? null)]),
  ]
    .filter((x, k, xs) => xs.indexOf(x) === k)
    .join("");
  // F4b (today's `gapsHtml`): each break of the line, named from the junctions on either side of it
  const gaps = roadGaps(lines, road, js);
  const gapName = (j: RoadJunction): string => junctionNameHtml(lang, wholeJunction(j));
  const gapsHtml = gaps.length === 0 ? "" : `<ul class="motorway__gaps">${gaps.map((g) => `<li>${esc(fill(c.gap, { a: "\u0000a", b: "\u0000b" })).replace("\u0000a", () => gapName(g.a)).replace("\u0000b", () => gapName(g.b))}</li>`).join("")}</ul>`;
  return (
    `<figure class="motorway__map" aria-labelledby="mw-map-h">` +
    `<h2 class="motorway__h2" id="mw-map-h">${esc(c.head)}</h2>` +
    svg +
    `<figcaption><ul class="motorway__legend" aria-label="${esc(c.legend)}">${keys.join("")}</ul>${i.you == null ? "" : youMapLegendHtml(lang, i.you)}<p class="motorway__note">${esc(stand)}</p><p class="motorway__note">${esc(c.schematic)}</p>${gapsHtml}` +
    (notDrawn === 0 ? "" : `<p class="motorway__note">${esc(fill(c.notDrawn, { n: notDrawn }))}</p>`) +
    `<div class="motorway__mapsrc"><p class="motorway__subhead">${esc(c.sources)}</p>${withEntryLink(lang, VG2500_CREDIT_DE)}${credits}</div></figcaption>` +
    `</figure>`
  );
}

/** The credit lines of `r`'s attributions that `keep` admits, each family once, as the answer states them. */
function creditsOf(lang: Lang, r: BlockRead, keep: (a: Attribution) => boolean): string[] {
  const ctx = contextOf(lang, r);
  return r.meta.attribution.filter((a, i, all) => keep(a) && all.findIndex((b) => b.family === a.family) === i).map((a) => creditLine(ctx, a));
}

// ---------------------------------------------------------------------------
// The rules of every motorway
// ---------------------------------------------------------------------------

/** The day today's page's curated motorway rules were last read against their sources (its `RULES_LAST_REVIEWED`). */
const RULES_REVIEWED = "2026-09-19";
/** The statutes the rule lines cite: proper names, printed as the law writes them in every language. */
const CITATIONS: readonly string[] = ["Autobahn-Richtgeschwindigkeits-V", "Notrufverordnung (NotrufV)", "§ 11 Abs. 2 StVO", "§ 30 Abs. 3 StVO", "§ 30 Abs. 4 StVO"];

/** A rule line, its citation marked as a name. */
function citedHtml(text: string): string {
  let out: string = esc(text);
  for (const c of CITATIONS) out = out.split(esc(c)).join(nameHtml(c));
  return out;
}

/** The register's line for the curated rules, as every credit line is written. */
function rulesAttribution(): Attribution {
  const r = sourceCredit("viafrei_rules");
  if (r === undefined) throw new Error("the register holds no viafrei_rules line");
  return { family: "viafrei_rules", domain: "rules", publisher: r.text, text: r.text, licence: "", licenceUrl: "", shareAlike: false, shareAlikeOffer: null, termsUrl: null, sourceUrl: r.url };
}

const calendarDay = (lang: Lang, iso: string): string => dateTimeFormat(TAGS[lang], { timeZone: "Europe/Berlin", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${iso}T12:00:00Z`));

// ---------------------------------------------------------------------------
// The lorry ban's outlook (getLorryBanOutlook)
// ---------------------------------------------------------------------------

/** A ban day as viafrei-api's `LorryBanDay` states it (the fields this page says). */
type BanDay = { readonly date: string; readonly holiday: string | null; readonly states: readonly string[]; readonly wholeRoute: boolean; readonly untilLocal: string };
/** viafrei-api's `LorryOutlookData` (the fields this page says). */
export type BanOutlook = { readonly now: BanDay | null; readonly next: readonly BanDay[]; readonly summerSaturdays: readonly string[]; readonly reviewedOn: string };

const LAND_KEY = /^(?:0[1-9]|1[0-6])$/u;

/**
 * The Länder the outlook is asked for (today's `sectionLands`): an exit page's junction's Land, else every Land of the
 * road's junctions in route order; null when the page knows none ("where" would be a guess).
 */
export function banStatesOf(junctions: readonly Pick<RoadJunction, "state">[], exit: Pick<RoadJunction, "state"> | null): string | null {
  const own = exit?.state ?? null;
  const states = own !== null && LAND_KEY.test(own) ? [own] : [...new Set(junctions.map((j) => j.state ?? "").filter((s) => LAND_KEY.test(s)))];
  return states.length === 0 ? null : states.join(",");
}

const banOf = (r: BlockRead | null | undefined): BanOutlook | null => (r === null || r === undefined || typeof r.data !== "object" || r.data === null || Array.isArray(r.data) ? null : (r.data as BanOutlook));

/** A calendar day as a weekday and a date in the page's language, with its year when not `now`'s (today's `banDayText`). */
function banDayText(lang: Lang, day: string, now: Date): string {
  const d = new Date(`${day}T12:00:00Z`);
  const year = day.slice(0, 4) === berlinDayOf(now).slice(0, 4) ? {} : { year: "numeric" as const };
  return dateTimeFormat(TAGS[lang], { timeZone: "Europe/Berlin", weekday: "long", day: "numeric", month: "long", ...year }).format(d);
}

function banLandsText(lang: Lang, states: readonly string[]): string {
  const names = BLOCKS_COPY[lang].entries.lands as Readonly<Record<string, string>>;
  return states.flatMap((s) => (names[s] === undefined ? [] : [names[s]])).join(", ");
}

/** A holiday's name; a key this copy does not hold is said by its key, never left blank. */
function holidayName(lang: Lang, key: string): string {
  return (BLOCKS_COPY[lang].mw.ban.holiday as Readonly<Record<string, string>>)[key] ?? key;
}

function banDayPhrase(lang: Lang, d: BanDay, now: Date): string {
  const c = BLOCKS_COPY[lang].mw.ban;
  const day = banDayText(lang, d.date, now);
  if (d.holiday === null) return day;
  const why = holidayName(lang, d.holiday);
  return d.wholeRoute ? fill(c.dayWhy, { day, why }) : fill(c.dayLands, { day, why, lands: banLandsText(lang, d.states) });
}

/** The outlook in sentences (today's `lorryOutlookText`): today's ban while it holds, the next ban days, the holiday-season Saturdays. */
export function banSentences(lang: Lang, o: BanOutlook, now: Date): string[] {
  const c = BLOCKS_COPY[lang].mw.ban;
  const out: string[] = [];
  if (o.now !== null) {
    const why = o.now.holiday === null ? c.sunday : holidayName(lang, o.now.holiday);
    const t = berlinWhen(lang, new Date(o.now.untilLocal), now);
    out.push(o.now.wholeRoute ? fill(c.now, { why, t }) : fill(c.nowLands, { why, t, lands: banLandsText(lang, o.now.states) }));
  }
  if (o.next.length > 0) out.push(fill(o.next.length === 1 ? c.nextOne : c.next, { list: o.next.map((d) => banDayPhrase(lang, d, now)).join("; ") }));
  if (o.summerSaturdays.length > 0) out.push(fill(c.summer, { days: o.summerSaturdays.map((d) => banDayText(lang, d, now)).join(", ") }));
  return out;
}

/** The rules block's lorry part (today's `rulesBlockHtml`): the head, the rule, the outlook, the Länder note and the holidays' review day; "" without an answer. */
export function lorryBanHtml(lang: Lang, r: BlockRead | null | undefined, now: Date): string {
  const o = banOf(r);
  if (o === null) return "";
  const c = BLOCKS_COPY[lang].mw.ban;
  return (
    `<h3 class="motorway__h">${esc(c.head)}</h3><p>${citedHtml(c.scope)}</p>` +
    banSentences(lang, o, now)
      .map((x) => `<p>${esc(x)}</p>`)
      .join("") +
    `<p class="motorway__note">${esc(c.landsNote)} ${citedHtml(fill(c.reviewed, { d: calendarDay(lang, o.reviewedOn) }))}</p>`
  );
}

/** "When is the next lorry ban on the A7?", answered from the outlook (today's `lorryBan` example); none without an answer or a sentence. */
function banExample(lang: Lang, i: AskInput, now: Date): QA[] {
  const o = banOf(i.ban);
  const said = o === null ? [] : banSentences(lang, o, now);
  return said.length === 0 ? [] : [{ q: fillHtml(BLOCKS_COPY[lang].mw.ask.qBan, { road: nameHtml(i.road) }), a: esc(said.join(" ")), by: [rulesAttribution()] }];
}

/**
 * The road's schematic length (today's `lengthHtml`): the kilometre viafrei-api states for its last junction, walked
 * along the Location Code List's chains from the start of the first (`MotorwayExit.km`); null when fewer than two
 * junctions carry one or it is no length.
 */
export function roadLengthKm(junctions: readonly Pick<RoadJunction, "km">[]): number | null {
  const kms = junctions.flatMap((j) => (typeof j.km === "number" && Number.isFinite(j.km) ? [j.km] : []));
  const whole = kms.length < 2 ? 0 : Math.max(...kms);
  return whole > 0 ? whole : null;
}

/** "On every motorway": the speed, the rescue lane and the emergency numbers, the review date and the credit line. */
export function rulesHtml(lang: Lang, cond: BlockRead, ban = ""): string {
  const c = BLOCKS_COPY[lang].mw.rules;
  const credit = sourcesFoot(lang, creditLine(contextOf(lang, cond), rulesAttribution()));
  return (
    `<section class="motorway__layer motorway__rules" id="mw-rules" aria-labelledby="mw-rules-t"><h2 class="motorway__h2" id="mw-rules-t">${esc(c.head)}</h2>` +
    ban +
    `<ul class="motorway__list"><li>${citedHtml(c.speed)}</li><li>${citedHtml(c.rescue)}</li><li>${citedHtml(c.numbers)}</li></ul>` +
    `<p class="motorway__note">${citedHtml(fill(c.reviewed, { d: calendarDay(lang, RULES_REVIEWED) }))}</p>` +
    `<footer class="motorway__foot">${credit}</footer></section>`
  );
}

// ---------------------------------------------------------------------------
// The road's questions
// ---------------------------------------------------------------------------

/** At most this many junctions named per answer, in road order (today's page's `FAQ_JUNCTIONS_MAX`). */
const FAQ_JUNCTIONS_MAX = 3;

export type RoadCounts = { readonly closures: number; readonly roadworks: number; readonly jams: number };

/** The junctions of `junctions` a report of `card` is placed on, in road order, each once. */
function junctionsOf(junctions: readonly RoadJunction[], reports: readonly PlacedReport[], card: PlacedReport["card"]): RoadJunction[] {
  const names = new Set(reports.filter((r) => r.card === card).flatMap((r) => [r.s.position?.junctionFrom ?? null, r.s.position?.junctionTo ?? null]).filter((n): n is string => n !== null).map(bareName));
  return junctions.filter((j) => names.has(bareName(j.name)));
}

/**
 * "Is the A7 closed?", "Where are roadworks on the A7?", "Is there a jam on the A7?" (today's page's `motorwayFaqHtml`),
 * each answered from this read with its Stand, the junctions it names each a link to that exit's page. Only over a
 * fresh read: an old answer has no questions, never a "no" that was not read. The bare road's page only.
 */
export function faqHtml(lang: Lang, road: string, counts: RoadCounts, junctions: readonly RoadJunction[] | null, reports: readonly PlacedReport[], cond: BlockRead, now: Date): string {
  if (cond.stale) return "";
  const c = BLOCKS_COPY[lang].mw.faq;
  const n = BLOCKS_COPY[lang].mw.page.n;
  const stand = fill(BLOCKS_COPY[lang].mw.page.stand, { t: berlinWhen(lang, atOf(cond), now) });
  const qs = [
    { card: "closures", count: counts.closures, q: c.closedQ, yes: c.closedYes, no: c.closedNo, word: n.closures },
    { card: "roadworks", count: counts.roadworks, q: c.worksQ, yes: c.worksYes, no: c.worksNo, word: n.roadworks },
    { card: "jams", count: counts.jams, q: c.jamQ, yes: c.jamYes, no: c.jamNo, word: n.jams },
  ] as const;
  const items = qs.map((x) => {
    const dt = `<dt>${esc(fill(x.q, { road }))}</dt>`;
    if (x.count === 0) return `${dt}<dd>${fillHtml(x.no, { road: nameHtml(road) }, { stand })}</dd>`;
    const at = junctionsOf(junctions ?? [], reports, x.card)
      .slice(0, FAQ_JUNCTIONS_MAX)
      .map((j) => junctionLinkHtml(lang, wholeJunction(j), exitHref(lang, road, j)));
    const where = at.length === 0 ? "" : ` ${fillHtml(c.at, { list: at.join(", ") })}`;
    return `${dt}<dd>${fillHtml(x.yes, { road: nameHtml(road) }, { stand, counts: plural(lang, x.word, x.count) })}${where}</dd>`;
  });
  return `<section class="motorway-faq" aria-labelledby="mw-faq-h"><h2 class="motorway__h2" id="mw-faq-h">${fillHtml(c.head, { road: nameHtml(road) })}</h2><dl>${items.join("")}</dl></section>`;
}

// ---------------------------------------------------------------------------
// The assistant block
// ---------------------------------------------------------------------------

/** How many example questions the block shows (today's page's `ASK_EXAMPLES`). */
const ASK_EXAMPLES = 3;
/** The days the planned closures' question names (today's page's `PLANNED_DAYS`). */
const PLANNED_DAYS = 7;

/** `foot`: the credits of an answer from many sources as a card's foot shows them, in place of the source line. */
type Credited = Pick<Attribution, "family" | "text">;
type QA = { readonly q: string; readonly a: string; /** Its source line's credits, none for no line. */ readonly by: readonly Credited[]; readonly foot?: string };

/** The most sources an example names whole in its source line. */
const SOURCES_IN_LINE = 2;
/** What an example owes the answer's `families`: their texts, each once, in its source line; past `SOURCES_IN_LINE` the publishers' names in view and the lines behind the cards' fold. */
function sourcesOf(lang: Lang, r: BlockRead, families: ReadonlySet<string>): Pick<QA, "by" | "foot"> {
  const by = [...new Map(r.meta.attribution.filter((a) => families.has(a.family)).map((a) => [creditTextOf(a), a] as const)).values()];
  if (by.length > SOURCES_IN_LINE) return { by: [], foot: sourcesFoot(lang, creditLinesFor(lang, r, families)) };
  return { by };
}
/** The answer's attribution of `family`; none when the answer carries none. */
const sourceOf = (r: BlockRead | null, family: string): readonly Credited[] => r?.meta.attribution.filter((a) => a.family === family).slice(0, 1) ?? [];

export type AskInput = {
  readonly road: string;
  readonly cond: BlockRead;
  readonly list: BlockRead | null;
  readonly counts: RoadCounts;
  readonly reports: readonly PlacedReport[];
  readonly planned: readonly PlannedItem[] | null;
  readonly junctions: readonly RoadJunction[] | null;
  /** The free lorry space to name (`truckSpaceOf`), its read; null when there is none. */
  readonly truck?: ReturnType<typeof truckSpaceOf>;
  readonly parking?: BlockRead | null;
  /** The fast chargers to name (`fastChargingOf`), their read; null when there is none. */
  readonly fast?: ReturnType<typeof fastChargingOf>;
  readonly charging?: BlockRead | null;
  /** The lorry ban's outlook (`getLorryBanOutlook`); absent or null: no ban example. */
  readonly ban?: BlockRead | null;
};

/**
 * The examples in today's page's order (`askExamplesOf`): the jams and the closures over a fresh read, the planned
 * closures, a free lorry space (an operator's fresh reading), a fast charger (`FAST_KW`), the lorry ban's outlook, the
 * route, the rescue lane, the first `ASK_EXAMPLES`.
 */
export function askExamples(lang: Lang, i: AskInput, now: Date): readonly QA[] {
  const c = BLOCKS_COPY[lang].mw.ask;
  const road = nameHtml(i.road);
  const out: QA[] = [...liveExamples(lang, i, now), ...plannedExample(lang, i, now), ...siteExamples(lang, i, now), ...banExample(lang, i, now), ...routeExample(lang, i)];
  out.push({ q: fillHtml(c.qRescue, { road }), a: citedHtml(BLOCKS_COPY[lang].mw.rules.rescue), by: [rulesAttribution()] });
  return out.slice(0, ASK_EXAMPLES);
}

/** Where a report is, as an example says it: its stretch, else the places of its publisher's headline (`titleHtml`), else ViaFrei's own headline, else its direction; "" for none. */
function exampleWhere(lang: Lang, s: Situation): string {
  const w = whereHtml(lang, s);
  if (w !== "") return w;
  const title = titleHtml(lang, publishedHeadline(s));
  if (title !== "") return title;
  const own = ownHeadline(lang, s);
  if (own !== null) return esc(own);
  return wayOf(s.directionText) === null ? "" : directionHtml(lang, s);
}

/** An answer's sentence without its example ("First: {where}", "for example {where}"): from the count to the time, as every language writes it. */
export const withoutExample = (sentence: string): string => sentence.replace(/(\{(?:jams|closures)\})[^{}]*\{where\}/u, "$1");

/** The jams and the closures, over a fresh read. */
function liveExamples(lang: Lang, i: AskInput, now: Date): QA[] {
  if (i.cond.stale) return [];
  const c = BLOCKS_COPY[lang].mw.ask;
  const n = BLOCKS_COPY[lang].mw.page.n;
  const road = nameHtml(i.road);
  const t = berlinWhen(lang, atOf(i.cond), now);
  // the counts are the road operator's and those of every publisher whose reports the card lists
  const by = (card: PlacedReport["card"]): Pick<QA, "by" | "foot"> => sourcesOf(lang, i.cond, new Set(["autobahn", ...i.reports.filter((r) => r.card === card).flatMap((r) => familiesOfSituation(r.s))]));
  const out: QA[] = [];
  const jam = i.reports.find((r) => r.card === "jams");
  if (i.counts.jams > 0 && jam !== undefined) {
    const where = exampleWhere(lang, jam.s);
    const delay = jam.s.delayMin !== null && jam.s.delayMin >= 1 ? " " + esc(fill(c.delay, { m: jam.s.delayMin })) : "";
    out.push({ q: fillHtml(c.qJams, { road }), a: where === "" ? fillHtml(withoutExample(c.aJams), {}, { jams: plural(lang, n.jams, i.counts.jams), t }) : fillHtml(c.aJams, { where: where + delay }, { jams: plural(lang, n.jams, i.counts.jams), t }), ...by("jams") });
  }
  // the example of "is it closed now" is one that is closed now
  const closures = i.reports.filter((r) => r.card === "closures" && !closureIdle(r.s, now));
  const closure = closures.find((r) => r.s.kind === "closure") ?? closures[0];
  if (i.counts.closures > 0 && i.reports.some((r) => r.card === "closures")) {
    const where = closure === undefined ? "" : exampleWhere(lang, closure.s);
    out.push({ q: fillHtml(c.qClosures, { road }), a: where === "" ? fillHtml(withoutExample(c.aClosures), {}, { closures: plural(lang, n.closures, i.counts.closures), t }) : fillHtml(c.aClosures, { where }, { closures: plural(lang, n.closures, i.counts.closures), t }), ...by("closures") });
  }
  return out;
}

/** Whether a planned item is a closure: planned works and restrictions stand in the same list. */
export const isPlannedClosure = (x: { readonly term?: string }): boolean => x.term === undefined || x.term === "closure";

/** What a planned closure states that its entry reads (`roadStatus.items`, the Q&A's `planned`). */
type PlannedTitled = { /** What the entry is called: closure, roadworks or restriction; a closure where it is not said. */ readonly term?: string; readonly sourceFamily?: string; readonly title: string | null; readonly subtitle: string | null; readonly from: string | null; readonly to?: string | null; readonly lat?: number | null; readonly lon?: number | null; readonly wordsPhase?: Situation["wordsPhase"]; readonly windowStarts?: readonly (string | null)[]; readonly windowEnds?: readonly (string | null)[] };

/**
 * A planned closure as the situation an entry is written from (prod 0.11.7, #1061: "a planned closure is an entry"): its
 * stretch read from the publisher's title ("A7 | AS X - AS Y"), its direction from the subtitle ("Flensburg -> Füssen"),
 * its window from its next validity window (night works hold the whole works' start), else its start and end. The title itself is not printed: its words are German, and the entry says them in
 * the page's own words. Planned works and restrictions are entries of their own kind, never of a closure.
 */
export function plannedSituation(x: PlannedTitled, i: number): Situation {
  const title = (x.title ?? "").trim();
  const bar = title.indexOf("|");
  const section = (bar < 0 ? title : title.slice(bar + 1)).trim();
  const ends = section.split(/\s+[–-]\s+/u).map((e) => e.trim()).filter((e) => e !== "");
  const sub = (x.subtitle ?? "").trim();
  const arrow = sub.lastIndexOf("->");
  const toward = arrow < 0 ? null : sub.slice(arrow + 2).trim();
  return {
    id: `planned-${String(i)}`,
    kind: isPlannedClosure(x) ? "closure" : x.term === "roadworks" ? "roadworks" : "restriction",
    direction: "unknown",
    directionText: toward === null || toward === "" ? null : toward,
    location: typeof x.lat === "number" && typeof x.lon === "number" ? { lat: x.lat, lon: x.lon } : null,
    validity: typeof x.windowStarts?.[0] === "string" ? { from: x.windowStarts[0], until: x.windowEnds?.[0] ?? null } : { from: x.from ?? "", until: x.to ?? null },
    ...(x.wordsPhase === undefined ? {} : { wordsPhase: x.wordsPhase }),
    lanes: null,
    delayMin: null,
    headline: title,
    description: null,
    textLanguage: "de",
    road: bar < 0 ? null : title.slice(0, bar).trim(),
    blocked: isPlannedClosure(x),
    closureScope: null,
    position: { junctionFrom: ends[0] ?? null, junctionTo: ends.length > 1 ? (ends[1] ?? null) : null },
    sourceFamily: x.sourceFamily ?? "autobahn",
  };
}

/** The next planned closure. */
function plannedExample(lang: Lang, i: AskInput, now: Date): QA[] {
  const closures = i.planned?.filter(isPlannedClosure) ?? [];
  const p = closures[0];
  if (p === undefined) return [];
  const c = BLOCKS_COPY[lang].mw.ask;
  const t = berlinWhen(lang, atOf(i.cond), now);
  // the closure named by its stretch and direction in the page's words (#449), as its entry names it; a title without
  // a stretch keeps today's words
  const ps = plannedSituation(p, 0);
  const lead = p.title === null || p.title.trim() === "" ? esc(BLOCKS_COPY[lang].mw.kind.closure) : nameHtml(p.title);
  const what =
    ps.position?.junctionFrom == null ? ((p.subtitle ?? "") === "" ? lead : `${lead} · ${nameHtml(p.subtitle ?? "")}`) : [whereHtml(lang, ps), directionHtml(lang, ps)].filter((x) => x !== "").join(" · ");
  const phase = phaseOf(p);
  const begins = phase === null ? (p.from === null ? null : new Date(p.from)) : phase.from;
  const s = begins === null ? t : berlinWhen(lang, begins, now);
  return [{ q: fillHtml(c.qPlanned, { road: nameHtml(i.road) }, { d: PLANNED_DAYS }), a: fillHtml(c.aPlanned, { where: what }, { planned: plural(lang, c.plannedN, closures.length), s, t }), by: sourceOf(i.cond, p.sourceFamily ?? "autobahn") }];
}

/** A free lorry space and a fast charger, each with its junction. */
function siteExamples(lang: Lang, i: AskInput, now: Date): QA[] {
  const c = BLOCKS_COPY[lang].mw.ask;
  const road = nameHtml(i.road);
  const out: QA[] = [];
  const at = (j: { readonly name: string } | null): string => (j === null ? "" : "(" + fillHtml(BLOCKS_COPY[lang].mw.parking.at, { junction: junctionNameHtml(lang, j.name) }) + ")");
  const truck = i.truck ?? null;
  if (truck !== null && i.parking !== undefined && i.parking !== null) {
    const name = nameHtml(truck.name ?? BLOCKS_COPY[lang].place.parking.kind.truck);
    out.push({ q: fillHtml(c.qTruck, { road }), a: fillHtml(c.aTruck, { name, where: at(truck.junction) }, { n: truck.free, t: berlinWhen(lang, truck.at, now) }), ...sourcesOf(lang, i.parking, truck.families) });
  }
  const fast = i.fast ?? null;
  if (fast !== null && i.charging !== undefined && i.charging !== null) {
    const vars = { n: plural(lang, c.sites, fast.n), kw: FAST_KW, max: fast.maxKw, t: berlinWhen(lang, atOf(i.charging), now) };
    out.push({ q: fillHtml(c.qCharge, { road }), a: fillHtml(c.aCharge, { name: nameHtml(fast.label), where: at(fast.junction) }, vars), ...sourcesOf(lang, i.charging, fast.families) });
  }
  return out;
}

/** The route: from its first junction to its last. */
function routeExample(lang: Lang, i: AskInput): QA[] {
  const js = i.junctions ?? [];
  const a = js[0];
  const b = js.at(-1);
  if (a === undefined || b === undefined || js.length <= 1) return [];
  const c = BLOCKS_COPY[lang].mw.ask;
  const road = nameHtml(i.road);
  const km = roadLengthKm(js);
  const along = km === null ? "" : ` ${esc(fill(c.aRouteKm, { km: distanceText(lang, km * 1000) }))}`;
  return [{ q: fillHtml(c.qRoute, { road }), a: fillHtml(c.aRoute, { road, a: junctionNameHtml(lang, wholeJunction(a)), b: junctionNameHtml(lang, wholeJunction(b)) }, { n: plural(lang, BLOCKS_COPY[lang].mw.page.n.junctions, js.length) }) + along, by: sourceOf(i.list, "bast_lcl") }];
}

/** One example: the question, the answer, its source line (or the foot of its many sources), and the connect note. */
function exampleHtml(lang: Lang, x: QA, note: string): string {
  const c = BLOCKS_COPY[lang].mw.ask;
  const by = `<span lang="de">${x.by.map((a) => esc(creditTextOf(a)) + entryLinkHtml(lang, a)).join(" · ")}</span>`;
  const src = x.by.length === 0 ? "" : `<p class="motorway__src">${fillHtml(c.source, { s: by })}</p>`;
  const foot = x.foot === undefined ? "" : `<div class="motorway__src">${x.foot}</div>`;
  return `<li><q class="pcard__q">${x.q}</q><p class="motorway__answer">${x.a}</p>${src}${foot}${note}</li>`;
}

/** The block, after the information: the invitation, the connect button, the endpoint chip and the examples. */
export function askHtml(lang: Lang, i: AskInput, now: Date): string {
  const c = BLOCKS_COPY[lang].mw.ask;
  const qa = askExamples(lang, i, now);
  const note = connectNoteLineHtml(lang, "motorway");
  const examples =
    qa.length === 0
      ? ""
      : `<h3 class="motorway__h motorway__subhead">${esc(c.example)}</h3><ul class="motorway__examples">${qa.map((x) => exampleHtml(lang, x, note)).join("")}</ul>`;
  return (
    `<aside class="motorway__ask" aria-labelledby="motorway-ask-t"><h2 class="motorway__h2" id="motorway-ask-t">${esc(c.head)}</h2>` +
    `<p>${esc(c.invite)}</p>` +
    `<p class="motorway__connect"><a class="btn btn--primary btn--sm" href="${esc(pathFor("connect", lang))}">${esc(c.how)}</a></p>` +
    `<p>${esc(c.address)}: ${endpointChipHtml(lang, "motorway")}</p>` +
    examples +
    `</aside>`
  );
}
