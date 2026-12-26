/** The traffic around a station, in two rings. */
import { esc } from "@viafrei/design";
import { atOf, berlinWhen, type BlockRead, staleHtml } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { entryHtml } from "../situation/entry.js";
import type { Situation } from "../situation/situation.js";
import { familiesOfSituation, sourcesOfSituation } from "../situation/sources.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { statingFamilies } from "../../blocks/road-statements.js";
import { PAGE_ROWS, pagedRows } from "../../lib/card-rows.js";
import { isObj, num } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { listedRoadSituations } from "../place/road-rows.js";
import { footOf, noteP } from "./card-parts.js";
import { STATION_NEARBY } from "./rules.js";
import { standOf } from "./sections.js";

type RoadRow = Situation & { readonly distanceM?: unknown };
/** The traffic around the station: the inner ring, then the outer one, each message the shared entry; its credits. */
export function nearbyRoadsHtml(lang: Lang, roads: BlockRead | null, now: Date, point: { readonly lat: number; readonly lon: number } | null = null): { readonly html: string; readonly foot: string; readonly count: number } {
  const k = BLOCKS_COPY[lang].station.nearby;
  const head = `<h3 class="stlive__subhead">${esc(k.roadsTitle)}</h3>`;
  // within the outer ring, listed as the place card lists (0.11.7's `roadListing`): one row per site, nearest first
  const within = roads === null || !isObj(roads.data) || !Array.isArray(roads.data["situations"]) ? null : (roads.data["situations"].filter(isObj) as unknown as readonly RoadRow[]).filter((x) => (num(x.distanceM) ?? Infinity) <= STATION_NEARBY.roadsOutM);
  const rows = within === null ? null : (listedRoadSituations(within, point) as readonly RoadRow[]);
  if (roads === null || rows === null) return { html: `<section class="stlive__roads">${head}${noteP(k.roadsError)}</section>`, foot: "", count: 0 };
  // a source that says something of its data here is credited with it, whether or not a row of it is listed
  const stating = statingFamilies(roads);
  if (rows.length === 0) return { html: `<section class="stlive__roads">${head}${noteP(fill(k.roadsNone, { d: distanceText(lang, STATION_NEARBY.roadsOutM) }))}${staleHtml(lang, roads, now)}</section>`, foot: stating.length === 0 ? "" : footOf(lang, roads, stating), count: 0 };
  const at = atOf(roads);
  // each message with its Stand (the publisher's last update of it, `updatedAt`), as 0.11.7's rows said it
  const standOfRow = (x: RoadRow): string => {
    const u = standOf((x as unknown as Record<string, unknown>)["updatedAt"]);
    return u === null ? "" : ` <span class="pcard__sub stpage__stand">${esc(BLOCKS_COPY[lang].road.stand).replace("{t}", () => `<time datetime="${u.toISOString()}">${esc(berlinWhen(lang, u, now))}</time>`)}</span>`;
  };
  const item = (x: RoadRow): string => "<li>" + entryHtml(lang, { situation: x, sources: sourcesOfSituation(roads.meta.attribution, x) }, at) + standOfRow(x) + "</li>";
  const ring = (name: string, title: string, xs: readonly RoadRow[]): string => (xs.length === 0 ? "" : `<h4 class="stlive__ring">${esc(title)}</h4>${pagedRows(lang, xs.map(item), '<ul class="pcard__list stlive__roadlist">', PAGE_ROWS, `station-roads-${name}-rest`)}`);
  const inner = rows.filter((x) => (num(x.distanceM) ?? Infinity) <= STATION_NEARBY.roadsInM);
  const outer = rows.filter((x) => !inner.includes(x));
  const html =
    `<section class="stlive__roads">${head}` +
    ring("inner", fill(k.roadsInner, { d: distanceText(lang, STATION_NEARBY.roadsInM) }), inner) +
    ring("outer", fill(k.roadsOuter, { a: distanceText(lang, STATION_NEARBY.roadsInM), b: distanceText(lang, STATION_NEARBY.roadsOutM) }), outer) +
    staleHtml(lang, roads, now) +
    `</section>`;
  // every family that carries a listed site is credited, its folded members' too
  return { html, foot: footOf(lang, roads, [...(within ?? rows).flatMap(familiesOfSituation), ...stating]), count: rows.length };
}
