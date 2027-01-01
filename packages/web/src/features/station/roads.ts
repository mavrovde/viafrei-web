/** The traffic around a station, in two rings. */
import { esc } from "@viafrei/design";
import { atOf, berlinWhen, type BlockRead, lacksSources, staleHtml } from "../../blocks/common.js";
import { type Reports, reportsOfKinds, saidOr } from "../../blocks/quiet.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { statingFamilies } from "../../blocks/road-statements.js";
import { PAGE_ROWS, pagedRows } from "../../lib/card-rows.js";
import { isObj, num } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { listedRoadSituations } from "../place/road-rows.js";
import { entryHtml } from "../situation/entry.js";
import { holdsNow } from "../situation/phase.js";
import type { Situation } from "../situation/situation.js";
import { familiesOfSituation, sourcesOfSituation } from "../situation/sources.js";
import { askedFoot, footOf, noteP } from "./card-parts.js";
import { STATION_NEARBY } from "./rules.js";
import { standOf } from "./sections.js";

type RoadRow = Situation & { readonly distanceM?: unknown };
type RoadRings = {
  /** The messages of the inner ring and of the outer one, one row per site, nearest first, those still to come last. */
  readonly inner: readonly RoadRow[];
  readonly outer: readonly RoadRow[];
  /** Whom the block credits: every family that carries a listed site, its folded members' too. */
  readonly families: readonly unknown[];
  /** Every other source that says something of its data here, no row of it listed. */
  readonly asked: readonly string[];
};
const metresOf = (x: RoadRow): number => num(x.distanceM) ?? Infinity;

/** The messages within the outer ring, listed as the place card lists them (0.11.7's `roadListing`); null when the read failed. */
function roadRingsOf(roads: BlockRead | null, now: Date, point: { readonly lat: number; readonly lon: number } | null): RoadRings | null {
  if (roads === null || !isObj(roads.data) || !Array.isArray(roads.data["situations"])) return null;
  const within = (roads.data["situations"].filter(isObj) as unknown as readonly RoadRow[]).filter((x) => metresOf(x) <= STATION_NEARBY.roadsOutM);
  const rows: readonly RoadRow[] = listedRoadSituations(within, point, now);
  const families = rows.length === 0 ? [] : within.flatMap(familiesOfSituation);
  return {
    inner: rows.filter((x) => metresOf(x) <= STATION_NEARBY.roadsInM),
    outer: rows.filter((x) => metresOf(x) > STATION_NEARBY.roadsInM),
    families,
    asked: statingFamilies(roads, (f) => families.includes(f)),
  };
}

/** A message's Stand (the publisher's last update of it, `updatedAt`), as 0.11.7's rows said it. */
function rowStandHtml(lang: Lang, x: RoadRow, now: Date): string {
  const u = standOf((x as unknown as Record<string, unknown>)["updatedAt"]);
  return u === null ? "" : ` <span class="pcard__sub stpage__stand">${esc(BLOCKS_COPY[lang].road.stand).replace("{t}", () => `<time datetime="${u.toISOString()}">${esc(berlinWhen(lang, u, now))}</time>`)}</span>`;
}

/** How many reports of each kind the block lists that hold now. */
export function reportsNear(roads: BlockRead | null, now: Date, point: Parameters<typeof roadRingsOf>[2]): Reports {
  const v = roadRingsOf(roads, now, point);
  return reportsOfKinds(v === null ? [] : [...v.inner, ...v.outer].filter((x) => holdsNow(x, now)).map((x) => x.kind));
}

/** Whether the block lists messages, and none of them holds now. */
export function roadsAheadOnly(roads: BlockRead, now: Date, point: Parameters<typeof roadRingsOf>[2]): boolean {
  const v = roadRingsOf(roads, now, point);
  const listed = v === null ? [] : [...v.inner, ...v.outer];
  return listed.length > 0 && !listed.some((x) => holdsNow(x, now));
}

/** The traffic around the station: the inner ring, then the outer one, each message the shared entry; its credits; `count`: those that hold now. */
export function nearbyRoadsHtml(lang: Lang, roads: BlockRead | null, now: Date, point: { readonly lat: number; readonly lon: number } | null = null): { readonly html: string; readonly foot: string; readonly count: number } {
  const k = BLOCKS_COPY[lang].station.nearby;
  const section = (body: string): string => `<section class="stlive__roads"><h3 class="stlive__subhead">${esc(k.roadsTitle)}</h3>${body}</section>`;
  const v = roadRingsOf(roads, now, point);
  if (roads === null || v === null) return { html: section(noteP(k.roadsError)), foot: "", count: 0 };
  const listed = [...v.inner, ...v.outer];
  const count = listed.filter((x) => holdsNow(x, now)).length;
  // rows that name no family are credited with every source of the answer (`footOf`); nothing said, nothing credited
  const foot = (listed.length === 0 ? "" : footOf(lang, roads, v.families)) + (v.asked.length === 0 ? "" : askedFoot(lang, roads, v.asked));
  const d = { inner: distanceText(lang, STATION_NEARBY.roadsInM), outer: distanceText(lang, STATION_NEARBY.roadsOutM) };
  if (listed.length === 0) return { html: section(noteP(saidOr(lang, { gap: lacksSources(roads) }, fill(k.roadsNone, { d: d.outer }))) + staleHtml(lang, roads, now)), foot, count };
  const at = atOf(roads);
  const item = (x: RoadRow): string => `<li>${entryHtml(lang, { situation: x, sources: sourcesOfSituation(roads.meta.attribution, x) }, at)}${rowStandHtml(lang, x, now)}</li>`;
  const ring = (name: string, title: string, xs: readonly RoadRow[]): string => (xs.length === 0 ? "" : `<h4 class="stlive__ring">${esc(title)}</h4>${pagedRows(lang, xs.map(item), '<ul class="pcard__list stlive__roadlist">', PAGE_ROWS, `station-roads-${name}-rest`)}`);
  const rings = ring("inner", fill(k.roadsInner, { d: d.inner }), v.inner) + ring("outer", fill(k.roadsOuter, { a: d.inner, b: d.outer }), v.outer);
  return { html: section(rings + staleHtml(lang, roads, now)), foot, count };
}
