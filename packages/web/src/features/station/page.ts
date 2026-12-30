/**
 * A station page (viafrei-web#13) in the fragment contract `StationPage.astro` reads: the name line (`stpage__name`,
 * lifted into the H1 by `name.ts`), the first screen (`#page-first`, lifted by `liftPlaceFirst`), the register's kicker,
 * address and identifiers and the page's jump list; then the live cards (the departure board, the lifts and escalators,
 * the platforms, the disruptions, the stops nearby with the traffic around the station, parking and charging), then the
 * facilities, the places around the station, the connections and the sources. A read that failed says so in its card;
 * nothing is guessed.
 */
import { type ChargingFilter, NO_CHARGING_FILTER } from "../../blocks/charging-filter-bar.js";
import { keptByReader } from "../../lib/degraded.js";
import { isObj, str } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { alertsCard } from "./alerts.js";
import { aroundCard } from "./around.js";
import { boardCard } from "./board.js";
import { type BoardFilter, NO_FILTER } from "./board-filter.js";
import { connectionsCard } from "./connections.js";
import { facilitiesHtml } from "./facilities.js";
import type { StationFacts } from "./facts.js";
import { firstHtml } from "./figures.js";
import { headHtml } from "./head.js";
import { stationLeadHtml } from "./lead.js";
import { liftsCard } from "./lifts.js";
import { liveHeadHtml } from "./live-head.js";
import { stationLiveLoading } from "./live-part.js";
import { stationNameHtml } from "./name.js";
import { nearbyCard } from "./nearby.js";
import { parkingChargingCard } from "./parking-charging.js";
import { platformsCard } from "./platforms.js";
import type { StationReads } from "./read.js";
import { headerOf, pointOf, sectionsOf, stationFactsOf, stationOsmOf, type StationSections } from "./sections.js";
import { sourcesCard, staticSources } from "./sources.js";

type StationRender = { readonly html: string; readonly facts: StationFacts; readonly name: string; /** 2.4.6: the live part is its loading block. */ readonly liveLoading?: boolean };

/** The station's fragment from its reads, in the main app's contract; null when the page's own answer does not hold. */
export function renderStationPage(lang: Lang, reads: StationReads, now: Date, filter: BoardFilter = NO_FILTER, ev: ChargingFilter = NO_CHARGING_FILTER): StationRender | null {
  const s = sectionsOf(reads.page.data);
  return s === null || stationOsmOf(reads.page) === "unshowable" ? null : renderStationSections(lang, s, reads, now, filter, ev);
}

/** The station's fragment from the page answer's sections, already read (`sectionsOf(reads.page.data)`). */
export function renderStationSections(lang: Lang, s: StationSections, reads: StationReads, now: Date, filter: BoardFilter = NO_FILTER, ev: ChargingFilter = NO_CHARGING_FILTER): StationRender {
  const h = headerOf(s);
  const facts = stationFactsOf(lang, s, reads.location ?? null);
  const point = pointOf(s) !== null;
  const osm = stationOsmOf(reads.page);
  // the callers leave such a page out (`renderStationPage`, the resolver): never a page without its notice
  if (osm === "unshowable") throw new Error("the page names the OpenStreetMap match without its credit");
  // today's order: the live cards (the stops nearby and the parking and charging only for a station with a point), then the static ones
  const cards = {
    platforms: platformsCard(lang, reads.page, s, now),
    facilities: facilitiesHtml(lang, reads.page, s, now),
    around: aroundCard(lang, reads.nearby ?? null, now),
    connections: connectionsCard(lang, h, reads.location ?? null, point ? (reads.nearby ?? null) : undefined, point ? (reads.stations ?? null) : undefined),
    sources: "",
  };
  cards.sources = sourcesCard(lang, [reads.page, reads.nearby, reads.location, reads.stations], osm, staticSources(s, cards.around, reads.nearby ?? null));
  const live = {
    board: boardCard(lang, reads.board, now, reads.arrivals ?? null, h.slug === null ? null : { slug: h.slug, filter }),
    lifts: liftsCard(lang, reads.lifts, h.slug, now),
    alerts: alertsCard(lang, reads.page, s, now),
  };
  const ownCode = reads.board !== null && isObj(reads.board.data) && isObj(reads.board.data["station"]) ? str(reads.board.data["station"]["stopCode"]) : null;
  // 2.4.6: none of the live part's reads (the departures, the arrivals, the lifts) answered inside the page's deadline —
  // the live part is its loading block, which the page's script fills in place by asking the page again
  // (a person's page; for anybody else each card says that it could not be read)
  const liveLoading = !keptByReader(undefined) && reads.liveLate === true && reads.board === null && (reads.arrivals ?? null) === null && reads.lifts === null;
  const liveSection = liveLoading
    ? stationLiveLoading(lang)
    : `<section class="station-live stlive" id="station-live">` +
      liveHeadHtml(lang, s, h, reads) +
      live.board +
      live.lifts +
      cards.platforms +
      live.alerts +
      (point ? nearbyCard(lang, h, reads.stops ?? null, reads.roads ?? null, ownCode, now, pointOf(s)) : "") +
      (point ? parkingChargingCard(lang, reads.parking ?? null, reads.charging ?? null, now, ev, reads.chargingFiltered ?? null) : "") +
      `</section>`;
  const html =
    `<section class="stpage" id="station">` +
    stationNameHtml(h.name) +
    firstHtml(lang, reads.page, s, reads.lifts, now, reads.board, live, stationLeadHtml(lang, s, facts, reads), point ? reads.roads : undefined, pointOf(s)) +
    headHtml(lang, h, cards) +
    liveSection +
    cards.facilities +
    cards.around +
    cards.connections +
    cards.sources +
    `</section>`;
  return { html, facts, name: h.name, liveLoading };
}
