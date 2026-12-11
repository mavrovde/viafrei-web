/**
 * The shared place cards from viafrei-api (viafrei-web#13): the "around here" card set of the place page
 * and the exit page (`exit`), and later the station page. The main app writes them in its
 * digest (`presentation/place-tiles.ts` over `cards/*`); here each card reads one released operation at the place's
 * point (`at=`) and the site writes every word around the answer's codes and numbers (`BLOCKS_COPY[lang].place`, the
 * main app's words unchanged).
 *
 * The cards, in the main app's order: the Ampel (the worse of `listRoadConditions`'s and `getWeatherRisk`'s lamps, a
 * read that failed a yellow reason of its own), the DWD warnings, public transport (`listStopBoards`: the nearest stops
 * with their next departures, each stop's board the station page's board), fuel (the frame
 * only: its prices are the person-gated fragment, `place-fuel.ts`), parking and lorry parking (`listParkingOptions`),
 * roads (`listRoadConditions`, each row the shared entry), the motorways (`listNearby`'s junctions), charging
 * (`listChargingOptions`), the everyday needs (`listNearby`'s needs), the neighbouring towns
 * (`listNeighbouringPlaces`, place pages only) and the planned speed enforcement (`listSpeedCameras`).
 *
 * Each card has its outcomes: rows; its own "none" sentence when the answer is empty; the stale line when the site's
 * cache kept the answer past its life; the error sentence when the API did not answer or the answer does not hold.
 * Every credit line is the answer's own (`meta.attribution`), printed beside the rows it covers. No Tankerkönig datum
 * is ever read here: the fuel card is its frame, and the page's script asks the prices for a person's view.
 *
 * viafrei-web#110: every card that is no error card asks its question to the reader's AI assistant under its rows
 * (`pcard__ask`, the digest's `card()` words), the cards an assistant can also watch a second line, then the "only with
 * ViaFrei connected" note; `lib/place-asks.ts` puts a live answer under the first line of the cards it answers.
 */
import { amenitiesHtml, amenityChipsHtml } from "./parking-amenities.js";
import { foldRoadSites, siteSituation } from "../lib/road-sites.js";
import { isKvbUnit, kvbUnitLabel } from "../lib/kvb-units.js";
import { junctionNameHtml } from "./junction-name.js";
import { ROAD_FORECAST_READ } from "../api/trim.js";
import { PLACE_CARDS_PATH, type PlaceCardKey } from "../api/place-cards.js";
import { metaOf } from "../home/germany-now.js";
import { SETTINGS } from "../lib/settings.js";
import { alwaysShownText, esc, foldSummaryHtml, foldWhole, jumpLinks, liftCredits, PAGE_HEAD_COPY, pageLinesHtml, pageSourcesHtml, raw, sourcesOfTexts, statusLine, topItems, unruledCredit, type JumpLink, type StatusLamp, type TopItem } from "@viafrei/design";
import { whenOf } from "./motorway-first.js";
import { sectionNameHtml } from "./junction-name.js";
import type { ApiCache } from "../api/cache.js";
import { pathFor, type Lang } from "../site/pages.js";
import { motorwayPath } from "../site/motorways.js";
import { isPlaceSlug, placePath } from "../site/places.js";
import { isStationSlug, stationPath } from "../site/stations.js";
import { atOf, berlinDayOf, berlinWhen, contextOf, creditsOf, mustShow, readBlock, sourcesFoot, speedRowsOn, withRows, type BlockRead } from "./common.js";
import { BLOCKS_COPY, fill, plural, pluralWith, type Plural } from "./copy.js";
import { freshHtml } from "./motorway-card.js";
import { departuresOf, departuresTable, modeChipsHtml } from "./departures.js";
import { entryHtml, messageAnchor, messageTextHtml, sourceNames, translatedNoteHtml, whatText, type Situation } from "./entry.js";
import { distanceText, gemeindeOfPoint } from "./place-fuel.js";
import { CHARGING_CARD_LIMIT, CHARGING_CARD_RADIUS_M, CHARGING_LIST_PATH, chargingBlockHtml, chargingCardQuery, chargingMapPart, ENDED_SOURCE_YIELD_M, siteOf, tallyOf, type Site } from "./charging-page.js";
import { energyPath } from "../site/energy.js";
import { chargingApiQueryOf, chargingFilterBarHtml, chargingFilterSummaryHtml, chargingNoMatchHtml, chargingSummaryHtml, chargingViewOf, isChargingFiltered, type ChargingFilter } from "./charging-filter-bar.js";
import { areaLoading, type ObjectArea } from "../lib/object-area.js";
import { connectNoteLineHtml } from "../lib/connect-note.js";
import { calendarDay } from "../lib/dates.js";
import { mapPart } from "./map-app.js";
import { numberFormat } from "../lib/intl-formats.js";
import { creditsFor, nearChargerFamilies, nearSourceHtml, offerHtml, placeChargerHtml, placeNearHtml } from "./motorway-layers.js";
import { ADAPTER_LICENCE } from "../home/tiles-render.js";
import { coachParkingFactsOf, parkingTimesText, streetParkingFactsOf } from "../lib/parking-context.js";
import { OSM_NAMED_TWIN_M, OSM_SAME_SITE_M, OSM_TWIN_M, sameParkingName } from "../lib/parking-names.js";
import { apiTextLangOf } from "../api/client.js";
import { OSM_STATION_FAMILY, osmDecidedSlugsOf, osmStationNoticeHtml } from "./osm-station-notice.js";
import { readStationIndex } from "./station-index.js";
import { sidGateHtml } from "../lib/sid.js";
import { departuresFold, lastPlannedOf } from "../lib/card-more.js";
import { JAM_RED_MIN, placeMapHtml, roadMark, svgNameHtml, type PlaceMapMark, type PlaceMapWarning } from "./place-map.js";
import { placeLorry, type PlaceLorry } from "./place-lorry.js";
import { t } from "../i18n/index.js";

/** The radius each card is asked in, metres (the main app's rings: 5 km near, 15 km for motorways and lorry parking). */
export const PLACE_RINGS_M = { roads: 5_000, stops: 5_000, parking: 5_000, lorry: 15_000, charging: CHARGING_CARD_RADIUS_M, nearby: 15_000, speed: 5_000 } as const;
/**
 * How many rows each card asks for. The parking, lorry and charging cards show at most `PLACE_SHOWN` of them, the
 * main app's rule (`withinRing`); speed asks the API's most (50), as the main app lists every site in its ring.
 */
export const PLACE_LIMITS = { roads: 20, stations: 5, parking: 20, lorry: 3, charging: CHARGING_CARD_LIMIT, speed: 50 } as const;
/** The rows a listing card shows (the main app's `CARD_ROWS`). */
export const PLACE_SHOWN = 3;
/** The main app's rings, metres: a card's rows are those inside the ring its nearest row falls in. */
export const PLACE_RINGS = [5_000, 15_000, 50_000] as const;
/** OpenStreetMap's car parks on the parking card, at most (the main app's `OSM_PARKING_CARD_MAX`). */
export const OSM_PARKING_SHOWN = 5;
/** An OpenStreetMap car park this near a listed site is that site (the main app's `OSM_TWIN_M`). */
export { OSM_TWIN_M } from "../lib/parking-names.js";
/** The share-alike P+R NRW database (CC BY-SA): its rows stand in a block of their own, never counted or compared with the main list's. */
export const PR_FAMILY = "mobilithek_park_nrw_pr";
/** The disabled-badge bays' radius and rows (today's `BAY_CARD_RADIUS_M`, `BAY_CARD_ROWS`). */
export const BAY_RADIUS_M = 1_000;
export const BAY_ROWS = 3;
/** The radius the API counts a city's on-street bays in (today's `ROAD_CONTEXT_RULES.street_parking.radiusM`). */
export const STREET_BAYS_RADIUS_M = 300;

/**
 * The rows a card shows, as the main app's `withinRing`: those inside the ring its nearest row falls in, nearest
 * first, at most `max`; the ring with them. A row without a distance is never shown; nothing inside the last ring: null.
 */
export function withinRing<T extends Readonly<Record<string, unknown>>>(rows: readonly T[], max: number): { readonly ringM: number; readonly rows: readonly T[] } | null {
  const placed = rows.flatMap((x) => {
    const m = num(x["distanceM"]);
    return m === null ? [] : [{ x, m }];
  });
  const sorted = placed.sort((a, b) => a.m - b.m);
  const ringM = PLACE_RINGS.find((r) => (sorted[0]?.m ?? Infinity) <= r);
  return ringM === undefined ? null : { ringM, rows: sorted.filter((r) => r.m <= ringM).slice(0, max).map((r) => r.x) };
}
/** The everyday needs, each its own card, in the main app's order. */
export const NEEDS = ["groceries", "health", "money", "food", "lodging", "garage", "police", "toilets"] as const;
type Need = (typeof NEEDS)[number];
/** The cards in the main app's order (the Ampel stands above them). */
export const PLACE_CARD_ORDER = ["warnings", "stations", "fuel", "parking", "roads", "motorways", "lorry", "charging", ...NEEDS, "neighbours", "speed"] as const;
export type PlaceCardId = (typeof PLACE_CARD_ORDER)[number];
const ICON: Readonly<Record<PlaceCardId, string>> = {
  warnings: "⛈", stations: "🚆", fuel: "⛽", parking: "🅿", roads: "🚧", motorways: "🛣", lorry: "🚛", charging: "🔌", groceries: "🛒", health: "⚕️",
  money: "🏧", food: "☕", lodging: "🛏️", garage: "🔧", police: "🚓", toilets: "🚻", neighbours: "🏙", speed: "📷",
};

/**
 * The cards' own reads, without the point they were read at and without the two read beside them (the shared bikes, the
 * hydrogen stations): blocks inside a card, never a card of their own, so they neither open the area nor date the page.
 */
const BESIDE: ReadonlySet<string> = new Set(["at", "sharing", "hydrogen"]);
const blockReads = (reads: PlaceCardReads): readonly (BlockRead | null | undefined)[] => Object.entries(reads).flatMap(([k, v]) => (BESIDE.has(k) ? [] : [v as BlockRead | null | undefined]));

/** The reads of one place's cards; `neighbours` undefined: not asked (a point that is no place, an exit). */
export type PlaceCardReads = {
  /** The point the cards are read at; the compass word of an OpenStreetMap car park is taken from it. */
  readonly at?: Point;
  readonly roads: BlockRead | null;
  readonly weather: BlockRead | null;
  readonly parking: BlockRead | null;
  readonly lorry: BlockRead | null;
  readonly charging: BlockRead | null;
  readonly nearby: BlockRead | null;
  /** The nearest stops with their next departures (`listStopBoards`): the public transport card. */
  readonly stops: BlockRead | null;
  readonly speed: BlockRead | null;
  /** The disabled-badge bays around the point (`listParkingBays`, kind disabled): the parking card's block of them. */
  readonly bays?: BlockRead | null;
  readonly neighbours?: BlockRead | null;
  /**
   * The low-emission zone at the point (`getDrivingRules`, topic lez): the published boundary there and the curated
   * list's entry for the point's Gemeinde. Undefined: not asked (a place page's cards).
   */
  readonly zone?: BlockRead | null;
  /** The shared bikes around the point (`listSharingOptions`): the stations card's block of them. Undefined: not asked. */
  readonly sharing?: BlockRead | null;
  /** The hydrogen stations around the point (`listHydrogenOptions`): the fuel card's sub-list. Undefined: not asked. */
  readonly hydrogen?: BlockRead | null;
};

/** The nearby read's query at `at`: the junctions and every need. The station page asks the very same (one cached answer). */
/** `motorways`: each nearest motorway with its catalogue row and its lamp, in the same read (the motorways card's lamps). */
export const nearbyQuery = (at: string) => ({ at, radius_m: PLACE_RINGS_M.nearby, categories: ["junction", "motorways", ...NEEDS].join(",") });

/** The neighbouring towns' operation: the towns around a place, its own Gemeinde left out. */
export const NEIGHBOURS_PATH = "/v1/places/{placeId}/neighbours";
/** The driving rules' operation, asked with topic lez: the low-emission zone at a point. */
export const ZONE_PATH = "/v1/driving-rules";
/** The zone read's query at `at`; `town` (the point's Gemeinde) also asks the curated list's entry, as today's card reads it by the Gemeinde. */
export const zoneQuery = (at: string, town: string | null) => {
  const city = cityOf(town);
  return { topic: "lez", at, ...(city === null ? {} : { city }) };
};

/**
 * The disabled-badge bays' own read. It is an extra read the API's parking answer is to carry in a later release; the
 * day it does, this function and its one call in `readPlaceCards` go, and `PlaceCardReads.bays` is read off the parking
 * answer instead. Nothing else reads the bays.
 */
export function readBays(cache: ApiCache, lang: Lang, at: string, t: { readonly timeoutMs?: number } = {}): Promise<BlockRead | null> {
  return readBlock(cache, lang, "/v1/parking-bays", { at, kind: "disabled", radius_m: BAY_RADIUS_M, limit: BAY_ROWS }, t);
}

/**
 * The speed card's read is shared by every point in one grid cell (`SPEED_CELL_DEG` square, about 2.2 km by 1.4 km):
 * it is asked once at the cell's centre, within the card's ring plus the cell's half diagonal (`SPEED_CELL_MARGIN_M`),
 * so it holds every site within the ring of any point of the cell. Each point then keeps the rows within its own ring
 * (`PLACE_RINGS_M.speed`), by the row's location, so the card lists what a read at the point lists. Neighbouring object
 * pages (the charging sites of one town, a station and its stops) thus ask the API once per cell, not once each. A row
 * without a location cannot be placed in a ring and is not listed. Where the cell holds more sites than the read's
 * limit, the API's choice of rows covers the wider ring, as at the point it covers the point's ring: either is a part.
 */
export const SPEED_CELL_DEG = 0.02;
/** The cell's half diagonal, rounded up: 0.01 degrees of latitude (1.11 km) and of longitude at 47 degrees north (0.76 km). */
export const SPEED_CELL_MARGIN_M = 1_400;

/** The centre of the grid cell of `deg` degrees that `at` lies in. */
export function cellCentreOf(at: Point, deg: number): Point {
  const centre = (v: number): number => Number(((Math.floor(v / deg) + 0.5) * deg).toFixed(4));
  return { lat: centre(at.lat), lon: centre(at.lon) };
}
const atText = (p: Point): string => `${String(p.lat)},${String(p.lon)}`;

/** The centre of the speed cell `at` lies in, "lat,lon". */
export function speedCellOf(at: Point): string {
  return atText(cellCentreOf(at, SPEED_CELL_DEG));
}

/**
 * Metres between two points on the WGS 84 ellipsoid (Vincenty's inverse formula), the distance the API measures and
 * rounds into `distanceM`: on every recorded answer, `Math.round` of it is the API's figure to the metre, so a row
 * read at a cell's centre is given the distance a read at the page's own point gives it.
 */
export function geodesicMetres(p: Point, q: Point): number {
  const a = 6_378_137;
  const f = 1 / 298.257223563;
  const b = a * (1 - f);
  const rad = Math.PI / 180;
  const L = (q.lon - p.lon) * rad;
  const U1 = Math.atan((1 - f) * Math.tan(p.lat * rad));
  const U2 = Math.atan((1 - f) * Math.tan(q.lat * rad));
  const [sU1, cU1, sU2, cU2] = [Math.sin(U1), Math.cos(U1), Math.sin(U2), Math.cos(U2)];
  let lambda = L;
  let sinS = 0;
  let cosS = 1;
  let sigma = 0;
  let cos2A = 1;
  let cos2M = 0;
  for (let i = 0; i < 200; i++) {
    const sinL = Math.sin(lambda);
    const cosL = Math.cos(lambda);
    sinS = Math.sqrt((cU2 * sinL) ** 2 + (cU1 * sU2 - sU1 * cU2 * cosL) ** 2);
    if (sinS === 0) return 0;
    cosS = sU1 * sU2 + cU1 * cU2 * cosL;
    sigma = Math.atan2(sinS, cosS);
    const sinA = (cU1 * cU2 * sinL) / sinS;
    cos2A = 1 - sinA * sinA;
    cos2M = cos2A === 0 ? 0 : cosS - (2 * sU1 * sU2) / cos2A;
    const C = (f / 16) * cos2A * (4 + f * (4 - 3 * cos2A));
    const prev = lambda;
    lambda = L + (1 - C) * f * sinA * (sigma + C * sinS * (cos2M + C * cosS * (-1 + 2 * cos2M * cos2M)));
    if (Math.abs(lambda - prev) < 1e-12) break;
  }
  const u2 = (cos2A * (a * a - b * b)) / (b * b);
  const A = 1 + (u2 / 16_384) * (4_096 + u2 * (-768 + u2 * (320 - 175 * u2)));
  const B = (u2 / 1_024) * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
  const dS = B * sinS * (cos2M + (B / 4) * (cosS * (-1 + 2 * cos2M * cos2M) - (B / 6) * cos2M * (-3 + 4 * sinS * sinS) * (-3 + 4 * cos2M * cos2M)));
  return b * A * (sigma - dS);
}

/**
 * The lorry card's two reads (lorry parks, rest areas) are shared by every point of a cell, as the speed card's: each
 * kind is asked once at the centre of the point's `LORRY_CELL_DEG` cell, within the card's 15 km plus the cell's half
 * diagonal (`LORRY_CELL_MARGIN_M`) and up to `LORRY_CELL_LIMIT` rows. A point keeps the rows within its own 15 km, the
 * nearest `PLACE_LIMITS.lorry` by their distance from the point (then by id, the API's order), each given that
 * distance (`geodesicMetres`, rounded as the API rounds): the rows and figures a read at the point gives.
 *
 * Exact or not used: a row the cell's answer left out (it holds `LORRY_CELL_LIMIT` rows) lies at least as far from the
 * centre as its farthest row, so at least that, less the point's distance from the centre, from the point. When that
 * bound does not prove the point's rows complete, or a row has no location, the kind is read at the point, as before.
 */
export const LORRY_CELL_DEG = 0.05;
/** The half diagonal of a 0.05 degree cell, rounded up: 2.78 km of latitude and 1.90 km of longitude at 47 degrees north. */
export const LORRY_CELL_MARGIN_M = 3_500;
export const LORRY_CELL_LIMIT = 50;
const LORRY_KINDS = ["truck", "rest_area"] as const;

/** The point's rows off a cell's answer of one lorry kind; null when they cannot be proved to be a point read's rows. */
export function lorryRowsAt(r: BlockRead, point: Point, centre: Point): BlockRead | null {
  if (!Array.isArray(r.data)) return r;
  const rows = r.data.filter(isObj);
  if (rows.length !== r.data.length) return null;
  const placed = rows.map((x) => ({ x, at: pointAt(x) }));
  if (placed.some((p) => p.at === null)) return null;
  const truncated = rows.length >= LORRY_CELL_LIMIT;
  const bound = truncated ? Math.max(...placed.map((p) => geodesicMetres(centre, p.at!))) - geodesicMetres(centre, point) : Number.POSITIVE_INFINITY;
  const id = (x: Readonly<Record<string, unknown>>): string => str(x["id"]) ?? "";
  const near = placed
    .map((p) => ({ x: p.x, m: geodesicMetres(point, p.at!) }))
    .filter((p) => p.m <= PLACE_RINGS_M.lorry)
    .sort((a, b) => a.m - b.m || (id(a.x) < id(b.x) ? -1 : id(a.x) > id(b.x) ? 1 : 0));
  const kept = near.slice(0, PLACE_LIMITS.lorry);
  const exact = kept.length === PLACE_LIMITS.lorry ? kept[kept.length - 1]!.m < bound : PLACE_RINGS_M.lorry < bound;
  if (!exact) return null;
  return withRows(r, kept.map((p) => ({ ...p.x, distanceM: Math.round(p.m) })));
}

/** One lorry kind's read for the point `at`: off its cell's answer when that is exact (`lorryRowsAt`), else at the point. */
async function readLorryKind(cache: ApiCache, lang: Lang, at: string, kind: (typeof LORRY_KINDS)[number], t: { readonly timeoutMs?: number }): Promise<BlockRead | null> {
  const atPoint = (): Promise<BlockRead | null> => readBlock(cache, lang, "/v1/parking-options", { at, radius_m: PLACE_RINGS_M.lorry, limit: PLACE_LIMITS.lorry, kind }, t);
  const [lat, lon] = at.split(",").map(Number);
  if (lat === undefined || lon === undefined || !Number.isFinite(lat) || !Number.isFinite(lon)) return atPoint();
  const point = { lat, lon };
  const centre = cellCentreOf(point, LORRY_CELL_DEG);
  const cell = await readBlock(cache, lang, "/v1/parking-options", { at: atText(centre), radius_m: PLACE_RINGS_M.lorry + LORRY_CELL_MARGIN_M, limit: LORRY_CELL_LIMIT, kind }, t);
  // a cell read that failed is the card's error, as a point read that failed is: no second read while the API refuses
  if (cell === null) return null;
  return lorryRowsAt(cell, point, centre) ?? atPoint();
}

/** The lorry card's read: both kinds (`readLorryKind`), merged (`mergedRows`). */
export async function readLorry(cache: ApiCache, lang: Lang, at: string, t: { readonly timeoutMs?: number } = {}): Promise<BlockRead | null> {
  const [a, b] = await Promise.all(LORRY_KINDS.map((kind) => readLorryKind(cache, lang, at, kind, t)));
  return mergedRows(a ?? null, b ?? null);
}

/**
 * The speed read of the cell `at` lies in, with only the rows within the card's ring of `at`. The API orders a block
 * by kind and street, not by distance, so a block the cell's answer filled to its limit may have left out a row within
 * the point's ring; then, or when a row has no location, the point is read as before (its own ring and limit).
 */
export async function readSpeedCell(cache: ApiCache, lang: Lang, at: string, t: { readonly timeoutMs?: number } = {}): Promise<BlockRead | null> {
  const atPoint = (): Promise<BlockRead | null> => readBlock(cache, lang, "/v1/speed-cameras", { at, radius_m: PLACE_RINGS_M.speed, limit: PLACE_LIMITS.speed }, t);
  const [lat, lon] = at.split(",").map(Number);
  if (lat === undefined || lon === undefined || !Number.isFinite(lat) || !Number.isFinite(lon)) return atPoint();
  const point = { lat, lon };
  const r = await readBlock(cache, lang, "/v1/speed-cameras", { at: speedCellOf(point), radius_m: PLACE_RINGS_M.speed + SPEED_CELL_MARGIN_M, limit: PLACE_LIMITS.speed }, t);
  if (r === null || !isObj(r.data)) return r;
  const blocks = [r.data["official"], r.data["osm"]];
  if (!blocks.every(Array.isArray)) return r;
  const full = blocks.some((b) => (b as unknown[]).length >= PLACE_LIMITS.speed);
  const unplaced = blocks.some((b) => (b as unknown[]).some((x) => !isObj(x) || pointAt(x) === null));
  if (full || unplaced) return atPoint();
  const within = (v: unknown): unknown => (v as unknown[]).filter((x) => geodesicMetres(point, pointAt(x as Readonly<Record<string, unknown>>)!) <= PLACE_RINGS_M.speed);
  return { ...r, data: { ...r.data, official: within(r.data["official"]), osm: within(r.data["osm"]) } };
}

/** The most characters of `listRoadConditions`' `place` (its schema's maxLength). */
export const ROAD_PLACE_MAX = 80;

/**
 * `listRoadConditions`' `place`: the name of the place whose page asks, so a translation names it as that page's card
 * note does; it changes no situation, count or lamp. Nothing off a place page, cut at a whole character to its maximum.
 */
export function placeParam(name: string | null | undefined): { readonly place?: string } {
  const n = (name ?? "").trim();
  return n === "" ? {} : { place: [...n].slice(0, ROAD_PLACE_MAX).join("").trim() };
}

/**
 * Every card's read, in parallel, at `at` ("lat,lon"); `placeId` (a place's id or slug) also asks its neighbouring towns,
 * `placeName` names the place to the road read (`placeParam`).
 */
export async function readPlaceCards(cache: ApiCache, lang: Lang, at: string, o: { readonly timeoutMs?: number; readonly placeId?: string; readonly placeName?: string; readonly beside?: boolean } = {}): Promise<PlaceCardReads> {
  const t = o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs };
  const r = PLACE_RINGS_M;
  const [roads, weather, parking, lorry, charging, nearby, stops, speed, bays, neighbours, [sharing, hydrogen]] = await Promise.all([
    readBlock(cache, lang, "/v1/road-conditions", { at, radius_m: r.roads, limit: PLACE_LIMITS.roads, ...placeParam(o.placeName) }, t),
    readBlock(cache, lang, "/v1/weather-risk", { at }, t),
    readBlock(cache, lang, "/v1/parking-options", { at, radius_m: r.parking, limit: PLACE_LIMITS.parking }, t),
    readLorry(cache, lang, at, t),
    readBlock(cache, lang, CHARGING_LIST_PATH, chargingCardQuery(at), t),
    readBlock(cache, lang, "/v1/nearby", nearbyQuery(at), t),
    // #1147: each stop's lifts and escalators, for the stop's one "Ausstattung" disclosure
    readBlock(cache, lang, "/v1/stop-boards", { at, radius_m: r.stops, include: STOP_BOARD_INCLUDE }, t),
    readSpeedCell(cache, lang, at, t),
    readBays(cache, lang, at, t),
    o.placeId === undefined ? Promise.resolve(undefined) : readBlock(cache, lang, NEIGHBOURS_PATH, { placeId: o.placeId }, t),
    readExtras(cache, lang, at, t, o.beside === true),
  ]);
  const [lat, lon] = at.split(",").map(Number);
  const point = lat === undefined || lon === undefined || !Number.isFinite(lat) || !Number.isFinite(lon) ? {} : { at: { lat, lon } };
  return { ...point, roads, weather, parking, lorry, charging, nearby, stops, speed, bays, ...(neighbours === undefined ? {} : { neighbours }), ...beside(sharing, hydrogen) };
}

/**
 * Whether the place, charging and station pages read their cards in one bundled read (`readPlaceCardsBundle`) or one read per
 * card (`readPlaceCards`, the zone and the neighbouring towns beside it): `WEB_PLACE_CARDS_BUNDLE`, on by default; 0
 * is the rollback to the single reads, a setting, no release.
 */
export const PLACE_CARDS_BUNDLE = SETTINGS.placeCardsBundle === 1;
/**
 * What the stations card asks beside the departures (`listStopBoards` include): each stop's lifts and escalators. The
 * step-free survey (`survey`) is Release B's value, asked once the pinned contract names it.
 */
export const STOP_BOARD_INCLUDE = "facilities";
/**
 * The API permits a bundled read holds at the site key's admission (`WEB_PLACE_CARDS_BUNDLE_PERMITS`, the API's
 * `cards_inflight` share): the site's limiter counts them, so its calls in flight never ask the key for more than its
 * share (`VIAFREI_API_MAX_IN_FLIGHT`).
 */
export const PLACE_CARDS_BUNDLE_PERMITS = SETTINGS.placeCardsBundlePermits;
/** The ring of the stations card's shared bikes (`WEB_PLACE_SHARING_RADIUS_M`, prod 0.11.7's 1 km). */
export const PLACE_SHARING_RADIUS_M = SETTINGS.placeSharingRadiusM;
/** The bike-share stations with a bike the stations card names (`WEB_PLACE_SHARING_ROWS`, prod 0.11.7's three). */
export const PLACE_SHARING_ROWS = SETTINGS.placeSharingRows;
/** The ring of the fuel card's hydrogen stations (`WEB_PLACE_HYDROGEN_RADIUS_M`, prod 0.11.7's 25 km). */
export const PLACE_HYDROGEN_RADIUS_M = SETTINGS.placeHydrogenRadiusM;
/** The hydrogen stations the fuel card names (`WEB_PLACE_HYDROGEN_ROWS`, prod 0.11.7's two). */
export const PLACE_HYDROGEN_ROWS = SETTINGS.placeHydrogenRows;

/** The reads beside the cards as the reads' fields: none when not asked. */
const beside = (sharing: BlockRead | null | undefined, hydrogen: BlockRead | null | undefined): Pick<PlaceCardReads, "sharing" | "hydrogen"> => ({
  ...(sharing === undefined ? {} : { sharing }),
  ...(hydrogen === undefined ? {} : { hydrogen }),
});

/**
 * The two reads beside the cards (the bundle carries neither): the shared bikes (`listSharingOptions`) and the hydrogen
 * stations (`listHydrogenOptions`) around the point, each a single read under the site's permits. Asked by the place
 * page alone (`beside`); every other page kind's reads stay as they were (prod's station and charging pages carry the
 * crawlers' load). Not asked: both undefined, no call.
 */
function readExtras(cache: ApiCache, lang: Lang, at: string, t: { readonly timeoutMs?: number }, asked: boolean): Promise<[BlockRead | null | undefined, BlockRead | null | undefined]> {
  if (!asked) return Promise.resolve([undefined, undefined]);
  return Promise.all([
    readBlock(cache, lang, "/v1/sharing-options", { at, radius_m: PLACE_SHARING_RADIUS_M, limit: PLACE_SHARING_ROWS }, t),
    readBlock(cache, lang, "/v1/hydrogen-options", { at, radius_m: PLACE_HYDROGEN_RADIUS_M, limit: PLACE_HYDROGEN_ROWS }, t),
  ]);
}

/**
 * The town name the zone is asked with (`city`), as `zoneQuery` and the bundle pass it: 2 to 60 characters (code
 * points, as the API counts them), else none. The bundle refuses a city outside them with 400 for the whole request,
 * so such a name is never sent: the zone is then asked by the point alone.
 */
const cityOf = (town: string | null | undefined): string | null => {
  const n = town === null || town === undefined ? 0 : [...town].length;
  return n >= 2 && n <= 60 ? (town ?? null) : null;
};

/**
 * Every card of `at` in one read (`listPlaceCards`), as `readPlaceCards` and the zone read (`zoneQuery`) answer them,
 * with the neighbouring towns of `placeId` when it is given: each card is its own operation's answer at the query
 * the single read asks, so it renders as that read's. The read is the limiter's card lane, under the caller's deadline;
 * its freshness is the bundle's own (its age, stale or not), the shortest of its cards' (`honourCacheControl`).
 * A card whose status is no 200 is that card's failure alone: its last good answer kept beside the bundle
 * (`partsOf`), stale, while the site may still serve it, else the card's error, as a failed single read is; the
 * bundle not read at all is every card's error.
 * The lorry card is its two kinds merged (`mergedRows`) and the speed card the point's own answer: the bundle asks
 * at the point, as the single reads do when their cell's answer is not exact (`readLorryKind`, `readSpeedCell`).
 */
export async function readPlaceCardsBundle(
  cache: ApiCache,
  lang: Lang,
  at: string,
  o: { readonly timeoutMs?: number; readonly placeId?: string; readonly town?: string | null; readonly beside?: boolean } = {},
): Promise<PlaceCardReads & { readonly zone: BlockRead | null }> {
  const city = cityOf(o.town);
  const t = o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs };
  const [answer, [sharing, hydrogen]] = await Promise.all([
    cache.get<unknown, typeof PLACE_CARDS_PATH>(
      PLACE_CARDS_PATH,
      { at, ...(o.placeId === undefined ? {} : { place: o.placeId }), ...(city === null ? {} : { city }) },
      { apiLang: apiTextLangOf(lang), permits: PLACE_CARDS_BUNDLE_PERMITS, ...t },
    ),
    readExtras(cache, lang, at, t, o.beside === true),
  ]);
  const read = answer.state === "fresh" || answer.state === "stale";
  const cardOf = (data: unknown, k: PlaceCardKey, heldMs: number, stale: boolean): BlockRead | null => {
    const c = isObj(data) ? data[k] : undefined;
    const e = isObj(c) && c["status"] === 200 ? c["answer"] : undefined;
    if (!isObj(e) || !isObj(e["meta"])) return null;
    const meta = metaOf(e["meta"]);
    return meta === null ? null : { data: e["data"], meta, heldMs, stale };
  };
  const card = (k: PlaceCardKey): BlockRead | null => {
    if (!read) return null;
    const now = cardOf(answer.envelope.data, k, answer.ageMs, answer.state === "stale");
    const held = answer.parts?.[k];
    // a card this answer failed: its last good answer, stale, while the site may serve it (`partsOf`)
    return now !== null || held === undefined ? now : cardOf({ [k]: held.value }, k, held.ageMs, true);
  };
  const lorryParks = card("lorryParks");
  const restAreas = card("restAreas");
  const [lat, lon] = at.split(",").map(Number);
  const point = lat === undefined || lon === undefined || !Number.isFinite(lat) || !Number.isFinite(lon) ? {} : { at: { lat, lon } };
  return {
    ...point,
    roads: card("roads"),
    weather: card("weather"),
    parking: card("parking"),
    lorry: mergedRows(lorryParks, restAreas),
    charging: card("charging"),
    nearby: card("nearby"),
    stops: card("stops"),
    speed: card("speed"),
    bays: card("bays"),
    ...(o.placeId === undefined ? {} : { neighbours: card("neighbours") }),
    zone: card("rules"),
    ...beside(sharing, hydrogen),
  };
}

/**
 * The lorry card's two reads (lorry parks and rest areas, the main app's "Lkw-Parken und Rastanlagen") as one: their
 * rows nearest first, the credits of both, stale when either is; null when either did not answer with a list, so the
 * card says it could not be read rather than show half of what it names.
 */
export function mergedRows(a: BlockRead | null, b: BlockRead | null): BlockRead | null {
  if (a === null || b === null || !Array.isArray(a.data) || !Array.isArray(b.data)) return null;
  const reads = [a, b];
  const head = a;
  const rows = reads.flatMap((x) => x.data as unknown[]);
  const dist = (x: unknown): number => (isObj(x) && typeof x["distanceM"] === "number" ? x["distanceM"] : Number.POSITIVE_INFINITY);
  const attribution = reads.flatMap((x) => x.meta.attribution).filter((x, i, all) => all.findIndex((y) => y.family === x.family && y.text === x.text) === i);
  return { ...head, data: [...rows].sort((x, y) => dist(x) - dist(y)), meta: { ...head.meta, attribution }, stale: reads.some((x) => x.stale) };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const arr = (v: unknown): readonly unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const nameHtml = (n: string): string => `<span translate="no">${esc(n)}</span>`;

type Lamp = "red" | "amber" | "green";
const isLamp = (v: unknown): v is Lamp => v === "red" || v === "amber" || v === "green";
const LAMP_RANK: Readonly<Record<Lamp, number>> = { green: 0, amber: 1, red: 2 };
const LAMP_WORD = { red: "red", amber: "yellow", green: "green" } as const;
const worse = (a: Lamp, b: Lamp): Lamp => (LAMP_RANK[b] > LAMP_RANK[a] ? b : a);

/** "Ampel dort: Gelb", the motorway pages' mark; grey when the lamp was not read. */
function lampHtml(lang: Lang, lamp: Lamp | null): string {
  const c = BLOCKS_COPY[lang].mw;
  const w = lamp === null ? "grey" : LAMP_WORD[lamp];
  return `<span class="mw-lamp mw-lamp--${w}"><span class="mw-lamp__dot" aria-hidden="true"></span>${esc(fill(c.crossings.lamp, { lamp: lamp === null ? c.crossings.grey : c.ampel.lamp[LAMP_WORD[lamp]] }))}</span>`;
}

/**
 * Where a card's question lines go (#110): after its body, before its sources, as the digest's `card()` places them. A
 * comment, filled by `renderPlaceCards` (which knows the place's name) and taken out of an error card, which asks nothing.
 */
const ASK_SLOT = "<!--pcard-ask-->";

/** The card's frame: its head (icon, title), its body, its question lines' slot, the sources beside the rows. */
function cardHtml(id: PlaceCardId, title: string, body: string, foot = "", attention = false): string {
  const f = foot === "" ? "" : `<footer class="pcard__foot" id="pcard-${id}-sources">${foot}</footer>`;
  return `<article class="pcard pcard--${attention ? "attention" : "info"}" id="pcard-${id}" aria-labelledby="pcard-${id}-t"><header class="pcard__head"><h3 class="pcard__title" id="pcard-${id}-t"><span class="pcard__icon" aria-hidden="true">${ICON[id]}</span> ${esc(title)}</h3></header>${body}${ASK_SLOT}${f}</article>`;
}

/** The cards an assistant can also watch for the reader (the digest's `words.watch`, `watch_situation`): their second line. */
const WATCHED: ReadonlySet<PlaceCardId> = new Set(["warnings", "stations", "roads", "motorways", "charging"]);

/**
 * A card's question lines (#110): "Ask your AI assistant: …" in the page's language with the place's name, the watch
 * line where the card has one, and the note that the answer needs ViaFrei connected — the digest's `card()` markup.
 */
export function cardAskHtml(lang: Lang, id: PlaceCardId, place: string): string {
  const a = BLOCKS_COPY[lang].place.ask;
  const line = (q: string, modifier: string): string =>
    `<p class="pcard__ask${modifier}"><span class="pcard__asklabel">${esc(a.label)}:</span> <q class="pcard__q">${esc(fill(q, { place: "\u0000" })).replace("\u0000", nameHtml(place))}</q></p>`;
  const watch = WATCHED.has(id) ? line(a.watch[id as keyof typeof a.watch], " pcard__ask--watch") : "";
  return line(a.q[id], "") + watch + connectNoteLineHtml(lang, "place");
}

const lead = (text: string): string => `<p class="pcard__lead">${esc(text)}</p>`;
const note = (text: string): string => `<p class="pcard__note">${esc(text)}</p>`;
/** A copy line with one slot holding a proper name: the line escaped, the name put in untranslated. */
const fillNameHtml = (template: string, slot: string, n: string): string => esc(fill(template, { [slot]: "\u0000" })).replace("\u0000", () => nameHtml(n));
/** The speed-camera notice: the court it cites (OLG Karlsruhe) is a proper name, untranslated. */
export const speedNoticeHtml = (text: string): string => esc(text).replace("OLG Karlsruhe", () => nameHtml("OLG Karlsruhe"));
const list = (rows: readonly string[]): string => `<ul class="pcard__list">${rows.join("")}</ul>`;
const ring = (lang: Lang, m: number): string => distanceText(lang, m);

/** The card's error sentence: the API did not answer, or its answer does not hold. Nothing was shown, so no credit. */
function errorCard(lang: Lang, id: PlaceCardId, title: string, sentence = BLOCKS_COPY[lang].place.error): string {
  return cardHtml(id, title, lead(sentence)).replace(ASK_SLOT, "");
}

/** The stale line: the site's copy of the answer was kept past its life because the API did not answer again. */
function staleHtml(lang: Lang, r: BlockRead, now: Date): string {
  if (!r.stale) return "";
  const c = BLOCKS_COPY[lang].mw;
  const at = new Date(r.meta.asOf ?? r.meta.generatedAt);
  return `<p class="pcard__note fresh fresh--stale"><span class="fresh__w">${esc(c.panels.state.stale)}</span> · <time class="fresh__t" datetime="${esc(at.toISOString())}">${esc(fill(c.page.stand, { t: berlinWhen(lang, at, now) }))}</time></p>`;
}

/** The families no place card shows a datum of: fuel prices are the person-gated fragment's alone (`place-fuel.ts`). */
const NEVER_CREDITED = new Set(["tankerkoenig"]);

/**
 * The answer's credit lines beside a card's rows: the families of the rows shown (`sourceFamily`), or, for a card that
 * shows none, every family the answer names. One answer can feed several cards (`listNearby`: stations, junctions,
 * needs), so a card credits its own rows' sources, never another card's.
 */
function footOf(lang: Lang, r: BlockRead, rows: readonly unknown[] = [], emptyCreditsAll = true, lorry: PlaceLorry | null = null): string {
  return sourcesFoot(lang, footLines(lang, r, rows, emptyCreditsAll, lorry), lorry?.inBlockCredits ?? "");
}

/** The credit lines of a card's foot (`footOf`): the families of the rows shown, or every family of an answer with none. */
function footLines(lang: Lang, r: BlockRead, rows: readonly unknown[] = [], emptyCreditsAll = true, lorry: PlaceLorry | null = null): string {
  const families = new Set(rows.map((x) => (isObj(x) ? str(x["sourceFamily"]) : null)).filter((x): x is string => x !== null));
  for (const f of lorry?.foot ?? []) families.add(f);
  // P+R NRW is credited in its own block (`prBlock`), never in the card foot; so are the city's coach places and bays;
  // and a lorry block's ODbL lines, which stand inside their block (#1193: each register line once per card)
  const aside = new Set(arr(r.meta.around?.["roadContext"]).map((x) => (isObj(x) ? x["sourceFamily"] : null)));
  const inBlock = lorry?.inBlock ?? new Set<string>();
  const list = r.meta.attribution.filter((a) => !NEVER_CREDITED.has(a.family) && a.family !== PR_FAMILY && !inBlock.has(a.family) && ((emptyCreditsAll && families.size === 0 && !aside.has(a.family)) || families.has(a.family)));
  return creditsOf(contextOf(lang, r), list);
}

// ---------------------------------------------------------------- the Ampel

type LampReason = { readonly reason: string; readonly lamp: Lamp; readonly count: number };
/** The Ampel's reason codes in the motorway pages' words; a code with none reads as a warning, never dropped. */
const WHY: Readonly<Record<string, "closure" | "ramp" | "jam" | "roadworks" | "warning">> = { road_closed: "closure", ramp_closed: "ramp", jam: "jam", narrowing: "roadworks", warning: "warning", safety: "warning", limited_sight: "warning", weather_warning: "warning" };

type AmpelPart = { readonly lamp: Lamp; readonly reasons: readonly string[] };
/**
 * The roads' part of the Ampel: their lamp with a reason per code, or a yellow reason of its own when the read failed.
 * A reason names the card it links (`ampel__reason--in-<card>`), so the topic filter's note says when its card is
 * hidden (#1085 AC 1, by the stylesheet alone).
 */
function roadsAmpel(lang: Lang, roads: BlockRead | null): AmpelPart {
  const c = BLOCKS_COPY[lang].place;
  const mw = BLOCKS_COPY[lang].mw.ampel;
  const roadLamp = isObj(roads?.data) && isLamp(roads.data["lamp"]) ? roads.data["lamp"] : null;
  if (roadLamp === null) return { lamp: "amber", reasons: [`<li class="ampel__reason ampel__reason--yellow">${esc(c.ampel.sightRoads)}</li>`] };
  const rs = arr(isObj(roads?.data) ? roads.data["lampReasons"] : null).filter((x): x is LampReason => isObj(x) && typeof x["reason"] === "string" && isLamp(x["lamp"]) && typeof x["count"] === "number" && x["count"] > 0);
  return { lamp: roadLamp, reasons: rs.map((x) => `<li class="ampel__reason ampel__reason--${LAMP_WORD[x.lamp]} ampel__reason--in-roads"><a href="#pcard-roads"><strong>${esc(mw.why[WHY[x.reason] ?? "warning"])}</strong> · ${esc(fill(mw.grouped, { n: x.count }))}</a></li>`) };
}
/** The DWD's part of the Ampel: its lamp with the warnings' count, nothing when green, a yellow reason when the read failed. */
function weatherAmpel(lang: Lang, weather: BlockRead | null): AmpelPart {
  const c = BLOCKS_COPY[lang].place;
  const mw = BLOCKS_COPY[lang].mw.ampel;
  const wxLamp = isObj(weather?.data) && isLamp(weather.data["lamp"]) ? weather.data["lamp"] : null;
  if (wxLamp === null) return { lamp: "amber", reasons: [`<li class="ampel__reason ampel__reason--yellow">${esc(`${c.title.warnings}: ${c.error}`)}</li>`] };
  if (wxLamp === "green") return { lamp: "green", reasons: [] };
  const n = arr(isObj(weather?.data) ? weather.data["warnings"] : null).length;
  return { lamp: wxLamp, reasons: [`<li class="ampel__reason ampel__reason--${LAMP_WORD[wxLamp]} ampel__reason--in-warnings"><a href="#pcard-warnings"><strong>${esc(mw.why.warning)}</strong> · ${esc(n === 1 ? c.warnings.countOne : fill(c.warnings.count, { n }))}</a></li>`] };
}
const AMPEL_KIND: Readonly<Record<Lamp, string>> = { red: "attention", amber: "info", green: "clear" };

/**
 * The warning the place map draws at the place's own point (prod's `centreWarning`): of the DWD warnings the Ampel reads
 * as a reason (level 1 and above), the highest level, the first of equals; red from level 3. None when the answer's lamp
 * is green or the read failed.
 */
function centreWarning(weather: BlockRead | null): PlaceMapWarning | null {
  if (!isObj(weather?.data) || !isLamp(weather.data["lamp"]) || weather.data["lamp"] === "green") return null;
  let best: PlaceMapWarning | null = null;
  for (const w of arr(weather.data["warnings"]).filter(isObj)) {
    const level = num(w["level"]);
    if (level === null || level < AMPEL_DWD_YELLOW_LEVEL) continue;
    if (best === null || level > best.level) best = { lamp: level >= AMPEL_DWD_RED_LEVEL ? "red" : "yellow", level, event: str(w["event"]) };
  }
  return best;
}

/**
 * The inline traffic light (the digest's `ampelSvg`): three lamps in a vertical housing, the lit one filled, each with
 * its word; `p` keeps the ids unique, `line` is the id of the sentence that says why.
 */
export function ampelSvg(lang: Lang, lamp: Lamp, p: string, line: string): string {
  const c = BLOCKS_COPY[lang].mw.ampel;
  const on = LAMP_WORD[lamp];
  const lamps = (["red", "yellow", "green"] as const)
    .map((l, i) => {
      const cy = 24 + i * 40;
      const is = l === on ? " is-on" : "";
      return `<circle class="ampel__lamp ampel__lamp--${l}${is}" cx="26" cy="${String(cy)}" r="15"/><text class="ampel__label${is}" x="52" y="${String(cy + 5)}">${esc(c.lamp[l])}</text>`;
    })
    .join("");
  return `<svg class="ampel__svg" viewBox="0 0 150 128" role="img" aria-labelledby="${p}-t" aria-describedby="${line}" focusable="false"><title id="${p}-t">${esc(fill(c.svgTitle, { lamp: c.lamp[on] }))}</title><rect class="ampel__housing" x="4" y="2" width="44" height="124" rx="10"/>${lamps}</svg>`;
}

/**
 * The place's Ampel (the main app's `placeAmpel`, one rule): the worse of the roads' lamp and the DWD's lamp at the
 * point; a read that failed is a yellow reason of its own, so green needs both answers.
 */
export function placeAmpelHtml(lang: Lang, label: string, roads: BlockRead | null, weather: BlockRead | null, now: Date, point: { readonly lat: number; readonly lon: number } | null = null, marks: readonly PlaceMapMark[] = []): string {
  const c = BLOCKS_COPY[lang].place;
  const mw = BLOCKS_COPY[lang].mw.ampel;
  const r = roadsAmpel(lang, roads);
  const x = weatherAmpel(lang, weather);
  const reasons = [...r.reasons, ...x.reasons];
  const lamp = worse(worse("green", r.lamp), x.lamp);
  const w = LAMP_WORD[lamp];
  const shown = [roads, weather].filter((x): x is BlockRead => x !== null);
  const at = shown.length === 0 ? now : new Date(Math.min(...shown.map((x) => atOf(x).getTime())));
  const line =
    reasons.length === 0
      ? `<strong class="ampel__word">${esc(mw.lamp[w])}</strong> — ${esc(fill(mw.green, { t: berlinWhen(lang, at, now) }))}`
      : `<strong class="ampel__word">${esc(mw.lamp[w])}</strong>`;
  const head = esc(fill(c.ampel.head, { place: "\u0000" })).replace("\u0000", nameHtml(label));
  const scope = esc(fill(c.ampel.scope, { km: ring(lang, PLACE_RINGS_M.roads), place: "\u0000" })).replace("\u0000", nameHtml(label));
  const why = reasons.length === 0 ? "" : `<ol class="ampel__why" id="pampel-why" aria-label="${esc(mw.reasonsLabel)}">${reasons.join("")}</ol>`;
  return `<div role="region" class="pcard pcard--${AMPEL_KIND[lamp]} ampel ampel--${w} place-ampel" id="place-ampel" aria-labelledby="pampel-h"><header class="pcard__head"><h3 class="pcard__title ampel__title" id="pampel-h">${head}</h3></header><div class="ampel__body">${ampelSvg(lang, lamp, "pampel", "pampel-line")}<div class="ampel__text"><p class="ampel__line" id="pampel-line">${line}</p><p class="motorway__note ampel__scope">${scope}</p>${why}</div></div>${placeMapFold(lang, placeMapHtml(lang, point, PLACE_RINGS_M.roads, marks, roads === null ? null : new Date(roads.meta.asOf ?? roads.meta.generatedAt), now, centreWarning(weather)))}${ampelHowHtml(lang)}</div>`;
}

/**
 * The DWD warning levels and the jam the API's place Ampel reads as red or yellow (the main app's motorway Ampel rule,
 * one rule: `AMPEL_DWD_RED_LEVEL` 3, `AMPEL_DWD_YELLOW_LEVEL` 1, `AMPEL_JAM_RED_S` 30 minutes), said in its "how" fold.
 */
const AMPEL_DWD_RED_LEVEL = 3;
const AMPEL_DWD_YELLOW_LEVEL = 1;
const AMPEL_DWD_TOP_LEVEL = 4;

/**
 * Prod 0.11.7's place Ampel (`renderPlaceAmpel`, #1176/#1177): the map folded WHOLE behind its own "Karte anzeigen" line
 * (data-steward ruling FS-2026-11-06: its credit lines inside with it, FS1; the summary naming every publisher, FS3; a line
 * of a class the ruling did not read lifted out right after the fold, FS8). From 601 px the stylesheet opens it, but the
 * desktop home and a station's desktop keep it closed (`site.css`, `ampel__mapfold`): the lamp, its reasons and its line
 * are the first screen. "" stays "".
 */
function placeMapFold(lang: Lang, map: string): string {
  return map === "" ? "" : foldWhole(lang, map, esc(fill(PAGE_HEAD_COPY[lang].showCounted, { x: PAGE_HEAD_COPY[lang].map })), "ampel__mapfold");
}

/** Prod 0.11.7's "Wie die Ampel entsteht" fold under the place Ampel (`renderPlaceAmpel`'s `how`), closed at every width. */
function ampelHowHtml(lang: Lang): string {
  const mw = BLOCKS_COPY[lang].mw.ampel.how;
  const pl = BLOCKS_COPY[lang].place.ampel.how;
  const levels = (from: number, to: number): string => (from === to ? String(from) : `${String(from)}–${String(to)}`);
  const li = (t: string): string => `<li>${esc(t)}</li>`;
  return (
    `<details class="ampel__how"><summary>${esc(mw.head)}</summary><ul>` +
    li(fill(mw.red, { red: levels(AMPEL_DWD_RED_LEVEL, AMPEL_DWD_TOP_LEVEL), m: JAM_RED_MIN })) +
    li(fill(mw.yellow, { yellow: levels(AMPEL_DWD_YELLOW_LEVEL, AMPEL_DWD_RED_LEVEL - 1) })) +
    li(pl.green) +
    li(fill(pl.read, { km: ring(lang, PLACE_RINGS_M.roads) })) +
    li(pl.notRead) +
    `</ul></details>`
  );
}

// ---------------------------------------------------------------- the first block

/** The first block's frame, which the layout lifts under the H1 (`liftPlaceFirst`); not imported from `lib/commute`, whose motorway page imports these cards. */
const PAGE_FIRST_OPEN = '<div class="pagefirst" id="page-first">';
const PAGE_FIRST_CLOSE = "</div><!--/page-first-->";
const FIRST_CARD = { closure: "closures", jam: "jams", accident: "jams", roadworks: "roadworks" } as const;
const FIRST_SEVERITY = { closures: "closure", jams: "jam", warnings: "disruption", roadworks: "roadworks" } as const;
const FIRST_LAMP: Readonly<Record<string, StatusLamp>> = { red: "red", yellow: "amber", green: "green" };

/**
 * How many rows a card lists (the `<li>` of its list), null when it lists none it counts: a jump chip's number (FS4). The
 * stations card is never counted: today's card holds stops, not items or rows (`countOf`), so its chip has no number.
 */
function rowsCountOf(html: string): number | null {
  if (html.includes('id="pcard-stations"')) return null;
  // the fuel card's hydrogen sub-list is no row of its own (the prices are the visitor's to ask)
  const ul = /<ul class="pcard__list">([\s\S]*?)<\/ul>/u.exec(html.replace(/<div class="pcard__h2">[\s\S]*?<\/ul>/u, ""))?.[1];
  return ul === undefined ? null : (ul.match(/<li\b/gu) ?? []).length;
}

/**
 * #1176 (prod 0.11.7's `placeFirstHtml`): a place page's first block (a point's cards — a station's, an exit's — have their
 * page's own), lifted under the H1 — the Ampel's lamp with the road
 * rows counted (or the Ampel's reason when no row is), the first rows, the sources they come from and the jump chips to
 * the cards shown. Built from the reads the cards already hold; a block resting on an `ALWAYS_SHOWN` source keeps its
 * register line beside it and stands in a `data-nosnippet` box (FS11d), so the head reads no "now" from it.
 */
export function placeFirstHtml(lang: Lang, ampel: string, roads: BlockRead | null, cards: readonly { readonly id: PlaceCardId; readonly title: string; readonly html: string }[], now: Date, at: Point | null = null): string {
  const h = PAGE_HEAD_COPY[lang];
  const w = BLOCKS_COPY[lang].counts;
  const read = roads !== null && isObj(roads.data) && Array.isArray(roads.data["situations"]);
  const rows = read ? (roads.data as { situations: unknown[] }).situations.filter(isObj).slice(0, PLACE_LIMITS.roads) as unknown as readonly Situation[] : [];
  const lamp: StatusLamp = read ? (FIRST_LAMP[/\bampel--(red|yellow|green)\b/u.exec(ampel)?.[1] ?? ""] ?? "unknown") : "unknown";
  const cardOf = (s: Situation): keyof typeof FIRST_SEVERITY => (FIRST_CARD as Readonly<Record<string, keyof typeof FIRST_SEVERITY>>)[s.kind] ?? "warnings";
  const n = (k: keyof typeof FIRST_SEVERITY): number => rows.filter((s) => cardOf(s) === k).length;
  const counted = [plural(lang, w.closures, n("closures")), plural(lang, w.jams, n("jams")), plural(lang, w.warnings, n("warnings")), plural(lang, w.roadworks, n("roadworks"))].filter((_, i) => [n("closures"), n("jams"), n("warnings"), n("roadworks")][i]! > 0);
  // no road row and not green: the Ampel's first reason is the sentence ("nothing reported" would contradict the lamp)
  const reason = /<li class="ampel__reason[^"]*">([\s\S]*?)<\/li>/u.exec(ampel)?.[1];
  const sentence = !read ? esc(h.error) : counted.length > 0 ? esc(counted.join(", ")) : lamp !== "green" && reason !== undefined ? reason.replace(/<[^>]+>/gu, "") : esc(h.nothing);
  const stand = read ? esc(fill(BLOCKS_COPY[lang].mw.page.stand, { t: berlinWhen(lang, atOf(roads), now) })) : null;
  // each item links to its row where a card lists it (the roads card's listed rows, the motorways card's Autobahn rows),
  // else to the card that holds it: an anchor no listed row carries is never linked
  const anchors = roadAnchorsOf(rows);
  const split = roadRowsOf(roads, at);
  const shown = new Set([...(split?.listed ?? []), ...(split?.motorways ?? [])].map((x) => x.anchor));
  const items: TopItem[] = rows.map((s, i) => {
    const id = shown.has(anchors[i]!) ? anchors[i]! : isAutobahnCardRow(s) ? "pcard-motorways" : "pcard-roads";
    const card = cardOf(s);
    const section = [s.position?.junctionFrom, s.position?.junctionTo].filter((v): v is string => v !== null && v !== undefined && v.trim() !== "").join(" - ");
    const where = [s.road ? `<span translate="no">${esc(s.road)}</span>` : "", section === "" ? "" : sectionNameHtml(lang, section)].filter((x) => x !== "").join(" ");
    const from = new Date(s.validity.from);
    const until = s.validity.until === null ? null : new Date(s.validity.until);
    return { severity: FIRST_SEVERITY[card], what: raw(esc(h.what[FIRST_SEVERITY[card]])), where: raw(`<a class="mw-in" href="#${esc(id)}">${where === "" ? esc(whatText(lang, s)) : where}</a>`), when: whenOf(lang, card, from, until, now) };
  });
  const texts = rows.length > 0 || (read && lamp === "green") ? (roads?.meta.attribution ?? []).filter((a) => rows.length === 0 || rows.some((s) => s.sourceFamily === a.family)).map((a) => a.text) : [];
  const lines = texts.filter(alwaysShownText);
  const links: JumpLink[] = cards.map((x) => ({ target: `pcard-${x.id}`, label: raw(esc(x.title)), count: rowsCountOf(x.html) }));
  const now0 = String(statusLine({ lamp, lampWord: raw(esc(h.lamp[lamp])), sentence: raw(sentence), stand: stand === null ? null : raw(stand), id: "place-status" })) + String(topItems(items, raw(esc(h.top)))) + pageLinesHtml(lines);
  return PAGE_FIRST_OPEN + (lines.length > 0 ? `<div class="pagefirst__now" data-nosnippet>${now0}</div>` : now0) + pageSourcesHtml(lang, sourcesOfTexts(texts, "#pcard-roads-sources")) + String(jumpLinks(links, raw(esc(h.jumps)))) + PAGE_FIRST_CLOSE;
}

// ---------------------------------------------------------------- the cards

/** The road-forecast rows the weather card lists for its nearest station (today's `ROAD_WEATHER_HOURS`). */
export const ROAD_WEATHER_HOURS = 6;
/** A road class from this one on is slippery (today's `SLIPPERY_FROM`: snow, hoar frost, freezing wet, black ice). */
const SLIPPERY_FROM = 3;
const HOUR_MS = 3_600_000;

type ForecastHour = { readonly at: Date; readonly runAt: Date | null; readonly rc: number | null; readonly ts: number | null; readonly air: number | null };

/** A station's hours from the current slot on (never a slot that is over), oldest first. */
function hoursOf(s: Readonly<Record<string, unknown>>, now: Date): ForecastHour[] {
  const from = Math.floor(now.getTime() / 60_000) * 60_000;
  return arr(s["hours"])
    .filter(isObj)
    .flatMap((h) => {
      const at = str(h["validAt"]);
      const run = str(h["runAt"]);
      return at === null || Date.parse(at) < from ? [] : [{ at: new Date(at), runAt: run === null ? null : new Date(run), rc: num(h["roadCondition"]), ts: num(h["surfaceTempC"]), air: num(h["airTempC"]) }];
    })
    .sort((a, b) => a.at.getTime() - b.at.getTime());
}

/**
 * The DWD road-surface forecast as a block of the weather card, as today's page shows it on every place page, a
 * warning in force or none: a head that says model forecast with the run time (the stale caution first when the run is
 * older than four hours), the nearest station's next hours, the stations with their first slippery hour when one
 * forecasts one, else the one "none until" sentence, and the point-not-road sentence. Nothing when no station has an
 * hour to come or the run is older than a day.
 */
function roadForecastHtml(lang: Lang, d: Readonly<Record<string, unknown>>, now: Date): string {
  const c = BLOCKS_COPY[lang].mw.roadWeather;
  const stations = arr(d["roadForecast"]).filter(isObj).slice(0, ROAD_FORECAST_READ).map((s) => ({ s, hours: hoursOf(s, now) }));
  const nearest = stations[0];
  const first = nearest?.hours[0];
  if (nearest === undefined || first === undefined) return "";
  const runAt = first.runAt ?? first.at;
  if (now.getTime() - runAt.getTime() > 24 * HOUR_MS) return "";
  const until = new Date(now.getTime() + 24 * HOUR_MS);
  const deg = (v: number): string => numberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Math.round(v * 10) / 10).replace(/^-/, "−");
  const cls = (rc: number | null): string => (rc === null ? c.clsNone : (c.cls[rc] ?? c.clsNone));
  const temp = (ts: number | null): string => (ts === null ? c.tempNone : fill(c.temp, { v: deg(ts) }));
  const rows = nearest.hours.slice(0, ROAD_WEATHER_HOURS).map((h) => {
    const parts = [...(h.air === null ? [] : [fill(c.air, { v: deg(h.air) })]), `${temp(h.ts)}, ${cls(h.rc)}`];
    return `<li><span class="num">${esc(berlinWhen(lang, h.at, now))}</span> ${esc(parts.join(" · "))}</li>`;
  });
  const slips = stations.map(({ s, hours }) => ({ s, slip: hours.find((h) => h.at <= until && h.rc !== null && h.rc >= SLIPPERY_FROM) }));
  const slippery = slips.some((x) => x.slip !== undefined);
  const none = fill(c.noSlip, { t: berlinWhen(lang, until, now) });
  const lines = slips.map(({ s, slip }) => {
    const m = num(s["distanceM"]);
    const seg = s["segmentType"] === 2 ? c.segment.bridge : c.segment.road;
    const when = slip === undefined ? esc(none) : `<strong>${esc(fill(c.slip, { t: berlinWhen(lang, slip.at, now), cls: cls(slip.rc), temp: temp(slip.ts) }))}</strong>`;
    return `<li>${nameHtml(str(s["name"]) ?? "")} (${esc(seg)}${m === null ? "" : `, ${esc(distanceText(lang, m))}`}) · ${when}</li>`;
  });
  const notes = [slippery ? c.slipNote : `${none.charAt(0).toUpperCase()}${none.slice(1)}.`, c.point].map((n) => note(n)).join("");
  const stale = now.getTime() - runAt.getTime() > 4 * HOUR_MS ? `${esc(c.stale)} ` : "";
  return `<div><p class="pcard__subhead">${stale}${esc(fill(c.head, { t: berlinWhen(lang, runAt, now) }))}</p><p class="pcard__note">${esc(fill(c.hoursHead, { station: "\u0000" })).replace("\u0000", () => junctionNameHtml(lang, str(nearest.s["name"]) ?? ""))}</p><ul class="pcard__deps">${rows.join("")}</ul>${slippery ? list(lines) : ""}${notes}</div>`;
}

/** The DWD warnings in force at the point; none is the card's clear line, never an all-clear without the answer. */
function warningsCard(lang: Lang, r: BlockRead | null, now: Date): string {
  const c = BLOCKS_COPY[lang].place;
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["warnings"])) return errorCard(lang, "warnings", c.title.warnings);
  const rows = r.data["warnings"].filter(isObj);
  // today's page: the road forecast stands in the card on every day, a warning in force or none
  const road = roadForecastHtml(lang, r.data, now);
  // none in force and no forecast: no card; the set's quiet block at its end says so (`quietHtml`)
  if (rows.length === 0 && road === "") return "";
  const items = rows.map((w) => {
    const level = num(w["level"]);
    const word = level !== null && String(level) in c.warnings.level ? c.warnings.level[String(level) as keyof typeof c.warnings.level] : "";
    const v = isObj(w["validity"]) ? w["validity"] : {};
    const until = str(v["until"]);
    const when = until === null ? c.warnings.open : fill(c.warnings.until, { t: berlinWhen(lang, new Date(until), now) });
    // one language per page: the DWD's headline is German and stands on the German page only
    const headline = lang === "de" ? str(w["headline"]) : null;
    return `<li>${headline === null ? "" : `<strong>${nameHtml(headline)}</strong> · `}${esc(word)} · ${esc(when)}</li>`;
  });
  const count = rows.length === 1 ? c.warnings.countOne : fill(c.warnings.count, { n: rows.length });
  // the forecast's line is credited beside the warnings' when it is shown (its station catalogue carries the same words, said once)
  const credited = road === "" ? rows : [...(rows.length === 0 ? [] : [{ sourceFamily: "dwd_warnings" }]), { sourceFamily: "dwd_road_forecast" }];
  return cardHtml("warnings", c.title.warnings, (rows.length === 0 ? lead(c.warnings.clear) : lead(count) + list(items)) + road + staleHtml(lang, r, now), footOf(lang, r, credited), true);
}

const STOP_MODES = ["rail", "sbahn", "subway", "tram", "bus"] as const;
type StopMode = (typeof STOP_MODES)[number];
const MODE_ICON: Readonly<Record<"rail" | "tram" | "bus", string>> = { rail: "🚆", tram: "🚊", bus: "🚌" };
/** A mode as a badge: S and U are the signs themselves, read out by their full name; the others a pictogram, read out likewise. */
function modeBadge(lang: Lang, m: StopMode): string {
  const word = esc(BLOCKS_COPY[lang].place.stations.mode[m]);
  if (m === "sbahn" || m === "subway") {
    const letter = m === "sbahn" ? "S" : "U";
    return `<span class="pcard__mode pcard__mode--${letter.toLowerCase()}"><span aria-hidden="true" translate="no">${letter}</span><span class="visually-hidden">${word}</span></span>`;
  }
  return `<span class="pcard__mode pcard__mode--${m}"><span aria-hidden="true">${MODE_ICON[m]}</span><span class="visually-hidden">${word}</span></span>`;
}

/** The minutes the answer's window spans (the boards' "next N minutes"); the API's default hour when it names none. */
function windowMinutes(data: Record<string, unknown>): number {
  const w = isObj(data["window"]) ? data["window"] : {};
  const from = Date.parse(str(w["from"]) ?? "");
  const until = Date.parse(str(w["until"]) ?? "");
  return Number.isNaN(from) || Number.isNaN(until) || until <= from ? 60 : Math.round((until - from) / 60_000);
}

/** The city survey publishers, named on the card as their own credit lines name them (prod 0.11.7's `SURVEY_PUBLISHER`, #586, #612). */
const SURVEY_PUBLISHER: Readonly<Record<string, string>> = { dresden_bf_haltestellen: "Landeshauptstadt Dresden", muenster_bf_haltestellen: "Stadtwerke Münster", vbb_haltestellenzugaenge: "VBB" };

/**
 * What a step-free survey counted at a stop (`listStopBoards` include=survey, `stops[].survey`), as prod 0.11.7's
 * stations card said it: a survey, never a working lift — "Erhebung VBB: 3 Aufzüge" behind the stop's one closed
 * "Ausstattung" disclosure under its departures. A city publisher states no data status, so it is named, never called
 * checked. Nothing when the answer carries no survey (an API before Release B, or a stop no survey lists).
 */
export function stopSurveyHtml(lang: Lang, survey: unknown, facilities: unknown = null): string {
  const s = BLOCKS_COPY[lang].place.stations;
  const units = facilityUnitsOf(facilities);
  const surveyLine = stopSurveyLine(lang, survey);
  if (surveyLine === "" && units.length === 0) return "";
  // #1147: a unit out of service is said in the summary, per kind, without opening anything; named in the facts line
  const kinds = [...new Set(units.map((u) => u.kind))];
  const words = s.facility as Readonly<Record<string, string>>;
  const down = kinds.flatMap((k) => {
    const n = units.filter((u) => u.kind === k && u.state === "inactive").length;
    return n === 0 ? [] : [`${words[k] ?? words["other"] ?? k}: ${String(n)} ${s.outOfService}`];
  });
  const out = units.filter((u) => u.state === "inactive").map((u) => u.name);
  const parts = [surveyLine, out.length === 0 ? "" : `<strong>${esc(s.outOfService)}:</strong> ${out.map(esc).join(", ")}`].filter((x) => x !== "");
  const summary = `${esc(s.facilities)}${down.length === 0 ? "" : ` · <strong>${esc(down.join(", "))}</strong>`}`;
  return `<details class="pcard__more"><summary class="pcard__moresum">${summary}</summary><div class="pcard__morebody"><span class="pcard__sub pcard__fac">${parts.join(" · ")}</span></div></details>`;
}

type FacilityUnit = { readonly kind: string; readonly state: string; readonly name: string; readonly family: string | null };
/**
 * A stop's lifts and escalators (`listStopBoards` include=facilities, `stops[].facilities`, as `listStationFacilities`
 * answers them), each named as the station page names it: its position, a KVB unit by its Kennung, else its number.
 */
function facilityUnitsOf(facilities: unknown): readonly FacilityUnit[] {
  if (!isObj(facilities) || !Array.isArray(facilities["facilities"])) return [];
  return facilities["facilities"].filter(isObj).map((u) => {
    const family = str(u["sourceFamily"]);
    const kvb = isKvbUnit(family);
    const name = (kvb ? kvbUnitLabel(str(u["id"]) ?? "", str(u["position"])) : (str(u["position"]) ?? str(u["equipmentNo"]))) ?? str(u["id"]) ?? "";
    return { kind: str(u["kind"]) ?? "other", state: str(u["state"]) ?? "unknown", name, family };
  });
}
/** The families of a stop's units, for its credit. */
const facilityFamiliesOf = (facilities: unknown): readonly string[] => facilityUnitsOf(facilities).flatMap((u) => (u.family === null ? [] : [u.family]));

/** The survey's line ("Erhebung VBB: 3 Aufzüge"), escaped; "" when the answer carries no survey that counted something. */
function stopSurveyLine(lang: Lang, survey: unknown): string {
  if (!isObj(survey) || typeof survey["source"] !== "string") return "";
  const s = BLOCKS_COPY[lang].place.stations;
  const v = s.survey;
  const count = (word: Plural, n: number | null): string | null => (n === null || n <= 0 ? null : pluralWith(lang, word, n, { n }));
  const b = isObj(survey["boarding"]) ? survey["boarding"] : null;
  const counted = [
    survey["stepFree"] === "yes" ? v.stepFreeYes : survey["stepFree"] === "partial" ? v.stepFreePartial : null,
    count(v.boardingLevel, b === null ? null : num(b["level"])),
    count(v.boardingLimited, b === null ? null : num(b["limited"])),
    count(v.boardingNone, b === null ? null : num(b["none"])),
    count(v.lifts, num(survey["lifts"])),
    count(v.ramps, num(survey["ramps"])),
    count(v.guidance, num(survey["guidance"])),
  ].filter((t): t is string => t !== null);
  if (counted.length === 0) return "";
  const by = SURVEY_PUBLISHER[survey["source"]];
  const label = by !== undefined ? fill(v.labelBy, { by }) : survey["validated"] === true ? v.labelChecked : v.label;
  return esc(`${label}: ${counted.join(", ")}`);
}

/**
 * The nearest stops and what leaves there (`listStopBoards`, the main app's transit card): each stop with its modes (the
 * modes its listed departures carry), its walk, and its departures as the station page's board writes them; the mode
 * chips over them when more than one mode leaves. A stop the API names a station page for (its `slug`) links
 * it. The credits are the families of the departures shown: the timetable's and each live feed that spoke for one.
 */
function stationsCard(lang: Lang, r: BlockRead | null, now: Date, catalogue: BlockRead | null | undefined, ownStation: string | null = null, sharing: BlockRead | null = null): string {
  const c = BLOCKS_COPY[lang].place;
  const s = c.stations;
  // prod 0.11.7 (#711): the shared bikes keep the card open even with no stop near or the stops unread
  const bikes = sharingHtml(lang, sharing, now);
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["stops"])) return bikes === "" ? errorCard(lang, "stations", c.title.stations, s.error) : cardHtml("stations", c.title.stations, lead(s.error) + bikes);
  const stops = r.data["stops"].filter(isObj).filter((x) => (num(x["distanceM"]) ?? Infinity) <= PLACE_RINGS_M.stops);
  const d = ring(lang, PLACE_RINGS_M.stops);
  if (stops.length === 0) return cardHtml("stations", c.title.stations, lead(fill(s.none, { d })) + staleHtml(lang, r, now) + bikes, footOf(lang, r));
  const shown = stops.map((st) => ({ st, deps: departuresOf(st["departures"]), raw: arr(st["departures"]).filter(isObj) }));
  // a stop's station page is linked only against the held catalogue — a page the OpenStreetMap match alone
  // decided brings the match's ODbL notice into the card's foot, once (the digest's place-tiles `card()`); with no
  // catalogue, or a decided page whose match the catalogue does not credit, the stop is named, not linked
  const decided = catalogue === null || catalogue === undefined ? null : osmDecidedSlugsOf(catalogue.data);
  const credit = catalogue?.meta.attribution.find((a) => a.family === OSM_STATION_FAMILY) ?? null;
  const links = (slug: string | null): slug is string => slug !== null && isStationSlug(slug) && decided !== null && (credit !== null || !decided.has(slug));
  const items = shown.map(({ st, deps, raw }, k) => {
    const name = str(st["name"]) ?? "";
    const slug = str(st["slug"]);
    // #1084: on a station's page its own stop is the current page, named "dieser Bahnhof" (the digest's `hereHead`)
    const own = slug !== null && slug === ownStation && isStationSlug(slug);
    const head = own
      ? `<a href="${esc(stationPath(lang, slug))}" aria-current="page">${nameHtml(name)}</a> <span class="pcard__here">${esc(s.here)}</span>`
      : links(slug)
        ? `<a href="${esc(stationPath(lang, slug))}">${nameHtml(name)}</a>`
        : nameHtml(name);
    const modes = STOP_MODES.filter((m) => raw.some((x) => x["mode"] === m));
    const dist = num(st["distanceM"]);
    const walk = dist === null ? "" : esc(`${distanceText(lang, dist)} · ${fill(s.walk, { w: Math.max(1, Math.ceil(dist / 80)) })}`);
    const sub = `<span class="pcard__sub">${modes.map((m) => modeBadge(lang, m)).join(" ")}${modes.length === 0 || walk === "" ? "" : " "}${walk}</span>`;
    // row #14 (#938 E1): the stop's next departures behind a fold, read from the last one shown
    const loc = isObj(st["location"]) ? st["location"] : {};
    const lat = num(loc["lat"]);
    const lon = num(loc["lon"]);
    const stopId = str(st["stopId"]);
    const last = lastPlannedOf(raw);
    const fold = deps.length === 0 || lat === null || lon === null || stopId === null || last === null ? "" : departuresFold(lang, `${lat.toFixed(6)},${lon.toFixed(6)}`, stopId, last, 1);
    return `<li><span id="stations-r${String(k)}" class="pcard__stop">${head}</span>${sub}${deps.length === 0 ? "" : departuresTable(lang, deps, now) + fold}${stopSurveyHtml(lang, st["survey"], st["facilities"])}</li>`;
  });
  // a survey said on a stop is credited beside the departures (its family is the survey's `source`)
  const surveyed = shown.flatMap(({ st }) => [...(isObj(st["survey"]) && stopSurveyLine(lang, st["survey"]) !== "" ? [st["survey"]["source"]] : []), ...facilityFamiliesOf(st["facilities"])]);
  const families = [...shown.flatMap(({ raw }) => raw.flatMap((x) => [x["sourceFamily"], x["realtimeSource"]])), ...surveyed].map((f) => ({ sourceFamily: f }));
  const body = lead(fill(s.lead, { d, m: windowMinutes(r.data) })) + modeChipsHtml(lang, "stations", shown.flatMap((x) => x.deps)) + list(items) + staleHtml(lang, r, now) + bikes;
  const linksDecided = credit !== null && shown.some(({ st }) => { const s = str(st["slug"]); return links(s) && decided?.has(s) === true; });
  return cardHtml("stations", c.title.stations, body, footOf(lang, r, families) + (linksDecided ? osmStationNoticeHtml(lang, r.meta, credit) : ""));
}

/**
 * The held station catalogue the stations card links its stops' pages against (`stationsCard`): read only when a stop
 * of `stops` names a station page; undefined when none does, null when it could not be read (the stops are then named,
 * not linked, so the cards never wait on or fail for it).
 */
export async function stationLinksOf(cache: ApiCache, stops: BlockRead | null, timeoutMs?: number): Promise<BlockRead | null | undefined> {
  const named = stops !== null && isObj(stops.data) && arr(stops.data["stops"]).some((x) => isObj(x) && isStationSlug(str(x["slug"]) ?? ""));
  return named ? readStationIndex(cache, timeoutMs) : undefined;
}

/**
 * The shared bikes near the place (prod 0.11.7's `sharingHtml`, #711), `listSharingOptions` in the page's words: the
 * nearest stations with a bike to rent now and how many (the e-bikes among them), the free-floating bikes, or — stations
 * near and none with a bike — how many; the time of the answer; each publisher's line beside the list it sources.
 * "" when the read failed or found nothing in its ring.
 */
export function sharingHtml(lang: Lang, r: BlockRead | null, now: Date): string {
  if (r === null || !isObj(r.data)) return "";
  const w = BLOCKS_COPY[lang].place.sharing;
  const stations = arr(r.data["stations"])
    .filter(isObj)
    .filter((x) => x["available"] !== false && (num(x["bikes"]) ?? 0) > 0)
    .slice(0, PLACE_SHARING_ROWS);
  const inRadius = num(r.data["stationsInRadius"]) ?? 0;
  const v = isObj(r.data["vehicles"]) ? r.data["vehicles"] : {};
  const floating = arr(v["nearest"]).filter(isObj);
  const count = num(v["count"]) ?? 0;
  if (stations.length === 0 && count === 0 && inRadius === 0) return "";
  const items = stations.map((x) => {
    const system = str(x["systemLabel"]) ?? str(x["system"]);
    const electric = num(x["electricBikes"]) ?? 0;
    const at = isObj(x["location"]) ? x["location"] : {};
    const m = num(x["distanceM"]);
    const what = `${plural(lang, w.bikes, num(x["bikes"]) ?? 0)}${electric > 0 ? `, ${plural(lang, w.electric, electric)}` : ""}`;
    const sys = system === null ? "" : ` <span class="pcard__sub">${nameHtml(system)}</span>`;
    return `<li>${nameHtml(str(x["name"]) ?? str(x["id"]) ?? "")}${sys} · ${esc(what)}${m === null ? "" : ` · ${esc(distanceText(lang, m))}`}${mapPart(lang, num(at["lat"]), num(at["lon"]))}</li>`;
  });
  const notes: string[] = [];
  if (stations.length === 0 && inRadius > 0) notes.push(plural(lang, w.noneAvailable, inRadius));
  const nearestM = num(floating[0]?.["distanceM"]);
  if (count > 0 && nearestM !== null) {
    const n = v["atLeast"] === true ? fill(w.atLeast, { n: count }) : String(count);
    const e = num(v["electric"]) ?? 0;
    notes.push(`${pluralWith(lang, w.floating, count, { n, d: distanceText(lang, nearestM) })}${e > 0 ? ` (${plural(lang, w.electric, e)})` : ""}`);
  }
  const asOf = r.meta.asOf ?? null;
  if (asOf !== null) notes.push(fill(w.at, { t: berlinWhen(lang, new Date(asOf), now) }));
  // the families of what is said: the stations named, the vehicles counted; "none with a bike" is a fact of every station's feed
  const said = [
    ...stations.map((x) => x["sourceFamily"]),
    ...(count > 0 ? floating.map((x) => x["sourceFamily"]) : []),
    ...(stations.length === 0 && inRadius > 0 ? r.meta.attribution.map((a) => a.family) : []),
  ];
  const families = new Set(said.filter((f): f is string => typeof f === "string"));
  return (
    `<div class="pcard__sharing"><p class="pcard__note"><strong>${esc(fill(w.lead, { d: ring(lang, PLACE_SHARING_RADIUS_M) }))}</strong></p>` +
    (items.length === 0 ? "" : `<ul class="pcard__list">${items.join("")}</ul>`) +
    notes.map((n) => `<p class="pcard__note">${esc(n)}</p>`).join("") +
    creditsFor(lang, r, families) +
    `</div>`
  );
}

/**
 * The hydrogen stations near the place (prod 0.11.7's fuel card, #645): a sub-list of their own under their publisher's
 * line — the refill points as published, no price and no state (the publication has none). "" when none is in the ring.
 */
export function hydrogenHtml(lang: Lang, r: BlockRead | null, from: Point | null): string {
  if (r === null || !isObj(r.data)) return "";
  const h = BLOCKS_COPY[lang].place.hydrogen;
  const words = h.solution as Readonly<Record<string, string>>;
  const rows = arr(r.data["stations"]).filter(isObj).slice(0, PLACE_HYDROGEN_ROWS);
  if (rows.length === 0) return "";
  const items = rows.map((x) => {
    const name = str(x["name"]);
    const m = num(x["distanceM"]) ?? 0;
    const at = isObj(x["location"]) ? x["location"] : {};
    const lat = num(at["lat"]);
    const lon = num(at["lon"]);
    const to = lat === null || lon === null ? null : { lat, lon };
    const what = [...new Set(arr(x["refill"]).filter(isObj).map((p) => words[str(p["solution"]) ?? ""] ?? h.solution.other))];
    return `<li>${name === null ? "" : `${nameHtml(name)} · `}${esc(distanceText(lang, m) + compassOf(lang, from, to))} — ${esc((what.length === 0 ? [h.solution.other] : what).join(", "))}${mapPart(lang, lat, lon)}</li>`;
  });
  const families = new Set(rows.map((x) => str(x["sourceFamily"])).filter((f): f is string => f !== null));
  return `<div class="pcard__h2"><p class="pcard__note"><strong>${esc(fill(h.head, { d: `${numberFormat(lang, { maximumFractionDigits: 0 }).format(PLACE_HYDROGEN_RADIUS_M / 1000)}\u00a0km` }))}</strong></p><ul class="pcard__list">${items.join("")}</ul>${creditsFor(lang, r, families)}</div>`;
}

/**
 * The fuel card's frame, as the main app writes it: the slot the page's one script fills from the person-gated
 * fragment (`/fragment/place-fuel`) — its no-script, loading and failed sentences, and its output. No price is here.
 */
function fuelFrame(lang: Lang, h2 = ""): string {
  const c = BLOCKS_COPY[lang].place;
  const f = c.fuelSlot;
  return cardHtml(
    "fuel",
    c.title.fuel,
    `<div class="pcard__fuelslot"><p class="pcard__note pcard__fueljs">${esc(f.noScript)}</p><p class="pcard__note pcard__fuelloading" hidden>${esc(f.loading)}</p><p class="pcard__note pcard__fuelfailed" hidden>${esc(f.failed)}</p><div class="pcard__fuelout" aria-live="polite"></div></div>` + h2,
  );
}

type ParkingKind = keyof (typeof BLOCKS_COPY)["de"]["place"]["parking"]["kind"];
const PARKING_KIND: Readonly<Record<string, ParkingKind>> = { garage: "car_park", car_park: "car_park", surface: "car_park", park_and_ride: "park_and_ride", truck: "truck", truck_parking: "truck", rest_area: "rest_area" };

type ParkingCopy = (typeof BLOCKS_COPY)[Lang]["place"]["parking"];
/** A site's occupancy words: full, closed, or the free spaces with the share taken; "" where the operator states none. */
function parkingState(p: ParkingCopy, occ: Readonly<Record<string, unknown>> | null, free: number | null, total: number | null): string {
  if (occ === null) return "";
  if (occ["state"] === "full") return p.full;
  if (occ["state"] === "closed") return p.closed;
  if (free === null) return "";
  return [fill(p.free, { n: free }), total === null || total === 0 ? "" : fill(p.pct, { p: Math.round(((total - free) / total) * 100) })].filter((t) => t !== "").join(", ");
}
/** One site's row: its kind, name, spaces, occupancy and distance (the station page's parking half writes the same). */
export function parkingRow(lang: Lang, id: "parking" | "lorry", x: Readonly<Record<string, unknown>>): string {
  const p = BLOCKS_COPY[lang].place.parking;
  const kind = p.kind[PARKING_KIND[str(x["kind"]) ?? ""] ?? "other"];
  const name = str(x["name"]);
  const dist = num(x["distanceM"]);
  const occ = isObj(x["occupancy"]) ? x["occupancy"] : null;
  const free = occ === null ? null : num(occ["free"]);
  const total = occ === null ? null : num(occ["total"]);
  const state = parkingState(p, occ, free, total);
  const parts = [esc(kind), name === null ? "" : nameHtml(name), total === null ? "" : esc(fill(id === "lorry" ? p.truck : p.spaces, { n: total })), state === "" ? "" : `<span class="pcard__state">${esc(state)}</span>`, dist === null ? "" : esc(distanceText(lang, dist))].filter((t) => t !== "");
  return `<li>${parts.join(" · ")}</li>`;
}

/** Parking (or lorry parking): the nearest sites, each with its spaces and, where the operator publishes it, its occupancy. */
function parkingCard(lang: Lang, id: "parking" | "lorry", r: BlockRead | null, ringM: number, now: Date, nearby: BlockRead | null = null, from: Point | null = null, bays: BlockRead | null = null): string {
  const c = BLOCKS_COPY[lang].place;
  const p = c.parking;
  const title = c.title[id];
  if (r === null || !Array.isArray(r.data)) return errorCard(lang, id, title);
  const { carParks, all, shown } = parkingRowsOf(id, r, nearby);
  const rows = shown?.rows ?? [];
  const pr = prBlock(lang, r, all.filter((x) => x["sourceFamily"] === PR_FAMILY), rows, shown?.ringM ?? null);
  // OpenStreetMap's car parks in a block of their own (the city card only)
  const osm = carParks === null ? "" : osmParkingHtml(lang, carParks, [...rows, ...pr.rows], from);
  // the disabled-badge bays, a block of their own (the city card only)
  const bayBlock = id === "parking" ? baysHtml(lang, bays, now) : "";
  // the city's coach places and on-street bays, blocks of their own under their own credit (the city card only)
  const context = id === "parking" ? parkingContextHtml(lang, r) : "";
  if (rows.length === 0 && osm === "" && pr.html === "" && bayBlock === "" && context === "") return cardHtml(id, title, lead(fill(c.none, { d: ring(lang, ringM), list: title })) + staleHtml(lang, r, now), footOf(lang, r, rows));
  const withheld = rows.some((x) => x["termsRequired"] === true);
  // #891: each site with the amenities its publisher states, and the chips over the list (0.11.7 `parkingPiece`)
  // and what OpenStreetMap maps near it, a line of its own under the publisher's (#891 O3), credited once under the list;
  // never without that credit (ODbL § 4.3): an answer that does not credit OpenStreetMap shows no near line
  const nearsrc = nearSourceHtml(lang, r, rows);
  // and the charging site nearest it (Release B, `nearestCharging`), on a line of its own, credited by its own family's line (C3)
  // each row under its anchor (`<card>-r<k>`), which the place map's mark links (#1085 AC 2)
  const items = rows.map((x, k) => parkingRow(lang, id, x).replace(/^<li>/u, `<li id="${id}-r${String(k)}">`).replace(/<\/li>$/u, `${amenitiesHtml(lang, x["amenities"])}${nearsrc === "" ? "" : placeNearHtml(lang, x["nearbyAmenities"])}${placeChargerHtml(lang, x["nearestCharging"])}</li>`));
  const chips = amenityChipsHtml(lang, rows.map((x) => x["amenities"]));
  // occupancy the terms gate (`termsRequired`) is withheld: the row stands without it, and the line says where to ask
  const live = withheld || id === "lorry" ? note(p.noLive) : "";
  // row #32: the SID figures withheld here are the click's (#707): the gate names the point and the sites
  const gateAt = from === null ? "" : `${from.lat.toFixed(6)},${from.lon.toFixed(6)}`;
  const gate = id === "lorry" && withheld ? sidGateHtml(lang, gateAt, rows.filter((x) => x["termsRequired"] === true).flatMap((x) => (typeof x["id"] === "string" ? [x["id"]] : []))) : "";
  const main = shown === null ? "" : lead(fill(c.ring, { d: ring(lang, shown.ringM) })) + chips + list(items) + (gate === "" ? live : gate) + nearsrc;
  return cardHtml(id, title, main + pr.html + osm + bayBlock + context + staleHtml(lang, r, now), footOf(lang, r, [...rows, ...nearChargerFamilies(rows)]));
}

/**
 * A parking card's rows (today's rule): where OpenStreetMap maps a car park inside the first ring, no site beyond it is
 * listed (nor P+R NRW's); the main app's rows inside the ring of the nearest, at most three, P+R NRW's share-alike rows
 * never among them. The card and the place map's marks read the same rows.
 */
function parkingRowsOf(id: "parking" | "lorry", r: BlockRead, nearby: BlockRead | null) {
  const rowsOf = Array.isArray(r.data) ? r.data.filter(isObj) : [];
  const carParks = id === "parking" ? osmCarParksOf(r, nearby) : null;
  const osmHere = carParks !== null && carParks.rows.some((o) => (num(o["distanceM"]) ?? Infinity) <= PLACE_RINGS[0]);
  const all = rowsOf.filter((x) => !osmHere || (num(x["distanceM"]) ?? Infinity) <= PLACE_RINGS[0]);
  const shown = withinRing(all.filter((x) => x["sourceFamily"] !== PR_FAMILY), PLACE_SHOWN);
  return { carParks, all, shown };
}

type Point = { readonly lat: number; readonly lon: number };
const pointAt = (x: Readonly<Record<string, unknown>>): Point | null => {
  const l = isObj(x["location"]) ? x["location"] : {};
  const lat = num(l["lat"]);
  const lon = num(l["lon"]);
  return lat === null || lon === null ? null : { lat, lon };
};

/** Great-circle metres between two points: enough to say two car parks are one. */
function metresBetween(a: Point, b: Point): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

/**
 * OpenStreetMap's car parks around the point and the answer that credits them: the parking card's own read
 * (`listParkingOptions`' `meta.around.osmCarParks`, in the card's 5 km ring, null only for a lorry or rest-area read or a
 * key that may not read OpenStreetMap), else `listNearby`'s `osmParking`, which the API states only when `parking` is
 * asked (the place page asks the junctions and the needs: no extra read is made for it); null when neither holds a list.
 */
function osmCarParksOf(parking: BlockRead | null, nearby: BlockRead | null): { readonly rows: readonly Readonly<Record<string, unknown>>[]; readonly from: BlockRead } | null {
  const around = parking === null ? undefined : parking.meta.around?.["osmCarParks"];
  if (parking !== null && Array.isArray(around)) return { rows: around.filter(isObj), from: parking };
  if (nearby !== null && isObj(nearby.data) && Array.isArray(nearby.data["osmParking"])) return { rows: nearby.data["osmParking"].filter(isObj), from: nearby };
  return null;
}

/**
 * OpenStreetMap's car parks (`osmCarParksOf`), as the main app's parking card adds them: inside its first ring, none
 * within `OSM_TWIN_M` of a site listed above, at most `OSM_PARKING_SHOWN`, nearest first, with the database's credit
 * and the ODbL offer; "" when none.
 */
function osmParkingHtml(lang: Lang, carParks: { readonly rows: readonly Readonly<Record<string, unknown>>[]; readonly from: BlockRead }, listed: readonly Readonly<Record<string, unknown>>[], from: Point | null): string {
  const sites = listed.flatMap(named);
  const kept: Named[] = [];
  for (const o of carParks.rows) {
    const m = num(o["distanceM"]);
    const q = pointAt(o);
    if (m === null || m > PLACE_RINGS[0]) continue;
    const n: Named = { name: str(o["name"]), q, m };
    // a site listed above (`isOsmParkingTwin`), and an earlier OpenStreetMap car park of the same name (`foldOsmParking`)
    if (isTwin(n, sites) || kept.some((k) => k.q !== null && q !== null && sameParkingName(k.name, n.name) && metresBetween(k.q, q) <= OSM_SAME_SITE_M)) continue;
    kept.push(n);
  }
  const rows = kept.slice(0, OSM_PARKING_SHOWN);
  if (rows.length === 0) return "";
  const items = rows.map((o) => `<li>${nameHtml(o.name ?? "")} · ${esc(distanceText(lang, o.m) + compassOf(lang, from, o.q))}${mapPart(lang, o.q?.lat, o.q?.lon)}</li>`);
  return `<div class="pcard__osm">${note(BLOCKS_COPY[lang].mw.parking.osm)}${list(items)}${creditsFor(lang, carParks.from, new Set(["osm"]))}${offerHtml(lang)}</div>`;
}

type Named = { readonly name: string | null; readonly q: Point | null; readonly m: number };
const named = (x: Readonly<Record<string, unknown>>): Named[] => {
  const q = pointAt(x);
  return q === null ? [] : [{ name: str(x["name"]), q, m: 0 }];
};

/** Today's twin rule (`isOsmParkingTwin`): within `OSM_TWIN_M` of a listed site, or within `OSM_NAMED_TWIN_M` under its name. */
function isTwin(o: Named, sites: readonly Named[]): boolean {
  const q = o.q;
  if (q === null) return false;
  return sites.some((h) => {
    const d = metresBetween(h.q as Point, q);
    return d <= OSM_TWIN_M || (d <= OSM_NAMED_TWIN_M && sameParkingName(h.name, o.name));
  });
}

/** " südwestlich" after a distance: the eighth of the compass the row lies in, seen from the point (today's `bearingSuffix`); "" without both points or at the point itself. */
function compassOf(lang: Lang, from: Point | null, to: Point | null): string {
  if (from === null || to === null || (Math.abs(from.lat - to.lat) < 1e-6 && Math.abs(from.lon - to.lon) < 1e-6)) return "";
  const dx = (to.lon - from.lon) * Math.cos((from.lat * Math.PI) / 180);
  const deg = ((Math.atan2(dx, to.lat - from.lat) * 180) / Math.PI + 360) % 360;
  return ` ${BLOCKS_COPY[lang].place.compass[Math.round(deg / 45) % 8] as string}`;
}

/**
 * P+R NRW's share-alike rows (CC BY-SA) as today's card holds them (`shareAlikeBlockHtml`): a block of their own after
 * the main list, its head saying they are held apart and not compared with the entries above; their own list inside the
 * card's ring (the main list's; with none, the nearest P+R row's), none that is a site the main list shows (today's twin
 * rule), at most three, each in today's share-alike row (`prRow`); then their own credit line and today's adapter
 * sentence with the CC BY-SA 4.0 link. Never counted in the main list.
 */
function prBlock(lang: Lang, r: BlockRead, prRows: readonly Readonly<Record<string, unknown>>[], mainShown: readonly Readonly<Record<string, unknown>>[], ringM: number | null): { readonly html: string; readonly rows: readonly Readonly<Record<string, unknown>>[] } {
  const sites = mainShown.flatMap(named);
  const free = prRows.filter((x) => !isTwin({ name: str(x["name"]), q: pointAt(x), m: 0 }, sites));
  const reach = ringM ?? withinRing(free, PLACE_SHOWN)?.ringM ?? null;
  const rows = reach === null ? [] : free.filter((x) => (num(x["distanceM"]) ?? Infinity) <= reach).sort((a, b) => (num(a["distanceM"]) as number) - (num(b["distanceM"]) as number)).slice(0, PLACE_SHOWN);
  if (rows.length === 0) return { html: "", rows };
  const c = BLOCKS_COPY[lang].place;
  // the dataset's and the licence's own names, printed as names
  const names = { db: nameHtml("P+R NRW"), lic: nameHtml("CC BY-SA") };
  const adapter = `<p class="tile__licence" lang="${lang}">${fill(esc(c.sa.adapter), names)} <a href="${esc(ADAPTER_LICENCE.url)}" rel="license noopener noreferrer">${esc(ADAPTER_LICENCE.name)}</a></p>`;
  return { html: `<div class="pcard__osm"><p class="pcard__note"><strong>${fill(esc(c.prHead), names)}</strong></p>${list(rows.map((x) => prRow(lang, x)))}${creditsFor(lang, r, new Set([PR_FAMILY]))}${adapter}</div>`, rows };
}

/**
 * One P+R NRW row, today's share-alike row: the kind in bold, the name, the spaces, the occupancy words, the distance
 * and the map. Today's rule for this database: its occupancy is never carried, so whatever figure an answer holds is
 * never shown, only the words that say so; the spaces are the total the answer publishes.
 */
function prRow(lang: Lang, x: Readonly<Record<string, unknown>>): string {
  const c = BLOCKS_COPY[lang].place;
  const kind = c.parking.kind[PARKING_KIND[str(x["kind"]) ?? ""] ?? "other"];
  const name = str(x["name"]);
  const total = isObj(x["occupancy"]) ? num(x["occupancy"]["total"]) : null;
  const q = pointAt(x);
  return `<li><strong>${esc(kind)}</strong>${name === null ? "" : ` · ${nameHtml(name)}`}${total === null ? "" : ` · ${esc(fill(c.parking.spaces, { n: total }))}`} · <span class="pcard__live pcard__live--stale">${esc(c.sa.notCarried)}</span> · ${esc(distanceText(lang, num(x["distanceM"]) as number))}${mapPart(lang, q?.lat, q?.lon)}</li>`;
}

/**
 * The city's coach places and on-street bays around the point (`meta.around.roadContext`), as today's city parking card
 * writes them (`roadContextHtml`, the two parking kinds): one block per kind in the answer's order, its head, each entry
 * with its name, the words of its facts and its distance, then the closing words (for the bays the count in the radius,
 * that no occupancy is published, and the signs on site bind); then the entries' own credit. Never one of the car parks
 * and never "free". The city's German remark is quoted on the German page only.
 */
function parkingContextHtml(lang: Lang, r: BlockRead): string {
  const items = arr(r.meta.around?.["roadContext"]).filter(isObj);
  const kinds = [...new Set(items.map((i) => i["kind"]))].filter((k): k is "coach_parking" | "street_parking" => k === "coach_parking" || k === "street_parking");
  if (kinds.length === 0) return "";
  const c = BLOCKS_COPY[lang].place.rc;
  const fmt = (n: number): string => numberFormat(lang).format(n);
  const cap = (t: string): string => t.charAt(0).toLocaleUpperCase(lang) + t.slice(1);
  const words = (k: "coach_parking" | "street_parking", i: Readonly<Record<string, unknown>>): string => {
    const facts = isObj(i["facts"]) ? i["facts"] : {};
    const variant = str(i["variant"]);
    if (k === "coach_parking") {
      const f = coachParkingFactsOf(str(i["detail"]), facts);
      return [
        c.coach.variant[variant === "stop_only" ? "stop_only" : "parking"],
        ...(f.coaches === null ? [] : [pluralWith(lang, c.coach.coaches, f.coaches, { n: fmt(f.coaches) })]),
        ...(lang === "de" && f.remark !== null ? [`laut Stadt: „${f.remark}“`] : []),
      ].join("; ");
    }
    const sp = c.streetParking;
    const f = streetParkingFactsOf(variant, facts, num(i["partsInside"]));
    return [
      ...f.rules.map((x) => (x.times === null ? sp.rule[x.rule] : `${sp.rule[x.rule]} ${x.times === "unreadable" ? `(${sp.unreadable})` : parkingTimesText(x.times, sp.days)}`)),
      ...(f.maxMinutes === null ? [] : [fill(sp.maxStay, { min: fmt(f.maxMinutes) })]),
      ...(f.vehicles === null ? [] : [f.vehicles.map((v) => sp.vehicles[v]).join(", ")]),
      pluralWith(lang, sp.bays, f.bays, { n: fmt(f.bays) }),
    ].join("; ");
  };
  const blocks = kinds.map((k) => {
    const mine = items.filter((i) => i["kind"] === k);
    const rows = mine.map((i) => {
      const name = str(i["name"]);
      const m = num(i["distanceM"]);
      const q = pointAt(i);
      return `<li>${name === null ? "" : `${nameHtml(name)} `}(${esc(words(k, i))})${m === null ? "" : ` · ${esc(distanceText(lang, m))}`}${mapPart(lang, q?.lat, q?.lon)}</li>`;
    });
    const total = num(mine.map((i) => i["kindTotal"])[0]);
    const sp = c.streetParking;
    const note =
      k === "coach_parking"
        ? `${cap(c.coach.onSite)}.`
        : `${total === null ? "" : `${cap(pluralWith(lang, sp.inRadius, total, { n: fmt(total), m: fmt(STREET_BAYS_RADIUS_M) }))}. `}${cap(sp.noOccupancy)}. ${cap(sp.onSite)}.`;
    return `<div><p class="pcard__subhead">${esc(c.head[k])}</p>${list(rows)}<p class="tile__note">${esc(note)}</p></div>`;
  });
  const families = new Set(items.map((i) => str(i["sourceFamily"])).filter((f): f is string => f !== null));
  return blocks.join("") + creditsFor(lang, r, families);
}

/** A bay's address, today's `bayAddress`: the street with its number (not twice), then postcode and town. */
function bayAddress(b: Readonly<Record<string, unknown>>): string {
  const street = str(b["street"]) ?? "";
  const no = str(b["houseNumber"]);
  const withNo = no !== null && !street.endsWith(` ${no}`) ? `${street} ${no}`.trim() : street;
  const town = [str(b["postcode"]), str(b["city"])].filter((x): x is string => x !== null && x !== "").join(" ");
  return [withNo, town].filter((x) => x !== "").join(", ");
}

/**
 * The disabled-badge bays block, as today's city parking card writes it (`disabledBaysBlockHtml`): its head ("(Sensor)"
 * only when every bay counted has one), the nearest bays with their address, their state and their distance, the counts
 * over the radius, the permit sentence, and its own credit; "" when no bay is near or the read failed.
 */
function baysHtml(lang: Lang, r: BlockRead | null, now: Date): string {
  if (r === null || !isObj(r.data)) return "";
  const bays = arr(r.data["bays"]).filter(isObj);
  if (bays.length === 0) return "";
  const w = BLOCKS_COPY[lang].place.bays;
  const counts = isObj(r.data["counts"]) ? r.data["counts"] : {};
  const n = (k: string): number => num(counts[k]) ?? 0;
  const items = bays.map((b) => {
    const address = bayAddress(b);
    const at = str(b["messageAt"]);
    const t = at === null ? null : berlinWhen(lang, new Date(at), now);
    const reserved = str(b["reservedWhen"]);
    // a sensor-less site says its count and times, never free and never "no reading"
    const state =
      b["sensor"] !== true
        ? `<span class="pcard__live pcard__live--stale">${esc(fill(w.site, { n: num(b["spaces"]) ?? 1, when: reserved === null ? "" : fill(w.siteWhen, { w: reserved }) }))}</span>`
        : b["state"] === "free" || b["state"] === "occupied"
          ? `<span class="pcard__live">${esc(fill(w[b["state"]], { t: t ?? "?" }))}</span>`
          : `<span class="pcard__live pcard__live--stale">${esc(t === null ? w.none : fill(w.stale, { t }))}</span>`;
    const m = num(b["distanceM"]);
    // no distance is never written as one
    return `<li>${address === "" ? "" : `${nameHtml(address)} · `}${state}${m === null ? "" : ` · ${esc(distanceText(lang, m))}`}${mapPart(lang, num(b["lat"]), num(b["lon"]))}</li>`;
  });
  const d = distanceText(lang, BAY_RADIUS_M);
  const line = [
    ...(n("sensors") === 0 ? [] : [fill(w.counts, { d, n: n("sensors"), free: n("free"), occupied: n("occupied") })]),
    ...(n("staticSites") === 0 ? [] : [fill(w.siteCounts, { d, sites: n("staticSites"), spaces: n("staticSpaces") })]),
  ].join(" ");
  const families = new Set(bays.map((b) => str(b["sourceFamily"])).filter((f): f is string => f !== null));
  return (
    `<div class="pcard__osm"><p class="pcard__note"><strong>${esc(n("staticSites") === 0 ? w.head : w.headStatic)}</strong></p>${list(items)}` +
    `<p class="pcard__note">${esc(`${line} ${n("sensors") === 0 ? w.permitOnly : w.permit}`.trim())}</p>${creditsFor(lang, r, families)}</div>`
  );
}

/**
 * Each road row's anchor: the event's (the same on every language's page, whatever the order); a row of no event, or a
 * second row of the same event, keeps its place (an id is never written twice). The roads card and the map share it.
 */
function roadAnchorsOf(rows: readonly Situation[]): readonly string[] {
  const ids = new Set<string>();
  return rows.map((s, i) => {
    const key = (s.eventKey ?? "") === "" ? null : messageAnchor(s.eventKey ?? "");
    const id = key === null || ids.has(key) ? `pr-${String(i)}` : key;
    ids.add(id);
    return id;
  });
}

/** #715 (prod 0.11.7): Autobahn GmbH's rows on a motorway are the motorways card's, moved there from the roads card, not copied. */
const AUTOBAHN_CARD_FAMILIES: ReadonlySet<string> = new Set(["autobahn", "bab_messages"]);
const isAutobahnCardRow = (s: Situation): boolean => AUTOBAHN_CARD_FAMILIES.has(s.sourceFamily) && /^A[1-9]\d{0,2}$/u.test((s.road ?? "").trim());

type RoadRow = { readonly s: Situation; readonly anchor: string };
/**
 * The road read's rows with their anchors, split between the roads card and the motorways card (#715), each card's
 * first `PLACE_LIMITS.roads`; none when the read failed. The anchors are the whole answer's, so a row keeps its anchor
 * whichever card lists it. `listed` is the roads card's rows as prod 0.11.7 listed them (`roadListedOf`); `roads` stays
 * every row, for the counted line (#1310 B3: what the radius holds, never only the listed rows).
 */
function roadRowsOf(r: BlockRead | null, at: Point | null = null): { readonly roads: readonly RoadRow[]; readonly listed: readonly RoadRow[]; readonly motorways: readonly RoadRow[] } | null {
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["situations"])) return null;
  const all = r.data["situations"].filter(isObj) as unknown as readonly Situation[];
  const anchors = roadAnchorsOf(all);
  const rows = all.map((s, i) => ({ s, anchor: anchors[i]! }));
  const roads = rows.filter((x) => !isAutobahnCardRow(x.s)).slice(0, PLACE_LIMITS.roads);
  return { roads, listed: roadListedOf(roads, at), motorways: rows.filter((x) => isAutobahnCardRow(x.s)).slice(0, PLACE_LIMITS.roads) };
}

/** The kinds that ask for attention (the main app's `ATTENTION_KINDS`): the nearest of them is listed even when it is not among the first rows. */
const ROAD_ATTENTION_KINDS: ReadonlySet<Situation["kind"]> = new Set(["closure", "accident", "jam"]);
/** A text that starts with a motorway number: `A1`, `A 3`, `BAB 7` (the main app's `MOTORWAY_WORDS`). */
const MOTORWAY_WORDS = /^(?:BAB\s?|A\s?)\d{1,3}(?!\d)/u;
/**
 * A street message (#711 C2, the main app's `isStreetMessage`): one on no motorway — neither its road number nor, when
 * the publisher gave none, its headline starts with an `A…` number.
 */
const isStreetRow = (s: Situation): boolean => ((s.road ?? null) !== null ? !MOTORWAY_WORDS.test(s.road ?? "") : !MOTORWAY_WORDS.test(s.headline.trim()));

/**
 * The roads card's rows as prod 0.11.7 listed them (the main app's `roadSelection`, #564, #711): the rows with a point,
 * nearest first, inside the ring of the nearest (`PLACE_RINGS`); the first `PLACE_SHOWN`, then the nearest closure,
 * accident or jam when none of those is one, and the nearest street message when none of them is one. A place whose
 * point is not known keeps the API's order under the same rule.
 */
function roadListedOf(rows: readonly RoadRow[], at: Point | null): readonly RoadRow[] {
  const placed = rows
    .map((x, i) => ({ x, i, m: at === null ? 0 : x.s.location === null ? null : metresBetween(at, x.s.location) }))
    .filter((y): y is { x: RoadRow; i: number; m: number } => y.m !== null)
    .sort((a, b) => a.m - b.m || a.i - b.i);
  const nearest = placed[0];
  if (nearest === undefined) return [];
  const ring = PLACE_RINGS.find((d) => nearest.m <= d) ?? PLACE_RINGS[2];
  // one row per site (0.11.7's `foldRoadSites`): a site's per-direction and per-ramp items are one row, under its anchor
  const inRing = foldRoadSites(
    placed.filter((y) => y.m <= ring).map((y) => y.x),
    (x) => x.s,
  ).map((site) => ({ s: siteSituation(site, (x) => x.s), anchor: site.first.anchor }));
  const listed = inRing.slice(0, PLACE_SHOWN);
  for (const want of [(s: Situation): boolean => ROAD_ATTENTION_KINDS.has(s.kind), isStreetRow]) {
    if (listed.some((x) => want(x.s))) continue;
    const extra = inRing.find((x) => want(x.s));
    if (extra !== undefined) listed.push(extra);
  }
  return listed;
}

/**
 * Road situations as the place card lists them (`roadListedOf`): nearest first inside the ring of the nearest, one row
 * per site, the nearest attention row and street message never crowded out. The station's traffic card lists by it.
 */
export function listedRoadSituations(rows: readonly Situation[], at: Point | null): readonly Situation[] {
  return roadListedOf(
    rows.map((s, i) => ({ s, anchor: String(i) })),
    at,
  ).map((x) => x.s);
}

/** A card's road rows as the place page lists them: the shared entry, each under its anchor. */
function roadItems(lang: Lang, r: BlockRead, rows: readonly RoadRow[], page: string | null): readonly string[] {
  const at = atOf(r);
  return rows.map(({ s, anchor: id }) => {
    // a row of a headline alone (no description) says the headline as its message: quoted on the German page, on a
    // translated page the German-only line linked to it, never the German words themselves
    const said = (s.description ?? "").trim() === "" ? { ...s, description: s.headline } : s;
    const text = messageTextHtml(lang, said, page === null ? null : `${placePath("de", page)}#${id}`);
    // the German page quotes the description alone: the publisher's headline stands in the row's what line
    const headline = lang === "de" && text !== null ? s.headline.trim() : "";
    const what = headline === "" || headline === (said.description ?? "").trim() ? {} : { what: `${whatText(lang, s)} · ${headline}` };
    const entry = { situation: s, sources: sourceNames(r.meta.attribution, s.sourceFamily), ...what, ...(text === null ? {} : { wordingHtml: text.line, tail: text.fold }) };
    return `<li id="${id}">${entryHtml(lang, entry, at)}</li>`;
  });
}

/**
 * Roads: the messages around the point, each row the shared entry (the motorway pages' own), a message's own text as
 * prod web 0.11.7 printed it (`messageTextHtml`): on another language's page linked to its row on the German page of
 * `page` (the same rows in the same order in every language), and the translation's note under the list.
 */
function roadsCard(lang: Lang, r: BlockRead | null, now: Date, page: string | null, at: Point | null): string {
  const c = BLOCKS_COPY[lang].place;
  const split = roadRowsOf(r, at);
  if (r === null || split === null) return errorCard(lang, "roads", c.title.roads);
  const rows = split.roads.map((x) => x.s);
  const d = ring(lang, PLACE_RINGS_M.roads);
  // Release B: the lorry networks' block (`include=lorry`), under the messages; none from an answer without it
  const lorry = placeLorry(lang, r);
  if (rows.length === 0) return cardHtml("roads", c.title.roads, lead(fill(c.roads.clear, { d })) + lorry.html + staleHtml(lang, r, now), footOf(lang, r, rows, true, lorry));
  const n = (k: (s: Situation) => boolean): number => rows.filter(k).length;
  const counts = fill(c.roads.counts, { c: n((s) => s.kind === "closure"), j: n((s) => s.kind === "jam" || s.kind === "accident"), w: n((s) => s.kind === "roadworks"), d: fill(c.ring, { d }) });
  const items = roadItems(lang, r, split.listed, page);
  const note = translatedNoteHtml(lang, split.listed.map((x) => x.s));
  return cardHtml("roads", c.title.roads, lead(counts) + list(items) + (note === null ? "" : `<p class="pcard__note">${note}</p>`) + lorry.html + staleHtml(lang, r, now), footOf(lang, r, rows, true, lorry), rows.some((s) => s.kind === "closure" || s.blocked));
}

/**
 * The motorways near the point, nearest first, each at its nearest junction (`listNearby`'s junctions), and under
 * them Autobahn GmbH's rows near the place, moved here from the roads card (prod 0.11.7, #715), credited beside the
 * junctions' lines by the road read's own.
 */
function motorwaysCard(lang: Lang, r: BlockRead | null, now: Date, roads: BlockRead | null = null, page: string | null = null): string {
  const c = BLOCKS_COPY[lang].place;
  const near = roads === null ? [] : (roadRowsOf(roads)?.motorways ?? []);
  const nearBlock = roads === null || near.length === 0 ? "" : `<div class="pcard__near"><p class="pcard__subhead">${esc(c.motorways.near)}</p>${list(roadItems(lang, roads, near, page))}</div>`;
  const nearNote = translatedNoteHtml(lang, near.map((x) => x.s));
  const nearHtml = nearBlock + (nearBlock === "" || nearNote === null ? "" : `<p class="pcard__note">${nearNote}</p>`);
  const nearFoot = roads === null || near.length === 0 ? "" : footLines(lang, roads, near.map((x) => x.s), false);
  const urgent = near.some((x) => x.s.kind === "closure" || x.s.blocked);
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["junctions"])) return errorCard(lang, "motorways", c.title.motorways);
  const nearest = new Map<string, { readonly name: string; readonly distanceM: number }>();
  for (const j of r.data["junctions"].filter(isObj)) {
    const road = str(j["road"]);
    const name = str(j["name"]);
    const dist = num(j["distanceM"]);
    if (road === null || name === null || dist === null || !/^A\d{1,3}$/u.test(road)) continue;
    const had = nearest.get(road);
    if (had === undefined || dist < had.distanceM) nearest.set(road, { name, distanceM: dist });
  }
  const d = ring(lang, PLACE_RINGS_M.nearby);
  // each row's lamp as 0.11.7's dot: the road's own (its catalogue row in the same answer, `motorways[].motorway.lamp`),
  // not the junction-local one 0.11.7 judged; grey when the answer lists the road without a lamp; none from an answer
  // that carries no `motorways` (a read that did not ask them)
  const rowsOfMw = Array.isArray(r.data["motorways"]) ? r.data["motorways"].filter(isObj) : null;
  const lampOf = (road: string): string => {
    if (rowsOfMw === null) return "";
    const row = rowsOfMw.find((m) => m["road"] === road);
    const l = row !== undefined && isObj(row["motorway"]) ? row["motorway"]["lamp"] : null;
    return ` · ${lampHtml(lang, isLamp(l) ? l : null)}`;
  };
  const foot = (rows: readonly unknown[]): string => sourcesFoot(lang, footLines(lang, r, rows) + nearFoot);
  if (nearest.size === 0) return cardHtml("motorways", c.title.motorways, lead(fill(c.none, { d, list: c.title.motorways })) + nearHtml + staleHtml(lang, r, now), foot(r.data["junctions"]), urgent);
  const items = [...nearest.entries()]
    .sort((a, b) => a[1].distanceM - b[1].distanceM)
    .map(([road, j]) => `<li><a class="shield" href="${esc(motorwayPath(lang, road))}" translate="no">${esc(road)}</a> · ${nameHtml(j.name)} · ${esc(distanceText(lang, j.distanceM))}${lampOf(road)}</li>`);
  // prod 0.11.7's links line: all reports on the nearest motorway, then the index of every motorway
  const first = [...nearest.entries()].sort((a, b) => a[1].distanceM - b[1].distanceM)[0]?.[0];
  const index = `<a href="${esc(pathFor("motorways", lang))}">${esc(c.motorways.indexLink)}</a>`;
  const links = `<p class="pcard__links">${first === undefined ? "" : `<a href="${esc(motorwayPath(lang, first))}">${esc(fill(c.motorways.pageLink, { road: first }))}</a> · `}${index}</p>`;
  return cardHtml("motorways", c.title.motorways, lead(fill(c.motorways.lead, { d })) + list(items) + nearHtml + staleHtml(lang, r, now) + links, foot(r.data["junctions"]), urgent);
}

/**
 * Charging: the nearest sites, each the main app's block (`chargingBlockHtml`, #1118): who and where, the power with
 * its class, the points and plugs, the live dots and words (or an ended source's line), the bay and the register
 * marker. The main app's order: an ended source's site yields `ENDED_SOURCE_YIELD_M` to a current one (#884), a site
 * whose every point is out of order comes last (#810). "No status data" is explained only where a site shows it.
 * On a charging site's own page (`own`) the site is no row of its card and no line of its sources (the main app's
 * `withoutOwnCharging`, then its credits of the rows shown): the rows the card holds, without the site.
 */
function chargingCard(lang: Lang, r: BlockRead | null, now: Date, own: OwnSite | null = null, ev?: PlaceChargingFilter): string {
  const c = BLOCKS_COPY[lang].place;
  const k = c.charging;
  const filtered = ev === undefined ? null : filteredChargingCard(lang, ev, now, own);
  if (filtered !== null && filtered.rows !== null) return filtered.rows;
  if (r === null || !Array.isArray(r.data)) return errorCard(lang, "charging", c.title.charging);
  const intro = filtered?.intro ?? "";
  // the main app's rows: without the page's own site, inside the ring of the nearest, at most three; the main app
  // credits the rows it shows, so the page's own site, left out, is not credited either
  const sites = r.data.filter(isObj);
  const others = withoutOwnSite(sites, own);
  const shown = withinRing(others, PLACE_SHOWN);
  const kept = shown?.rows ?? [];
  const d = ring(lang, shown?.ringM ?? PLACE_RINGS_M.charging);
  if (kept.length === 0) return cardHtml("charging", c.title.charging, lead(fill(c.none, { d, list: c.title.charging })) + intro + staleHtml(lang, r, now), footOf(lang, r, kept, others.length === sites.length));
  const { items: rowsHtml, unknown } = chargingItems(lang, kept, now);
  const items = anchoredRows(rowsHtml);
  return cardHtml("charging", c.title.charging, lead(fill(c.ring, { d })) + intro + list(items) + (unknown ? note(k.unknownNote) : "") + staleHtml(lang, r, now), footOf(lang, r, kept, false));
}

/**
 * #1081 (0.11.7's place card): the charging filter over the card's circle (`CHARGING_CARD_RADIUS_M`). `circle` is a read
 * of the circle asked for at most `limit` sites (the card's own read on a page with no choice; under a choice the
 * circle's read, `PLACE_CHARGING_CIRCLE`); fewer sites than `limit` is the whole circle. `narrowed` is the read narrowed
 * to the filter as the API keeps it, asked only under a choice. The page filters the circle's sites itself, as the
 * station page does.
 */
export type PlaceChargingFilter = { readonly filter: ChargingFilter; readonly circle: BlockRead | null; readonly limit: number; readonly narrowed?: BlockRead | null };
/** The most sites one circle read holds (the API's `limit` maximum for `listChargingOptions`): a read under it held the whole circle. */
export const PLACE_CHARGING_CIRCLE = 100;
/** The circle read of a place's charging filter. */
export const placeChargingCircleQuery = (at: string) => ({ at, radius_m: CHARGING_CARD_RADIUS_M, limit: PLACE_CHARGING_CIRCLE });

/**
 * The reads a charging filter adds at `at`, asked beside the cards' own: none with no choice (the bar is drawn from the
 * card's own read, so a page with no choice reads nothing more than its cards); under a choice, a person's view kept out
 * of every index, the circle's read and the API's read narrowed to the choice.
 */
export function placeChargingReads(cache: ApiCache, lang: Lang, at: string, filter: ChargingFilter, t: { readonly timeoutMs?: number }): Promise<{ readonly circle: BlockRead | null; readonly narrowed: BlockRead | null } | null> {
  if (!isChargingFiltered(filter)) return Promise.resolve(null);
  const q = placeChargingCircleQuery(at);
  return Promise.all([readBlock(cache, lang, CHARGING_LIST_PATH, q, t), readBlock(cache, lang, CHARGING_LIST_PATH, { ...q, ...chargingApiQueryOf(filter) }, t)]).then(([circle, narrowed]) => ({ circle, narrowed }));
}

/** The charging card's filter (`PlaceChargingFilter`) from the card's own read and the filter's reads (`placeChargingReads`). */
export function placeChargingFilter(filter: ChargingFilter, card: BlockRead | null | undefined, extra: { readonly circle: BlockRead | null; readonly narrowed: BlockRead | null } | null): PlaceChargingFilter {
  return extra === null ? { filter, circle: card ?? null, limit: CHARGING_CARD_LIMIT } : { filter, circle: extra.circle, limit: PLACE_CHARGING_CIRCLE, narrowed: extra.narrowed };
}

/**
 * The filter's share of the charging card (0.11.7's `chargingPiece`): over a circle read whole, the circle's summary,
 * the bar and what the filter did (`intro`, set over the card's own rows when nothing is chosen); under a choice the
 * card itself (`rows`): the nearest sites the filter keeps (inside the ring of the nearest, at most `PLACE_SHOWN`) or,
 * when none, the sentence naming the filters and the way back. A circle the read does not hold whole offers no bar
 * (its counts would be short); a choice is then the API's narrowed read, the page's rule for the rest. Null: no
 * filter to draw (the circle's read failed and nothing is chosen).
 */
function filteredChargingCard(lang: Lang, ev: PlaceChargingFilter, now: Date, own: OwnSite | null): { readonly intro: string; readonly rows: string | null } | null {
  const c = BLOCKS_COPY[lang].place;
  const anchor = "pcard-charging";
  const circle = ev.circle !== null && Array.isArray(ev.circle.data) ? ev.circle : null;
  const whole = circle !== null && (circle.data as unknown[]).length < ev.limit;
  const chosen = isChargingFiltered(ev.filter);
  const narrowed = !whole && chosen && ev.narrowed !== undefined && ev.narrowed !== null && Array.isArray(ev.narrowed.data) ? ev.narrowed : null;
  const from = whole ? circle : narrowed;
  if (from === null) return null;
  const sites = withoutOwnSite((from.data as unknown[]).filter(isObj), own);
  const v = chargingViewOf(sites, ev.filter, CHARGING_CARD_RADIUS_M);
  const intro = whole ? chargingSummaryHtml(lang, v) + chargingFilterBarHtml(lang, v, anchor) + chargingFilterSummaryHtml(lang, v, now) : "";
  if (!chosen) return { intro, rows: null };
  const shown = withinRing(v.shown, PLACE_SHOWN);
  const kept = shown?.rows ?? [];
  const d = ring(lang, shown?.ringM ?? CHARGING_CARD_RADIUS_M);
  if (kept.length === 0) return { intro, rows: cardHtml("charging", c.title.charging, lead(fill(c.ring, { d })) + intro + chargingNoMatchHtml(lang, v, anchor) + staleHtml(lang, from, now), footOf(lang, from, [], true)) };
  const { items, unknown } = chargingItems(lang, kept, now);
  return { intro, rows: cardHtml("charging", c.title.charging, lead(fill(c.ring, { d })) + intro + list(anchoredRows(items)) + (unknown ? note(c.charging.unknownNote) : "") + staleHtml(lang, from, now), footOf(lang, from, kept, false)) };
}

/** Each charging row under its anchor (`charging-r<k>`), which the place map's mark links (#1085 AC 2). */
const anchoredRows = (rows: readonly string[]): readonly string[] => rows.map((x, k) => x.replace(/^<li>/u, `<li id="charging-r${String(k)}">`));

/** The rows without the page's own charging site (the main app's `withoutOwnCharging`); all of them when there is none. */
export function withoutOwnSite<T extends Readonly<Record<string, unknown>>>(rows: readonly T[], own: OwnSite | null): readonly T[] {
  return rows.filter((x) => {
    const s = siteOf(x);
    return s === null || !isOwnSite(s, own);
  });
}

/** The charging sites' blocks in the main app's order, and whether one shows "no status data" (the station page's charging half writes the same). */
export function chargingItems(lang: Lang, rows: readonly Readonly<Record<string, unknown>>[], now: Date): { readonly items: readonly string[]; readonly unknown: boolean; readonly order: readonly Readonly<Record<string, unknown>>[] } {
  const sites = rows.flatMap((x) => {
    const s = siteOf(x);
    const metres = num(x["distanceM"]);
    return s === null ? [] : [{ s, metres, x }];
  });
  const rank = (x: { readonly s: Site; readonly metres: number | null }): number => (x.metres ?? 0) + (x.s.ended === null ? 0 : ENDED_SOURCE_YIELD_M);
  const dead = (x: { readonly s: Site }): number => (x.s.ended === null && x.s.points.length > 0 && x.s.points.every((p) => p.state === "out_of_order") ? 1 : 0);
  const shown = [...sites].sort((a, b) => rank(a) - rank(b)).sort((a, b) => dead(a) - dead(b));
  const items = shown.map(({ s, metres }) => {
    const where = `${metres === null ? "" : esc(distanceText(lang, metres))}${chargingMapPart(lang, s)}`;
    return `<li>${chargingBlockHtml(lang, s, now, where, s.slug === null ? null : energyPath("charging", lang, s.slug))}</li>`;
  });
  const unknown = shown.some(({ s }) => s.ended === null && s.points.some((x) => x.published) && tallyOf(s.points).unknown > 0);
  return { items, unknown, order: shown.map(({ x }) => x) };
}

/** The charging site whose page the cards stand on: its page slug. */
export type OwnSite = { readonly slug: string };
/** A row is the page's own site when it carries the page's slug (the main app's `withoutOwnCharging`: by slug alone). */
export const isOwnSite = (s: { readonly slug: string | null }, own: OwnSite | null): boolean => own !== null && s.slug === own.slug;

type NeedKind = keyof (typeof BLOCKS_COPY)["de"]["place"]["needs"]["kind"];
/** OpenStreetMap's kind (`amenity=fast_food`) as the main app's need word key (`fastFood`). */
function needKind(kind: string | null): NeedKind | null {
  const v = kind?.split("=").pop() ?? "";
  const special: Readonly<Record<string, string>> = { doctors: "doctor", post_office: "post", guest_house: "guestHouse", car_repair: "carRepair", car_wash: "carWash", fast_food: "fastFood" };
  // every word of the list with an underscore is in `special`; any other is a single word or none of the list's
  const key = special[v] ?? v;
  return key in BLOCKS_COPY.de.place.needs.kind ? (key as NeedKind) : null;
}

/** One everyday need's card: the nearest places of that need in its radius (widened where few are near), per OSM. */
function needCard(lang: Lang, need: Need, r: BlockRead | null, now: Date): string {
  const c = BLOCKS_COPY[lang].place;
  const title = c.title[need];
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["needs"])) return errorCard(lang, need, title);
  const part = r.data["needs"].filter(isObj).find((x) => x["need"] === need);
  if (part === undefined || !Array.isArray(part["places"])) return errorCard(lang, need, title);
  const d = ring(lang, num(part["radiusM"]) ?? 0);
  const rows = part["places"].filter(isObj);
  if (rows.length === 0) return cardHtml(need, title, lead(fill(c.needs.none[need], { d })) + staleHtml(lang, r, now), footOf(lang, r, rows));
  const items = rows.map((x) => {
    const k = needKind(str(x["kind"]));
    const name = str(x["name"]);
    const dist = num(x["distanceM"]);
    const street = [str(x["street"]), str(x["houseNo"])].filter((t): t is string => t !== null).join(" ");
    const sub = [dist === null ? "" : esc(distanceText(lang, dist)), street === "" ? "" : nameHtml(street)].filter((t) => t !== "").join(" · ");
    return `<li>${k === null ? "" : `<span class="pcard__need">${esc(c.needs.kind[k])}</span> `}${name === null ? "" : `<span class="pcard__stop">${nameHtml(name)}</span> `}<span class="pcard__sub">${sub}</span></li>`;
  });
  return cardHtml(need, title, lead(fill(part["widened"] === true ? c.needs.leadWide : c.needs.lead, { d })) + list(items) + staleHtml(lang, r, now), footOf(lang, r, rows));
}

/** The reach a town's motorways are read within, by its size (today's site's `CITY_REACH`): a Großstadt's, a Mittelstadt's, any other's. */
export function motorwayReachM(population: number | null): number {
  if (population !== null && population >= 100_000) return 15_000;
  return population !== null && population >= 20_000 ? 8_000 : 3_000;
}

/**
 * A neighbour's state line (today's `placeStateHtml`): its motorways and their worst lamp, or that none is within its
 * reach. `roads` null (its motorways were not read): no line, never "no motorway" (today's `neighboursPiece`).
 */
function neighbourState(lang: Lang, roads: readonly string[] | null, lamp: Lamp | null, population: number | null): string {
  const n = BLOCKS_COPY[lang].place.neighbours;
  if (roads === null) return "";
  if (roads.length === 0) return `<span class="pcard__sub mwp-state">${esc(fill(n.alongNone, { d: distanceText(lang, motorwayReachM(population)) }))}</span>`;
  const links = roads.map((x) => `<a href="${esc(motorwayPath(lang, x))}" translate="no">${esc(x)}</a>`).join(", ");
  return `<span class="pcard__sub mwp-state">${esc(fill(n.along, { roads: "\u0000" })).replace("\u0000", links)} · ${lampHtml(lang, lamp)}</span>`;
}

/** A neighbour's motorways; null when the answer holds no list of them (they were not read). */
function roadsOf(t: Readonly<Record<string, unknown>>): string[] | null {
  const m = t["motorways"];
  if (!Array.isArray(m)) return null;
  return m
    .filter(isObj)
    .map((x) => str(x["road"]))
    .filter((x): x is string => x !== null && /^A\d{1,3}$/u.test(x));
}

/** The neighbouring towns, each with its motorways and its lamp there (`listNeighbouringPlaces`). */
function neighboursCard(lang: Lang, r: BlockRead | null, now: Date): string {
  const c = BLOCKS_COPY[lang].place;
  const n = c.neighbours;
  if (r === null || !Array.isArray(r.data)) return errorCard(lang, "neighbours", c.title.neighbours, n.unread);
  const rows = r.data.filter(isObj);
  const d = ring(lang, 60_000);
  if (rows.length === 0) return cardHtml("neighbours", c.title.neighbours, lead(fill(n.none, { d })) + staleHtml(lang, r, now), footOf(lang, r, rows));
  const items = rows.map((t) => {
    const name = str(t["name"]) ?? "";
    const slug = str(t["slug"]);
    const town = slug !== null && isPlaceSlug(slug) ? `<a href="${esc(placePath(lang, slug))}" translate="no">${esc(name)}</a>` : nameHtml(name);
    const pop = num(t["population"]);
    const size = pop === null ? "" : pop >= 100_000 ? n.big : pop >= 20_000 ? n.mid : "";
    const clsName = pop !== null && pop >= 100_000 ? "mwcity__cls mwcity__cls--big" : "mwcity__cls";
    const cls = size === "" ? "" : ` <span class="${clsName}">${esc(size)}</span>`;
    const dist = num(t["distanceM"]);
    const lamp = isLamp(t["lamp"]) ? t["lamp"] : null;
    const loc = isObj(t["location"]) ? t["location"] : {};
    return `<li>${town}${cls}${dist === null ? "" : ` · ${esc(distanceText(lang, dist))}`}${mapPart(lang, num(loc["lat"]), num(loc["lon"]))}${neighbourState(lang, roadsOf(t), lamp, pop)}</li>`;
  });
  // a state not read is said apart, never shown as "no motorway" (today's `neighboursPiece` and its `stateRead`)
  const notes = rows.every((t) => roadsOf(t) !== null) ? n.note : n.stateUnread;
  return cardHtml("neighbours", c.title.neighbours, lead(fill(n.lead, { d })) + list(items) + note(notes) + staleHtml(lang, r, now), footOf(lang, r, rows));
}

/** The planned speed enforcement: the official sites the city publishes and OpenStreetMap's, each with its kind and limit. */
const squashed = (t: string): string => t.replace(/\s+/gu, " ").trim();
/** ViaFrei's speed-camera notice as the API says it (German for a German read, else English). */
const SPEED_NOTICES: ReadonlySet<string> = new Set([BLOCKS_COPY.de.place.speed.notice, BLOCKS_COPY.en.place.speed.notice].map(squashed));

/**
 * The speed card's read without its own notice among the answer's notes: the card prints the notice as its lead, so its
 * foot does not say it a second time (prod 0.11.7's `speedPiece`: the notice once, as the intro; the credits without it).
 */
function withoutSpeedNotice(r: BlockRead): BlockRead {
  const keep = (l: readonly string[]): string[] => l.filter((n) => !SPEED_NOTICES.has(squashed(n)));
  const m = r.meta;
  const byFamily = Object.fromEntries(Object.entries(m.notesByFamily).map(([f, n]) => [f, { condition: keep(n.condition), purpose: keep(n.purpose) }]));
  return { ...r, meta: { ...m, notes: { ...m.notes, condition: keep(m.notes.condition), purpose: keep(m.notes.purpose) }, notesByFamily: byFamily } };
}

function speedCard(lang: Lang, r: BlockRead | null, now: Date): string {
  const c = BLOCKS_COPY[lang].place;
  const s = c.speed;
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["official"]) || !Array.isArray(r.data["osm"])) return errorCard(lang, "speed", c.title.speed);
  const rows = [...speedRowsOn(arr(r.data["official"]), now), ...arr(r.data["osm"])].filter(isObj).slice(0, PLACE_LIMITS.speed);
  const d = ring(lang, PLACE_RINGS_M.speed);
  if (rows.length === 0) return cardHtml("speed", c.title.speed, lead(fill(c.none, { d, list: c.title.speed })) + `<p class="pcard__note pcard__notice">${speedNoticeHtml(s.notice)}</p>` + staleHtml(lang, r, now), footOf(lang, withoutSpeedNotice(r), rows));
  const items = rows.map((x) => {
    const kind = str(x["kind"]);
    const enforces = str(x["enforces"]);
    const where = str(x["locationLabel"]) ?? str(x["street"]);
    const limit = num(x["limitKmh"]);
    const lorry = num(x["lorryLimitKmh"]);
    const parts = [
      kind !== null && kind in s.kinds ? `<strong>${esc(s.kinds[kind as keyof typeof s.kinds])}</strong>` : "",
      where === null ? esc(s.unnamed) : nameHtml(where),
      enforces !== null && enforces in s.enforces ? esc(s.enforces[enforces as keyof typeof s.enforces]) : "",
      limit === null ? "" : esc(`${String(limit)} km/h`),
      lorry === null ? "" : esc(`${s.hgv} ${String(lorry)} km/h`),
    ].filter((t) => t !== "");
    return `<li>${parts.join(" · ")}</li>`;
  });
  return cardHtml("speed", c.title.speed, `<p class="pcard__note pcard__notice">${speedNoticeHtml(s.notice)}</p>` + list(items) + staleHtml(lang, r, now), footOf(lang, withoutSpeedNotice(r), rows));
}

/**
 * The main app's quiet block at the end of the set: what is quiet around the place (today: no DWD warning in force),
 * with the warnings' credits; written only when the weather answer holds no warning.
 */
// ---------------------------------------------------------------- the low-emission zone

/** A register key standing in for a zone's name ("DE_NW_23"): never shown as a name. */
const REGISTER_KEY = /^[A-Z]{2}_[A-Z]{2}_\d+$/u;
/** The verdicts that answer for the point; "unknown" says nothing here, since no boundary held is not that there is no zone. */
const ZONE_VERDICTS: ReadonlySet<unknown> = new Set(["inside", "transfer", "outside"]);
/** The national register's family: its rows are named by their city, never by their key. */
const NATIONAL_ZONES = "uba_umweltzonen";

/**
 * A zone row's name as today's card names it (today's site's `zoneNameOf`): the publisher's own name where it names
 * one, the word "Umweltzone" with its city where the name is a register key or lacks the city.
 */
export function zoneNameOf(row: Readonly<Record<string, unknown>>): string {
  const name = str(row["name"]) ?? "";
  const city = str(row["city"]);
  if (row["sourceFamily"] === NATIONAL_ZONES || REGISTER_KEY.test(name)) return city === null ? `Umweltzone (${str(row["publisher"]) ?? ""})` : `Umweltzone ${city}`;
  if (city !== null && !name.toLowerCase().includes(city.toLowerCase())) return `Umweltzone ${city}`;
  return /umweltzone/iu.test(name) ? name : `Umweltzone ${name}`;
}

/**
 * The curated entry: its name, plaque and whether it states its zone; and, since viafrei-api 2.7.1, its own texts in the
 * answer's language (`zone`: what it covers or when it was lifted; `excludedText`: why its data is not passed on;
 * `unconfirmed` / `unconfirmedNote`: its open doubt, bare and as the platform tells it; `source`: its source's name),
 * null where the answer carries none (an entry named only by the verdict's plaque).
 */
type ZoneEntry = { readonly name: string; readonly plakette: string | null; readonly covered: boolean; readonly zone: string | null; readonly excludedText: string | null; readonly unconfirmed: string | null; readonly unconfirmedNote: string | null; readonly source: string | null };

const NO_TEXTS = { zone: null, excludedText: null, unconfirmed: null, unconfirmedNote: null, source: null } as const;

/** The curated list's entry that speaks for the point: its Gemeinde's (`zoneCity`, one the list holds), else the one the verdict's plaque names. */
function zoneEntryOf(data: Readonly<Record<string, unknown>>, plaque: Readonly<Record<string, unknown>> | null): ZoneEntry | null {
  const c = isObj(data["zoneCity"]) ? data["zoneCity"] : null;
  const name = c === null ? null : str(c["name"]);
  if (c !== null && name !== null && (c["covered"] === true || c["excluded"] === true))
    return { name, plakette: str(c["plakette"]), covered: c["excluded"] !== true, zone: str(c["zone"]), excludedText: str(c["excludedText"]), unconfirmed: str(c["unconfirmed"]), unconfirmedNote: str(c["unconfirmedNote"]), source: str(c["source"]) };
  const entry = plaque === null ? null : str(plaque["entry"]);
  if (plaque === null || entry === null || plaque["from"] !== "curated_entry") return null;
  return { name: entry, plakette: str(plaque["plakette"]), covered: plaque["covered"] === true, ...NO_TEXTS };
}

/** The plaque sentence the tool's own zone line carries after a green zone's description (German and English). */
export const LEZ_GREEN_PLAQUE = {
  de: "Erforderlich: die grüne Plakette (Schadstoffgruppe 4). Sie gibt es bei Zulassungsstellen, TÜV/DEKRA/GTÜ/KÜS und anerkannten Werkstätten gegen Vorlage der Zulassungsbescheinigung Teil I.",
  en: "Required: the green plaque (emission group 4). You can buy it at vehicle registration offices, TÜV/DEKRA/GTÜ/KÜS and approved garages on presentation of the vehicle registration document (part I).",
} as const;

/**
 * The German and English pages print the tool's own zone sentence (today's `lezZoneSentence`): "<name>: <zone>
 * <excluded text, or the green plaque> (<source>; <not confirmed: … — check the source>)", from the entry's texts the
 * answer carries; null when it carries no description or no source (the plain sentences then speak).
 */
function toolZoneSentence(lang: "de" | "en", e: ZoneEntry): string | null {
  if (e.zone === null || e.source === null) return null;
  const parts = [e.zone, ...(e.excludedText !== null ? [e.excludedText] : e.plakette === "green" ? [LEZ_GREEN_PLAQUE[lang]] : [])];
  const source = e.unconfirmedNote === null ? e.source : `${e.source}; ${e.unconfirmedNote}`;
  return `${nameHtml(e.name)}${esc(`: ${parts.join(" ")} (${source})`)}`;
}

/** `copy` filled with the entry's name (as a name) and `d`, escaped. */
const withName = (copy: string, name: string, d = ""): string => esc(fill(copy, { name: "\u0000", d })).replace("\u0000", nameHtml(name));

/**
 * The entry's sentence (today's `rulesHtml`): a lifted zone says so and when, a zone whose data may not be passed on
 * says that, a green zone what entering takes — with, beyond German and English, the link to the place's German page
 * that describes its area. An entry without a plaque says nothing: the answer does not carry an entry's lifted day, so
 * it cannot tell a lifted zone from none, and a lifted one must never read "has no zone" (today's rule).
 */
function zoneEntryHtml(lang: Lang, e: ZoneEntry, liftedOn: string | null, pageSlug: string | null): string {
  const z = BLOCKS_COPY[lang].place.zone;
  const tool = lang === "de" || lang === "en" ? toolZoneSentence(lang, e) : null;
  if (tool !== null) return tool;
  // beyond German and English: the operative fact in the page's words, that a detail is open, and the source by name
  const tail = (e.unconfirmed === null ? "" : ` ${esc(z.doubt)}`) + (e.source === null ? "" : ` ${esc(fill(z.source, { s: "\u0000" })).replace("\u0000", nameHtml(e.source))}`);
  if (liftedOn !== null) return withName(z.lifted, e.name, zoneDay(lang, liftedOn)) + tail;
  if (!e.covered) return withName(z.excluded, e.name) + tail;
  if (e.plakette !== "green") return "";
  const link = pageSlug === null ? "" : `<a href="${esc(placePath("de", pageSlug))}" hreflang="de">${esc(z.extentLink)}</a>`;
  const extent = lang === "de" || lang === "en" || link === "" ? "" : ` ${esc(fill(z.extent, { link: "\u0000" })).replace("\u0000", link)}`;
  return withName(z.green, e.name) + extent + tail;
}

/** A zone data's day as today's sentences print it: German and English the tool's (`lezDay`: 24.06.2025, 2025-06-24), the others a calendar day. */
function zoneDay(lang: Lang, day: string): string {
  if (lang === "en") return day;
  if (lang === "de") return day.split("-").reverse().join(".");
  return calendarDay(day, lang);
}

/** A boundary's distance as today's sentences print it: German and English the tool's (`lezDistance`: metres to 10, km to one decimal), the others the site's. */
export function zoneDistance(lang: Lang, m: number): string {
  if (lang !== "de" && lang !== "en") return distanceText(lang, m);
  if (m < 1000) return `${String(Math.max(10, Math.round(m / 10) * 10))} m`;
  const km = (Math.round(m / 100) / 10).toFixed(1);
  return `${lang === "de" ? km.replace(".", ",") : km} km`;
}

/** The published boundary's verdict at the point, or the place's centre on a place's page (today's `boundaryHtml`), its plaque where no entry follows, and its data's date. */
function zoneBoundaryHtml(lang: Lang, v: Readonly<Record<string, unknown>>, zones: readonly Readonly<Record<string, unknown>>[], where: string, plaqueHere: boolean): string {
  const z = BLOCKS_COPY[lang].place.zone;
  const rowOf = (key: unknown): Readonly<Record<string, unknown>> | undefined => zones.find((x) => x["key"] === key);
  const named = (key: unknown): string => {
    const row = rowOf(key);
    return row === undefined ? "" : zoneNameOf(row);
  };
  let verdict: string;
  if (v["kind"] === "inside") verdict = fill(z.zoneIn, { where, zone: named(v["zone"]) });
  else if (v["kind"] === "outside") verdict = fill(z.zoneOut, { where, zone: named(v["zone"]), d: zoneDistance(lang, num(v["distanceM"]) ?? 0) });
  else verdict = fill(z.zoneReleased, { where, zone: str(rowOf(v["transfer"])?.["name"]) ?? "" });
  const plaque = plaqueHere && isObj(v["plaque"]) && v["plaque"]["from"] === "national_fact" ? ` ${z.zoneGreenFact}` : "";
  const dataDate = str(v["dataDate"]);
  const readAt = str(v["boundaryReadAt"]);
  let date = "";
  if (dataDate !== null) date = ` ${fill(z.zoneDate, { d: zoneDay(lang, dataDate) })}`;
  else if (readAt !== null) date = ` ${fill(z.zoneRead, { d: zoneDay(lang, berlinDayOf(new Date(readAt))) })}`;
  return esc(verdict + plaque + date);
}

/** The zone block's two sentences from the answer: the boundary's (empty when none answers) and the entry's (empty when none speaks). */
type ZoneSentences = { readonly boundary: string; readonly sentence: string; readonly entry: ZoneEntry | null };

/**
 * Which sentences the answer gives (today's `rulesHintFor`): the boundary's when its verdict answers for the point and
 * its zone is not lifted, said of the place's centre on a place's page and of the point elsewhere; the entry's when
 * the curated list holds one.
 */
function zoneSentencesOf(lang: Lang, data: Readonly<Record<string, unknown>>, at: { readonly town: string | null; readonly pageSlug: string | null; readonly centre: boolean }): ZoneSentences {
  const z = BLOCKS_COPY[lang].place.zone;
  const v = isObj(data["zoneVerdict"]) ? data["zoneVerdict"] : null;
  const liftedOn = v === null ? null : str(v["liftedOn"]);
  const plaque = v !== null && isObj(v["plaque"]) ? v["plaque"] : null;
  const entry = zoneEntryOf(data, plaque);
  const where = at.centre && at.town !== null ? fill(z.whereCentre, { place: at.town }) : z.wherePoint;
  const answers = v !== null && ZONE_VERDICTS.has(v["kind"]) && liftedOn === null;
  const boundary = answers ? zoneBoundaryHtml(lang, v, arr(data["zones"]).filter(isObj), where, entry === null) : "";
  const sentence = entry === null ? "" : zoneEntryHtml(lang, entry, liftedOn, at.pageSlug);
  return { boundary, sentence, entry };
}

/** The zone block's question to an assistant, naming the place (or the entry's town), with the note on connecting one. */
function zoneAskHtml(lang: Lang, asked: string | null): string {
  if (asked === null) return "";
  const q = esc(fill(BLOCKS_COPY[lang].place.zone.ask, { place: "\u0000" })).replace("\u0000", nameHtml(asked));
  return `<p class="pcard__ask"><span class="pcard__asklabel">${esc(BLOCKS_COPY[lang].place.ask.label)}:</span> <q class="pcard__q">${q}</q></p>${connectNoteLineHtml(lang, "place")}`;
}

/** A sentence as a note paragraph; nothing for an empty one. */
const noteOf = (html: string): string => (html === "" ? "" : `<p class="pcard__note">${html}</p>`);

/**
 * Today's low-emission-zone block after the cards of a point (today's site's `rulesHtml`): shown when the published
 * boundary answers for the point (inside, in a released area, outside within reach; a lifted zone's boundary is not
 * shown) or the curated list's entry for the point's Gemeinde says something. Its boundary sentence, its entry's
 * sentence, the review date, the question to an assistant and the answer's credits. A read that failed shows nothing,
 * as today's.
 */
function zoneHtml(lang: Lang, r: BlockRead | null, town: string | null, pageSlug: string | null, centre: boolean): string {
  if (r === null || !isObj(r.data)) return "";
  const { boundary, sentence, entry } = zoneSentencesOf(lang, r.data, { town, pageSlug, centre });
  if (boundary === "" && sentence === "") return "";
  const z = BLOCKS_COPY[lang].place.zone;
  const reviewed = str(r.data["reviewedOn"]);
  const reviewedHtml = reviewed === null ? "" : note(fill(z.reviewed, { d: calendarDay(reviewed, lang) }));
  return (
    `<aside class="place__rules" aria-labelledby="place-rules-t"><h3 class="place__rulestitle" id="place-rules-t">${esc(z.head)}</h3>` +
    noteOf(boundary) +
    noteOf(sentence) +
    reviewedHtml +
    zoneAskHtml(lang, town ?? entry?.name ?? null) +
    `<footer class="place__rulessrc">${footOf(lang, r)}</footer></aside>`
  );
}

function quietHtml(lang: Lang, r: BlockRead | null, now: Date): string {
  // a card is shown or quiet, never both: with the road forecast the warnings card stands and says the all-clear itself
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["warnings"]) || r.data["warnings"].length > 0 || roadForecastHtml(lang, r.data, now) !== "") return "";
  const c = BLOCKS_COPY[lang].place;
  return (
    `<div class="place__clear"><p class="place__clearlead"><span aria-hidden="true">✓</span> <strong>${esc(c.clearLead)}</strong></p>` +
    `<ul class="place__clearlist"><li><span class="pcard__icon" aria-hidden="true">⛈</span> <strong>${esc(c.title.warnings)}</strong> — ${esc(c.warnings.clear)}</li></ul>${staleHtml(lang, r, now)}` +
    `<footer class="place__clearsrc" id="pcard-warnings-sources">${footOf(lang, r)}</footer></div>`
  );
}

/**
 * #1177/#1176 (owner 2026-11-05, decision 1), prod 0.11.7's `CARDS_OPEN`: on a phone a place's cards after the first stand
 * as their head, a legal notice if they carry one (#1040), and one "show" line; the rest of the card is a `.fold` that the
 * wide stylesheet opens from 601 px up with no script, and the whole card stays in the HTML (a crawler reads every row).
 * On a station page ({@link STATION_CARDS_OPEN}) the station's own block stands first and open, so every card of its area folds.
 */
export const CARDS_OPEN = 1;
export const STATION_CARDS_OPEN = 0;

const NOTICE = /<p class="[^"]*\bpcard__notice\b[^"]*"[^>]*>[\s\S]*?<\/p>/gu;

/**
 * A card after its head folded (the digest's `foldAround`). Data-steward ruling FS-2026-11-06: the card's credit lines fold
 * WITH its data in the same `<details>` (FS1); the summary names every publisher of those lines (FS3); when some of the
 * card's data stands outside the fold (its "attention" state, or the Ampel's link to it) the lines the sources component
 * keeps in view (`mustShow`) are lifted out under the fold (FS4); a line of a class the ruling did not read always is
 * (FS8). The fuel card, and any card carrying a Tankerkönig price line, never folds (FS5).
 */
export function foldCard(lang: Lang, id: PlaceCardId, title: string, html: string, outside: boolean): string {
  if (id === "fuel" || html.includes("credit--fuel")) return html;
  const head = html.indexOf("</header>");
  const end = html.lastIndexOf("</article>");
  if (!html.startsWith("<article") || head < 0 || end < head) return html;
  const top = html.slice(0, head + "</header>".length);
  const notices: string[] = [];
  const body = html.slice(top.length, end).replace(NOTICE, (n) => {
    notices.push(n);
    return "";
  });
  const { rest, lifted } = liftCredits(body, (b) => unruledCredit(b) || (outside && mustShow(b)));
  const label = esc(fill(PAGE_HEAD_COPY[lang].showCounted, { x: title }));
  const foot = lifted === "" ? "" : `<footer class="pcard__foot">${lifted}</footer>`;
  return `${top}${notices.join("")}<details class="fold pcard__fold"><summary class="fold__summary">${foldSummaryHtml(lang, label, body)}</summary>${rest}</details>${foot}</article>`;
}

// ---------------------------------------------------------------- the set

export type PlaceCardsOptions = {
  /** The place's name, for the heading and the Ampel. */
  readonly label: string;
  /** The place page's slug: the heading's link and the fuel fragment's place; null for a point (an exit). */
  readonly slug: string | null;
  readonly now: Date;
  /**
   * viafrei-web#103: the fuel card's body already read for this answer (a picked postcode's or district's island
   * cards, which carry their prices as the digest's do), in place of the slot the page's script fills by `slug`;
   * `""` leaves the card out (no station around the point). Absent: the slot.
   */
  readonly fuel?: string;
  /**
   * A point's cards (`slug` null): the page of the Gemeinde the point lies in, linked as the digest's point cards link
   * it (`place__page`, the digest's place-tiles.ts `page` when the point has an ags). The page's one script reads the
   * fuel card's prices for that place by this link, so without it a point's fuel card can only say it failed.
   */
  readonly pageSlug?: string;
  /** A charging site's own page: the site, left out of the charging card (the main app's `withoutOwnCharging`). */
  readonly ownCharging?: OwnSite;
  /** #1081: a place page's charging filter and the circle it filters (`PlaceChargingFilter`); absent: the card has no bar. */
  readonly chargingFilter?: PlaceChargingFilter;
  /** #1084: a station's own page: its slug, whose stop the stations card marks as this page ("dieser Bahnhof"). */
  readonly ownStation?: string;
  /** A point's cards: the name of the Gemeinde they resolved to, which the zone block asks about (today's `cards.place.name`). */
  readonly town?: string;
  /**
   * The held station catalogue (`stationLinksOf`): the stations card links a stop's station page only against it, and
   * credits the OpenStreetMap match of a page it decided. Absent or null: the stops are named, not linked.
   */
  readonly stations?: BlockRead | null;
  /** How many cards stand open before the rest fold on a phone: {@link CARDS_OPEN}, or a station page's {@link STATION_CARDS_OPEN}. */
  readonly open?: number;
  /** #1070: the position lay outside Germany near its border; these are its nearest German town's cards, that far away. */
  readonly outside?: PlaceOutside;
};

/** #1070: the nearest German town of a position outside Germany, and how far it lies. */
export type PlaceOutside = { readonly place: string; readonly metres: number };

/** #1070: the honest line over a border position's cards ("Außerhalb Deutschlands — nächster deutscher Ort: Kehl, 4 km"). */
export function outsideHtml(lang: Lang, o: PlaceOutside): string {
  const lead = esc(t(lang, "place.outsideLead", { place: "\u0000", d: distanceText(lang, o.metres) })).replace("\u0000", nameHtml(o.place));
  return `<div class="place__outside"><p class="place__outside-lead"><strong>${lead}</strong></p></div>`;
}

/**
 * The whole set in the digest's root (`<section class="place" id="place-cards">`, the shape the place page and the
 * around block of an object page embed): the heading, the Ampel, then each card in the main app's order.
 */
export function renderPlaceCards(lang: Lang, reads: PlaceCardReads, o: PlaceCardsOptions): string {
  const c = BLOCKS_COPY[lang].place;
  // the main app's two headings: a place's own cards ("Für Köln"), or the cards near a point ("In der Nähe von A2 …")
  const heading = esc(fill(o.slug === null ? c.headingNear : c.heading, { place: "\u0000" })).replace("\u0000", nameHtml(o.label));
  const page = o.slug ?? o.pageSlug ?? null;
  const share = page === null ? "" : `<p class="place__share"><a class="place__page" href="${esc(placePath(lang, page))}">${esc(c.pageLink)}</a></p>`;
  // #1088 AC 3: each card's head names the place it was read for (on a point's cards, the Gemeinde's page links it)
  const chipHref = o.slug !== null ? "#place" : o.pageSlug === undefined ? null : placePath(lang, o.pageSlug);
  // prod 0.11.7 (#645): the hydrogen stations ride on the fuel card, beside its person-gated prices
  const h2 = hydrogenHtml(lang, reads.hydrogen ?? null, reads.at ?? null);
  const cards: Record<PlaceCardId, () => string> = {
    warnings: () => warningsCard(lang, reads.weather, o.now),
    stations: () => stationsCard(lang, reads.stops, o.now, o.stations, o.ownStation ?? null, reads.sharing ?? null),
    fuel: () => (o.fuel === undefined ? fuelFrame(lang, h2) : o.fuel === "" ? "" : cardHtml("fuel", c.title.fuel, o.fuel + h2)),
    parking: () => parkingCard(lang, "parking", reads.parking, PLACE_RINGS_M.parking, o.now, reads.nearby, reads.at ?? null, reads.bays ?? null),
    // a point's rows are not its Gemeinde's: only a place's own cards link their rows to its German page
    roads: () => roadsCard(lang, reads.roads, o.now, o.slug, reads.at ?? null),
    motorways: () => motorwaysCard(lang, reads.nearby, o.now, reads.roads, o.slug),
    lorry: () => parkingCard(lang, "lorry", reads.lorry, PLACE_RINGS_M.lorry, o.now, null, reads.at ?? null),
    charging: () => chargingCard(lang, reads.charging, o.now, o.ownCharging ?? null, o.chargingFilter),
    groceries: () => needCard(lang, "groceries", reads.nearby, o.now),
    health: () => needCard(lang, "health", reads.nearby, o.now),
    money: () => needCard(lang, "money", reads.nearby, o.now),
    food: () => needCard(lang, "food", reads.nearby, o.now),
    lodging: () => needCard(lang, "lodging", reads.nearby, o.now),
    garage: () => needCard(lang, "garage", reads.nearby, o.now),
    police: () => needCard(lang, "police", reads.nearby, o.now),
    toilets: () => needCard(lang, "toilets", reads.nearby, o.now),
    neighbours: () => (reads.neighbours === undefined ? "" : neighboursCard(lang, reads.neighbours, o.now)),
    speed: () => speedCard(lang, reads.speed, o.now),
  };
  const ampel = placeAmpelHtml(lang, o.label, reads.roads, reads.weather, o.now, reads.at ?? null, placeMapMarks(lang, reads, o));
  const open = o.open ?? CARDS_OPEN;
  let shown = 0;
  const jumps: { id: PlaceCardId; title: string; html: string }[] = [];
  const body = PLACE_CARD_ORDER.map((id) => {
    const html = withFresh(withPlaceChip(lang, id, cards[id](), o.label, chipHref), cardFreshHtml(lang, id, reads, o.now)).replace(ASK_SLOT, () => cardAskHtml(lang, id, o.label));
    if (!html.startsWith("<article")) return html;
    jumps.push({ id, title: c.title[id], html });
    shown += 1;
    if (shown <= open) return html;
    // the card's data stands outside its fold when it asks for attention, the Ampel links a reason to it, it carries a
    // badge (a line's, a stop's), or its count stands in the first block's jump links (FS4)
    const outside = html.startsWith(`<article class="pcard pcard--attention"`) || ampel.includes(`href="#pcard-${id}"`) || html.includes('class="pcard__badge') || (o.slug !== null && (rowsCountOf(html) ?? 0) > 0);
    return foldCard(lang, id, c.title[id], html, outside);
  }).join("");
  return (
    `<section class="place" id="place-cards" aria-labelledby="place-title">${o.slug === null ? "" : placeFirstHtml(lang, ampel, reads.roads, jumps, o.now, reads.at ?? null)}<h2 class="place__title" id="place-title">${heading}</h2>${o.outside === undefined ? "" : outsideHtml(lang, o.outside)}${share}` +
    ampel +
    (body === "" ? "" : `<div class="place__cards">${body}</div>`) +
    placeZoneHtml(lang, reads, o, page) +
    quietHtml(lang, reads.weather, o.now) +
    `</section>`
  );
}

/** A family the place map may draw a mark of (R1, R2, R5): never OpenStreetMap's or a register the ruling keeps off the map, never a share-alike database's. */
function drawable(r: BlockRead, family: string | null): family is string {
  if (family === null || family === "" || /^osm|^tuc_|^lorry_(sevas|ivm)/u.test(family)) return false;
  return !r.meta.attribution.some((a) => a.family === family && a.shareAlike === true);
}

/** The static timetable's family: a stop's position on the map is its (CC BY 4.0); no delay colours it (R2, M6). */
const TIMETABLE_FAMILY = "delfi_static";

/**
 * Every mark the place map may draw (prod 0.11.7's `placeMapMarks`, M35), before its cap: the road rows of the roads
 * card and Autobahn GmbH's of the motorways card, the parking and lorry sites, the chargers and the stops the cards
 * list, each under the anchor its card gave it. Only rows the cards show (R4), only those `drawable` (R1, R2, R5), and
 * never a reading the terms withhold (`termsRequired`). A site, a charger and a stop are drawn in their presence only.
 */
function placeMapMarks(lang: Lang, reads: PlaceCardReads, o: PlaceCardsOptions): readonly PlaceMapMark[] {
  const c = BLOCKS_COPY[lang].place;
  const out: PlaceMapMark[] = [];
  const titled = (word: string, name: string | null): string => (name === null || name.trim() === "" ? esc(word) : `${esc(word)} · ${svgNameHtml(name)}`);
  const roads = reads.roads;
  const split = roadRowsOf(roads, reads.at ?? null);
  if (roads !== null && split !== null) {
    for (const [card, rows] of [["roads", split.listed], ["motorways", split.motorways]] as const) {
      for (const x of rows) {
        const m = roadMark(lang, x.s, x.anchor, card, roads);
        if (m !== null) out.push(m);
      }
    }
  }
  for (const id of ["parking", "lorry"] as const) {
    const r = id === "parking" ? reads.parking : reads.lorry;
    if (r === null || !Array.isArray(r.data)) continue;
    const rows = parkingRowsOf(id, r, id === "parking" ? reads.nearby : null).shown?.rows ?? [];
    rows.forEach((x, k) => {
      const at = pointAt(x);
      const family = str(x["sourceFamily"]);
      if (at === null || x["termsRequired"] === true || !drawable(r, family)) return;
      out.push({ kind: "parking", card: id, state: "neutral", at, anchor: `${id}-r${String(k)}`, titleHtml: titled(c.title[id], str(x["name"])), word: c.title[id], family, read: r });
    });
  }
  const ch = reads.charging;
  if (ch !== null && Array.isArray(ch.data)) {
    const kept = withinRing(withoutOwnSite(ch.data.filter(isObj), o.ownCharging ?? null), PLACE_SHOWN)?.rows ?? [];
    chargingItems(lang, kept, o.now).order.forEach((x, k) => {
      const at = pointAt(x);
      const family = str(x["sourceFamily"]);
      if (at === null || !drawable(ch, family)) return;
      out.push({ kind: "charging", card: "charging", state: "neutral", at, anchor: `charging-r${String(k)}`, titleHtml: titled(c.title.charging, str(x["name"]) ?? str(x["operator"])), word: c.title.charging, family, read: ch });
    });
  }
  const st = reads.stops;
  if (st !== null && isObj(st.data) && Array.isArray(st.data["stops"]) && drawable(st, TIMETABLE_FAMILY) && st.meta.attribution.some((a) => a.family === TIMETABLE_FAMILY)) {
    st.data["stops"]
      .filter(isObj)
      .filter((x) => (num(x["distanceM"]) ?? Infinity) <= PLACE_RINGS_M.stops)
      .forEach((x, k) => {
        const at = pointAt(x);
        if (at === null) return;
        out.push({ kind: "station", card: "stations", state: "neutral", at, anchor: `stations-r${String(k)}`, titleHtml: titled(c.title.stations, str(x["name"])), word: c.title.stations, family: TIMETABLE_FAMILY, read: st });
      });
  }
  return out;
}

/** The radius a card answers from, for its chip (a card read in a ring of its own); null: no ring is named. */
const CHIP_RING_M: Partial<Record<PlaceCardId, number>> = { roads: PLACE_RINGS_M.roads, stations: PLACE_RINGS_M.stops, parking: PLACE_RINGS_M.parking, lorry: PLACE_RINGS_M.lorry, charging: PLACE_RINGS_M.charging, speed: PLACE_RINGS_M.speed };

/**
 * #1088 AC 3 (the main app's `placeChip`): the chip in a card's head, the place the card was computed for and, where the
 * card answers from a ring, its radius ("Köln · 5 km"), so a card seen alone still says what it is for. It links the
 * place headline on a place's cards, the Gemeinde's page on a point's, and is plain text with no page to name.
 */
export function placeChipHtml(lang: Lang, id: PlaceCardId, at: string, href: string | null): string {
  const ring = CHIP_RING_M[id];
  const inner = `<span class="pcard__atname" translate="no">${esc(at)}</span>${ring === undefined ? "" : ` · ${esc(distanceText(lang, ring))}`}`;
  return href === null ? `<span class="pcard__at">${inner}</span>` : `<a class="pcard__at" href="${esc(href)}">${inner}</a>`;
}

/**
 * owner 2026-10-27 (the digest's place-tiles `card()`): the freshness sign in a card's head — the Stand of the read it
 * shows, live or stale, with the empty age the page's script writes; the fuel card's prices are read when a person asks,
 * so its sign says so instead of a clock. Reference data no polled feed reads (OpenStreetMap's everyday needs, the
 * gazetteer's neighbours) carries none, nor a card whose read failed (it says so itself).
 */
function cardFreshHtml(lang: Lang, id: PlaceCardId, reads: PlaceCardReads, now: Date): string {
  if (id === "fuel") return `<span class="fresh fresh--live"><span class="fresh__w">${esc(BLOCKS_COPY[lang].mw.panels.onAsk)}</span></span>`;
  const read: Partial<Record<PlaceCardId, BlockRead | null | undefined>> = {
    warnings: reads.weather,
    stations: reads.stops,
    parking: reads.parking,
    roads: reads.roads,
    motorways: reads.nearby,
    lorry: reads.lorry,
    charging: reads.charging,
    speed: reads.speed,
  };
  const r = read[id];
  // a kept answer past its life says so in the card's body (`staleHtml`), once
  return r === null || r === undefined || r.stale ? "" : freshHtml(lang, r, now);
}

/** A card with its sign at the end of its head, after the chip; "" stays "". */
function withFresh(html: string, fresh: string): string {
  const end = html.indexOf("</header>");
  if (fresh === "" || !html.startsWith("<article") || end < 0) return html;
  return html.slice(0, end) + fresh + html.slice(end);
}

/** A card with its chip at the end of its head; "" stays "". */
function withPlaceChip(lang: Lang, id: PlaceCardId, html: string, at: string, href: string | null): string {
  const end = html.indexOf("</header>");
  if (!html.startsWith("<article") || end < 0) return html;
  return html.slice(0, end) + placeChipHtml(lang, id, at, href) + html.slice(end);
}

/**
 * The zone block of a set (none when the zone was not asked): a place's page asks it of the place's centre, under the
 * place's name; a point's area of the point, under its Gemeinde's name.
 */
function placeZoneHtml(lang: Lang, reads: PlaceCardReads, o: PlaceCardsOptions, page: string | null): string {
  if (reads.zone === undefined) return "";
  const centre = o.slug !== null;
  const town = centre ? o.label : (o.town ?? null);
  return zoneHtml(lang, reads.zone, town, page, centre);
}

/** The newest instant of the reads (the page is written at it), or `fallback` when none answered. */
export function placeCardsNow(reads: PlaceCardReads, fallback: Date): Date {
  const all = blockReads(reads).filter((x): x is BlockRead => x !== null && x !== undefined);
  return all.length === 0 ? fallback : new Date(Math.max(...all.map((x) => atOf(x).getTime())));
}

/** The Gemeinde a point's cards resolve to: its name and its place page's slug (`gemeindeOf`). */
export type PointGemeinde = { readonly label: string; readonly slug: string };

/**
 * The cards around a point as an object page's area (a station's, a charging site's, an exit's, a picked postcode's):
 * every card read at `at`, rendered under `label`; the area's error when no read answered at all (nothing to show, no
 * credit). Today's cards of a point (today's site's `pt:` cards) also carry the neighbouring towns and the
 * low-emission zone: both are asked once the point's Gemeinde is known — the towns around that Gemeinde, the zone at
 * the point with the curated entry of that Gemeinde — beside the cards' own reads.
 */
export async function placeCardsArea(
  cache: ApiCache,
  lang: Lang,
  at: string,
  label: string,
  o: {
    readonly timeoutMs?: number;
    readonly now?: Date;
    readonly fuel?: string | Promise<string>;
    readonly place?: Promise<PointGemeinde | null> | PointGemeinde | null;
    readonly ownCharging?: OwnSite;
    /** #1084: a station's own page (its slug), marked in the stations card. */
    readonly ownStation?: string;
    /** The cards already read by the caller (the charging page's bundled read, `readPlaceCardsBundle`): nothing is read here. */
    readonly reads?: PlaceCardReads;
    /** How many cards stand open before the rest fold (`PlaceCardsOptions.open`). */
    readonly open?: number;
    /** #1070: the position lay outside Germany; its nearest German town (`PlaceCardsOptions.outside`). */
    readonly outside?: PlaceOutside;
    /** #1081: the charging filter the page's address names (a station's page): the charging card's bar and choice. */
    readonly chargingFilter?: ChargingFilter;
  } = {},
): Promise<ObjectArea> {
  const t = o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs };
  // the point's Gemeinde beside the cards' reads: the link by which the page's script reads the fuel card's prices, the
  // place whose neighbouring towns are listed and whose zone entry is read. `place`: the caller's own `describeLocation`
  // read of the same point (a station's, a charging site's), so the point is described once per page, or null for none;
  // else read here (a page's own point is kept, `SITE_CACHE_RULES`).
  const place = Promise.resolve(o.place === undefined ? gemeindeOfPoint(cache, lang, at, { ...t, nearest: true }) : o.place);
  const singleReads = async (): Promise<PlaceCardReads> => {
    const aroundPoint = place.then((g) =>
      Promise.all([g === null ? Promise.resolve(undefined) : readBlock(cache, lang, NEIGHBOURS_PATH, { placeId: g.slug }, t), readBlock(cache, lang, ZONE_PATH, zoneQuery(at, g?.label ?? null), t)]),
    );
    const [cardReads, [neighbours, zone]] = await Promise.all([readPlaceCards(cache, lang, at, t), aroundPoint]);
    return { ...cardReads, ...(neighbours === undefined ? {} : { neighbours }), zone };
  };
  const evReads = o.chargingFilter === undefined ? Promise.resolve(null) : placeChargingReads(cache, lang, at, o.chargingFilter, t);
  const [reads, fuel, g, ev] = await Promise.all([
    o.reads ?? singleReads(),
    o.fuel,
    place,
    evReads,
  ]);
  // no card answered inside the deadline (a 5xx, a refusal, the deadline): the loading state, asked again by the page
  if (blockReads(reads).every((x) => x === null || x === undefined)) return { kind: "loading", html: areaLoading(lang) };
  const stations = await stationLinksOf(cache, reads.stops, o.timeoutMs);
  return {
    kind: "ok",
    html: renderPlaceCards(lang, reads, { label, slug: null, now: placeCardsNow(reads, o.now ?? new Date()), ...(o.chargingFilter === undefined ? {} : { chargingFilter: placeChargingFilter(o.chargingFilter, reads.charging, ev) }), ...(o.open === undefined ? {} : { open: o.open }), ...(o.outside === undefined ? {} : { outside: o.outside }), ...(stations === undefined ? {} : { stations }), ...(fuel === undefined ? {} : { fuel }), ...(g === null ? {} : { pageSlug: g.slug, town: g.label }), ...(o.ownCharging === undefined ? {} : { ownCharging: o.ownCharging }), ...(o.ownStation === undefined ? {} : { ownStation: o.ownStation }) }),
  };
}
