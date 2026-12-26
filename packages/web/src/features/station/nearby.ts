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
import { headlineOf, nearbyStopsOf, stopHref } from "./stops.js";

/**
 * The stops nearby (today's `nearbyCard`): the U-Bahn, tram and bus stops within a walk that are not the station's own
 * (`listStopBoards`), each lettered, with its walk and its next departures (three shown; the link to its own view when
 * more leave); then the traffic around the station (`listRoadConditions`) in its two rings. Each half that failed says so.
 */
export function nearbyCard(lang: Lang, h: StationHeader, stops: BlockRead | null, roads: BlockRead | null, ownFamily: string | null, now: Date, at: { readonly lat: number; readonly lon: number } | null = null): string {
  const k = BLOCKS_COPY[lang].station.nearby;
  const d = distanceText(lang, STATION_NEARBY.stopsM);
  const list = stops === null ? null : nearbyStopsOf(stops.data, { slug: h.slug, family: ownFamily });
  const feet: string[] = [];
  let alerted = false;
  let stopsHtml: string;
  if (stops === null || list === null) stopsHtml = noteP(k.error);
  else if (list.length === 0) stopsHtml = leadP(fill(k.lead, { d })) + noteP(fill(k.none, { d })) + staleHtml(lang, stops, now);
  else {
    const map = at === null ? "" : nearbyMapSvg(lang, at, list.map((x) => ({ letter: x.letter, name: x.name, href: stopHref(lang, h.slug, x), point: x.point })), STATION_NEARBY.stopsM);
    alerted = list.some((x) => x.alerts.length > 0);
    const german = alertNotes(lang, list.flatMap((x) => x.alerts.map(headlineOf)), germanCard(h.slug, "nearby"), k.alerts);
    stopsHtml = leadP(fill(k.lead, { d })) + `<div class="stlive__nearby">${map}${pagedRows(lang, list.map((x) => nearbyStopHtml(lang, h.slug, x, now)), '<ol class="stlive__stops">', PAGE_ROWS, "station-stops-rest")}</div>` + german + staleHtml(lang, stops, now);
    // an alert names no family of its own: shown, every source of the answer is credited
    feet.push(footOf(lang, stops, alerted ? [] : list.flatMap((x) => x.raw.slice(0, STATION_NEARBY.shown).flatMap((y) => [y["sourceFamily"], y["realtimeSource"]]))));
  }
  const roads2 = nearbyRoadsHtml(lang, roads, now, at);
  if (roads2.foot !== "") feet.push(roads2.foot);
  // the sign of the read it shows first: the stops' departures, else the roads around
  const signOf = stops ?? roads;
  return card(lang, "nearby", k.title, stopsHtml + roads2.html, [...new Set(feet)].join(""), alerted || roads2.count > 0, signOf === null ? "" : headSign(lang, signOf, now));
}
