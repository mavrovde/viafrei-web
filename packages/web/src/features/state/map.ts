/**
 * The map of a Land page, framed by the extent the facts answer carries (`StateFactsData.extent`, the box of the Land's
 * BKG Gemeinde centres): THE live map cropped to it (viafrei-web#97) when its reads came in time, else the BKG's VG2500
 * outline and borders with a dot per motorway report that has a position (#93). Without the extent there is no card.
 */
import { esc, PAGE_HEAD_COPY } from "@viafrei/design";
import { type Asked, askedHtml } from "../../blocks/asked.js";
import type { BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { liveMapHtml } from "../live-map/figure.js";
import { STATE_LIVE_MAP_ID } from "../live-map/rules.js";
import { VG2500, VG2500_CREDIT_DE } from "../../generated/vg2500.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import { arr, isNum, isObj, objs, str } from "../../shared/json.js";
import { motorwayPath } from "../../site/motorways.js";
import type { Lang } from "../../site/pages.js";
import { withEntryLink } from "../../site/source-entry.js";
import type { Box } from "../map/geometry.js";
import { oneDecimal } from "../map/path.js";
import { frameOf } from "../map/projection.js";
import { landName } from "../../shared/lands.js";
import { card, failedP, foot, link, methodP, roadFamilies } from "./parts.js";
import type { StateReads } from "./read.js";
import { STATE_MAP_DOTS_MAX } from "./rules.js";
import { byRoad, reportsOf } from "./situations.js";

/** The margin around a Land's frame, as a share of its larger side. */
const PAD = 0.08;
/** A city-state's box is a few kilometres: never frame less than this, or the borders are all the map shows. */
const MIN_SIDE_KM = 30;

/** The Land's box in degrees. */
type LandExtent = { readonly lat0: number; readonly lon0: number; readonly lat1: number; readonly lon1: number };

/** The facts answer's extent, or null when it holds none (a Land with no keyed town). */
export function extentOf(data: unknown): LandExtent | null {
  const e = isObj(data) ? data["extent"] : null;
  if (!isObj(e)) return null;
  const { lat0, lon0, lat1, lon1 } = e;
  return isNum(lat0) && isNum(lon0) && isNum(lat1) && isNum(lon1) ? { lat0, lon0, lat1, lon1 } : null;
}

/** The Land's frame in the asset's units: its box, at least 30 km a side, with the margin. */
export function stateFrame(e: LandExtent): Box {
  const corners = [frameOf(e.lat0, e.lon0), frameOf(e.lat0, e.lon1), frameOf(e.lat1, e.lon0), frameOf(e.lat1, e.lon1)];
  const [xs, ys] = [corners.map((c) => c.x), corners.map((c) => c.y)];
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const pad = Math.max(x1 - x0, y1 - y0, MIN_SIDE_KM) * PAD;
  const w = Math.max(x1 - x0, MIN_SIDE_KM) + 2 * pad;
  const h = Math.max(y1 - y0, MIN_SIDE_KM) + 2 * pad;
  return { x: (x0 + x1) / 2 - w / 2, y: (y0 + y1) / 2 - h / 2, w, h };
}

/** One motorway report the map draws: its kind and its position. */
type MapDot = { readonly kind: string; readonly lat: number; readonly lon: number };

/** A dot's class: closures, roadworks and jams their own, anything else a warning. */
const dotKind = (kind: string): string => (kind === "closure" || kind === "roadworks" || kind === "jam" ? kind : "warning");

/** The base map of a Land with its dots, and the sources of both: the dots' (`credits`) only when one is drawn. */
export function baseMapHtml(lang: Lang, land: string, extent: LandExtent, dots: readonly MapDot[], credits: string, roads: string): string {
  const t = BLOCKS_COPY[lang].state;
  const vb = stateFrame(extent);
  const u = Math.max(vb.w, vb.h) / 120;
  const circles = dots.slice(0, STATE_MAP_DOTS_MAX).map((p) => {
    const at = frameOf(p.lat, p.lon);
    return `<circle class="stmap-dot stmap-dot--${dotKind(p.kind)}" cx="${oneDecimal(at.x)}" cy="${oneDecimal(at.y)}" r="${oneDecimal(u * 1.2)}"/>`;
  });
  const svg =
    `<svg class="stmap__svg" viewBox="${[vb.x, vb.y, vb.w, vb.h].map(oneDecimal).join(" ")}" role="img" aria-labelledby="stmap-t" preserveAspectRatio="xMidYMid meet">` +
    `<title id="stmap-t">${esc(fill(t.mapDesc, { land, n: dots.length }))}</title>` +
    `<path class="mw-land" d="${VG2500.outline}"/><path class="mw-borders" d="${VG2500.borders}" stroke-width="${oneDecimal(u * 0.4)}"/>${circles.join("")}</svg>`;
  return `<figure class="stmap">${svg}<figcaption>${methodP(t.mapNote)}<div class="statepage__src">${withEntryLink(lang, VG2500_CREDIT_DE)}</div></figcaption></figure>${roads}${dots.length === 0 ? "" : credits}`;
}

/** The motorways the register says run through the Land, in road order, and the families their rows name: null, every family, when one names none. */
export function landRoads(r: BlockRead | null, code: string): { readonly roads: readonly string[]; readonly families: ReadonlySet<string> | null } {
  const rows = objs(r?.data).flatMap((x) => {
    const road = str(x["road"]);
    return road !== null && arr(x["states"]).includes(code) ? [{ road, family: str(x["sourceFamily"]) }] : [];
  });
  rows.sort((a, b) => byRoad(a.road, b.road));
  const families = rows.flatMap((x) => x.family ?? []);
  return { roads: rows.map((x) => x.road), families: families.length < rows.length ? null : new Set(families) };
}

/** viafrei-web#100: the Land's motorways under the map, each a link to its page. Nothing when the answer names none. */
export function mapRoads(lang: Lang, code: string, read: Asked): string {
  const head = `<h3>${fillHtml(BLOCKS_COPY[lang].state.mapRoads, { land: nameHtml(landName(lang, code)) })}</h3>`;
  return askedHtml(read, head + failedP(BLOCKS_COPY[lang].state.sectionFailed), (r) => mapRoadsHtml(lang, code, r, head));
}
function mapRoadsHtml(lang: Lang, code: string, r: BlockRead, head: string): string {
  const { roads, families } = landRoads(r, code);
  if (roads.length === 0) return "";
  return `${head}<ul class="statepage__maproads">${roads.map((road) => `<li>${link(motorwayPath(lang, road), road)}</li>`).join("")}</ul>${foot(lang, r, families)}`;
}

export function mapCard(lang: Lang, code: string, reads: StateReads): string {
  const extent = extentOf(reads.facts?.data);
  // the motorways are a read of their own: they stand where the map could not be drawn
  const roads = mapRoads(lang, code, reads.motorways);
  if (extent === null) return reads.facts === null ? card("map", PAGE_HEAD_COPY[lang].map, failedP(BLOCKS_COPY[lang].state.sectionFailed) + roads) : "";
  const land = landName(lang, code);
  // without the live map's lines the base map stands in its place, with the reports of the Land's own read
  const live = reads.live ?? null;
  // "" when no motorway is in the frame
  const figure = live === null ? "" : liveMapHtml(lang, live, { id: STATE_LIVE_MAP_ID, frame: stateFrame(extent), title: `${land}: ${BLOCKS_COPY[lang].lmap.mapTitle}`, heading: false });
  if (figure !== "") return card("map", PAGE_HEAD_COPY[lang].map, figure + roads);
  const dots = reportsOf(reads.roads).flatMap((s) => (s.lat === null || s.lon === null ? [] : [{ kind: s.kind, lat: s.lat, lon: s.lon }]));
  return card("map", PAGE_HEAD_COPY[lang].map, baseMapHtml(lang, land, extent, dots, foot(lang, reads.roads, roadFamilies(reads.roads)), roads));
}
