/** The card of what is near: the stops within a walk, then the traffic around the station. */
import { type BlockRead, staleHtml } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { PAGE_ROWS, pagedRows } from "../../lib/card-rows.js";
import type { Lang } from "../../site/pages.js";
import { alertNotes } from "./alerts.js";
import { card, footOf, germanCard, headSign, leadP, noteP } from "./card-parts.js";
import { nearbyRoadsHtml } from "./roads.js";
import { STATION_NEARBY } from "./rules.js";
import type { StationHeader } from "./sections.js";
import { nearbyMapSvg } from "./stop-map.js";
import { nearbyStopHtml } from "./stop-rows.js";
import { headlineOf, nearbyStopsOf, stopFamilies, stopHref } from "./stops.js";

type Point = { readonly lat: number; readonly lon: number };
/** One half of the card: its body, its credit lines, and whether it says something is wrong there. */
type Half = { readonly html: string; readonly foot: string; readonly attention: boolean };

/** The stops within the walk: their map, the lettered list and what stands under its alerts. */
function stopsHalf(lang: Lang, slug: string | null, stops: BlockRead | null, ownFamily: string | null, now: Date, at: Point | null): Half {
  const k = BLOCKS_COPY[lang].station.nearby;
  const d = distanceText(lang, STATION_NEARBY.stopsM);
  const list = stops === null ? null : nearbyStopsOf(stops.data, { slug, family: ownFamily });
  if (stops === null || list === null) return { html: noteP(k.error), foot: "", attention: false };
  if (list.length === 0) return { html: leadP(fill(k.lead, { d })) + noteP(fill(k.none, { d })) + staleHtml(lang, stops, now), foot: "", attention: false };
  const map = at === null ? "" : nearbyMapSvg(lang, at, list.map((x) => ({ letter: x.letter, name: x.name, href: stopHref(lang, slug, x), point: x.point })), STATION_NEARBY.stopsM);
  const rows = pagedRows(lang, list.map((x) => nearbyStopHtml(lang, slug, x, now)), '<ol class="stlive__stops">', PAGE_ROWS, "station-stops-rest");
  const alerts = list.flatMap((x) => x.alerts.map(headlineOf));
  const html = leadP(fill(k.lead, { d })) + `<div class="stlive__nearby">${map}${rows}</div>` + alertNotes(lang, alerts, germanCard(slug, "nearby"), k.alerts) + staleHtml(lang, stops, now);
  return { html, foot: footOf(lang, stops, stopFamilies(list, STATION_NEARBY.shown)), attention: alerts.length > 0 };
}

/**
 * The stops nearby (today's `nearbyCard`): the U-Bahn, tram and bus stops within a walk that are not the station's own
 * (`listStopBoards`), each lettered, with its walk and its next departures (three shown; the link to its own view when
 * more leave); then the traffic around the station (`listRoadConditions`) in its two rings. Each half that failed says so.
 */
export function nearbyCard(lang: Lang, h: StationHeader, stops: BlockRead | null, roads: BlockRead | null, ownFamily: string | null, now: Date, at: Point | null = null): string {
  const near = stopsHalf(lang, h.slug, stops, ownFamily, now, at);
  const traffic = nearbyRoadsHtml(lang, roads, now, at);
  // the sign of the read it shows first: the stops' departures, else the roads around
  const signOf = stops ?? roads;
  const foot = [...new Set([near.foot, traffic.foot])].join("");
  return card(lang, "nearby", BLOCKS_COPY[lang].station.nearby.title, near.html + traffic.html, foot, near.attention || traffic.count > 0, signOf === null ? "" : headSign(lang, signOf, now));
}
