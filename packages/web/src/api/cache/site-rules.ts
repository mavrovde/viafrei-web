/** The site cache's own rules: how long the answers of each path are kept. */
import type { ApiGetPath } from "../client.js";
import { SETTINGS } from "../../lib/settings.js";
import { answeredCards } from "../place-cards.js";
import { DEFAULT_RULE, type CacheRule } from "./rule.js";

/**
 * The site cache's own rules (`siteApiCache`): answers that change rarely are kept long, keyed as every read is.
 *  - `/v1/driving-rules`: the curated rules and the published zone boundaries, reviewed every few weeks;
 *  - `/v1/speed-cameras`: the planned enforcement of the day and OpenStreetMap's fixed sites, read per grid cell
 *    (`readSpeedCell`), so one answer serves every page of a cell for its life. The API answers for the Europe/Berlin
 *    day of its answer and leaves out an announced mobile check whose last day is past, so a fresh read never lists
 *    a past day's check; a copy held across midnight still does, and the cards drop it when they render
 *    (`speedRowsOn`);
 *  - `/v1/place-cards`: the bundled card read, kept within its own Cache-Control (`honourCacheControl`): fresh for its
 *    max-age, at most `placeCardsFreshMs`, the shortest of its cards' own (a short one while a card failed); each card's
 *    last good answer kept beside it (`partsOf`), so a card that fails is answered by an earlier one while it may. A
 *    no-store bundle with a card that answered (one unversioned card, such as an empty bays answer, makes the API say
 *    no-store) is kept for the default fresh time (`bareFreshMs`); one where every card failed is not.
 */
export const SITE_CACHE_RULES: Readonly<Partial<Record<ApiGetPath, CacheRule>>> = {
  "/v1/driving-rules": { freshMs: SETTINGS.drivingRulesFreshMs, maxStaleMs: SETTINGS.drivingRulesMaxStaleMs },
  // a page's own point (a station, a charging site, an exit, a place, a picked postcode) described by reference data;
  // a visitor's own point is read with `visitor: true` and never kept
  "/v1/location": { freshMs: SETTINGS.locationFreshMs, maxStaleMs: SETTINGS.locationMaxStaleMs },
  // the stations near a station page's point (`listStations`): register data, no live field, so kept like the point's description
  "/v1/stations": { freshMs: SETTINGS.stationsNearFreshMs, maxStaleMs: SETTINGS.stationsNearMaxStaleMs },
  // the station catalogue alone: register data, held as long as the sitemaps hold theirs, so
  // the station pages, the place cards and the stations' sitemap answer from one read (`warmStationIndex`)
  // (the road catalogue also lists the roads with a situation in force, a live part: the default times)
  "/v1/catalogue/{kind}": { freshMs: SETTINGS.catalogueFreshMs, maxStaleMs: SETTINGS.catalogueMaxStaleMs, only: { kind: "stations" } },
  "/v1/speed-cameras": { freshMs: SETTINGS.speedCamerasFreshMs, maxStaleMs: SETTINGS.speedCamerasMaxStaleMs },
  // the live blocks the place, station and motorway pages read most, each with its own fresh time from its data's
  // measured change rate (`SETTINGS.parkingFreshMs` and the rest, docs/settings.md), and a stale time of its own
  "/v1/parking-options": { freshMs: SETTINGS.parkingFreshMs, maxStaleMs: SETTINGS.parkingMaxStaleMs },
  "/v1/motorways/{road}/parking-options": { freshMs: SETTINGS.parkingFreshMs, maxStaleMs: SETTINGS.parkingMaxStaleMs },
  "/v1/charging-options": { freshMs: SETTINGS.chargingFreshMs, maxStaleMs: SETTINGS.chargingMaxStaleMs },
  "/v1/motorways/{road}/charging": { freshMs: SETTINGS.chargingFreshMs, maxStaleMs: SETTINGS.chargingMaxStaleMs },
  "/v1/motorways/{road}/conditions": { freshMs: SETTINGS.conditionsFreshMs, maxStaleMs: SETTINGS.conditionsMaxStaleMs, keepStale: true },
  // a junction's exit page: the default times, its evicted copy kept on the stale shelf (2026-12-16: 840 reads, 58 held)
  "/v1/motorways/{road}/exits/{exitId}": { ...DEFAULT_RULE, keepStale: true },
  // the sites along a road (OpenStreetMap's car parks, no live field): the list changes rarely
  "/v1/motorways/{road}/car-parks": { freshMs: SETTINGS.siteListsFreshMs, maxStaleMs: SETTINGS.siteListsMaxStaleMs },
  // what lies on a Bundes- or Landesstraße, without its filling stations (`rule.ts` `keepable`): it changes with the
  // road network, so an old copy answers while a new one is asked for
  "/v1/roads/{road}/facts": { freshMs: SETTINGS.roadFactsFreshMs, maxStaleMs: SETTINGS.roadFactsMaxStaleMs, keepStale: true, askBehind: true },
  // the bundle: its own max-age up to `placeCardsFreshMs`; one with none (no-store, kept for a card that answered)
  // `placeCardsBareFreshMs`, the default's fresh time by default, as each card's single read had before
  "/v1/place-cards": { freshMs: SETTINGS.placeCardsFreshMs, maxStaleMs: SETTINGS.placeCardsMaxStaleMs, bareFreshMs: SETTINGS.placeCardsBareFreshMs, honourCacheControl: true, partsOf: answeredCards },
};
