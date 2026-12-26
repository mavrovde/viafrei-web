/**
 * A station page from the API (viafrei-web#13), written in the main app's station
 * fragment contract so `StationPage.astro` renders it unchanged: the name line (`stpage__name`, lifted into the H1 by
 * `station-head.ts`), the first screen (`#page-first`, lifted by `liftPlaceFirst`: the rail lamp's status line and the
 * jump chips), the register's kicker, address and identifiers and the page's jump list, then today's page's cards in
 * its order — the live ones (the departure board, the lifts and escalators, the platforms, the disruptions, the stops
 * nearby with the traffic around the station, parking and charging), then the facilities, the places around the
 * station, the connections and the sources.
 *
 * The reads: `getStationPage` by the station's slug (`getStationPage.stationId` takes it; the page stands or falls
 * with it), and beside it `listStationDepartures`, `listStationFacilities` (by the same slug) and, at the station's
 * point, `listStopBoards`, `listRoadConditions`, `listParkingOptions`, `listChargingOptions`, `listNearby`,
 * `describeLocation` and `listStations`; for a station with an EVA number `getTrainBoard`, whose interchange names the
 * lines here (DB's train board is no card of today's page, so its departures are not shown). A read that fails says
 * so in its card; nothing is guessed. No fuel datum is read here: the place cards of the station's point
 * (`placeCardsArea`) keep the fuel card the person-gated fragment.
 */
import { pagedBody, PAGE_ROWS, pagedRows, phonePage, PHONE_ROWS, lineHtml } from "../lib/card-rows.js";
import { esc, LAND_KEYS, landNameOf, PAGE_HEAD_COPY } from "@viafrei/design";
import { mapPart } from "./map-app.js";
import type { ApiCache } from "../api/cache.js";
import type { StationFacts } from "../features/station/facts.js";
import type { Lang } from "../site/pages.js";
import { atOf, berlinWhen, contextOf, creditedFamilies, mustShow, readBlock, sourcesFoot, staleHtml, staleSourcesHtml, type BlockRead } from "./common.js";
import { creditsOf } from "../shared/credit-lines.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { stationLiveLoading } from "../lib/station-live.js";
import { freshHtml } from "./motorway-card.js";

/** The head's freshness sign of a card whose body says itself when its answer is a kept one past its life (`staleHtml`). */
const headSign = (lang: Lang, r: BlockRead, now: Date): string => (r.stale ? "" : freshHtml(lang, r, now));
import { type Departure, departuresOf } from "../features/station/departures.js";
import { departuresTable, modeChipsHtml } from "../features/station/departures-table.js";
import { lineBadge } from "../features/station/line-badge.js";
import { TRAVEL_MODES, type TravelMode } from "../features/station/travel-mode.js";
import { namesOsm, OSM_STATION_FAMILY, osmNoticeOf, osmStationNoticeHtml } from "./osm-station-notice.js";
import type { Attribution } from "../home/germany-now.js";
import { chargingApiQueryOf, chargingFilterBarHtml, chargingFilterSummaryHtml, chargingNoMatchHtml, chargingSummaryHtml, chargingViewOf, isChargingFiltered, NO_CHARGING_FILTER, type ChargingFilter } from "./charging-filter-bar.js";
import { chipsHtml, lineGroupsOf, linesHereHtml, nearbyMapSvg, servedHtml, servedOf, stationFirstHtml, type LineGroup, type StationChips } from "./station-first.js";
import { boardFold, type BoardMoreAsk, instantOf, nextOf, STATION_BOARD_STEPS, windowMinutesOf } from "../features/station/board-more.js";
import { type BoardChoices, boardChoicesOf } from "../features/station/board-choices.js";
import { type BoardFilter, boardParams, type BoardSide, boardStartOf, isFiltered, NO_FILTER } from "../features/station/board-filter.js";
import { boardFilterForm } from "../features/station/board-form.js";
import { LOCATION_PATH, whereaboutsOf } from "./charging-page.js";
import { parkingRow } from "../features/place/parking-rows.js";
import { listedRoadSituations } from "../features/place/road-rows.js";
import { chargingItems } from "../features/place/charging.js";
import { nearbyQuery } from "../features/place/reads.js";
import { statingFamilies } from "./road-statements.js";
import { entryHtml } from "../features/situation/entry.js";
import type { Situation } from "../features/situation/situation.js";
import { familiesOfSituation, sourcesOfSituation } from "../features/situation/sources.js";
import { isKvbUnit, kvbUnitLabel } from "../lib/kvb-units.js";
import { distanceText } from "./place-fuel.js";
import { motorwayPath, MOTORWAY_NUMBER } from "../site/motorways.js";
import { placePath } from "../site/places.js";
import { isStationSlug, stationPath } from "../site/stations.js";
import { calendarDay, berlinDayOf } from "../lib/dates.js";
import { SETTINGS } from "../lib/settings.js";
import { showsOriginal } from "../i18n/original.js";
import { foreignHtml, foreignNotes, translationOf, type ForeignText, type MessageTranslation } from "../shared/translation.js";
import { arr, int, isObj, num, str } from "../shared/json.js";
import { fillHtml, nameHtml } from "../shared/html.js";


/** The board's rows asked (`WEB_STATION_BOARD_ROWS`): the API's most, the hour's window whole, so its fold holds every row it counts. */
export const STATION_BOARD_ROWS = SETTINGS.stationBoardRows;
/** The most rows each list asks: the board's setting, and the lifts. */
export const STATION_LIMITS = { board: STATION_BOARD_ROWS, lifts: 50 } as const;
/** The board's rows shown before its fold (#1175; prod 0.11.7's digest `BOARD_SHOWN`). */
export const BOARD_SHOWN = 10;

/**
 * Today's live cards' rings around the station's point (the main app's station reads): the stops within a walk (400 m,
 * U-Bahn, tram and bus, at most eight, each with three departures shown), the road messages in two rings (300 m, then
 * to 600 m), the parking and the charging within 500 m.
 */
export const STATION_NEARBY = { stopsM: 400, modes: ["subway", "tram", "bus"], stops: 8, shown: 3, roadsInM: 300, roadsOutM: 600, roads: 20 } as const;
export const STATION_PARKING_CHARGING_M = 500;
/**
 * How many parking sites the station page asks for in its ring (`WEB_STATION_PARKING_ROWS`, the API's most), so the
 * card lists every one (review of #200: no card lists fewer than exist).
 */
export const STATION_PARKING_LIMIT = SETTINGS.stationParkingRows;
/** The rows each half shows open, nearest first (today's `CARD_ROWS`, the place cards' own); the rest sit in its fold. */
export const STATION_AROUND_ROWS = 3;

/**
 * A half's list (review of #200, the all-cards rule): its first `STATION_AROUND_ROWS` rows open, every other row in a
 * fold under "Alle n zeigen", so the card lists each site it read and none is held back.
 */
function aroundListHtml(lang: Lang, items: readonly string[]): string {
  const open = items.slice(0, STATION_AROUND_ROWS);
  const rest = items.slice(STATION_AROUND_ROWS);
  const page = phonePage(lang, open, rest.length > 0);
  const fold = rest.length === 0 ? "" : `<details class="pcard__more"><summary class="pcard__moresum">${lineHtml(lang, esc(fill(BLOCKS_COPY[lang].mw.cards.showAll, { n: items.length })), page.hidden)}</summary><ul class="pcard__list">${rest.join("")}</ul></details>`;
  return `<ul class="pcard__list">${page.rows}</ul>${fold}${page.fold}${page.lifted}`;
}
/** The charging sites one read asks within that ring: the API's most, so the filter bar counts the whole circle. */
export const STATION_CHARGING_CIRCLE = 100;
/** The letters the stops are named with, nearest first (today's map and list). */
const STOP_LETTERS = "ABCDEFGH";

// --- around the station and its connections: the main app's `aroundCard` and `connectionsCard` (#1041)
/** The places around a station: a walk from the entrance (the main app's `STATION_AROUND_M`), at most so many a kind. */
export const STATION_AROUND_M = 300;
const STATION_AROUND_PER_KIND = 3;
/** The closed list of kinds, each the OpenStreetMap `category=value` pairs that answer it, and the need that holds them. */
const STATION_POI_KINDS = {
  pharmacy: { pairs: ["amenity=pharmacy", "healthcare=pharmacy"], need: "health" },
  food: { pairs: ["amenity=restaurant", "amenity=fast_food", "amenity=cafe", "shop=bakery"], need: "food" },
  supermarket: { pairs: ["shop=supermarket", "building=supermarket"], need: "groceries" },
  police: { pairs: ["amenity=police"], need: "police" },
  atm: { pairs: ["amenity=atm"], need: "money" },
  hotel: { pairs: ["tourism=hotel", "building=hotel"], need: "lodging" },
} as const;
type StationPoiKind = keyof typeof STATION_POI_KINDS;
const STATION_POI_ORDER: readonly StationPoiKind[] = ["pharmacy", "food", "supermarket", "police", "atm", "hotel"];
/** The stations near one (the main app's neighbour statement): within 25 km, at most five, the station itself left out. */
export const STATION_NEAR_M = SETTINGS.stationNearM;
export const STATION_NEIGHBOURS = SETTINGS.stationNeighbours;
/** The junctions near a station: those of the nearby read (15 km), at most twelve, a numbered motorway's only. */
const STATION_JUNCTIONS = 12;


export type AroundItem = { readonly kind: StationPoiKind; readonly name: string; readonly street: string | null; readonly houseNo: string | null; readonly metres: number; readonly lat: number | null; readonly lon: number | null; readonly family: string | null };
/** The places of the nearby answer's needs within `STATION_AROUND_M`, by kind, nearest first, at most so many a kind. */
export function aroundItemsOf(data: unknown): readonly AroundItem[] | null {
  if (!isObj(data) || !Array.isArray(data["needs"])) return null;
  const needs = data["needs"].filter(isObj);
  return STATION_POI_ORDER.flatMap((kind) => {
    const k = STATION_POI_KINDS[kind];
    const places = arr(needs.find((n) => n["need"] === k.need)?.["places"]).filter(isObj);
    return places
      .flatMap((x): AroundItem[] => {
        const name = str(x["name"]);
        const metres = num(x["distanceM"]);
        const pair = str(x["kind"]);
        if (name === null || metres === null || metres > STATION_AROUND_M || pair === null || !(k.pairs as readonly string[]).includes(pair)) return [];
        const loc = isObj(x["location"]) ? x["location"] : {};
        return [{ kind, name, street: str(x["street"]), houseNo: str(x["houseNo"]), metres, lat: num(loc["lat"]), lon: num(loc["lon"]), family: str(x["sourceFamily"]) }];
      })
      .sort((a, b) => a.metres - b.metres)
      .slice(0, STATION_AROUND_PER_KIND);
  });
}

/** The family the places around a station come from (OpenStreetMap's extract). */
const AROUND_FAMILY = "osm";

/** Around the station: the pharmacies, food, supermarkets, police, cash machines and hotels within a walk, by kind. */
function aroundCard(lang: Lang, r: BlockRead | null, now: Date): string {
  const k = BLOCKS_COPY[lang].station.around;
  const items = r === null ? null : aroundItemsOf(r.data);
  if (r === null || items === null) return staticCard("around", k.title, leadP(k.error));
  // no OpenStreetMap data read around the point: no card, as prod 0.11.7's digest wrote none for an extract not loaded
  // (station-page-html.ts line 167 at v2.6.65, `around.state` "absent": analysis/station-page.ts lines 110 and 173);
  // with the extract read and nothing within the walk, the card says so (line 171)
  if (items.length === 0 && !r.meta.attribution.some((a) => a.family === AROUND_FAMILY)) return "";
  if (items.length === 0) return staticCard("around", k.title, leadP(fill(k.none, { m: STATION_AROUND_M })) + staleHtml(lang, r, now), footOf(lang, r, ["osm"]));
  const groups = STATION_POI_ORDER.flatMap((kind) => {
    const xs = items.filter((x) => x.kind === kind);
    if (xs.length === 0) return [];
    const li = xs.map((x) => {
      const addr = x.street === null ? "" : ` · ${nameHtml(x.houseNo === null ? x.street : `${x.street} ${x.houseNo}`)}`;
      return `<li>${nameHtml(x.name)} <span class="pcard__sub">${esc(distanceText(lang, x.metres))}${addr}${mapPart(lang, x.lat, x.lon)}</span></li>`;
    });
    return [`<h3 class="stpage__h3">${esc(k.kinds[kind])}</h3>${pagedRows(lang, li, STATIC_LIST)}`];
  });
  return staticCard("around", k.title, leadP(fill(k.lead, { m: STATION_AROUND_M })) + groups.join("") + staleHtml(lang, r, now), footOf(lang, r, items.map((x) => x.family)));
}

/** The motorway junctions the connections card lists: the nearby read's, a numbered motorway's only, nearest first. */
/** A row's map links from its `location` (" · Karte" and the map-app slot); nothing when the answer gives it no point. */
const locationMap = (lang: Lang, v: unknown): string => (isObj(v) ? mapPart(lang, num(v["lat"]), num(v["lon"])) : "");

function junctionsOf(nearby: BlockRead | null): readonly { readonly road: string; readonly name: string; readonly no: string | null; readonly metres: number; readonly family: string | null; readonly location: unknown }[] {
  return nearby === null || !isObj(nearby.data) ? [] : arr(nearby.data["junctions"]).filter(isObj).flatMap((j) => {
    const road = str(j["road"]);
    const name = str(j["name"]);
    const metres = num(j["distanceM"]);
    return road === null || name === null || metres === null || !MOTORWAY_NUMBER.test(road) ? [] : [{ road, name, no: str(j["number"]), metres, family: str(j["sourceFamily"]), location: j["location"] }];
  }).sort((a, b) => a.metres - b.metres).slice(0, STATION_JUNCTIONS);
}

/**
 * The connections: the town the station lies in (its place page), the motorway junctions near it (each its motorway's
 * page) and the stations near it (each its page). Nothing to say, no card; each part credits its own answer's lines.
 */
export function connectionsCard(lang: Lang, h: StationHeader, location: BlockRead | null, nearby: BlockRead | null, stations: BlockRead | null): string {
  const k = BLOCKS_COPY[lang].station.connections;
  const parts: string[] = [];
  const feet: string[] = [];
  const town = location === null ? null : whereaboutsOf(location.data).town;
  if (location !== null && town !== null && town.slug !== null) {
    parts.push(`<p class="stpage__block"><strong>${esc(k.place)}</strong>: <a href="${esc(placePath(lang, town.slug))}" translate="no">${esc(town.name)}</a></p>`);
    feet.push(footOf(lang, location, [town.family]));
  }
  const junctions = junctionsOf(nearby);
  if (nearby !== null && junctions.length > 0) {
    const li = junctions.map((x) => {
      const no = x.no === null ? "" : ` (${esc(x.no)})`;
      return `<li><a href="${esc(motorwayPath(lang, x.road))}" translate="no">${esc(x.road)} · ${esc(x.name)}${no}</a> <span class="pcard__sub">${esc(fill(k.km, { km: (x.metres / 1000).toFixed(1) }))}${locationMap(lang, x.location)}</span></li>`;
    });
    parts.push(`<h3 class="stpage__h3">${esc(k.motorways)}</h3>${pagedRows(lang, li, STATIC_LIST)}`);
    feet.push(footOf(lang, nearby, junctions.map((x) => x.family)));
  }
  const near = stations === null ? [] : arr(stations.data).filter(isObj).flatMap((x) => {
    const slug = str(x["slug"]);
    const name = str(x["name"]);
    const metres = num(x["distanceM"]);
    return slug === null || !isStationSlug(slug) || slug === h.slug || name === null || name === h.name || metres === null ? [] : [{ slug, name, metres, family: str(x["sourceFamily"]), location: x["location"] }];
  }).filter((x, i, all) => all.findIndex((y) => y.slug === x.slug) === i).sort((a, b) => a.metres - b.metres).slice(0, STATION_NEIGHBOURS);
  if (stations !== null && near.length > 0) {
    const li = near.map((x) => `<li><a href="${esc(stationPath(lang, x.slug))}" translate="no">${esc(x.name)}</a> <span class="pcard__sub">${esc(distanceText(lang, x.metres))}${locationMap(lang, x.location)}</span></li>`);
    parts.push(`<h3 class="stpage__h3">${esc(k.stations)}</h3>${pagedRows(lang, li, STATIC_LIST)}`);
    feet.push(footOf(lang, stations, near.map((x) => x.family)));
  }
  if (parts.length === 0) return "";
  return staticCard("connections", k.title, parts.join(""), [...new Set(feet)].join(""));
}

/** The page's answer by section id (`getStationPage`: header, rail_ampel, …, each present). */
export type StationSections = Readonly<Record<string, Readonly<Record<string, unknown>>>>;

export function sectionsOf(data: unknown): StationSections | null {
  if (!isObj(data) || !Array.isArray(data["sections"])) return null;
  const out: Record<string, Record<string, unknown>> = {};
  for (const s of data["sections"]) if (isObj(s) && typeof s["id"] === "string") out[s["id"]] = s;
  return isObj(out["header"]) && isObj(out["header"]["header"]) && str(out["header"]["header"]["name"]) !== null ? out : null;
}

/** The register's record (`PageHeader`), read strictly. */
export type StationHeader = { readonly name: string; readonly slug: string | null; readonly eva: string | null; readonly ds100: string | null; readonly ifopt: string | null; readonly stationNo: string | null; readonly street: string | null; readonly zipcode: string | null; readonly city: string | null; readonly land: string | null; readonly category: number | null };

export function headerOf(s: StationSections): StationHeader {
  const h = (s["header"]?.["header"] ?? {}) as Record<string, unknown>;
  const eva = str(h["eva"]);
  return {
    name: str(h["name"]) ?? "",
    slug: str(h["slug"]),
    eva: eva !== null && /^\d{7}$/u.test(eva) ? eva : null,
    ds100: str(h["ds100"]),
    ifopt: str(h["ifopt"]),
    stationNo: str(h["stationNo"]),
    street: str(h["street"]),
    zipcode: str(h["zipcode"]),
    city: str(h["city"]),
    land: str(h["land"]),
    category: int(h["category"]),
  };
}

/** The station's point (`parking_charging.facilities.location`); null when the register gives none. */
export function pointOf(s: StationSections): { readonly lat: number; readonly lon: number } | null {
  const f = s["parking_charging"]?.["facilities"];
  const loc = isObj(f) ? f["location"] : null;
  return isObj(loc) && typeof loc["lat"] === "number" && typeof loc["lon"] === "number" ? { lat: loc["lat"], lon: loc["lon"] } : null;
}

/** The Land's key from its name in the answer's language (de or en), so the crumbs and the lead name it in the page's. */
function landOf(lang: Lang, name: string | null): { readonly land: string | null; readonly landKey: string | null } {
  if (name === null) return { land: null, landKey: null };
  const key = LAND_KEYS.find((k) => landNameOf("de", k) === name || landNameOf("en", k) === name) ?? null;
  return { land: key === null ? name : (landNameOf(lang, key) ?? name), landKey: key };
}

const STEPLESS = new Set(["yes", "partial", "no"]);

const standOf = (v: unknown): Date | null => {
  const ms = typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/u.test(v) ? Date.parse(v) : Number.NaN;
  return Number.isFinite(ms) ? new Date(ms) : null;
};
/** The facts the title, the description and the structured data say (`StationFacts`), from the register's record. */
export function factsOf(lang: Lang, s: StationSections): StationFacts {
  const h = headerOf(s);
  const p = pointOf(s);
  const step = str(s["step_free_now"]?.["stepFreeNow"] === undefined ? null : (s["step_free_now"]["stepFreeNow"] as Record<string, unknown>)["steplessAccess"]);
  const f = s["parking_charging"]?.["facilities"];
  return {
    street: h.street,
    zip: h.zipcode,
    city: h.city,
    lat: p?.lat ?? null,
    lon: p?.lon ?? null,
    stepless: step !== null && STEPLESS.has(step) ? (step as "yes" | "partial" | "no") : null,
    amenities: isObj(f) ? arr(f["flags"]).filter((x): x is string => typeof x === "string") : [],
    source: h.stationNo === null ? "delfi_zhv" : "db_stada",
    ...landOf(lang, h.land),
    place: null,
    // #1095: the record's Stand (the register's header section stands at it), the WebPage's `dateModified`
    stand: standOf(s["header"]?.["asOf"]),
  };
}

// ---------------------------------------------------------------- the cards

type StationCardId = "board" | "lifts" | "platforms" | "alerts" | "nearby" | "around";

/**
 * A live card (today's `liveCard`: an article `pcard-station-<id>`). `fresh`: the freshness sign of the read it shows
 * (owner 2026-10-27: every block of the page says how fresh its data is), in its head after the title.
 */
function card(lang: Lang, id: StationCardId, title: string, body: string, foot = "", attention = false, fresh = ""): string {
  const f = foot === "" ? "" : `<footer class="pcard__foot" id="pcard-station-${id}-sources">${foot}</footer>`;
  return `<article class="pcard stpage__card stlive__card pcard--${attention ? "attention" : "ok"}" id="pcard-station-${id}" aria-labelledby="pcard-station-${id}-t"><header class="pcard__head"><h2 class="pcard__title" id="pcard-station-${id}-t">${esc(title)}</h2>${fresh}</header>${body}${f}</article>`;
}
const leadP = (text: string): string => `<p class="stpage__lead">${esc(text)}</p>`;
const noteP = (text: string): string => `<p class="stpage__note">${esc(text)}</p>`;

/** The cards of the static part, today's order, each with its anchor (`station-<id>`, the page's jump list). */
type StaticCardId = "facilities" | "around" | "connections" | "sources";
/** A static card (today's `card`: a section `station-<id>`, its heading `station-<id>-h`). */
function staticCard(id: StaticCardId, title: string, body: string, foot = ""): string {
  const f = foot === "" ? "" : `<footer class="pcard__foot">${foot}</footer>`;
  return `<section class="pcard stpage__card" id="station-${id}" aria-labelledby="station-${id}-h"><h2 class="pcard__title" id="station-${id}-h">${esc(title)}</h2>${body}${f}</section>`;
}

/** The credit lines of the families a card shows a datum of; every family of the answer when it names none. */
function footOf(lang: Lang, r: BlockRead, families: readonly unknown[] = []): string {
  const shown = new Set(families.filter((x): x is string => typeof x === "string"));
  const list = r.meta.attribution.filter((a) => shown.size === 0 || shown.has(a.family));
  return sourcesFoot(lang, staleSourcesHtml(lang, r, list) + creditsOf(contextOf(lang, r), list));
}

/** The minutes the board's window spans; the API's default hour when it names none. */
function windowMinutes(data: Record<string, unknown>): number {
  const w = isObj(data["window"]) ? data["window"] : {};
  const from = Date.parse(str(w["from"]) ?? "");
  const until = Date.parse(str(w["until"]) ?? "");
  return Number.isNaN(from) || Number.isNaN(until) || until <= from ? 60 : Math.round((until - from) / 60_000);
}

type Side = BoardSide;
/** The board's view: the station's slug (its address) and the person's choices; absent, the bare board without a form. */
type BoardView = { readonly slug: string; readonly filter: BoardFilter };

type LiveCopy = (typeof BLOCKS_COPY)[Lang]["station"]["live"];
/** A panel's words: the departures' or the arrivals'. */
function sideWordsOf(l: LiveCopy, side: Side): { readonly error: string; readonly none: string; readonly lead: string; readonly more: string; readonly col: string | null; readonly chipsId: string } {
  return side === "arr"
    ? { error: l.arrivalsError, none: l.arrivalsNone, lead: l.arrivalsLead, more: l.arrivalsMore, col: l.colFrom, chipsId: "station-arrivals" }
    : { error: l.boardError, none: l.boardNone, lead: l.boardLeadMixed, more: l.boardMore, col: null, chipsId: "station-board" };
}
/** How many rows the API's window matched; the rows given where it does not say. */
function matchedOf(data: Readonly<Record<string, unknown>>, given: number): number {
  const w = isObj(data["window"]) ? data["window"] : {};
  return int(w["matched"]) ?? given;
}
/**
 * 2026-12-15: the window's rows past the board's read, behind the pager's fold (`station-board-more.ts`): read on from
 * the last row's instant to the window's end when the person opens it. Null when the board has no address (no slug)
 * or its answer names no window end or no row instant: then the rest is counted as before.
 */
function boardRestFold(lang: Lang, side: Side, data: Readonly<Record<string, unknown>>, rows: readonly Readonly<Record<string, unknown>>[], f: BoardFilter, slug: string | null, label: string): string | null {
  const w = isObj(data["window"]) ? data["window"] : {};
  const until = typeof w["until"] === "string" ? instantOf(w["until"]) : null;
  const next = nextOf(rows);
  if (slug === null || until === null || next === null || next.after >= until) return null;
  return boardFold({ lang, station: slug, filter: { ...f, side }, after: next.after, skip: next.skip, until, steps: 1 }, side, label);
}

/**
 * A board step (`/fragment/more?card=board`): the window's rows from `after` to its end, the `skip` rows at `after`
 * already shown left out, as the board's table; then the next fold while rows remain and steps are left, else the count
 * of the rest. Null when the read fails. One read of `STATION_BOARD_ROWS` on the card lane.
 */
export async function boardStep(ask: BoardMoreAsk, o: { readonly cache: ApiCache; readonly timeoutMs: number; readonly now?: () => Date }): Promise<string | null> {
  const side = ask.filter.side;
  const now = o.now?.() ?? new Date();
  const params = { stationId: ask.station, limit: STATION_LIMITS.board, ...boardParams(ask.filter, side, now), from: ask.after, duration_min: windowMinutesOf(ask) };
  const r = await readBlock(o.cache, ask.lang, "/v1/stations/{stationId}/departures", params, { timeoutMs: o.timeoutMs });
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["departures"])) return null;
  const sw = sideWordsOf(BLOCKS_COPY[ask.lang].station.live, side);
  const answered = r.data["departures"].filter(isObj);
  // the window's own rows (the read's minutes are whole, its end may pass the window's by under one)
  const inWindow = answered.filter((x) => {
    const t = typeof x["plannedAt"] === "string" ? instantOf(x["plannedAt"]) : null;
    return t !== null && t <= ask.until;
  });
  let skipped = 0;
  const rows = inWindow.filter((x) => {
    if (skipped < ask.skip && instantOf(String(x["plannedAt"])) === ask.after) {
      skipped++;
      return false;
    }
    return true;
  });
  if (rows.length === 0) return "";
  const deps = departuresOf(side === "arr" ? rows.map((x) => ({ ...x, destination: x["origin"] ?? null })) : rows);
  const table = departuresTable(ask.lang, deps, now, sw.col, { tableClass: "stpage__table pcard__board stlive__board", place: (d) => placeWords(ask.lang, null, d), signed: true });
  // the rows the window still holds past this read: its count less the rows at `after` shown before and the rows read
  const rest = matchedOf(r.data, answered.length) - skipped - rows.length;
  const next = nextOf(inWindow);
  if (rest <= 0 || next === null || answered.length > inWindow.length) return table;
  const label = fill(sw.more, { n: rest });
  return table + (ask.steps < STATION_BOARD_STEPS ? boardFold({ ...ask, after: next.after, skip: next.skip, steps: ask.steps + 1 }, side, label) : `<p class="pcard__note">${esc(label)}</p>`);
}

/** " · from 14:30" when the filter starts the board later than now; "" otherwise. */
function startsAtText(lang: Lang, f: BoardFilter, now: Date): string {
  const start = boardStartOf(f.time, now);
  return start === null ? "" : ` · ${fill(BLOCKS_COPY[lang].station.live.f.startsAt, { t: berlinWhen(lang, start, now) })}`;
}

/** The station's name its board answer carries (`station.name`); null when it carries none. */
const stationNameOf = (data: Record<string, unknown>): string | null => {
  const s = data["station"];
  return isObj(s) && typeof s["name"] === "string" && s["name"].trim() !== "" ? s["name"].trim() : null;
};

/**
 * The board's head line (#1083, prod 0.11.7's digest `boardCaption`), as the display on the platform carries it: the
 * side word ("Abfahrt" / "Ankunft"), the station's name (never translated) and the clock it was read at, "Stand 10:00".
 */
export function boardCaption(lang: Lang, word: string, at: Date, name: string | null, now: Date): string {
  const named = name === null ? "" : ` <span class="stlive__cap-name" translate="no">${esc(name)}</span>`;
  const time = `<time datetime="${at.toISOString()}">${esc(berlinWhen(lang, at, now))}</time>`;
  return `<span class="stlive__side-word">${esc(word)}</span>${named} <span class="stlive__stand">${esc(BLOCKS_COPY[lang].station.page.stand).replace("{t}", () => time)}</span>`;
}

/** Which place a mode leaves from when the answer's choices do not say: a train a track, a tram or U-Bahn a Steig, a bus a stand. */
const PLACE_BY_TRAVEL: Readonly<Record<TravelMode, "track" | "stop" | "stand">> = { long: "track", regional: "track", sbahn: "track", subway: "stop", tram: "stop", bus: "stand", sev: "stand" };

/**
 * The place column's words (#1092 item 3, prod 0.11.7's digest `placeText`): "Gleis 8 D-G" for a station track,
 * "Steig 11" for a tram or U-Bahn platform, "Bussteig 85 (Ersatzverkehr)" for the stand a replacement bus leaves from,
 * a plain value verbatim. The kind is the answer's (`PlaceChoice.kind`, by its value or its key), else the mode's.
 */
export function placeWords(lang: Lang, choices: BoardChoices | null, d: Departure): string | null {
  const pf = d.platform;
  if (pf === null) return null;
  const head = pf.split(/\s/u)[0] ?? pf;
  const kind = choices?.places.find((p) => p.value === pf || p.key === pf)?.kind ?? choices?.places.find((p) => p.key === head)?.kind ?? PLACE_BY_TRAVEL[d.travel];
  const f = BLOCKS_COPY[lang].station.live.f;
  if (kind === "track") return fill(f.track, { p: pf });
  if (kind === "stop") return fill(f.stop, { p: pf });
  if (kind === "stand") return fill(d.travel === "sev" ? f.standSev : f.stand, { p: pf });
  return pf;
}

/**
 * One side's panel body, the families its rows name (`null`: the read failed) and the answer's choices
 * (`BoardWindow.choices`; null when it holds none). Under a choice the panel counts what it keeps of the window
 * ("12 of 38") and says when nothing does; the mode chips over the rows are the form's once the answer has choices.
 */
function boardPanel(lang: Lang, side: Side, r: BlockRead | null, now: Date, f: BoardFilter = NO_FILTER, slug: string | null = null): { readonly html: string; readonly families: readonly unknown[] | null; readonly choices: BoardChoices | null } {
  const l = BLOCKS_COPY[lang].station.live;
  const sw = sideWordsOf(l, side);
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["departures"])) return { html: leadP(sw.error), families: null, choices: null };
  const choices = boardChoicesOf(r.data);
  const mine: BoardFilter = side === f.side ? f : { ...f, side, to: null };
  const filtered = choices !== null && isFiltered({ ...mine, side: "dep" });
  const rows = r.data["departures"].filter(isObj);
  // an arrival's row names where its trip comes from (`Departure.origin`): the board's "from" column
  const deps = departuresOf(side === "arr" ? rows.map((x) => ({ ...x, destination: x["origin"] ?? null })) : rows);
  const families = rows.flatMap((x) => [x["sourceFamily"], x["realtimeSource"]]);
  const matched = matchedOf(r.data, deps.length);
  if (deps.length === 0) {
    const none = filtered && choices.total > 0 ? l.filteredNone : fill(sw.none, { m: windowMinutes(r.data) });
    return { html: leadP(none) + staleHtml(lang, r, now), families, choices };
  }
  const more = matched - deps.length;
  const capId = `pcard-station-board-${side}-cap`;
  // #1091/#1175 (prod 0.11.7's digest `boardTable`): ten rows shown, the rest folded in the same table under one toggle
  const restId = `pcard-station-${side === "arr" ? "arrivals" : "board"}-rest`;
  // one count of the departures past those shown (0.11.7 read the whole window and folded all of them under one
  // "Weitere Abfahrten: n"): the board asks the API's most rows (`STATION_BOARD_ROWS`), so its fold holds the window's
  // rest and its summary counts exactly the rows folded; a window longer than even that answer names its rest after the table
  const folded = Math.max(0, deps.length - BOARD_SHOWN);
  const toggle = folded === 0 ? "" : `<details class="pcard__more pcard__more--rows"><summary class="pcard__moresum" aria-controls="${restId}">${esc(fill(sw.more, { n: folded }))}</summary></details>`;
  const html =
    leadP(fill(sw.lead, { t: berlinWhen(lang, atOf(r), now) }) + startsAtText(lang, f, now)) +
    (filtered ? `<p class="stlive__count" role="status">${esc(fill(l.filtered, { n: matched, total: choices.total }))}</p>` : "") +
    (choices === null ? modeChipsHtml(lang, sw.chipsId, deps) : "") +
    // the station's display (#1083, #1180; prod 0.11.7's digest board): a dark panel whose wide table scrolls inside it
    // its caption the display's head line (#1083): the side word, the station's name and the Stand, naming the region
    `<div class="stpage__scroll stlive__display" tabindex="0" role="region" aria-labelledby="${capId}">${departuresTable(lang, deps, now, sw.col, { tableClass: "stpage__table pcard__board stlive__board", caption: { id: capId, html: boardCaption(lang, side === "arr" ? l.arrivalsTitle : l.boardTitle, atOf(r), stationNameOf(r.data), now) }, place: (d) => placeWords(lang, choices, d), fold: { shown: BOARD_SHOWN, id: restId }, signed: true })}</div>` +
    toggle +
    (more > 0 ? (boardRestFold(lang, side, r.data, rows, mine, slug, fill(sw.more, { n: more })) ?? `<p class="pcard__note">${esc(fill(sw.more, { n: more }))}</p>`) : "") +
    staleHtml(lang, r, now);
  return { html, families, choices };
}

/**
 * The board (`listStationDepartures`), the main app's card since #1147: the departures and the arrivals
 * (`direction=arrivals`) as two tabs over one table shape, the tab list hidden until the page's script shows it, both
 * panels standing under their headings without one. Each panel judges its own read: a failed side says so, the other
 * stands. The credit lines are the families either side's rows name.
 */
export function boardCard(lang: Lang, r: BlockRead | null, now: Date, arrivals: BlockRead | null = null, view: BoardView | null = null): string {
  const l = BLOCKS_COPY[lang].station.live;
  const f = view?.filter ?? NO_FILTER;
  const dep = boardPanel(lang, "dep", r, now, f, view?.slug ?? null);
  const arrPanel = boardPanel(lang, "arr", arrivals, now, f, view?.slug ?? null);
  const id = "pcard-station-board";
  const word = (sd: Side): string => esc(sd === "arr" ? l.arrivalsTitle : l.boardTitle);
  const tab = (sd: Side): string =>
    `<button type="button" role="tab" class="chip stlive__tab" id="${id}-tab-${sd}" aria-controls="${id}-${sd}" aria-selected="${String(sd === f.side)}" tabindex="${sd === f.side ? "0" : "-1"}">${word(sd)}</button>`;
  const pane = (sd: Side, html: string): string => `<div class="stlive__panel" role="tabpanel" id="${id}-${sd}" aria-labelledby="${id}-tab-${sd}" tabindex="0"><h3 class="stlive__panelh">${word(sd)}</h3>${html}</div>`;
  // the form over the tabs, written from the chosen side's choices (the API filtered and counted them)
  const chosen = f.side === "arr" ? arrPanel.choices : dep.choices;
  const form = view === null || chosen === null ? "" : boardFilterForm(lang, view.slug, f, chosen, now);
  const body = form + `<div class="chips stlive__tabs" role="tablist" aria-label="${esc(l.side)}" hidden>${tab("dep")}${tab("arr")}</div>${pane("dep", dep.html)}${pane("arr", arrPanel.html)}`;
  const foot = [r === null || dep.families === null ? "" : footOf(lang, r, dep.families), arrivals === null || arrPanel.families === null ? "" : footOf(lang, arrivals, arrPanel.families)];
  // the card is titled by the chosen side (prod 0.11.7's digest `boardCard`): "Ankunft" over the arrivals
  const shown = (f.side === "arr" ? arrivals : r) ?? r ?? arrivals;
  return card(lang, "board", f.side === "arr" ? l.arrivalsTitle : l.boardTitle, body, foot[0] === foot[1] ? foot[0] ?? "" : foot.join(""), false, shown === null ? "" : headSign(lang, shown, now));
}

/**
 * A stop's family (the stop place, `de:05315:11211` of `de:05315:11211:1:11`): the station's own is left out, its key names its view.
 * Only a family whose folded key is one `STOP_KEY` accepts: a stop place of other characters, or longer, gets no family
 * (listed, never linked), so the card never links a view that answers 404; a blank after the stop place ends it.
 */
export const familyOf = (stopId: string | null): string | null => (stopId === null ? null : (/^[a-z]{2}:\d{5}:[A-Za-z0-9_.-]{1,60}(?=$|[:\s])/u.exec(stopId)?.[0] ?? null));
/** A stop view's key: a family (`familyOf`) with its colons folded; the stop view reads nothing for any other shape. */
export const STOP_KEY = /^[a-z]{2}-\d{5}-[A-Za-z0-9_.-]{1,60}$/u;
/** A stop's view on the station's address (`/<lang>/station/<slug>/stop/<key>`, the key its family with the colons folded). */
const stopViewPath = (lang: Lang, slug: string, family: string): string => `${stationPath(lang, slug)}/stop/${family.replaceAll(":", "-")}`;
/** "350 m · 5 Min. zu Fuß": the distance, then the walk (the main app's `walkText`). */
const walkText = (lang: Lang, m: number): string => `${distanceText(lang, m)} · ${fill(BLOCKS_COPY[lang].place.stations.walk, { w: Math.max(1, Math.ceil(m / 80)) })}`;

/** A line calling at a stop (`StopBoard.lines`) and one alert naming it (`StopBoard.alerts`, the publisher's German headline). */
type StopLine = { readonly line: string; readonly mode: string };
type StopAlert = { readonly header: string; readonly until: Date | null; readonly translation: MessageTranslation | null };
type NearbyStop = {
  readonly letter: string;
  readonly name: string;
  readonly family: string | null;
  readonly metres: number;
  readonly point: { readonly lat: number; readonly lon: number } | null;
  readonly raw: readonly Readonly<Record<string, unknown>>[];
  readonly lines: readonly StopLine[];
  readonly alerts: readonly StopAlert[];
};

/** The stop's lines, in the API's order; a row without its line or mode is left out. */
const stopLinesOf = (v: unknown): readonly StopLine[] =>
  arr(v)
    .filter(isObj)
    .flatMap((x) => {
      const line = str(x["line"]);
      const mode = str(x["mode"]);
      return line === null || mode === null ? [] : [{ line, mode }];
    });
/** The alerts naming the stop; one without its headline is left out, an end that is no instant is open-ended. */
const stopAlertsOf = (v: unknown): readonly StopAlert[] =>
  arr(v)
    .filter(isObj)
    .flatMap((x) => {
      const header = str(x["header"]);
      const until = Date.parse(str(x["until"]) ?? "");
      return header === null ? [] : [{ header, translation: translationOf(x["headerTranslation"]), until: Number.isNaN(until) ? null : new Date(until) }];
    });

/** A headline cut at a word boundary before `ALERT_FULL` characters, with "…" (today's `cutHeadline`). */
export const ALERT_FULL = 280;
export const cutHeadline = (h: string, max = ALERT_FULL): string => (h.length > max ? `${h.slice(0, max).replace(/\s+\S*$/u, "")} …` : h);

/** A stop's lines as badges (today's `lineBadges`): each line's mode from a departure of it, else the mode the API gives when the board knows it, else a bus. */
function lineBadgesHtml(x: NearbyStop): string {
  const byLine = new Map<string, TravelMode>();
  for (const d of departuresOf(x.raw)) if (d.line !== null && !byLine.has(d.line.trim())) byLine.set(d.line.trim(), d.travel);
  const known = (m: string): m is TravelMode => (TRAVEL_MODES as readonly string[]).includes(m);
  return x.lines.map((l) => lineBadge(l.line, byLine.get(l.line.trim()) ?? (known(l.mode) ? l.mode : "bus"))).join(" ");
}

/** A card on the station's German page, where the publishers' own words stand; null without a page. */
const germanCard = (slug: string | null, id: StationCardId): string | null => (slug === null ? null : `${stationPath("de", slug)}#pcard-station-${id}`);
/** An alert's headline as a text to translate. */
const headlineOf = (a: StopAlert): ForeignText => ({ original: a.header, translation: a.translation });
/** The word for a disruption with its headline's translation, on a page in another language. */
function alertWords(lang: Lang, x: ForeignText): string {
  const said = foreignHtml(lang, x, { cut: cutHeadline });
  return `<strong>${esc(BLOCKS_COPY[lang].state.alert.alert)}</strong>${said === null ? "" : ` · ${said}`}`;
}
/** What stands under alerts on a page in another language (`foreignNotes`), each in a paragraph. `href`: the same list on the German page. */
const alertNotes = (lang: Lang, texts: readonly ForeignText[], href: string | null, of: string): string =>
  foreignNotes(lang, texts, { href, of, germanOnly: BLOCKS_COPY[lang].state.alert.germanOnly }).map((n) => `<p class="pcard__note">${n}</p>`).join("");

/** The alerts naming one stop (today's `stopAlertsHtml`): the publisher's headline on the German page, elsewhere the word "Störung" with its translation, and until when. */
function stopAlertsHtml(lang: Lang, x: NearbyStop, now: Date): string {
  if (x.alerts.length === 0) return "";
  const p = BLOCKS_COPY[lang].state.alert;
  const item = (a: StopAlert): string => {
    const head = showsOriginal(lang) ? `<span class="pcard__official" lang="de">${esc(cutHeadline(a.header))}</span>` : alertWords(lang, headlineOf(a));
    const until = a.until === null ? "" : ` · ${esc(fill(p.alertUntil, { t: berlinWhen(lang, a.until, now) }))}`;
    return `<li><span class="stpage__sym" aria-hidden="true">⚠️</span>${head}${until}</li>`;
  };
  return pagedRows(lang, x.alerts.map(item), `<ul class="stpage__list stlive__alerts stlive__stopalerts" aria-label="${esc(BLOCKS_COPY[lang].station.nearby.alerts)}">`);
}
/** A stop's view on the station's address; null without a slug or a family. */
const stopHref = (lang: Lang, slug: string | null, x: NearbyStop): string | null => (slug === null || x.family === null ? null : stopViewPath(lang, slug, x.family));
/** A row's point (`location`); null when it states none. */
function rowPoint(v: unknown): { readonly lat: number; readonly lon: number } | null {
  if (!isObj(v)) return null;
  const lat = num(v["lat"]);
  const lon = num(v["lon"]);
  return lat === null || lon === null ? null : { lat, lon };
}
type OwnStop = { readonly slug: string | null; readonly family: string | null };

/** Whether a stop is the station's own: its page, or its family. */
const isOwnStop = (x: Row, family: string | null, own: OwnStop): boolean => (own.slug !== null && str(x["slug"]) === own.slug) || (family !== null && family === own.family);

/** One stop board as a stop of the list, when it is named, within the walk, not the station's own and the first of its family. */
function nearbyStopOf(x: Row, own: OwnStop, seen: Set<string>): Omit<NearbyStop, "letter">[] {
  const name = str(x["name"]);
  const metres = num(x["distanceM"]);
  const family = familyOf(str(x["stopId"]));
  if (name === null || metres === null || metres > STATION_NEARBY.stopsM || isOwnStop(x, family, own)) return [];
  if (family !== null) {
    if (seen.has(family)) return [];
    seen.add(family);
  }
  return [{ name, family, metres, point: rowPoint(x["location"]), raw: arr(x["departures"]).filter(isObj), lines: stopLinesOf(x["lines"]), alerts: stopAlertsOf(x["alerts"]) }];
}

/** The stops of the stop boards within the walk, the station's own left out (its family, or its page), nearest first, one per family, lettered. */
function nearbyStopsOf(data: unknown, own: OwnStop): readonly NearbyStop[] | null {
  if (!isObj(data) || !Array.isArray(data["stops"])) return null;
  const seen = new Set<string>();
  return data["stops"]
    .filter(isObj)
    .flatMap((x) => nearbyStopOf(x, own, seen))
    .sort((a, b) => a.metres - b.metres)
    .slice(0, STATION_NEARBY.stops)
    .map((x, i) => ({ ...x, letter: STOP_LETTERS[i] ?? "" }));
}

/** One stop of the list: its letter, its name (linking its view), the walk and its lines, its own alerts, its next departures, the link to all of them. */
function nearbyStopHtml(lang: Lang, slug: string | null, x: NearbyStop, now: Date): string {
  const k = BLOCKS_COPY[lang].station.nearby;
  const deps = departuresOf(x.raw);
  const shown = deps.slice(0, STATION_NEARBY.shown);
  const href = stopHref(lang, slug, x);
  const name = href === null ? nameHtml(x.name) : `<a href="${esc(href)}" translate="no">${esc(x.name)}</a>`;
  const stopId = x.family === null ? "" : ` id="stop-${esc(x.family.replaceAll(":", "-"))}"`;
  const linesPart = x.lines.length === 0 ? "" : ` · ${lineBadgesHtml(x)}`;
  const mapHtml = x.point === null ? "" : mapPart(lang, x.point.lat, x.point.lon);
  return (
    `<li class="stlive__stop"${stopId}>` +
    `<h3 class="stlive__subhead"><span class="stlive__letter" aria-hidden="true">${esc(x.letter)}</span> ${name}</h3>` +
    `<p class="stlive__stopmeta">${esc(walkText(lang, x.metres))}${linesPart}${mapHtml}</p>` +
    stopAlertsHtml(lang, x, now) +
    (shown.length === 0 ? noteP(k.noDepartures) : departuresTable(lang, shown, now)) +
    (deps.length > shown.length && href !== null ? `<p class="stlive__all"><a href="${esc(href)}">${esc(k.all)}</a></p>` : "") +
    `</li>`
  );
}

/** How many departures a stop's own view lists (the API's `per_stop` ceiling) and the window it reads, minutes. */
export const STOP_VIEW = { perStop: 15, durationMin: 60 } as const;

/**
 * A stop's own view (`/<lang>/station/<slug>/stop/<key>`, row #27 of the move off the digest; today's
 * `renderStationStop`): the way back to the station's "nearby" card, the stop's walk from the station, its lines, its
 * alerts and every departure the stop board lists in the window, the board's credits. Null when the key names no stop
 * of the station's walk (the page answers 404).
 */
export function stopViewHtml(lang: Lang, station: { readonly slug: string; readonly name: string; readonly family: string | null }, stops: BlockRead, key: string, now: Date): { readonly html: string; readonly stop: string } | null {
  const list = nearbyStopsOf(stops.data, { slug: station.slug, family: station.family });
  const s = list?.find((x) => x.family !== null && x.family.replaceAll(":", "-") === key);
  if (s === undefined) return null;
  const k = BLOCKS_COPY[lang].station.nearby;
  const back = `${stationPath(lang, station.slug)}#pcard-station-nearby`;
  const deps = departuresOf(s.raw);
  const board = deps.length === 0 ? `<p class="stpage__note">${esc(k.noDepartures)}</p>` : departuresTable(lang, deps, now);
  const german = alertNotes(lang, s.alerts.map(headlineOf), stopHref("de", station.slug, s), k.alerts);
  const alerts = s.alerts.length === 0 ? "" : `<h2 class="stpage__h3">${esc(k.alerts)}</h2>${stopAlertsHtml(lang, s, now)}${german}`;
  const MARK = "\u0000";
  const lead = esc(fill(k.stopLead, { d: walkText(lang, s.metres), name: MARK })).split(MARK).join(`<span translate="no">${esc(station.name)}</span>`);
  const backText = esc(fill(k.back, { name: MARK })).split(MARK).join(`<span translate="no">${esc(station.name)}</span>`);
  // an alert names no family of its own: shown, every source of the answer is credited
  const foot = footOf(lang, stops, s.alerts.length > 0 ? [] : s.raw.flatMap((y) => [y["sourceFamily"], y["realtimeSource"]]));
  const html =
    `<section class="stlive stlive--stop" id="station-stop">` +
    `<p class="stlive__back"><a href="${esc(back)}" rel="up">← ${backText}</a></p>` +
    `<p class="stpage__lead"><span class="stlive__letter" aria-hidden="true">${esc(s.letter)}</span> ${lead}</p>` +
    (s.lines.length === 0 ? "" : `<p class="stlive__stopmeta">${lineBadgesHtml(s)}</p>`) +
    alerts +
    board +
    (foot === "" ? "" : `<footer class="pcard__foot">${foot}</footer>`) +
    `</section>`;
  return { html, stop: s.name };
}

type RoadRow = Situation & { readonly distanceM?: unknown };
/** The traffic around the station: the inner ring, then the outer one, each message the shared entry; its credits. */
function nearbyRoadsHtml(lang: Lang, roads: BlockRead | null, now: Date, point: { readonly lat: number; readonly lon: number } | null = null): { readonly html: string; readonly foot: string; readonly count: number } {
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

type Row = Readonly<Record<string, unknown>>;
/** A list's rows within the ring; null when the read failed or its answer is no list. */
const ringRows = (r: BlockRead | null): readonly Row[] | null => (r === null || !Array.isArray(r.data) ? null : r.data.filter(isObj).filter((x) => (num(x["distanceM"]) ?? Infinity) <= STATION_PARKING_CHARGING_M));

/**
 * Parking and charging (today's live `aroundCard`): the car parks and the charging sites within 500 m of the station
 * (`listParkingOptions`, `listChargingOptions`), each half under its heading in the place cards' own words; a half with
 * nothing held says so with its radius, a half whose read failed says the place card's error sentence. Both halves
 * holding nothing, no card (a card naming no row would carry no credit), as today.
 */
export function parkingChargingCard(lang: Lang, parking: BlockRead | null, charging: BlockRead | null, now: Date, ev: ChargingFilter = NO_CHARGING_FILTER, filtered: BlockRead | null = null): string {
  const k = BLOCKS_COPY[lang].station.parkingCharging;
  const c = BLOCKS_COPY[lang].place;
  const d = distanceText(lang, STATION_PARKING_CHARGING_M);
  const parkRows = ringRows(parking);
  const chargeRows = ringRows(charging);
  if (parkRows?.length === 0 && chargeRows?.length === 0) return "";
  const parkingBody = (rows: readonly Row[]): HalfBody => {
    const note = rows.some((x) => x["termsRequired"] === true) ? `<p class="pcard__note">${esc(c.parking.noLive)}</p>` : "";
    return { html: aroundListHtml(lang, rows.map((x) => parkingRow(lang, "parking", x))) + note, shown: rows };
  };
  const parkingHtml = aroundHalf(lang, now, { title: c.title.parking, none: fill(k.noParking, { d }), r: parking, rows: parkRows }, parkingBody);
  const chargingHtml = aroundHalf(lang, now, { title: c.title.charging, none: fill(k.noCharging, { d }), r: charging, rows: chargeRows }, (rows) => chargingHalfHtml(lang, rows, charging, ev, now, filtered));
  const signOf = parking ?? charging;
  return card(lang, "around", k.title, leadP(fill(k.lead, { d })) + parkingHtml + chargingHtml, "", false, signOf === null ? "" : headSign(lang, signOf, now));
}

/** A half's body: its rows, and the read they came from when it is not the half's own (the API's filtered read). */
type HalfBody = { readonly html: string; readonly shown: readonly Row[]; readonly from?: BlockRead };
/** One half under its head: the place card's error when not read, its "none within" sentence, or its rows and their credits. */
function aroundHalf(lang: Lang, now: Date, h: { readonly title: string; readonly none: string; readonly r: BlockRead | null; readonly rows: readonly Row[] | null }, body: (rows: readonly Row[]) => HalfBody): string {
  const head = `<section class="stlive__around"><h3 class="stlive__subhead">${esc(h.title)}</h3>`;
  if (h.r === null || h.rows === null) return head + noteP(BLOCKS_COPY[lang].place.error) + `</section>`;
  if (h.rows.length === 0) return head + noteP(h.none) + staleHtml(lang, h.r, now) + `</section>`;
  const b = body(h.rows);
  const foot = b.shown.length === 0 ? "" : `<footer class="pcard__foot">${footOf(lang, b.from ?? h.r, [...creditedFamilies(b.from ?? h.r, b.shown)])}</footer>`;
  return head + b.html + staleHtml(lang, h.r, now) + foot + `</section>`;
}

/** The read held the whole circle: fewer sites than it asked for. */
const wholeCircle = (r: BlockRead | null): boolean => r !== null && Array.isArray(r.data) && r.data.length < STATION_CHARGING_CIRCLE;

/**
 * The charging half's body (today's `chargingPiece`): the circle's summary line, the filter bar and what it did, then
 * the sites it keeps (the nearest `STATION_AROUND_ROWS` open, the rest in the fold), or the sentence that none matches and the way back. The
 * summary and the bar count the circle's sites, so they stand only when the read held all of them.
 */
function chargingHalfHtml(lang: Lang, rows: readonly Row[], r: BlockRead | null, ev: ChargingFilter, now: Date, filtered: BlockRead | null = null): HalfBody {
  const c = BLOCKS_COPY[lang].place;
  const whole = wholeCircle(r);
  // a circle one read does not hold: the filter is the API's (the read narrowed to it), then the page's for the rest
  const narrowed = !whole && filtered !== null && Array.isArray(filtered.data) ? filtered.data.filter(isObj) : null;
  const v = narrowed === null ? chargingViewOf(rows, whole ? ev : NO_CHARGING_FILTER, STATION_PARKING_CHARGING_M) : chargingViewOf(narrowed, ev, STATION_PARKING_CHARGING_M);
  const anchor = "pcard-station-around";
  const intro = whole ? chargingSummaryHtml(lang, v) + chargingFilterBarHtml(lang, v, anchor) + chargingFilterSummaryHtml(lang, v, now) : "";
  if (v.shown.length === 0) return { html: intro + chargingNoMatchHtml(lang, v, anchor), shown: [] };
  const shown = v.shown;
  const x = chargingItems(lang, shown, now);
  const note = x.unknown ? `<p class="pcard__note">${esc(c.charging.unknownNote)}</p>` : "";
  return { html: intro + aroundListHtml(lang, x.items) + note, shown, ...(narrowed === null || filtered === null ? {} : { from: filtered }) };
}

/**
 * The sources (today's `sourcesCard`): every source the page's answers credit, each with its licence line and, where
 * the answer states its data instant, its Stand (the calendar day). Only the families of the reads that answered.
 */
export function sourcesCard(lang: Lang, reads: readonly (BlockRead | null | undefined)[], osm: Attribution | null = null, only: ReadonlySet<string> | null = null): string {
  const c = BLOCKS_COPY[lang].station;
  // the match's family is credited once, as its notice with the offer, last (today's order)
  const seen = new Set<string>(osm === null ? [] : [OSM_STATION_FAMILY]);
  // a line the sources component keeps in view (`mustShow`: ALWAYS_SHOWN, `credit--…`, `credit__note`) is marked: where the
  // desktop folds this card (owner 2026-12-11 "Fold everything needed"), it stands in view beside the data it credits (FS4)
  const li = (html: string): string => `<li${mustShow(html) ? ' class="stpage__keep"' : ""}>${html}</li>`;
  const lines = reads.flatMap((r) => {
    if (r === null || r === undefined) return [];
    return r.meta.attribution.flatMap((a) => {
      if (seen.has(a.family) || a.family === "tankerkoenig" || (only !== null && !only.has(a.family))) return [];
      seen.add(a.family);
      const day = r.meta.freshness?.find((f) => f.family === a.family)?.dataAsOf ?? null;
      const t = day === null || Number.isNaN(Date.parse(day)) ? "" : `<span class="stpage__stand">${esc(fill(c.page.stand, { t: calendarDay(berlinDayOf(new Date(day)), lang) }))}</span>`;
      return [li(`${creditsOf(contextOf(lang, r), [a])}${t}`)];
    });
  });
  const page = reads[0];
  const notice = osm === null || page === null || page === undefined ? "" : li(osmStationNoticeHtml(lang, page.meta, osm));
  return staticCard("sources", c.sources.title, `<p class="stpage__lead">${esc(c.sources.lead)}</p><ul class="stpage__sources">${lines.join("")}${notice}</ul>`);
}

const LIFT_SYM: Readonly<Record<string, string>> = { elevator: "🛗", escalator: "↗", travelator: "→" };

/** The tracks a lift's German position names ("zu Gleis 1", "Gleis 3/4", "Gleise 5 und 6"), in order; none when it names none. */
function liftTracks(position: string): readonly string[] {
  const m = /\bGleis(?:e|en)?\s+(\d+[a-z]?(?:\s*(?:\/|,|und|-|–|bis)\s*\d+[a-z]?)*)/iu.exec(position);
  return m === null ? [] : [...m[1]!.matchAll(/\d+[a-z]?/giu)].map((t) => t[0]);
}

/** The lifts and escalators (`listStationFacilities`): out of service first (the API's order), each with its state. */
function liftsCard(lang: Lang, r: BlockRead | null, slug: string | null, now: Date): string {
  const l = BLOCKS_COPY[lang].station.live;
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["facilities"])) return card(lang, "lifts", l.liftsTitle, leadP(l.liftsError));
  const counts = isObj(r.data["counts"]) ? r.data["counts"] : {};
  const out = int(counts["inactive"]) ?? 0;
  const total = out + (int(counts["active"]) ?? 0) + (int(counts["unknown"]) ?? 0);
  const rows = r.data["facilities"].filter(isObj);
  if (rows.length === 0) return card(lang, "lifts", l.liftsTitle, leadP(l.liftsNone) + staleHtml(lang, r, now), footOf(lang, r), false, headSign(lang, r, now));
  const kinds = l.liftKind as Readonly<Record<string, string>>;
  // the lifts' texts the list prints translated: plain in each row, and said once under the list to be automatic translations
  const shownTexts = new Map<string, ForeignText>();
  const translated = (original: string, v: unknown): string | null => {
    const t: ForeignText = { original, translation: translationOf(v) };
    const said = foreignHtml(lang, t, { marked: false });
    if (said !== null) shownTexts.set(original, t);
    return said;
  };
  const item = (x: Record<string, unknown>): string => {
    const kind = str(x["kind"]) ?? "other";
    const state = str(x["state"]) ?? "unknown";
    // #1147b, #487: a Köln Stadtbahn unit is shown by its Kennung (stop area and unit, "011-51"), never by KVB's own
    // description (its marks condition: the publisher is named by its credit line alone)
    const kvb = isKvbUnit(str(x["sourceFamily"]));
    const no = kvb ? (kvbUnitLabel(str(x["id"]) ?? "", str(x["position"])) ?? str(x["equipmentNo"])) : str(x["equipmentNo"]);
    const pos = str(x["position"]);
    // today's `placeOf`: the publisher's German words on the German page (never KVB's: its tracks, else its number);
    // on every other page the translation of those words, else its tracks (or its number)
    const tracks = pos === null || x["nameShared"] === true ? [] : liftTracks(pos);
    const byTracks = tracks.length > 0 ? fill(l.liftPlatform, { p: tracks.join("/") }) : no !== null ? fill(l.liftNumber, { n: no }) : "";
    const where = showsOriginal(lang) && !kvb ? (pos !== null && x["nameShared"] !== true ? pos : no !== null ? fill(l.liftNumber, { n: no }) : (pos ?? "")) : byTracks;
    const placed = kvb || pos === null || x["nameShared"] === true ? null : translated(pos, x["positionTranslation"]);
    const word =
      state === "inactive"
        ? `<strong class="stlive__out"><span class="stpage__sym" aria-hidden="true">⛔</span>${esc(l.platformLift.out)}</strong>`
        : state === "active"
          ? `<span class="stlive__ok"><span class="stpage__sym" aria-hidden="true">✓</span>${esc(l.platformLift.ok)}</span>`
          : `<span><span class="stpage__sym" aria-hidden="true">?</span>${esc(l.liftUnknown)}</span>`;
    const why = state === "inactive" ? str(x["stateExplanation"]) : null;
    const reason = why === null ? null : showsOriginal(lang) ? esc(why) : translated(why, x["stateExplanationTranslation"]);
    return `<li class="stlive__lift stlive__lift--${state === "inactive" || state === "active" ? state : "unknown"}"><span class="stpage__sym" aria-hidden="true">${LIFT_SYM[kind] ?? "▪"}</span><strong>${esc(kinds[kind] ?? kinds["other"] ?? kind)}</strong> ${placed === null ? (where === "" ? "" : `${esc(where)}: `) : `${placed}: `}${word}${reason === null ? "" : ` · ${fillHtml(l.liftReason, { r: reason })}`}</li>`;
  };
  // #1094 (owner 2026-10-27: no limit on lifts): every unit stays in the page. #1175 (0.11.7's digest card): those out of
  // service first and open, an unknown state open too (never counted as working); the working ones behind one fold. When every
  // unit works, the first `STATION_AROUND_ROWS` stand in view (owner 2026-12-22: a card's first rows always do)
  const stateOf = (x: Record<string, unknown>): string => str(x["state"]) ?? "unknown";
  const list = (xs: readonly Record<string, unknown>[]): string => `<ul class="stpage__list stlive__lifts">${xs.map(item).join("")}</ul>`;
  const active = rows.filter((x) => stateOf(x) === "active");
  const broken = rows.filter((x) => stateOf(x) === "inactive");
  const others = [...broken, ...rows.filter((x) => stateOf(x) !== "active" && stateOf(x) !== "inactive")];
  const open = others.length > 0 ? others : active.slice(0, STATION_AROUND_ROWS);
  const working = others.length > 0 ? active : active.slice(STATION_AROUND_ROWS);
  const fold =
    working.length === 0
      ? ""
      : `<details class="pcard__more"><summary class="pcard__moresum">${esc(fill(PAGE_HEAD_COPY[lang].showCounted, { x: `${String(working.length)} ${l.platformLift.ok}` }))}</summary><div class="pcard__morebody">${list(working)}</div></details>`;
  const body = leadP(fill(l.liftsLead, { n: total })) + (open.length === 0 ? "" : pagedRows(lang, open.map(item), '<ul class="stpage__list stlive__lifts">', Math.max(PAGE_ROWS, broken.length), "station-lifts-rest", PHONE_ROWS < 1 ? 0 : Math.max(PHONE_ROWS, broken.length))) + fold;
  const notes = foreignNotes(lang, [...shownTexts.values()], { href: germanCard(slug, "lifts"), of: l.liftsTitle, germanOnly: "" }).map((n) => `<p class="pcard__note">${n}</p>`).join("");
  return card(lang, "lifts", l.liftsTitle, body + notes + staleHtml(lang, r, now), footOf(lang, r, rows.map((x) => x["sourceFamily"])), out > 0, headSign(lang, r, now));
}

/** A static card's list. */
const STATIC_LIST = '<ul class="stpage__list">';

/** A page section's credit lines: the families it was read from. */
function sectionFoot(lang: Lang, page: BlockRead, s: Readonly<Record<string, unknown>> | undefined): string {
  const fams = arr(s?.["sources"]);
  return fams.length === 0 ? "" : footOf(lang, page, fams);
}

const FACTS = ["stepFree", "wheelchair", "tactileGuidance", "levelBoarding"] as const;
const FACT_HEAD: Readonly<Record<(typeof FACTS)[number], "stepFree" | "wheelchair" | "tactile" | "level">> = { stepFree: "stepFree", wheelchair: "wheelchair", tactileGuidance: "tactile", levelBoarding: "level" };

/** The platforms the page's `platforms` section lists, every station's. */
function platformsOf(s: StationSections): readonly Readonly<Record<string, unknown>>[] {
  const sec = s["platforms"];
  const stations = isObj(sec?.["platforms"]) ? arr(sec["platforms"]["stations"]).filter(isObj) : [];
  return stations.flatMap((st) => arr(st["list"]).filter(isObj));
}

/** The platforms (`platforms` of the page: DB's station inventory): the station's own row, then each platform's. */
function platformsCard(lang: Lang, page: BlockRead, s: StationSections, now: Date): string {
  const p = BLOCKS_COPY[lang].station.platforms;
  const sec = s["platforms"];
  const list = platformsOf(s);
  if (list.length === 0) return card(lang, "platforms", p.title, leadP(p.none), "", false, freshHtml(lang, page, now));
  const words = p.word as Readonly<Record<string, string>>;
  const fact = (v: unknown): string => {
    const k = typeof v === "string" && v in words ? v : "unknown";
    return `<td class="stpage__fact stpage__fact--${k}">${esc(words[k] ?? "")}</td>`;
  };
  const head = `<tr><th scope="col">${esc(p.title)}</th><th scope="col">${esc(p.heightHead)}</th>${FACTS.map((f) => `<th scope="col">${esc(p.facts[FACT_HEAD[f]])}</th>`).join("")}</tr>`;
  const rows = list.map((x) => {
    const tracks = arr(x["tracks"]).filter((t): t is string => typeof t === "string");
    const name = str(x["name"]) ?? (tracks.length === 0 ? "" : fill(p.track, { t: tracks.join("/") }));
    const h = isObj(x["heightCm"]) ? x["heightCm"] : null;
    const height = h === null ? "" : int(h["min"]) === int(h["max"]) ? `${String(int(h["min"]))} cm` : `${String(int(h["min"]))}–${String(int(h["max"]))} cm`;
    const facts = isObj(x["facts"]) && x["stated"] !== false ? x["facts"] : {};
    return `<tr><th scope="row">${esc(name)}</th><td>${esc(height)}</td>${FACTS.map((f) => fact(facts[f])).join("")}</tr>`;
  });
  const table = pagedBody(lang, rows, "pcard-station-platforms-rest");
  const body = leadP(fill(p.lead, { n: list.length })) + `<div class="stpage__scroll"><table class="stpage__table"><thead>${head}</thead>${table.body}</table></div>${table.fold}`;
  return card(lang, "platforms", p.title, body, sectionFoot(lang, page, sec), false, freshHtml(lang, page, now));
}

/** The disruptions (`service_alerts` of the page): each publisher's headline, the lines it names, at the station or not. */
function alertsCard(lang: Lang, page: BlockRead, s: StationSections, now: Date): string {
  const c = BLOCKS_COPY[lang].station;
  const sec = s["service_alerts"];
  if (sec === undefined || !Array.isArray(sec["alerts"])) return card(lang, "alerts", c.live.alertsTitle, leadP(c.live.alertsError));
  const alerts = sec["alerts"].filter(isObj);
  const asOf = Date.parse(str(sec["asOf"]) ?? "");
  const t = berlinWhen(lang, Number.isNaN(asOf) ? atOf(page) : new Date(asOf), now);
  if (alerts.length === 0) return card(lang, "alerts", c.live.alertsTitle, leadP(fill(c.live.alertsNone, { t })), sectionFoot(lang, page, sec), false, freshHtml(lang, page, now));
  const pageHeadline = (a: Readonly<Record<string, unknown>>): ForeignText => ({ original: str(a["header"]) ?? "", translation: translationOf(a["headerTranslation"]) });
  const slug = headerOf(s).slug;
  const notes = alertNotes(lang, alerts.map(pageHeadline), germanCard(slug, "alerts"), c.live.alertsTitle);
  const items = alerts.map((a) => {
    const lines = arr(a["lines"]).filter((x): x is string => typeof x === "string");
    const where = [...(a["atStation"] === true ? [c.live.alertsAtStation] : []), ...(lines.length === 0 ? [] : [fill(c.alertLines, { lines: lines.join(", ") })])];
    // the publisher's headline is German: the German page prints it, every other page the word for a disruption (#449,
    // as a stop's alerts say it, `stopAlertsHtml`) with its translation, and the lines it names
    const head = showsOriginal(lang) ? `<strong>${esc(str(a["header"]) ?? "")}</strong>` : alertWords(lang, pageHeadline(a));
    return `<li>${head}${where.length === 0 ? "" : ` <span class="stpage__note">· ${esc(where.join(" · "))}</span>`}</li>`;
  });
  return card(lang, "alerts", c.live.alertsTitle, pagedRows(lang, items, STATIC_LIST) + notes, sectionFoot(lang, page, sec), true, freshHtml(lang, page, now));
}

const FLAG_SYM: Readonly<Record<string, string>> = {
  has_public_facilities: "🚻", has_locker_system: "🧳", has_db_lounge: "🛋️", has_wifi: "📶", has_travel_center: "🎫", has_lost_and_found: "🔎", has_railway_mission: "🤝",
  has_travel_necessities: "🛒", has_parking: "🅿️", has_bicycle_parking: "🚲", has_taxi_rank: "🚕", has_car_rental: "🚗", has_local_public_transport: "🚌",
};

/** The facilities DB's register states (`parking_charging.facilities.flags`), with the stepless access word first; none for a stop it does not hold. */
function facilitiesHtml(lang: Lang, page: BlockRead, s: StationSections): string {
  if (headerOf(s).stationNo === null) return "";
  const c = BLOCKS_COPY[lang].station.facilities;
  const facts = factsOf(lang, s);
  const flags = c.flags as Readonly<Record<string, string>>;
  const items = [
    ...(facts.stepless === null ? [] : [`<li><span class="stpage__sym" aria-hidden="true">♿</span>${esc(c.stepless[facts.stepless])}</li>`]),
    ...facts.amenities.filter((f) => f in flags).map((f) => `<li><span class="stpage__sym" aria-hidden="true">${FLAG_SYM[f] ?? "▪"}</span>${esc(flags[f] ?? f)}</li>`),
  ];
  const body = items.length === 0 ? `<p class="stpage__lead">${esc(c.none)}</p>` : pagedRows(lang, items, '<ul class="stpage__flags">');
  const foot = sectionFoot(lang, page, s["header"]);
  return `<section class="pcard stpage__card" id="station-facilities" aria-labelledby="station-facilities-h"><h2 class="pcard__title" id="station-facilities-h">${esc(c.title)}</h2>${body}${foot === "" ? "" : `<footer class="pcard__foot">${foot}</footer>`}</section>`;
}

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

/** The lifts read's counts: out of service, and all; null when it failed. */
function liftCountsOf(lifts: BlockRead | null): { readonly out: number; readonly units: number } | null {
  const counts = lifts !== null && isObj(lifts.data) && isObj(lifts.data["counts"]) ? lifts.data["counts"] : null;
  if (counts === null) return null;
  const out = int(counts["inactive"]) ?? 0;
  return { out, units: out + (int(counts["active"]) ?? 0) + (int(counts["unknown"]) ?? 0) };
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

/**
 * The OpenStreetMap match of the page answer: its credit when `data.odblDatabases` names it, null when it names none,
 * "unshowable" when it names it without crediting it (then the page may not be shown: its notice could not be).
 */
export const stationOsmOf = (page: BlockRead): Attribution | null | "unshowable" => osmNoticeOf(namesOsm(isObj(page.data) ? page.data["odblDatabases"] : undefined), page.meta);

/**
 * The families the sources card credits, as prod 0.11.7's digest chose them (analysis/station-page.ts lines 130–145 at
 * v2.6.65): the station's record (the header's sources: DB StaDa, or the timetable's for a station StaDa does not
 * list), the platform inventory when its section answered, OpenStreetMap when the around card stands on its extract,
 * and the BASt location codes when the connections card lists a junction. Every other part credits its own sources on
 * its own card (the board, the lifts, the alerts, the stops, the town), as there.
 */
function staticSources(s: StationSections, around: string, nearby: BlockRead | null): ReadonlySet<string> {
  const of = (id: string): string[] => arr(s[id]?.["sources"]).filter((x): x is string => typeof x === "string");
  return new Set([...of("header"), ...of("platforms"), ...(around === "" ? [] : [AROUND_FAMILY]), ...(junctionsOf(nearby).length > 0 ? [JUNCTION_FAMILY] : [])]);
}
/** The family of the junctions' location codes (BASt's TMC list). */
const JUNCTION_FAMILY = "bast_lcl";

/**
 * The station's facts for the title, the description, the trail and the structured data: StaDa's, and (#1095) the town
 * the station lies in (the point's Gemeinde, `describeLocation`), the trail's step before the station. Both are the
 * page's own reads, so the page's head is written from them before its cards are read (`resolveStationPageStreamed`).
 */
export function stationFactsOf(lang: Lang, s: StationSections, location: BlockRead | null): StationFacts {
  const town = location === null ? null : whereaboutsOf(location.data).town;
  return { ...factsOf(lang, s), place: typeof town?.slug === "string" ? { slug: town.slug, name: town.name } : null };
}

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
