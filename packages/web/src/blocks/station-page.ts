/** The station page from the API, in part: its modules move into `features/station/`. */
import { esc } from "@viafrei/design";
import type { ApiCache } from "../api/cache.js";
import { nearbyQuery } from "../features/place/reads.js";
import { alertsCard } from "../features/station/alerts.js";
import { aroundCard } from "../features/station/around.js";
import { boardCard } from "../features/station/board.js";
import { type BoardFilter, boardParams, type BoardSide, NO_FILTER } from "../features/station/board-filter.js";
import { connectionsCard } from "../features/station/connections.js";
import { type Departure, departuresOf } from "../features/station/departures.js";
import { facilitiesHtml } from "../features/station/facilities.js";
import type { StationFacts } from "../features/station/facts.js";
import { liftCountsOf, liftsCard } from "../features/station/lifts.js";
import { nearbyCard } from "../features/station/nearby.js";
import { parkingChargingCard } from "../features/station/parking-charging.js";
import { platformsCard } from "../features/station/platforms.js";
import { STATION_CHARGING_CIRCLE, STATION_LIMITS, STATION_NEAR_M, STATION_NEARBY, STATION_NEIGHBOURS, STATION_PARKING_CHARGING_M, STATION_PARKING_LIMIT } from "../features/station/rules.js";
import { headerOf, platformsOf, pointOf, sectionsOf, stationFactsOf, type StationHeader, stationOsmOf, type StationSections } from "../features/station/sections.js";
import { sourcesCard, staticSources } from "../features/station/sources.js";
import { stationLiveLoading } from "../lib/station-live.js";
import { arr, isObj, str } from "../shared/json.js";
import type { Lang } from "../site/pages.js";
import { chargingApiQueryOf, type ChargingFilter, isChargingFiltered, NO_CHARGING_FILTER } from "./charging-filter-bar.js";
import { LOCATION_PATH } from "./charging-page.js";
import { atOf, berlinWhen, type BlockRead, readBlock } from "./common.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { chipsHtml, type LineGroup, lineGroupsOf, linesHereHtml, servedHtml, servedOf, type StationChips, stationFirstHtml } from "./station-first.js";

/** The station's lamp on a page kept past its life: a green one is yellow for its limited sight, and no line stands green. */
function oldAmpelOf(a: unknown): unknown {
  if (!isObj(a)) return a;
  const lines = arr(a["lines"]).filter((l) => !isObj(l) || l["lamp"] !== "green");
  const reasons = arr(a["reasons"]);
  const said = reasons.some((x) => isObj(x) && x["kind"] === "sight");
  return { ...a, lamp: a["lamp"] === "green" ? "yellow" : a["lamp"], lines, reasons: said ? reasons : [...reasons, { kind: "sight" }] };
}

/** The first screen's figures from the reads (`stationFirstHtml` writes it): the lamp, the Stand, the lifts, the alerts, the departures. */
export function firstHtml(lang: Lang, page: BlockRead, s: StationSections, lifts: BlockRead | null, now: Date, board: BlockRead | null, cards: { readonly board: string; readonly lifts: string; readonly alerts: string }): string {
  const asOf = Date.parse(str(s["rail_ampel"]?.["asOf"]) ?? "");
  const stand = fill(BLOCKS_COPY[lang].mw.page.stand, { t: berlinWhen(lang, Number.isNaN(asOf) ? atOf(page) : new Date(asOf), now) });
  const alerts = s["service_alerts"]?.["alerts"];
  return stationFirstHtml(
    lang,
    {
      slug: headerOf(s).slug,
      ampel: page.stale ? oldAmpelOf(s["rail_ampel"]?.["railAmpel"]) : s["rail_ampel"]?.["railAmpel"],
      stand,
      lifts: liftCountsOf(lifts),
      alerts: Array.isArray(alerts) ? alerts.length : null,
      departures: boardDeparturesOf(board),
      hasPlatforms: platformsOf(s).length > 0,
      cards,
    },
    now,
  );
}

/** The board's departures; null when it could not be read. */
const boardDeparturesOf = (board: BlockRead | null): readonly Departure[] | null => (board !== null && isObj(board.data) && Array.isArray(board.data["departures"]) ? departuresOf(board.data["departures"]) : null);

/**
 * The chips over the live cards (today's `stationChipsOf`): the page's alerts, the board's cancelled, the lifts out of
 * service, the platforms step-free now of those the inventory assessed (only when it assessed one), the board's Stand.
 */
export function chipsOf(s: StationSections, lifts: BlockRead | null, board: BlockRead | null): StationChips {
  const alerts = s["service_alerts"]?.["alerts"];
  const deps = boardDeparturesOf(board);
  const assessed = platformsOf(s).filter((p) => {
    const f = isObj(p["facts"]) ? p["facts"]["stepFree"] : null;
    return typeof f === "boolean" || (typeof f === "string" && f !== "unknown");
  }).length;
  const sf = s["step_free_now"]?.["stepFreeNow"];
  const ok = isObj(sf) && Array.isArray(sf["platforms"]) ? sf["platforms"].length : null;
  return {
    alerts: Array.isArray(alerts) ? alerts.length : null,
    cancelled: deps === null ? null : deps.filter((d) => d.cancelled).length,
    liftsOut: liftCountsOf(lifts)?.out ?? null,
    stepFree: ok === null || assessed === 0 ? null : { now: ok, of: assessed },
    liveAt: board === null ? null : atOf(board),
  };
}

/** The modes the station's own records name (its entries of `listStations`, by its EVA number or its page); null when the read failed. */
function recordModesOf(stations: BlockRead | null, h: StationHeader): readonly string[] | null {
  if (stations === null || !Array.isArray(stations.data)) return null;
  const own = stations.data.filter(isObj).filter((x) => (h.eva !== null && str(x["eva"]) === h.eva) || (h.slug !== null && str(x["slug"]) === h.slug));
  return own.flatMap((x) => arr(x["modes"]).flatMap((m) => (typeof m === "string" ? [m] : [])));
}

/** The lines here: the interchange's groups; "error" when the train board was asked and failed; null when not asked. */
function lineGroupsRead(h: StationHeader, trains: BlockRead | null | undefined): readonly LineGroup[] | null | "error" {
  if (h.eva === null || trains === undefined) return null;
  if (trains === null || !isObj(trains.data)) return "error";
  return lineGroupsOf(trains.data);
}

/** The head of the live part (today's order): the chips, the modes served, the lines here. */
function liveHeadHtml(lang: Lang, s: StationSections, h: StationHeader, reads: StationReads): string {
  const groups = lineGroupsRead(h, reads.trains);
  const served = servedOf(recordModesOf(reads.stations ?? null, h), groups === "error" ? null : groups, h.eva !== null);
  return chipsHtml(lang, chipsOf(s, reads.lifts, reads.board)) + servedHtml(lang, served) + linesHereHtml(lang, h.slug, groups);
}

/** The station's identifiers as today's head names them: "EVA 8000207 · DS100 KK · IFOPT de:05315:11201", each it holds. */
export const codesOf = (h: StationHeader): readonly string[] => [...(h.eva === null ? [] : [`EVA ${h.eva}`]), ...(h.ds100 === null ? [] : [`DS100 ${h.ds100}`]), ...(h.ifopt === null ? [] : [`IFOPT ${h.ifopt}`])];

/** The register's kicker (Bahnhof · category), its address and its identifiers, as the main app's page head writes them. */
function headHtml(lang: Lang, h: StationHeader, facts: StationFacts, cards: Readonly<Record<string, string>>): string {
  const c = BLOCKS_COPY[lang].station.page;
  const kicker = [c.kicker, ...(h.category === null ? [] : [fill(c.category, { c: h.category })])].join(" · ");
  const addr = [h.street, [h.zipcode, h.city].filter((x) => x !== null).join(" ")].filter((x) => x !== null && x !== "").join(", ");
  const where = [addr, ...(facts.land === null || facts.land === undefined ? [] : [facts.land])].filter((x) => x !== "");
  const ids = codesOf(h);
  const codes = ids.length === 0 ? "" : `<p class="stpage__block"><span class="stpage__label">${esc(c.codes)}:</span> <span translate="no">${esc(ids.join(" · "))}</span></p>`;
  return (
    `<p class="stpage__kicker">${esc(kicker)}</p>` +
    (where.length === 0 ? "" : `<p class="stpage__block"><span class="stpage__label">${esc(c.address)}:</span> <span translate="no">${esc(where.join(" · "))}</span></p>`) +
    codes +
    jumpNavHtml(lang, cards)
  );
}

/**
 * The page's jump list (today's `stpage__jump`): the platforms (the live card), then each static card the page shows,
 * in its order, by its title.
 */
function jumpNavHtml(lang: Lang, cards: Readonly<Record<string, string>>): string {
  const c = BLOCKS_COPY[lang].station;
  const titles: Readonly<Record<string, string>> = { platforms: c.platforms.title, facilities: c.facilities.title, around: c.around.title, connections: c.connections.title, sources: c.sources.title };
  const targets: Readonly<Record<string, string>> = { platforms: "pcard-station-platforms", facilities: "station-facilities", around: "station-around", connections: "station-connections", sources: "station-sources" };
  const present = Object.keys(titles).filter((id) => (cards[id] ?? "") !== "");
  const item = (id: string): string => `<li><a href="#${targets[id] ?? ""}">${esc(titles[id] ?? "")}</a></li>`;
  return `<nav class="stpage__jump" aria-label="${esc(c.page.jump)}"><ul>${present.map(item).join("")}</ul></nav>`;
}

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

/** The station's fragment from its reads, in the main app's contract; null when the page's own answer does not hold. */
export function renderStationPage(lang: Lang, reads: StationReads, now: Date, filter: BoardFilter = NO_FILTER, ev: ChargingFilter = NO_CHARGING_FILTER): StationRender | null {
  const s = sectionsOf(reads.page.data);
  return s === null || stationOsmOf(reads.page) === "unshowable" ? null : renderStationSections(lang, s, reads, now, filter, ev);
}

type StationRender = { readonly html: string; readonly facts: StationFacts; readonly name: string; /** 2.4.6: the live part is its loading block. */ readonly liveLoading?: boolean };

/** The fragment's name line, which the layout reads the page's name off (`stationHeadOf`). */
export function stationNameHtml(name: string): string {
  return `<p class="stpage__name" translate="no">${esc(name)}</p>`;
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
    facilities: facilitiesHtml(lang, reads.page, s),
    around: aroundCard(lang, reads.nearby ?? null, now),
    connections: connectionsCard(lang, h, reads.location ?? null, reads.nearby ?? null, reads.stations ?? null),
    sources: "",
  };
  cards.sources = sourcesCard(lang, [reads.page, reads.nearby, reads.location, reads.stations], osm, staticSources(s, cards.around, reads.nearby ?? null));
  const live = {
    board: boardCard(lang, reads.board, now, reads.arrivals ?? null, h.slug === null ? null : { slug: h.slug, filter }),
    lifts: liftsCard(lang, reads.lifts, h.slug, now),
    alerts: alertsCard(lang, reads.page, s, now),
  };
  const ownFamily = reads.board !== null && isObj(reads.board.data) && isObj(reads.board.data["station"]) ? str(reads.board.data["station"]["stopCode"]) : null;
  // 2.4.6: none of the live part's reads (the departures, the arrivals, the lifts) answered inside the page's deadline —
  // the live part is its loading block, which the page's script fills in place by asking the page again
  const liveLoading = reads.liveLate === true && reads.board === null && (reads.arrivals ?? null) === null && reads.lifts === null;
  const liveSection = liveLoading
    ? stationLiveLoading(lang)
    : `<section class="station-live stlive" id="station-live">` +
      liveHeadHtml(lang, s, h, reads) +
      live.board +
      live.lifts +
      cards.platforms +
      live.alerts +
      (point ? nearbyCard(lang, h, reads.stops ?? null, reads.roads ?? null, ownFamily, now, pointOf(s)) : "") +
      (point ? parkingChargingCard(lang, reads.parking ?? null, reads.charging ?? null, now, ev, reads.chargingFiltered ?? null) : "") +
      `</section>`;
  const html =
    `<section class="stpage" id="station">` +
    stationNameHtml(h.name) +
    firstHtml(lang, reads.page, s, reads.lifts, now, reads.board, live) +
    headHtml(lang, h, facts, cards) +
    liveSection +
    cards.facilities +
    cards.around +
    cards.connections +
    cards.sources +
    `</section>`;
  return { html, facts, name: h.name, liveLoading };
}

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
    at === null ? Promise.resolve(null) : readBlock(cache, lang, "/v1/road-conditions", { at, radius_m: n.roadsOutM, limit: n.roads }, t),
    at === null ? Promise.resolve(null) : readBlock(cache, lang, "/v1/parking-options", { at, radius_m: STATION_PARKING_CHARGING_M, limit: STATION_PARKING_LIMIT }, t),
    at === null ? Promise.resolve(null) : readBlock(cache, lang, "/v1/charging-options", { at, radius_m: STATION_PARKING_CHARGING_M, limit: STATION_CHARGING_CIRCLE }, t),
    // the interchange's lines ride on the train board; one departure is the least it lists
    eva === null ? Promise.resolve(undefined) : readBlock(cache, lang, "/v1/train-boards/{eva}", { eva, limit: 1 }, t),
    // the charging filter as the API keeps it (min_kw, max_kw, connector, operator, only_available)
    at === null || !isChargingFiltered(ev) ? Promise.resolve(undefined) : readBlock(cache, lang, "/v1/charging-options", { at, radius_m: STATION_PARKING_CHARGING_M, limit: STATION_CHARGING_CIRCLE, ...chargingApiQueryOf(ev) }, t),
  ]);
  return { board, arrivals, lifts, nearby, location, stations, stops, roads, parking, charging, ...(trains === undefined ? {} : { trains }), ...(chargingFiltered === undefined ? {} : { chargingFiltered }), ...(lateLive === 3 ? { liveLate: true } : {}) };
}
