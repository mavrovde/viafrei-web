/**
 * The reads of a station page beside its own answer: `listStationDepartures` (both sides), `listStationFacilities` and, at
 * the station's point, `listNearby`, `describeLocation`, `listStations`, `listStopBoards`, `listRoadConditions`,
 * `listParkingOptions`, `listChargingOptions`; for a station with an EVA number `getTrainBoard`, whose interchange names
 * the lines here (DB's train board is no card of the page, so its departures are not shown). No fuel datum is read here:
 * the place cards of the station's point keep the fuel card the person-gated fragment.
 */
import type { ApiCache } from "../../api/cache.js";
import { chargingApiQueryOf, type ChargingFilter, isChargingFiltered, NO_CHARGING_FILTER } from "../../blocks/charging-filter-bar.js";
import { LOCATION_PATH } from "../../blocks/whereabouts.js";
import { type BlockRead, readBlock } from "../../blocks/common.js";
import type { Lang } from "../../site/pages.js";
import { nearbyQuery } from "../place/reads.js";
import { type BoardFilter, boardParams, type BoardSide, NO_FILTER } from "./board-filter.js";
import { ROADS_AHEAD_DAYS } from "../place/rules.js";
import { STATION_CHARGING_CIRCLE, STATION_LIMITS, STATION_NEAR_M, STATION_NEARBY, STATION_NEIGHBOURS, STATION_PARKING_CHARGING_M, STATION_PARKING_LIMIT } from "./rules.js";

/** The reads one station page is written from; null where the API answered nothing usable (the point's: also no point). */
export type StationReads = {
  readonly page: BlockRead;
  readonly board: BlockRead | null;
  readonly lifts: BlockRead | null;
  /** The arrivals (`listStationDepartures.direction`); absent: an older caller, the panel says it failed. */
  readonly arrivals?: BlockRead | null;
  /** `listNearby` at the station's point, the place cards' own query: the places around it and the junctions near it. */
  readonly nearby?: BlockRead | null;
  /** `describeLocation` at the point: the town the station lies in. */
  readonly location?: BlockRead | null;
  /** `listStations` around the point: the stations near it, each with its page. */
  readonly stations?: BlockRead | null;
  /** `listStopBoards` within the walk: the stops nearby with their departures. */
  readonly stops?: BlockRead | null;
  /** `listRoadConditions` around the point: the traffic around the station. */
  readonly roads?: BlockRead | null;
  /** `listParkingOptions` and `listChargingOptions` within 500 m: the parking and charging card. */
  readonly parking?: BlockRead | null;
  readonly charging?: BlockRead | null;
  /** The circle read narrowed to the address's charging filter (`chargingApiQueryOf`); absent without a filter. */
  readonly chargingFiltered?: BlockRead | null;
  /** `getTrainBoard` by the station's EVA number, for its interchange: the lines here; absent: not asked (no EVA number). */
  readonly trains?: BlockRead | null;
  /**
   * 2.4.6: none of the live part's reads (the departures, the arrivals, the lifts) answered before the page's deadline
   * ran out — not ready yet, rather than failed; the live part is then its loading block, asked again by the page.
   */
  readonly liveLate?: boolean;
};

/**
 * The page's further reads, beside each other, once the page's own answer named the station (`at` its point, "lat,lon").
 * `location` and `nearby`: the caller's own reads of the point's description and of its `listNearby` (the place cards'
 * bundled read carries that same query), so the page asks neither twice; absent, each is read here.
 */
export async function readStationParts(
  cache: ApiCache,
  lang: Lang,
  slug: string,
  o: {
    readonly timeoutMs?: number;
    readonly at?: string | null;
    readonly eva?: string | null;
    readonly filter?: BoardFilter;
    /** The charging filter of the address: the circle is also read narrowed to it, for when it holds more sites than one read. */
    readonly ev?: ChargingFilter;
    readonly now?: Date;
    readonly location?: Promise<BlockRead | null>;
    readonly nearby?: Promise<BlockRead | null>;
  } = {},
): Promise<Omit<StationReads, "page">> {
  const t = o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs };
  const at = o.at ?? null;
  // the person's choices are the API's to keep and count (the board filters); the bare board asks none
  const f = o.filter ?? NO_FILTER;
  const now = o.now ?? new Date();
  // `choices`: the form is written from the answer's counts (`BoardWindow.choices`), which the API states only when asked
  const boardQuery = (side: BoardSide) => ({ stationId: slug, limit: STATION_LIMITS.board, ...boardParams(f, side, now), choices: true });
  const n = STATION_NEARBY;
  const eva = o.eva ?? null;
  const ev = o.ev ?? NO_CHARGING_FILTER;
  // a live read that came back empty only when the deadline ran out was not ready, not failed (a timer never fires early)
  const started = Date.now();
  let lateLive = 0;
  const live = (p: Promise<BlockRead | null>): Promise<BlockRead | null> =>
    p.then((r) => {
      if (r === null && o.timeoutMs !== undefined && Date.now() - started >= o.timeoutMs) lateLive += 1;
      return r;
    });
  const [board, arrivals, lifts, nearby, location, stations, stops, roads, parking, charging, trains, chargingFiltered] = await Promise.all([
    live(readBlock(cache, lang, "/v1/stations/{stationId}/departures", boardQuery("dep"), t)),
    live(readBlock(cache, lang, "/v1/stations/{stationId}/departures", boardQuery("arr"), t)),
    live(readBlock(cache, lang, "/v1/stations/{stationId}/facilities", { stationId: slug, limit: STATION_LIMITS.lifts }, t)),
    at === null ? Promise.resolve(null) : (o.nearby ?? readBlock(cache, lang, "/v1/nearby", nearbyQuery(at), t)),
    at === null ? Promise.resolve(null) : (o.location ?? readBlock(cache, lang, LOCATION_PATH, { at }, t)),
    // the register's stations around (the neighbours, and this station's own modes): a station of the DB register only
    // its kind (`railway`); a U-Bahn or Stadtbahn station carries no EVA number, so `railway` would leave its own record out
    at === null ? Promise.resolve(null) : readBlock(cache, lang, "/v1/stations", { at, radius_m: STATION_NEAR_M, limit: STATION_NEIGHBOURS + 1, ...(eva === null ? {} : { railway: true }) }, t),
    // one more stop than shown, and one more departure than shown: the station's own stop may be among the nearest, and the fourth says "more leave"
    at === null ? Promise.resolve(null) : readBlock(cache, lang, "/v1/stop-boards", { at, radius_m: n.stopsM, limit: n.stops + 1, per_stop: n.shown + 1, modes: n.modes.join(",") }, t),
    at === null ? Promise.resolve(null) : readBlock(cache, lang, "/v1/road-conditions", { at, radius_m: n.roadsOutM, limit: n.roads, horizon_days: ROADS_AHEAD_DAYS }, t),
    at === null ? Promise.resolve(null) : readBlock(cache, lang, "/v1/parking-options", { at, radius_m: STATION_PARKING_CHARGING_M, limit: STATION_PARKING_LIMIT }, t),
    at === null ? Promise.resolve(null) : readBlock(cache, lang, "/v1/charging-options", { at, radius_m: STATION_PARKING_CHARGING_M, limit: STATION_CHARGING_CIRCLE }, t),
    // the interchange's lines ride on the train board; one departure is the least it lists
    eva === null ? Promise.resolve(undefined) : readBlock(cache, lang, "/v1/train-boards/{eva}", { eva, limit: 1 }, t),
    // the charging filter as the API keeps it (min_kw, max_kw, connector, operator, only_available)
    at === null || !isChargingFiltered(ev) ? Promise.resolve(undefined) : readBlock(cache, lang, "/v1/charging-options", { at, radius_m: STATION_PARKING_CHARGING_M, limit: STATION_CHARGING_CIRCLE, ...chargingApiQueryOf(ev) }, t),
  ]);
  return { board, arrivals, lifts, nearby, location, stations, stops, roads, parking, charging, ...(trains === undefined ? {} : { trains }), ...(chargingFiltered === undefined ? {} : { chargingFiltered }), ...(lateLive === 3 ? { liveLate: true } : {}) };
}
