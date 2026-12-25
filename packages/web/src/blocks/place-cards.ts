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
import { limitsUnsaidHtml } from "./work-facts.js";
import { creditTextOf, isWarningsFamily } from "../site/summary-credit.js";
import { nearbyStrategies, NO_STRATEGIES, strategiesHtml, strategyFamilies } from "./motorway-strategies.js";
import { packed } from "../lib/card-pack.js";
import { hasRows, PAGE_ROWS, pagedRows } from "../lib/card-rows.js";
import { amenitiesHtml, amenityChipsHtml } from "./parking-amenities.js";
import { foldRoadSites, siteSituation } from "../lib/road-sites.js";
import { isKvbUnit, kvbUnitLabel } from "../lib/kvb-units.js";
import { junctionNameHtml } from "./junction-name.js";
import { ROAD_FORECAST_READ } from "../api/trim.js";
import { offersCard, PLACE_CARDS_PATH, type NewPlaceCardKey, type PlaceCardKey } from "../api/place-cards.js";
import { metaOf, standOf } from "../home/germany-now.js";
import { readSetting, SETTINGS } from "../lib/settings.js";
import { alwaysShownText, esc, foldSummaryHtml, foldWhole, jumpLinks, liftCredits, PAGE_HEAD_COPY, pageLinesHtml, pageSourcesHtml, raw, SECTION_ROWS, sourcesOfTexts, statusLine, topItems, unruledCredit, type JumpLink, type StatusLamp, type TopItem } from "@viafrei/design";
import { whenOfRow } from "./motorway-first.js";
import { englishOf, germanFoldHtml, hazardWord } from "./weather-words.js";
import { sectionNameHtml } from "./junction-name.js";
import type { ApiCache, TellDeadline } from "../api/cache.js";
import { withDeadline } from "../lib/fill.js";
import { pathFor, type Lang } from "../site/pages.js";
import { motorwayExitPath, motorwayPath } from "../site/motorways.js";
import { exitSlug } from "../site/slug.js";
import { isPlaceSlug, placePath } from "../site/places.js";
import { isStationSlug, stationPath } from "../site/stations.js";
import { DWD_WARNINGS_FAMILY, atOf, instant, shownOccupancy, sourceNameOf, berlinDayOf, berlinWhen, contextOf, creditedFamilies, lacksSources, creditsOf, mustShow, oldWarningsOf, oldWarningsReason, readBlock, sourcesFoot, speedRowsOn, staleHtml, staleSourcesHtml, lampOn, oldLampsOf, withRows, type BlockRead, readAt } from "./common.js";
import { BLOCKS_COPY, fill, plural, pluralWith, type Plural } from "./copy.js";
import { freshHtml, warningsFreshHtml } from "./motorway-card.js";
import { departuresOf, departuresTable, modeChipsHtml } from "./departures.js";
import { closureIdle, entryHtml, familiesOfSituation, greenText, lampedNow, messageAnchor, messageTextHtml, rowNow, sourcesOfSituation, translatedNoteHtml, publishedHeadline, whatText, type Situation } from "./entry.js";
import { distanceText, gemeindeOfPoint } from "./place-fuel.js";
import { CHARGING_CARD_LIMIT, CHARGING_CARD_RADIUS_M, CHARGING_LIST_PATH, chargingBlockHtml, chargingCardQuery, chargingMapPart, ENDED_SOURCE_YIELD_M, siteOf, tallyOf, type Site } from "./charging-page.js";
import { energyPath } from "../site/energy.js";
import { chargingApiQueryOf, chargingFilterBarHtml, chargingFilterSummaryHtml, chargingNoMatchHtml, chargingSummaryHtml, chargingViewOf, isChargingFiltered, type ChargingFilter } from "./charging-filter-bar.js";
import { areaLoading, type ObjectArea } from "../lib/object-area.js";
import { connectNoteLineHtml } from "../lib/connect-note.js";
import { calendarDay, TAGS } from "../lib/dates.js";
import { mapPart } from "./map-app.js";
import { placePunctualityOf, punctualityCredits, punctualityLeadHtml, readPlacePunctuality, type PlacePunctuality } from "./place-punctuality.js";
import { listFormat, numberFormat } from "../lib/intl-formats.js";
import { creditsFor, nearChargerFamilies, nearSourceHtml, offerHtml, placeChargerHtml, placeNearHtml } from "./motorway-layers.js";
import { ADAPTER_LICENCE, creditLine } from "../home/tiles-render.js";
import type { Attribution } from "../home/germany-now.js";
import { coachParkingFactsOf, parkingTimesText, streetParkingFactsOf } from "../lib/parking-context.js";
import { OSM_NAMED_TWIN_M, OSM_SAME_SITE_M, OSM_TWIN_M, sameParkingName } from "../lib/parking-names.js";
import { apiLangOf, apiTextLangOf } from "../api/client.js";
import { OSM_STATION_FAMILY, osmDecidedSlugsOf, osmStationNoticeHtml } from "./osm-station-notice.js";
import { readStationIndex } from "./station-index.js";
import { sidGateHtml } from "../lib/sid.js";
import { departuresFold, lastPlannedOf } from "../lib/card-more.js";
import { placeMapHtml, roadMark, svgNameHtml, type PlaceMapMark } from "./place-map.js";
import { placeLorry, type PlaceLorry } from "./place-lorry.js";
import { sharingHtml } from "./place-sharing.js";
import { statingFamilies } from "./road-statements.js";
import { listDateHtml, quoteHtml } from "./context-block.js";
import { cityTrafficHtml } from "./city-traffic.js";
import { roadContextHtml } from "./road-context.js";
import { coachesHtml } from "./coach-departures.js";
import { forecastFamilies, forecastHtml } from "./parking-forecast.js";
import { stopAlertsHtml } from "./place-alerts.js";
import { ownPageOf, speedFactsHtml, speedNotesHtml } from "./speed-facts.js";
import { checkDays, checkedDirection, checkPlace, heldPast, oldListOf, readTownMore, readTownSpeed, townFold, type TownMoreAsk, townPartRows, townSizes, townSpeedRows, withTownRead } from "./speed-town.js";
import { t } from "../i18n/index.js";
import { showsOriginal } from "../i18n/original.js";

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
export const PR_FAMILY = "park_nrw_pr";
/** The API's id of the database, and the register's (`mobilithek_` before it), which an answer may name too. */
const PR_FAMILIES: ReadonlySet<unknown> = new Set([PR_FAMILY, `mobilithek_${PR_FAMILY}`]);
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

/** The reads themselves, without the point they were read at. */
const blockReads = (reads: PlaceCardReads): readonly (BlockRead | null | undefined)[] => Object.entries(reads).flatMap(([k, v]) => (k === "at" || k === "townRead" ? [] : [v as BlockRead | null | undefined]));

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
  /** The town's official list by its municipality key (`readTownSpeed`): undefined when not asked (no key), null when it failed. */
  readonly speedTown?: BlockRead | null;
  /** The disabled-badge bays around the point (`listParkingBays`, kind disabled): the parking card's block of them. */
  readonly bays?: BlockRead | null;
  readonly neighbours?: BlockRead | null;
  /**
   * The city's measured traffic, the road context and the coaches around the point (`NEW_PLACE_CARDS`), from the bundle
   * alone: undefined when the API does not offer them or they were not asked (their blocks are absent), null when the
   * read failed (the block says so).
   */
  readonly cityTraffic?: BlockRead | null;
  readonly roadContext?: BlockRead | null;
  readonly coaches?: BlockRead | null;
  /**
   * The low-emission zone at the point (`getDrivingRules`, topic lez): the published boundary there and the curated
   * list's entry for the point's Gemeinde. Undefined: not asked (a place page's cards).
   */
  readonly zone?: BlockRead | null;
  /**
   * The public transport card's region lead (`listTransitDisruptions` at the place's Kreis and its Land, read side by
   * side within the cards' deadline): undefined when not asked (no official key), null when a read failed.
   */
  readonly punctKreis?: BlockRead | null;
  readonly punctLand?: BlockRead | null;
  /**
   * An object page's cards read with its Gemeinde's place-page bundle (`readObjectCardsBundle`): the town (its name,
   * its place-page slug, its card point) and the cards shown as its own, under its chip, their rows placed from its point.
   */
  readonly townRead?: { readonly label: string; readonly slug: string; readonly at: Point; readonly ids: readonly PlaceCardId[] };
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
export function readBays(cache: ApiCache, lang: Lang, at: string, t: { readonly timeoutMs?: number; readonly signal?: AbortSignal } = {}): Promise<BlockRead | null> {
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
export const SPEED_CELL_DEG = SETTINGS.speedCellMillideg / 1000;
/** At least the cell's half diagonal, rounded up: 0.01 degrees of latitude (1.11 km) and of longitude at 47 degrees north (0.76 km) by default; checked at boot (`cellHalfDiagonalM`). */
export const SPEED_CELL_MARGIN_M = SETTINGS.speedCellMarginM;

/** The centre of the grid cell of `deg` degrees that `at` lies in. */
export function cellCentreOf(at: Point, deg: number): Point {
  const centre = (v: number): number => Number(((Math.floor(v / deg) + 0.5) * deg).toFixed(4));
  return { lat: centre(at.lat), lon: centre(at.lon) };
}
const atText = (p: Point): string => `${String(p.lat)},${String(p.lon)}`;

/** {@link speedCellOf} of a "lat,lon" text; the text itself when it is no point. */
export function speedCellAt(at: string): string {
  const [lat, lon] = at.split(",").map(Number);
  return lat === undefined || lon === undefined || !Number.isFinite(lat) || !Number.isFinite(lon) ? at : speedCellOf({ lat, lon });
}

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
export const LORRY_CELL_DEG = SETTINGS.lorryCellMillideg / 1000;
/** At least the cell's half diagonal, rounded up: 2.78 km of latitude and 1.90 km of longitude at 47 degrees north for 0.05 degrees; checked at boot (`cellHalfDiagonalM`). */
export const LORRY_CELL_MARGIN_M = SETTINGS.lorryCellMarginM;
export const LORRY_CELL_LIMIT = SETTINGS.lorryCellLimit;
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
async function readLorryKind(cache: ApiCache, lang: Lang, at: string, kind: (typeof LORRY_KINDS)[number], t: { readonly timeoutMs?: number; readonly signal?: AbortSignal }): Promise<BlockRead | null> {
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
export async function readLorry(cache: ApiCache, lang: Lang, at: string, t: { readonly timeoutMs?: number; readonly signal?: AbortSignal } = {}): Promise<BlockRead | null> {
  const [a, b] = await Promise.all(LORRY_KINDS.map((kind) => readLorryKind(cache, lang, at, kind, t)));
  return mergedRows(a ?? null, b ?? null);
}

/**
 * The speed read of the cell `at` lies in, with only the rows within the card's ring of `at`. The API orders a block
 * by kind and street, not by distance, so a block the cell's answer filled to its limit may have left out a row within
 * the point's ring; then, or when a row has no location, the point is read as before (its own ring and limit).
 */
export async function readSpeedCell(cache: ApiCache, lang: Lang, at: string, t: { readonly timeoutMs?: number; readonly signal?: AbortSignal } = {}): Promise<BlockRead | null> {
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
export async function readPlaceCards(cache: ApiCache, lang: Lang, at: string, o: { readonly timeoutMs?: number; readonly placeId?: string; readonly placeName?: string; readonly signal?: AbortSignal } = {}): Promise<PlaceCardReads> {
  const t = { ...(o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs }), ...(o.signal === undefined ? {} : { signal: o.signal }) };
  const r = PLACE_RINGS_M;
  const [roads, weather, parking, lorry, charging, nearby, stops, speed, bays, neighbours] = await Promise.all([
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
  ]);
  const [lat, lon] = at.split(",").map(Number);
  const point = lat === undefined || lon === undefined || !Number.isFinite(lat) || !Number.isFinite(lon) ? {} : { at: { lat, lon } };
  return { ...point, roads, weather, parking, lorry, charging, nearby, stops, speed, bays, ...(neighbours === undefined ? {} : { neighbours }) };
}

/**
 * Whether the place, charging and station pages read their cards in one bundled read (`readPlaceCardsBundle`) or one read per
 * card (`readPlaceCards`, the zone and the neighbouring towns beside it): `WEB_PLACE_CARDS_BUNDLE`, on by default; 0
 * is the rollback to the single reads, a setting, no release.
 */
export const PLACE_CARDS_BUNDLE = SETTINGS.placeCardsBundle === 1;
/**
 * What the stations card asks beside the departures (`listStopBoards` include), as the bundle's stops card asks it:
 * each stop's lifts and escalators, and its step-free survey (Release B).
 */
export const STOP_BOARD_INCLUDE = "facilities,survey";
/**
 * The API permits a bundled read holds at the site key's admission (`WEB_PLACE_CARDS_BUNDLE_PERMITS`, the API's
 * `cards_inflight` share): the site's limiter counts them, so its calls in flight never ask the key for more than its
 * share (`VIAFREI_API_MAX_IN_FLIGHT`).
 */
export const PLACE_CARDS_BUNDLE_PERMITS = SETTINGS.placeCardsBundlePermits;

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
/**
 * A card's meta with the bundle's notes of the families it credits that its own `notesByFamily` does not state (the
 * card's own note wins), so each prints beside its family's credit (`creditLine`). Never when the card splits no note
 * by family yet carries notes of its own: those print once after its credits (`looseNotes`), which a family's note
 * would silence.
 */
export function withBundleNotes(meta: Readonly<Record<string, unknown>>, bundle: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> {
  const own = isObj(meta["notesByFamily"]) ? meta["notesByFamily"] : {};
  const notes = isObj(meta["notes"]) ? meta["notes"] : {};
  const loose = arr(notes["condition"]).length + arr(notes["purpose"]).length > 0;
  if (Object.keys(own).length === 0 && loose) return meta;
  const credited = arr(meta["attribution"]).filter(isObj).map((a) => str(a["family"])).filter((f): f is string => f !== null);
  const add = Object.fromEntries(credited.filter((f) => own[f] === undefined && isObj(bundle[f])).map((f) => [f, bundle[f]]));
  return Object.keys(add).length === 0 ? meta : { ...meta, notesByFamily: { ...own, ...add } };
}

/**
 * `tell`: the call tells the API its deadline, so the cards that are ready arrive inside it (`CachedReadOptions.tell`).
 * `first`: the bundle is the answer's own read, so it starts with the pages' own reads (`CachedReadOptions.first`).
 */
export async function readPlaceCardsBundle(
  cache: ApiCache,
  lang: Lang,
  at: string,
  o: { readonly timeoutMs?: number; readonly tell?: TellDeadline; readonly first?: boolean; readonly placeId?: string; readonly town?: string | null } = {},
): Promise<PlaceCardReads & { readonly zone: BlockRead | null }> {
  const city = cityOf(o.town);
  const answer = await cache.get<unknown, typeof PLACE_CARDS_PATH>(
    PLACE_CARDS_PATH,
    { at, ...(o.placeId === undefined ? {} : { place: o.placeId }), ...(city === null ? {} : { city }) },
    { apiLang: apiTextLangOf(lang), permits: PLACE_CARDS_BUNDLE_PERMITS, ...(o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs }), ...(o.tell === undefined ? {} : { tell: o.tell }), ...(o.first === true ? { first: true } : {}) },
  );
  const read = answer.state === "fresh" || answer.state === "stale";
  // the bundle's `meta.notesByFamily`: each credited family's licence notes, beside that family's credit line
  const bundleNotes = read && isObj(answer.envelope.meta) && isObj(answer.envelope.meta["notesByFamily"]) ? answer.envelope.meta["notesByFamily"] : {};
  const cardOf = (data: unknown, k: PlaceCardKey | NewPlaceCardKey, heldMs: number, stale: boolean): BlockRead | null => {
    const c = isObj(data) ? data[k] : undefined;
    const e = isObj(c) && c["status"] === 200 ? c["answer"] : undefined;
    if (!isObj(e) || !isObj(e["meta"])) return null;
    const meta = metaOf(withBundleNotes(e["meta"], bundleNotes));
    return meta === null ? null : { data: e["data"], meta, heldMs, stale };
  };
  const card = (k: PlaceCardKey | NewPlaceCardKey): BlockRead | null => {
    if (!read) return null;
    const now = cardOf(answer.envelope.data, k, answer.ageMs, answer.state === "stale");
    const held = answer.parts?.[k];
    // a card this answer failed: its last good answer, stale, while the site may serve it (`partsOf`)
    return now !== null || held === undefined ? now : cardOf({ [k]: held.value }, k, held.ageMs, true);
  };
  // a card the API does not offer is absent, no failure (`offersCard`); nor is one of a bundle that was not read, whose
  // other cards say so
  const offered = <K extends NewPlaceCardKey>(k: K): { readonly [P in K]?: BlockRead | null } => (read && offersCard(answer.envelope.data, k) ? ({ [k]: card(k) } as { readonly [P in K]: BlockRead | null }) : {});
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
    ...offered("cityTraffic"),
    ...offered("roadContext"),
    ...offered("coaches"),
    ...(o.placeId === undefined ? {} : { neighbours: card("neighbours") }),
    zone: card("rules"),
  };
}

/**
 * Owner 2026-12-21 (option A, review rule): an object page (a charging site's, a fuel station's, a station's, a
 * motorway exit's) asks the cards that are the TOWN's by nature exactly as its Gemeinde's place page asks them: the
 * bundle at the Gemeinde's own point (its overview's location), with its slug and name (`slugCardsFromApi`), so every
 * object of one town shares one answer of the API's cache and its in-flight de-duplication. Those cards
 * (`TOWN_CARD_IDS`: the weather warnings, the lorry parks and rest areas, the speed cameras, the neighbouring towns)
 * then render as the town's cards: their chip names the Gemeinde, links its place page and names the town's ring,
 * as on the town page (`PlaceCardReads.townRead`). Every card whose answer is about the POINT stays at the object's
 * point, one read each (`POINT_READS`): the roads (the Ampel's verdict and the motorways card are computed from them),
 * parking and the disabled bays, charging, the nearby read (the motorways card, the everyday needs, the car parks), the
 * stops, and the low-emission zone (its inside/outside verdict and its boundary distance are the point's).
 * `WEB_TOWN_CARDS` 0 is the rollback: the whole bundle at the object's point, as before.
 */
/** Read per request (`readSetting`), so the switch is the process environment's at that moment. */
export const townCardsOn = (): boolean => readSetting("townCards", process.env) === 1;

/** The cards an object page shows as its Gemeinde's (read with the town page's bundle, the town's chip on them). */
export const TOWN_CARD_IDS = ["warnings", "lorry", "speed", "neighbours"] as const satisfies readonly PlaceCardId[];

/** A place overview's named point, "lat,lon" to five places (the place page's cards' `at`); null without a name or a location. */
export function namedPointOf(data: unknown): { readonly name: string; readonly at: string } | null {
  const place = isObj(data) ? data["place"] : null;
  const loc = isObj(place) ? place["location"] : null;
  const name = isObj(place) && typeof place["name"] === "string" ? place["name"].trim() : "";
  if (!isObj(loc) || typeof loc["lat"] !== "number" || typeof loc["lon"] !== "number" || name === "") return null;
  return { name, at: `${loc["lat"].toFixed(5)},${loc["lon"].toFixed(5)}` };
}

/** The Gemeinde's place page's card point by its slug: the same overview read the place page asks (`slugCardsFromApi`); null when it did not answer. */
export async function townPointOf(cache: ApiCache, lang: Lang, slug: string, t: { readonly timeoutMs?: number } = {}): Promise<{ readonly name: string; readonly at: string } | null> {
  const ov = await cache.get<unknown>("/v1/places/{placeId}/overview", { placeId: slug }, { apiLang: apiLangOf(lang), first: true, ...t });
  return ov.state === "fresh" || ov.state === "stale" ? namedPointOf(ov.envelope.data) : null;
}

const pointOf = (at: string): { readonly at?: Point } => {
  const [lat, lon] = at.split(",").map(Number);
  return lat === undefined || lon === undefined || !Number.isFinite(lat) || !Number.isFinite(lon) ? {} : { at: { lat, lon } };
};

/** The point's own cards, each read at `at` as `readPlaceCards` asks it; the zone as the object's single reads ask it (at the point, the Gemeinde's entry). */
async function readPointCards(cache: ApiCache, lang: Lang, at: string, town: string | null, t: { readonly timeoutMs?: number }) {
  const r = PLACE_RINGS_M;
  const [roads, parking, charging, nearby, stops, bays, zone] = await Promise.all([
    readBlock(cache, lang, "/v1/road-conditions", { at, radius_m: r.roads, limit: PLACE_LIMITS.roads }, t),
    readBlock(cache, lang, "/v1/parking-options", { at, radius_m: r.parking, limit: PLACE_LIMITS.parking }, t),
    readBlock(cache, lang, CHARGING_LIST_PATH, chargingCardQuery(at), t),
    readBlock(cache, lang, "/v1/nearby", nearbyQuery(at), t),
    readBlock(cache, lang, "/v1/stop-boards", { at, radius_m: r.stops, include: STOP_BOARD_INCLUDE }, t),
    readBays(cache, lang, at, t),
    readBlock(cache, lang, ZONE_PATH, zoneQuery(at, town), t),
  ]);
  return { roads, parking, charging, nearby, stops, bays, zone };
}

/**
 * An object page's card reads (`townCardsOn`): the town's cards from its Gemeinde's place-page bundle, every point
 * card at its own point. Without a Gemeinde, with the switch off, or when the Gemeinde's overview does not answer, the
 * whole bundle at the object's point, as before. One deadline: the bundle gets what is left of it after the overview.
 */
export async function readObjectCardsBundle(
  cache: ApiCache,
  lang: Lang,
  at: string,
  o: { readonly timeoutMs?: number; readonly tell?: TellDeadline; readonly first?: boolean; readonly placeId?: string; readonly town?: string | null; readonly townCards?: boolean } = {},
): Promise<PlaceCardReads & { readonly zone: BlockRead | null }> {
  if (!(o.townCards ?? townCardsOn()) || o.placeId === undefined) return readPlaceCardsBundle(cache, lang, at, o);
  const t = o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs };
  const endsAt = o.timeoutMs === undefined ? undefined : Date.now() + o.timeoutMs;
  const town = await townPointOf(cache, lang, o.placeId, t);
  const left = endsAt === undefined ? {} : { timeoutMs: Math.max(1, endsAt - Date.now()) };
  // the town's point unknown: today's bundle at the object's point
  if (town === null) return readPlaceCardsBundle(cache, lang, at, { ...o, ...left });
  const [b, p] = await Promise.all([readPlaceCardsBundle(cache, lang, town.at, { ...left, ...(o.tell === undefined ? {} : { tell: o.tell }), ...(o.first === true ? { first: true } : {}), placeId: o.placeId, town: town.name }), readPointCards(cache, lang, at, o.town ?? null, left)]);
  const townAt = pointOf(town.at).at;
  return {
    ...pointOf(at),
    ...p,
    weather: b.weather,
    lorry: b.lorry,
    speed: b.speed,
    ...(b.neighbours === undefined ? {} : { neighbours: b.neighbours }),
    ...(townAt === undefined ? {} : { townRead: { label: town.name, slug: o.placeId, at: townAt, ids: TOWN_CARD_IDS } }),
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

type Row = Readonly<Record<string, unknown>>;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const arr = (v: unknown): readonly unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const nameHtml = (n: string): string => `<span translate="no">${esc(n)}</span>`;
/** A row's map links (" · Karte" and the map-app slot) from its `location`; nothing when the answer gives the row no point. */
const locationMap = (lang: Lang, v: unknown): string => (isObj(v) ? mapPart(lang, num(v["lat"]), num(v["lon"])) : "");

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

/** The card's frame: its head (icon, title, and 0.11.7's "Achtung" pill on a card asking for attention), its body, its question lines' slot, the sources beside the rows. */
/** `after`: a block of its own under the sources (0.11.7's `piece.after`, the shared bikes under the stops), inside the card's folds. */
function cardHtml(lang: Lang, id: PlaceCardId, title: string, body: string, foot = "", attention = false, after = ""): string {
  const f = foot === "" ? "" : `<footer class="pcard__foot" id="pcard-${id}-sources">${foot}</footer>`;
  const content = `${body}${ASK_SLOT}${f}${after}`;
  return `<article class="pcard pcard--${attention ? "attention" : "info"}" id="pcard-${id}" aria-labelledby="pcard-${id}-t"><header class="pcard__head"><h3 class="pcard__title" id="pcard-${id}-t"><span class="pcard__icon" aria-hidden="true">${ICON[id]}</span> ${esc(title)}</h3>${attention ? ` <span class="pcard__badge">${esc(BLOCKS_COPY[lang].place.badgeAttention)}</span>` : ""}</header>${rowsSplit(lang, id, content)}</article>`;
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
    `<p class="pcard__ask${modifier}"><span class="pcard__asklabel">${esc(a.label)}:</span> <q class="pcard__q">${esc(fill(q, { place: "\u0000" })).replace("\u0000", () => nameHtml(place))}</q></p>`;
  const watch = WATCHED.has(id) ? line(a.watch[id as keyof typeof a.watch], " pcard__ask--watch") : "";
  return line(a.q[id], "") + watch + connectNoteLineHtml(lang, "place");
}

const lead = (text: string): string => `<p class="pcard__lead">${esc(text)}</p>`;
const note = (text: string): string => `<p class="pcard__note">${esc(text)}</p>`;
/** The speed-camera notice: the court it cites (OLG Karlsruhe) is a proper name, untranslated. */
export const speedNoticeHtml = (text: string): string => esc(text).replace("OLG Karlsruhe", () => nameHtml("OLG Karlsruhe"));
/**
 * #1176, as 0.11.7's card pager wrote a place card's list (`pagedListHtml` with `first: SECTION_ROWS`): its first rows
 * stand open, the rest behind one fold in the HTML, "alle N anzeigen" counting the whole list. A list that fits stands
 * whole. A Gemeinde's cards show `SECTION_ROWS` first; a point's cards, an object's area and every second list of a card
 * show the page of every other list, `PAGE_ROWS` (owner 2026-12-22: "next pages must be fold").
 *
 * The list carries its rows, its name within the card and its first page (`LIST`); `cardHtml`, which knows the language,
 * writes it (`pagedRows`).
 */
const ROW_END = "<!--/row-->";
/** The innermost list not written yet: a row may hold a list of its own. */
const LIST = /<!--pcard-list:([a-z_]+):(\d+)-->((?:(?!<!--pcard-list:)[\s\S])*?)<!--\/pcard-list-->/gu;
const list = (rows: readonly string[], name: string, first: number = PAGE_ROWS): string => `<!--pcard-list:${name}:${String(first)}-->${rows.join(ROW_END)}<!--/pcard-list-->`;
/** A card's own list: `fold` on a Gemeinde's cards. */
const cardList = (rows: readonly string[], fold: boolean): string => list(rows, "rows", fold ? SECTION_ROWS : PAGE_ROWS);
/** The card's lists written: the first rows, then "alle N anzeigen" over the rest (0.11.7's `pcard__rest`), its publishers named when its rows credit any. */
function rowsSplit(lang: Lang, id: PlaceCardId, html: string): string {
  let out = html;
  for (let before = ""; before !== out; ) {
    before = out;
    out = out.replace(LIST, (_m, name: string, first: string, rows: string) => pagedRows(lang, rows === "" ? [] : rows.split(ROW_END), '<ul class="pcard__list">', Number(first), `pcard-${id}-${name}-rest`));
  }
  return out;
}
const ring = (lang: Lang, m: number): string => distanceText(lang, m);

/** The card's error sentence: the API did not answer, or its answer does not hold. Nothing was shown, so no credit. */
function errorCard(lang: Lang, id: PlaceCardId, title: string, sentence = BLOCKS_COPY[lang].place.error, more = ""): string {
  return cardHtml(lang, id, title, lead(sentence) + more).replace(ASK_SLOT, "");
}

/** The families no place card shows a datum of: fuel prices are the person-gated fragment's alone (`place-fuel.ts`). */
const NEVER_CREDITED = new Set(["tankerkoenig"]);

/**
 * The answer's credit lines beside a card's rows: every source the rows shown state (`creditedFamilies`), or, for a card that
 * shows none, every family the answer names. One answer can feed several cards (`listNearby`: stations, junctions,
 * needs), so a card credits its own rows' sources, never another card's.
 */
function footOf(lang: Lang, r: BlockRead, rows: readonly unknown[] = [], emptyCreditsAll = true, lorry: PlaceLorry | null = null): string {
  return sourcesFoot(lang, footLines(lang, r, rows, emptyCreditsAll, lorry), lorry?.inBlockCredits ?? "");
}

/** The credit lines of a card's foot (`footOf`): the families of the rows shown, or every family of an answer with none. */
function footLines(lang: Lang, r: BlockRead, rows: readonly unknown[] = [], emptyCreditsAll = true, lorry: PlaceLorry | null = null): string {
  const families = new Set(creditedFamilies(r, rows));
  for (const f of lorry?.foot ?? []) families.add(f);
  // P+R NRW is credited in its own block (`prBlock`), never in the card foot; so are the city's coach places and bays;
  // and a lorry block's ODbL lines, which stand inside their block (#1193: each register line once per card)
  const aside = new Set(arr(r.meta.around?.["roadContext"]).map((x) => (isObj(x) ? x["sourceFamily"] : null)));
  const inBlock = lorry?.inBlock ?? new Set<string>();
  const list = r.meta.attribution.filter((a) => !NEVER_CREDITED.has(a.family) && !PR_FAMILIES.has(a.family) && !inBlock.has(a.family) && ((emptyCreditsAll && families.size === 0 && !aside.has(a.family)) || families.has(a.family)));
  return staleSourcesHtml(lang, r, list) + creditsOf(contextOf(lang, r), list);
}

// ---------------------------------------------------------------- the Ampel

type LampReason = { readonly reason: string; readonly lamp: Lamp; readonly count: number };
/** The Ampel's reason codes in the motorway pages' words; a code with none reads as a warning, never dropped. */
const WHY: Readonly<Record<string, "closure" | "ramp" | "jam" | "roadworks" | "warning">> = { road_closed: "closure", ramp_closed: "ramp", jam: "jam", narrowing: "roadworks", warning: "warning", safety: "warning", weather_warning: "warning" };

/**
 * A reason of the Ampel: its list item, and its words without markup (the first block's sentence, escaped where written);
 * `credits`: the register lines its words rest on, when they state another card's data than the roads'.
 */
type AmpelReason = { readonly html: string; readonly text: string; readonly credits?: readonly string[] };
/** `source`: the credit lines a part owes beside its reasons. */
type AmpelPart = { readonly lamp: Lamp; readonly reasons: readonly AmpelReason[]; readonly source?: string };
/**
 * The roads' part of the Ampel: their lamp with a reason per code, or a yellow reason of its own when the read failed.
 * A reason names the card it links (`ampel__reason--in-<card>`), so the topic filter's note says when its card is
 * hidden (#1085 AC 1, by the stylesheet alone).
 */
function roadsAmpel(lang: Lang, roads: BlockRead | null, now: Date): AmpelPart {
  const c = BLOCKS_COPY[lang].place;
  const mw = BLOCKS_COPY[lang].mw.ampel;
  const data = lampedNow(roads?.data, now, roads === null ? now : readAt(roads));
  const roadLamp = isObj(data) && isLamp(data["lamp"]) ? data["lamp"] : null;
  if (roads === null || roadLamp === null) return { lamp: "amber", reasons: [{ html: `<li class="ampel__reason ampel__reason--yellow">${esc(c.ampel.sightRoads)}</li>`, text: c.ampel.sightRoads }] };
  const rs = arr(isObj(data) ? data["lampReasons"] : null).filter((x): x is LampReason => isObj(x) && typeof x["reason"] === "string" && isLamp(x["lamp"]) && typeof x["count"] === "number" && x["count"] > 0);
  // old reports are a reason of their own with their Stand, and never green
  const old = oldLampsOf(roads) ? fill(mw.sight.autobahnStale, { t: berlinWhen(lang, new Date(standOf(roads.meta, "autobahn")?.at ?? roads.meta.generatedAt), now) }) : null;
  const oldReason: readonly AmpelReason[] = old === null ? [] : [{ html: `<li class="ampel__reason ampel__reason--yellow ampel__reason--in-roads"><a href="#pcard-roads">${esc(old)}</a></li>`, text: old }];
  return {
    lamp: old === null ? roadLamp : worse("amber", roadLamp),
    reasons: rs.filter((x) => old === null || x.reason !== "limited_sight").map((x): AmpelReason => {
      // a source out of sight is no warning, and its count is of sources, not of reports
      if (x.reason === "limited_sight") return { html: `<li class="ampel__reason ampel__reason--${LAMP_WORD[x.lamp]} ampel__reason--in-roads"><a href="#pcard-roads"><strong>${esc(mw.sight.word)}</strong></a></li>`, text: mw.sight.word };
      const why = mw.why[WHY[x.reason] ?? "warning"];
      const n = fill(mw.grouped, { n: x.count });
      return { html: `<li class="ampel__reason ampel__reason--${LAMP_WORD[x.lamp]} ampel__reason--in-roads"><a href="#pcard-roads"><strong>${esc(why)}</strong> · ${esc(n)}</a></li>`, text: `${why} · ${n}` };
    }).concat(oldReason),
  };
}
/**
 * The DWD's part of the Ampel: its lamp with the warnings' count, nothing when green, a yellow reason when the read
 * failed. Old warnings are a reason of their own with their Stand and keep the lamp from green; an amber lamp with no
 * warning listed names the weather source that is old, never "warning, 0".
 */
function weatherAmpel(lang: Lang, weather: BlockRead | null, now: Date): AmpelPart {
  const c = BLOCKS_COPY[lang].place;
  const mw = BLOCKS_COPY[lang].mw;
  const yellow = (text: string, linked: boolean): AmpelReason => ({ html: `<li class="ampel__reason ampel__reason--yellow${linked ? " ampel__reason--in-warnings" : ""}">${linked ? `<a href="#pcard-warnings">${esc(text)}</a>` : esc(text)}</li>`, text });
  const wxLamp = isObj(weather?.data) && isLamp(weather.data["lamp"]) ? weather.data["lamp"] : null;
  if (weather === null || wxLamp === null) return { lamp: "amber", reasons: [yellow(`${c.title.warnings}: ${c.error}`, false)] };
  const old = oldWarningsOf(weather);
  const n = arr(isObj(weather.data) ? weather.data["warnings"] : null).length;
  const reasons: AmpelReason[] = [];
  const warned = weather.meta.attribution.filter((a) => isWarningsFamily(a.family));
  if (n > 0 && wxLamp !== "green") {
    const count = n === 1 ? c.warnings.countOne : fill(c.warnings.count, { n });
    reasons.push({ html: `<li class="ampel__reason ampel__reason--${LAMP_WORD[wxLamp]} ampel__reason--in-warnings"><a href="#pcard-warnings"><strong>${esc(mw.ampel.why.warning)}</strong> · ${esc(count)}</a></li>`, text: `${mw.ampel.why.warning} · ${count}`, credits: [...new Set(warned.map(creditTextOf))] });
  }
  if (old !== null) reasons.push(yellow(oldWarningsReason(lang, old.at, now), true));
  if (reasons.length === 0 && wxLamp !== "green") {
    // the warnings are current and none is listed: another weather source keeps the lamp from green (the road forecast)
    const f = weather.meta.freshness?.find((x) => x.stale === true);
    const at = instant(f?.dataAsOf);
    const stand = at === null ? "" : ` · ${fill(mw.page.stand, { t: berlinWhen(lang, at, now) })}`;
    const source = f?.family.startsWith("dwd_road") === true ? mw.cards.kind.roadweather : mw.cards.kind.weather;
    reasons.push(yellow(f === undefined ? `${source}: ${mw.ampel.sight.word}` : `${source}: ${mw.panels.state.stale}${stand}`, false));
  }
  // the count is our summary of the DWD's warnings: its line stands with the reason, as on the motorway's Ampel
  const source = n > 0 && wxLamp !== "green" ? [...new Set(warned.map((a) => creditLine(contextOf(lang, weather), a)))].join("") : "";
  return { lamp: old !== null ? worse("amber", wxLamp) : wxLamp, reasons, source };
}
/** The place Ampel's first reason (the order its list shows them); none when it has none. */
const firstReason = (lang: Lang, roads: BlockRead | null, weather: BlockRead | null, now: Date): AmpelReason | undefined =>
  [...roadsAmpel(lang, roads, now).reasons, ...weatherAmpel(lang, weather, now).reasons][0];
/** The words of the place Ampel's first reason, without markup. */
export const placeAmpelReason = (lang: Lang, roads: BlockRead | null, weather: BlockRead | null, now: Date): string | undefined => firstReason(lang, roads, weather, now)?.text;
const AMPEL_KIND: Readonly<Record<Lamp, string>> = { red: "attention", amber: "info", green: "clear" };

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
  const r = roadsAmpel(lang, roads, now);
  const x = weatherAmpel(lang, weather, now);
  const reasons = [...r.reasons, ...x.reasons];
  const lamp = worse(worse("green", r.lamp), x.lamp);
  const w = LAMP_WORD[lamp];
  const shown = [roads, weather].filter((x): x is BlockRead => x !== null);
  const at = shown.length === 0 ? now : new Date(Math.min(...shown.map((x) => atOf(x).getTime())));
  const line =
    reasons.length === 0
      ? `<strong class="ampel__word">${esc(mw.lamp[w])}</strong> — ${esc(fill(greenText(lang, isObj(roads?.data) ? roads.data["situations"] : null, now), { t: berlinWhen(lang, at, now) }))}`
      : `<strong class="ampel__word">${esc(mw.lamp[w])}</strong>`;
  const head = esc(fill(c.ampel.head, { place: "\u0000" })).replace("\u0000", () => nameHtml(label));
  const scope = esc(fill(c.ampel.scope, { km: ring(lang, PLACE_RINGS_M.roads), place: "\u0000" })).replace("\u0000", () => nameHtml(label));
  const why = reasons.length === 0 ? "" : `<ol class="ampel__why" id="pampel-why" aria-label="${esc(mw.reasonsLabel)}">${reasons.map((x) => x.html).join("")}</ol>`;
  return `<div role="region" class="pcard pcard--${AMPEL_KIND[lamp]} ampel ampel--${w} place-ampel" id="place-ampel" aria-labelledby="pampel-h"><header class="pcard__head"><h3 class="pcard__title ampel__title" id="pampel-h">${head}</h3></header><div class="ampel__body">${ampelSvg(lang, lamp, "pampel", "pampel-line")}<div class="ampel__text"><p class="ampel__line" id="pampel-line">${line}</p><p class="motorway__note ampel__scope">${scope}</p>${why}${x.source ?? ""}</div></div>${placeMapFold(lang, placeMapHtml(lang, point, PLACE_RINGS_M.roads, marks, roads === null ? null : new Date(standOf(roads.meta)?.at ?? roads.meta.generatedAt), now))}</div>`;
}

/**
 * The digest-era place Ampel's map fold (`renderPlaceAmpel`, #1176/#1177; v0.11.7's API renderer drew no place map, so
 * this is kept as an extra that asks no read and only lowers the page): the map folded WHOLE behind its own "Karte anzeigen" line
 * (data-steward ruling FS-2026-11-06: its credit lines inside with it, FS1; the summary naming every publisher, FS3; a line
 * of a class the ruling did not read lifted out right after the fold, FS8). From 601 px the stylesheet opens it, but the
 * desktop home and a station's desktop keep it closed (`site.css`, `ampel__mapfold`): the lamp, its reasons and its line
 * are the first screen. "" stays "".
 */
function placeMapFold(lang: Lang, map: string): string {
  return map === "" ? "" : foldWhole(lang, map, esc(fill(PAGE_HEAD_COPY[lang].showCounted, { x: PAGE_HEAD_COPY[lang].map })), "ampel__mapfold");
}

// ---------------------------------------------------------------- the first block

/** The first block's frame, which the layout lifts under the H1 (`liftPlaceFirst`); not imported from `lib/commute`, whose motorway page imports these cards. */
const PAGE_FIRST_OPEN = '<div class="pagefirst" id="page-first">';
const PAGE_FIRST_CLOSE = "</div><!--/page-first-->";
const FIRST_CARD = { closure: "closures", jam: "jams", accident: "jams", roadworks: "roadworks" } as const;
const FIRST_SEVERITY = { closures: "closure", jams: "jam", warnings: "disruption", roadworks: "roadworks" } as const;
const FIRST_LAMP: Readonly<Record<string, StatusLamp>> = { red: "red", yellow: "amber", green: "green" };

/**
 * How many rows a card lists (the `<li>` of its list, those behind its "alle N anzeigen" too, as 0.11.7's `countOf`
 * counted the card's items), null when it lists none it counts: a jump chip's number (FS4). The
 * stations card is never counted: today's card holds stops, not items or rows (`countOf`), so its chip has no number.
 */
function rowsCountOf(html: string): number | null {
  if (html.includes('id="pcard-stations"')) return null;
  // the list's rows past its first ones stand behind its "alle N anzeigen" fold (`list`): they count too
  const m = /<ul class="pcard__list">([\s\S]*?)<\/ul>(?:<details class="pcard__more pcard__rest"><summary class="pcard__moresum"[^>]*>(?:(?!<\/summary>)[\s\S])*<\/summary><div class="pcard__morebody"><ul [^>]*class="pcard__list"[^>]*>([\s\S]*?)<\/ul>)?/u.exec(html);
  return m === null ? null : (`${m[1] ?? ""}${m[2] ?? ""}`.match(/<li\b/gu) ?? []).length;
}

/**
 * #1176 (prod 0.11.7's `placeFirstHtml`): a place page's first block (a point's cards — a station's, an exit's — have their
 * page's own), lifted under the H1 — the Ampel's lamp with the road
 * rows counted (or the Ampel's reason when no row is), the first rows, the sources they come from and the jump chips to
 * the cards shown. Built from the reads the cards already hold; a block resting on an `ALWAYS_SHOWN` source keeps its
 * register line beside it and stands in a `data-nosnippet` box (FS11d), so the head reads no "now" from it.
 * `credits`: the register lines of the warnings card that `reason` rests on, shown when it is the sentence.
 */
export function placeFirstHtml(lang: Lang, ampel: string, reason: string | undefined, roads: BlockRead | null, cards: readonly { readonly id: PlaceCardId; readonly title: string; readonly html: string }[], now: Date, at: Point | null = null, credits: readonly string[] = []): string {
  const h = PAGE_HEAD_COPY[lang];
  const w = BLOCKS_COPY[lang].counts;
  const read = roads !== null && isObj(roads.data) && Array.isArray(roads.data["situations"]);
  const rows = read ? (roads.data as { situations: unknown[] }).situations.filter(isObj).slice(0, PLACE_LIMITS.roads) as unknown as readonly Situation[] : [];
  const lamp: StatusLamp = read ? (FIRST_LAMP[/\bampel--(red|yellow|green)\b/u.exec(ampel)?.[1] ?? ""] ?? "unknown") : "unknown";
  const cardOf = (s: Situation): keyof typeof FIRST_SEVERITY => (FIRST_CARD as Readonly<Record<string, keyof typeof FIRST_SEVERITY>>)[s.kind] ?? "warnings";
  // a closure still to come, or over, is listed, not counted; a green lamp over it says that nothing in force is reported
  const n = (k: keyof typeof FIRST_SEVERITY): number => rows.filter((s) => cardOf(s) === k && (k !== "closures" || rowNow(s, now) === "in_force")).length;
  const nothing = roads !== null && rows.some((s) => closureIdle(s, now)) ? fill(greenText(lang, rows, now), { t: berlinWhen(lang, atOf(roads), now) }) : h.nothing;
  const counted = [plural(lang, w.closures, n("closures")), plural(lang, w.jams, n("jams")), plural(lang, w.warnings, n("warnings")), plural(lang, w.roadworks, n("roadworks"))].filter((_, i) => [n("closures"), n("jams"), n("warnings"), n("roadworks")][i]! > 0);
  // no road row and not green: the Ampel's first reason is the sentence ("nothing reported" would contradict the lamp)
  const byReason = read && counted.length === 0 && lamp !== "green" && reason !== undefined;
  const sentence = !read ? esc(h.error) : counted.length > 0 ? esc(counted.join(", ")) : byReason ? esc(reason) : esc(lacksSources(roads) ? BLOCKS_COPY[lang].gap.note : nothing);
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
    return { severity: FIRST_SEVERITY[card], what: raw(esc(h.what[FIRST_SEVERITY[card]])), where: raw(`<a class="mw-in" href="#${esc(id)}">${where === "" ? esc(whatText(lang, s)) : where}</a>`), when: whenOfRow(lang, card, s, now) };
  });
  const texts = rows.length > 0 || (read && lamp === "green") ? (roads?.meta.attribution ?? []).filter((a) => rows.length === 0 || rows.some((s) => familiesOfSituation(s).includes(a.family))).map(creditTextOf) : [];
  const warned = byReason ? credits : [];
  const lines = [...texts, ...warned].filter(alwaysShownText);
  const links: JumpLink[] = cards.map((x) => ({ target: `pcard-${x.id}`, label: raw(esc(x.title)), count: rowsCountOf(x.html) }));
  const now0 = String(statusLine({ lamp, lampWord: raw(esc(h.lamp[lamp])), sentence: raw(sentence), stand: stand === null ? null : raw(stand), id: "place-status" })) + String(topItems(items, raw(esc(h.top)))) + pageLinesHtml(lines);
  return PAGE_FIRST_OPEN + (lines.length > 0 ? `<div class="pagefirst__now" data-nosnippet>${now0}</div>` : now0) + pageSourcesHtml(lang, [...sourcesOfTexts(texts, "#pcard-roads-sources"), ...sourcesOfTexts(warned, "#pcard-warnings-sources")]) + String(jumpLinks(links, raw(esc(h.jumps)))) + PAGE_FIRST_CLOSE;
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
      const at = instant(h["validAt"]);
      return at === null || at.getTime() < from ? [] : [{ at, runAt: instant(h["runAt"]), rc: num(h["roadCondition"]), ts: num(h["surfaceTempC"]), air: num(h["airTempC"]) }];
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
  return `<div><p class="pcard__subhead">${stale}${esc(fill(c.head, { t: berlinWhen(lang, runAt, now) }))}</p><p class="pcard__note">${esc(fill(c.hoursHead, { station: "\u0000" })).replace("\u0000", () => junctionNameHtml(lang, str(nearest.s["name"]) ?? ""))}</p>${pagedRows(lang, rows, '<ul class="pcard__deps">', PAGE_ROWS, "pcard-warnings-hours-rest")}${slippery ? list(lines, "slippery") : ""}${notes}</div>`;
}

/**
 * A warning's headline in the page's language: the DWD's German one on the German page, its own English one on the
 * English page (only as the DWD issued it, `unaltered`), with the row its source is credited by; elsewhere what it warns
 * of in the page's words (`own` false); null when the answer does not say.
 */
function warningHeadline(lang: Lang, w: Row): { readonly text: string; readonly own: boolean; readonly from: readonly Row[] } | null {
  const en = lang === "en" ? englishOf(w) : null;
  const text = showsOriginal(lang) ? str(w["headline"]) : (en?.headline ?? hazardWord(lang, w["hazard"], w["event"] ?? w["headline"]));
  return text === null ? null : { text, own: showsOriginal(lang) || en !== null, from: en === null ? [] : [en.row] };
}

/**
 * The sources of the road forecast shown: those its stations name; while the API names none, the DWD's forecast when the
 * answer credits it, else every weather line of the answer but the warnings' own.
 */
const FIRST_ROAD_FORECAST = "dwd_road_forecast";
function forecastSources(r: BlockRead): readonly Row[] {
  const d = isObj(r.data) ? r.data : {};
  const named = arr(d["roadForecast"]).filter(isObj).filter((x) => typeof x["sourceFamily"] === "string");
  if (named.length > 0) return named;
  const all = r.meta.attribution.filter((a) => a.domain === "weather").map((a) => a.family);
  if (all.includes(FIRST_ROAD_FORECAST)) return [{ sourceFamily: FIRST_ROAD_FORECAST }];
  const warned = new Set(arr(d["warnings"]).filter(isObj).map((w) => w["sourceFamily"]));
  return all.filter((f) => f !== DWD_WARNINGS_FAMILY && !warned.has(f)).map((f) => ({ sourceFamily: f }));
}

/** The DWD warnings in force at the point; none is the card's clear line, never an all-clear without the answer. */
function warningsCard(lang: Lang, r: BlockRead | null, now: Date, fold = false): string {
  const c = BLOCKS_COPY[lang].place;
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["warnings"])) return errorCard(lang, "warnings", c.title.warnings);
  const rows = r.data["warnings"].filter(isObj);
  // today's page: the road forecast stands in the card on every day, a warning in force or none
  const road = roadForecastHtml(lang, r.data, now);
  // none in force and no forecast: no card; the set's quiet block at its end says so (`quietHtml`)
  const old = oldWarningsOf(r);
  if (rows.length === 0 && road === "" && old === null) return "";
  const items = rows.map((w) => {
    const level = num(w["level"]);
    const word = level !== null && String(level) in c.warnings.level ? c.warnings.level[String(level) as keyof typeof c.warnings.level] : "";
    const v = isObj(w["validity"]) ? w["validity"] : {};
    const until = instant(v["until"]);
    const when = until === null ? c.warnings.open : fill(c.warnings.until, { t: berlinWhen(lang, until, now) });
    const headline = warningHeadline(lang, w);
    // no text of the DWD's in the page's language: its German one stays within reach
    const german = showsOriginal(lang) || headline?.own === true ? "" : germanFoldHtml(lang, [str(w["headline"]), str(w["description"])]);
    return `<li>${headline === null ? "" : `<strong>${headline.own ? nameHtml(headline.text) : esc(headline.text)}</strong> · `}${esc(word)} · ${esc(when)}${german}</li>`;
  });
  const count = rows.length === 1 ? c.warnings.countOne : fill(c.warnings.count, { n: rows.length });
  // the forecast's line is credited beside the warnings' when it is shown (its station catalogue carries the same words, said once)
  const german = road === "" ? rows : [...(rows.length === 0 && old === null ? [] : [{ sourceFamily: DWD_WARNINGS_FAMILY }]), ...forecastSources(r)];
  const credited = [...german, ...rows.flatMap((w) => warningHeadline(lang, w)?.from ?? [])];
  return cardHtml(lang, "warnings", c.title.warnings, (rows.length === 0 ? lead(old === null ? c.warnings.clear : BLOCKS_COPY[lang].state.weatherStale) : lead(count) + cardList(items, fold)) + road + staleHtml(lang, r, now), footOf(lang, r, credited), true);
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
/** The national survey's two lists, labelled as the BFRK's and with their checked state. */
const NATIONAL_SURVEYS: ReadonlySet<string> = new Set(["bfrk_spnv", "bfrk_oepnv"]);

/**
 * What a step-free survey counted at a stop (`listStopBoards` include=survey, `stops[].survey`), as prod 0.11.7's
 * stations card said it: a survey, never a working lift — "Erhebung VBB: 3 Aufzüge" behind the stop's one closed
 * "Ausstattung" disclosure under its departures. A city publisher states no data status, so it is named, never called
 * checked. Nothing when the answer carries no survey (an API before Release B, or a stop no survey lists).
 */
export function stopSurveyHtml(lang: Lang, survey: unknown, facilities: unknown = null, attribution: readonly Attribution[] = []): string {
  const s = BLOCKS_COPY[lang].place.stations;
  const units = facilityUnitsOf(facilities);
  const surveyLine = stopSurveyLine(lang, survey, attribution);
  if (surveyLine === "" && units.length === 0) return "";
  // #1147: a unit out of service is said in the summary, per kind, without opening anything; named in the facts line
  const kinds = [...new Set(units.map((u) => u.kind))];
  const words = s.facility as Readonly<Record<string, string>>;
  const down = kinds.flatMap((k) => {
    const n = units.filter((u) => u.kind === k && u.state === "inactive").length;
    return n === 0 ? [] : [`${words[k] ?? words["other"] ?? k}: ${String(n)} ${s.outOfService}`];
  });
  const out = units.filter((u) => u.state === "inactive").map((u) => u.name);
  const parts = [surveyLine, out.length === 0 ? "" : `<strong>${esc(s.outOfService)}:</strong> ${out.map((x) => esc(x)).join(", ")}`].filter((x) => x !== "");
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
function stopSurveyLine(lang: Lang, survey: unknown, attribution: readonly Attribution[]): string {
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
  // a survey the site has no words of its own for is named by its credit line; the two national ones are the BFRK's
  const source = survey["source"];
  const line = NATIONAL_SURVEYS.has(source) ? undefined : attribution.find((a) => a.family === source);
  const by = SURVEY_PUBLISHER[source] ?? (line === undefined ? undefined : sourceNameOf(line));
  const label = by !== undefined ? fill(v.labelBy, { by }) : survey["validated"] === true ? v.labelChecked : v.label;
  return esc(`${label}: ${counted.join(", ")}`);
}

/**
 * The nearest stops and what leaves there (`listStopBoards`, the main app's transit card): each stop with its modes (the
 * modes its listed departures carry), its walk, and its departures as the station page's board writes them; the mode
 * chips over them when more than one mode leaves. A stop the API names a station page for (its `slug`) links
 * it. The credits are the families of the departures shown: the timetable's and each live feed that spoke for one.
 *
 * 0.11.7's region lead stands over the stops (`placePunctualityOf`): the share of late trips in the city, Kreis or
 * Land, the window and the skipped stops, credited by its own answer; the card asks for attention (its pill) when that
 * share does or a shown departure is cancelled. Each stop's line ends with its map links (" · Karte · Google Maps").
 */
function stationsCard(lang: Lang, r: BlockRead | null, coaches: BlockRead | null | undefined, now: Date, catalogue: BlockRead | null | undefined, ownStation: string | null = null, punct: PlacePunctuality = { kind: "none" }, fold = false): string {
  const c = BLOCKS_COPY[lang].place;
  const s = c.stations;
  const pLead = punctualityLeadHtml(lang, punct);
  // a stated or withheld lead stands first; a failed one is a note after the stops (0.11.7's `stationsPiece`)
  const [before, after] = punct.kind === "figure" ? [pLead, ""] : ["", pLead];
  const pAttention = punct.kind === "figure" && punct.attention;
  const pFoot = (credited: ReadonlySet<string>): string => punctualityCredits(lang, punct, credited);
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["stops"])) return errorCard(lang, "stations", c.title.stations, s.error, coachesHtml(lang, coaches, [], now));
  const stops = r.data["stops"].filter(isObj).filter((x) => (num(x["distanceM"]) ?? Infinity) <= PLACE_RINGS_M.stops);
  const d = ring(lang, PLACE_RINGS_M.stops);
  // #711: the shared bikes, a block of their own under the card's sources (0.11.7's `after`), whether or not a stop is near
  const bikes = sharingHtml(lang, r, now);
  // #308: the coaches and private trains, after the local stops; a train a stop lists too stands once, at its stop
  const apart = coachesHtml(lang, coaches, stops.flatMap((x) => arr(x["departures"]).filter(isObj)), now);
  if (stops.length === 0) return cardHtml(lang, "stations", c.title.stations, before + lead(fill(s.none, { d })) + after + staleHtml(lang, r, now) + apart, sourcesFoot(lang, footLines(lang, r) + pFoot(new Set(r.meta.attribution.map((a) => a.family)))), pAttention, bikes);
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
    // row #14 (#938 E1): the stop's next departures behind a fold, read from the last one shown
    const loc = isObj(st["location"]) ? st["location"] : {};
    const lat = num(loc["lat"]);
    const lon = num(loc["lon"]);
    // 0.11.7's stop line ends with its map links, as #181's message rows do (`mapPart`: nothing for a stop without a point)
    const sub = `<span class="pcard__sub">${modes.map((m) => modeBadge(lang, m)).join(" ")}${modes.length === 0 || walk === "" ? "" : " "}${walk}${mapPart(lang, lat, lon)}</span>`;
    const stopId = str(st["stopId"]);
    const last = lastPlannedOf(raw);
    const fold = deps.length === 0 || lat === null || lon === null || stopId === null || last === null ? "" : departuresFold(lang, `${lat.toFixed(6)},${lon.toFixed(6)}`, stopId, last, 1);
    return `<li><span id="stations-r${String(k)}" class="pcard__stop">${head}</span>${sub}${deps.length === 0 ? "" : departuresTable(lang, deps, now) + fold}${stopSurveyHtml(lang, st["survey"], st["facilities"], r.meta.attribution)}</li>`;
  });
  // a survey said on a stop is credited beside the departures (its family is the survey's `source`)
  const surveyed = shown.flatMap(({ st }) => [...(isObj(st["survey"]) && stopSurveyLine(lang, st["survey"], r.meta.attribution) !== "" ? [st["survey"]["source"]] : []), ...facilityFamiliesOf(st["facilities"])]);
  // 0.11.7's alerts under the stops: the first in a line, "Alle Meldungen (N)" in a fold, each shown one credited
  const alerts = stopAlertsHtml(lang, r, now);
  const families = [...shown.flatMap(({ raw }) => raw.flatMap((x) => [x["sourceFamily"], x["realtimeSource"]])), ...surveyed, ...alerts.families].map((f) => ({ sourceFamily: f }));
  const body = before + lead(fill(s.lead, { d, m: windowMinutes(r.data) })) + modeChipsHtml(lang, "stations", shown.flatMap((x) => x.deps)) + cardList(items, fold) + alerts.html + after + staleHtml(lang, r, now) + apart;
  const linksDecided = credit !== null && shown.some(({ st }) => { const s = str(st["slug"]); return links(s) && decided?.has(s) === true; });
  const credited = new Set(families.map((f) => f.sourceFamily).filter((f): f is string => typeof f === "string"));
  const cancelled = shown.some(({ deps }) => deps.some((x) => x.cancelled));
  return cardHtml(lang, "stations", c.title.stations, body, sourcesFoot(lang, footLines(lang, r, families) + pFoot(credited)) + (linksDecided ? osmStationNoticeHtml(lang, r.meta, credit) : ""), pAttention || cancelled, bikes);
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
 * The fuel card's frame, as the main app writes it: the slot the page's one script fills from the person-gated
 * fragment (`/fragment/place-fuel`) — its no-script, loading and failed sentences, and its output. No price is here.
 */
function fuelFrame(lang: Lang): string {
  const c = BLOCKS_COPY[lang].place;
  const f = c.fuelSlot;
  return cardHtml(lang, 
    "fuel",
    c.title.fuel,
    `<div class="pcard__fuelslot"><p class="pcard__note pcard__fueljs">${esc(f.noScript)}</p><p class="pcard__note pcard__fuelloading" hidden>${esc(f.loading)}</p><p class="pcard__note pcard__fuelfailed" hidden>${esc(f.failed)}</p><div class="pcard__fuelout" aria-live="polite"></div></div>`,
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
/**
 * Whether a reading is one of the contract that states the percentage (viafrei-api #111 A1 as amended 2026-12-22):
 * its `percent` is there, a number or null. An API that does not send the field yet is written as before.
 */
export const statesPercent = (occ: Readonly<Record<string, unknown>> | null): occ is Readonly<Record<string, unknown>> => occ !== null && Object.hasOwn(occ, "percent");

/**
 * A lorry park's report as its source publishes it (A1): the status in a word and the percentage. No free-space
 * figure: the source publishes none and none is derived. A status it does not name and a percentage it does not
 * state say nothing, never a zero.
 */
/** A published percentage in the page language's own number and percent form ("85 %", "85%", "%85"; a decimal with its own mark). */
export const percentText = (lang: Lang, pct: number): string => numberFormat(TAGS[lang], { style: "percent", maximumFractionDigits: 1 }).format(pct / 100);
function reportWords(lang: Lang, p: ParkingCopy, occ: Readonly<Record<string, unknown>>): string {
  const word = { free: p.stFree, filling: p.stFilling, full: p.full, closed: p.closed }[str(occ["state"]) ?? ""] ?? "";
  const pct = num(occ["percent"]);
  return [word, pct === null || pct < 0 ? "" : fill(p.pctShare, { p: percentText(lang, pct) })].filter((t) => t !== "").join(", ");
}

/**
 * A lorry park's row after the terms were accepted (`lib/sid.ts`, the one writer of a Toll Collect figure): its kind,
 * name, the STATIC capacity of the site (`capacityTruck`, labelled as a fixed figure, never a live count), the report's
 * status and percentage, the distance. A reading of the earlier contract is written by `parkingRow`, as before.
 */
export function lorryReportRow(lang: Lang, x: Readonly<Record<string, unknown>>): string {
  const occ = shownOccupancy(x);
  // a reading of the earlier contract, and one whose source does publish a free count, are written as before
  if (!statesPercent(occ) || num(occ["free"]) !== null) return parkingRow(lang, "lorry", x);
  const p = BLOCKS_COPY[lang].place.parking;
  const kind = p.kind[PARKING_KIND[str(x["kind"]) ?? ""] ?? "other"];
  const name = str(x["name"]);
  const dist = num(x["distanceM"]);
  const cap = num(x["capacityTruck"]);
  const state = reportWords(lang, p, occ);
  const parts = [esc(kind), name === null ? "" : nameHtml(name), cap === null || cap <= 0 ? "" : esc(fill(p.capStatic, { n: numberFormat(lang).format(cap) })), state === "" ? "" : `<span class="pcard__state">${esc(state)}</span>`, dist === null ? "" : esc(distanceText(lang, dist))].filter((t) => t !== "");
  return `<li>${parts.join(" · ")}${locationMap(lang, x["location"])}</li>`;
}

/** One site's row: its kind, name, spaces, occupancy and distance (the station page's parking half writes the same). */
export function parkingRow(lang: Lang, id: "parking" | "lorry", x: Readonly<Record<string, unknown>>): string {
  const p = BLOCKS_COPY[lang].place.parking;
  const kind = p.kind[PARKING_KIND[str(x["kind"]) ?? ""] ?? "other"];
  const name = str(x["name"]);
  const dist = num(x["distanceM"]);
  const occ = shownOccupancy(x);
  const free = occ === null ? null : num(occ["free"]);
  const total = occ === null ? null : num(occ["total"]);
  const state = parkingState(p, occ, free, total);
  const parts = [esc(kind), name === null ? "" : nameHtml(name), total === null ? "" : esc(fill(id === "lorry" ? p.truck : p.spaces, { n: total })), state === "" ? "" : `<span class="pcard__state">${esc(state)}</span>`, dist === null ? "" : esc(distanceText(lang, dist))].filter((t) => t !== "");
  return `<li>${parts.join(" · ")}${locationMap(lang, x["location"])}</li>`;
}

/** Parking (or lorry parking): the nearest sites, each with its spaces and, where the operator publishes it, its occupancy. */
function parkingCard(lang: Lang, id: "parking" | "lorry", r: BlockRead | null, ringM: number, now: Date, nearby: BlockRead | null = null, from: Point | null = null, bays: BlockRead | null = null, fold = false): string {
  const c = BLOCKS_COPY[lang].place;
  const p = c.parking;
  const title = c.title[id];
  if (r === null || !Array.isArray(r.data)) return errorCard(lang, id, title);
  const { carParks, all, shown } = parkingRowsOf(id, r, nearby);
  const rows = shown?.rows ?? [];
  const pr = prBlock(lang, r, now, all.filter((x) => PR_FAMILIES.has(x["sourceFamily"])), rows, shown?.ringM ?? null);
  // OpenStreetMap's car parks in a block of their own (the city card only)
  const osm = carParks === null ? "" : osmParkingHtml(lang, carParks, [...rows, ...pr.rows], from);
  // the disabled-badge bays, a block of their own (the city card only)
  const bayBlock = id === "parking" ? baysHtml(lang, bays, now) : "";
  // the city's coach places and on-street bays, blocks of their own under their own credit (the city card only)
  const context = id === "parking" ? parkingContextHtml(lang, r) : "";
  if (rows.length === 0 && osm === "" && pr.html === "" && bayBlock === "" && context === "") return cardHtml(lang, id, title, lead(fill(c.none, { d: ring(lang, ringM), list: title })) + staleHtml(lang, r, now), footOf(lang, r, rows));
  const withheld = rows.some((x) => x["termsRequired"] === true);
  // #891: each site with the amenities its publisher states, and the chips over the list (0.11.7 `parkingPiece`)
  // and what OpenStreetMap maps near it, a line of its own under the publisher's (#891 O3), credited once under the list;
  // never without that credit (ODbL § 4.3): an answer that does not credit OpenStreetMap shows no near line
  const nearsrc = nearSourceHtml(lang, r, rows);
  // and the charging site nearest it (Release B, `nearestCharging`), on a line of its own, credited by its own family's line (C3)
  // each row under its anchor (`<card>-r<k>`), which the place map's mark links (#1085 AC 2)
  const items = rows.map((x, k) => parkingRow(lang, id, x).replace(/^<li>/u, `<li id="${id}-r${String(k)}">`).replace(/<\/li>$/u, `${forecastHtml(lang, r, x, now)}${amenitiesHtml(lang, x["amenities"])}${nearsrc === "" ? "" : placeNearHtml(lang, x["nearbyAmenities"])}${placeChargerHtml(lang, x["nearestCharging"])}</li>`));
  const chips = amenityChipsHtml(lang, rows.map((x) => x["amenities"]));
  // occupancy the terms gate (`termsRequired`) is withheld: the row stands without it, and the line says where it is published
  const live = withheld || id === "lorry" ? note(p.noLive) : "";
  // row #32: the SID figures withheld here are the click's (#707): the gate names the point and the sites
  const gateAt = from === null ? "" : `${from.lat.toFixed(6)},${from.lon.toFixed(6)}`;
  const gate = id === "lorry" && withheld ? sidGateHtml(lang, gateAt, rows.filter((x) => x["termsRequired"] === true).flatMap((x) => (typeof x["id"] === "string" ? [x["id"]] : []))) : "";
  const main = shown === null ? "" : lead(fill(c.ring, { d: ring(lang, shown.ringM) })) + chips + cardList(items, fold) + (gate === "" ? live : gate) + nearsrc;
  return cardHtml(lang, id, title, main + pr.html + osm + bayBlock + context + staleHtml(lang, r, now), footOf(lang, r, [...rows, ...nearChargerFamilies(rows), ...forecastFamilies(lang, r, rows, now)]));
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
  const shown = withinRing(all.filter((x) => !PR_FAMILIES.has(x["sourceFamily"])), PLACE_SHOWN);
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
  return `<div class="pcard__osm">${note(BLOCKS_COPY[lang].mw.parking.osm)}${list(items, "osm")}${creditsFor(lang, carParks.from, new Set(["osm"]))}${offerHtml(lang)}</div>`;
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
function prBlock(lang: Lang, r: BlockRead, now: Date, prRows: readonly Readonly<Record<string, unknown>>[], mainShown: readonly Readonly<Record<string, unknown>>[], ringM: number | null): { readonly html: string; readonly rows: readonly Readonly<Record<string, unknown>>[] } {
  const sites = mainShown.flatMap(named);
  const free = prRows.filter((x) => !isTwin({ name: str(x["name"]), q: pointAt(x), m: 0 }, sites));
  const reach = ringM ?? withinRing(free, PLACE_SHOWN)?.ringM ?? null;
  const rows = reach === null ? [] : free.filter((x) => (num(x["distanceM"]) ?? Infinity) <= reach).sort((a, b) => (num(a["distanceM"]) as number) - (num(b["distanceM"]) as number)).slice(0, PLACE_SHOWN);
  if (rows.length === 0) return { html: "", rows };
  const c = BLOCKS_COPY[lang].place;
  // the dataset's and the licence's own names, printed as names
  const names = { db: nameHtml("P+R NRW"), lic: nameHtml("CC BY-SA") };
  const adapter = `<p class="tile__licence" lang="${lang}">${fill(esc(c.sa.adapter), names)} <a href="${esc(ADAPTER_LICENCE.url)}" rel="license noopener noreferrer">${esc(ADAPTER_LICENCE.name)}</a></p>`;
  return { html: `<div class="pcard__osm"><p class="pcard__note"><strong>${fill(esc(c.prHead), names)}</strong></p>${list(rows.map((x) => prRow(lang, x).replace(/<\/li>$/u, () => `${forecastHtml(lang, r, x, now)}</li>`)), "ride")}${creditsFor(lang, r, new Set([...rows.flatMap((x) => str(x["sourceFamily"]) ?? []), ...forecastFamilies(lang, r, rows, now).map((x) => x.sourceFamily)]))}${adapter}</div>`, rows };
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
 * that a line may not be its whole street and the API holds back bays with a ban first, that no occupancy is published, and the signs on site bind) and the list's date (`listDateHtml`); then the entries' own credit. Never one of the car parks
 * and never "free". The city's German remark (fees, hours, longest stay) is quoted on every page, marked German.
 */
function parkingContextHtml(lang: Lang, r: BlockRead): string {
  const items = arr(r.meta.around?.["roadContext"]).filter(isObj);
  const kinds = [...new Set(items.map((i) => i["kind"]))].filter((k): k is "coach_parking" | "street_parking" => k === "coach_parking" || k === "street_parking");
  if (kinds.length === 0) return "";
  const c = BLOCKS_COPY[lang].place.rc;
  const fmt = (n: number): string => numberFormat(lang).format(n);
  const cap = (t: string): string => t.charAt(0).toLocaleUpperCase(lang) + t.slice(1);
  const wordsHtml = (k: "coach_parking" | "street_parking", i: Readonly<Record<string, unknown>>): string => {
    const facts = isObj(i["facts"]) ? i["facts"] : {};
    const variant = str(i["variant"]);
    if (k === "coach_parking") {
      const f = coachParkingFactsOf(str(i["detail"]), facts);
      return [
        esc(c.coach.variant[variant === "stop_only" ? "stop_only" : "parking"]),
        ...(f.coaches === null ? [] : [esc(pluralWith(lang, c.coach.coaches, f.coaches, { n: fmt(f.coaches) }))]),
        ...(f.remark === null ? [] : [quoteHtml(lang, "laut Stadt", f.remark)]),
      ].join("; ");
    }
    const sp = c.streetParking;
    const f = streetParkingFactsOf(variant, facts, num(i["partsInside"]));
    return esc([
      ...f.rules.map((x) => (x.times === null ? sp.rule[x.rule] : `${sp.rule[x.rule]} ${x.times === "unreadable" ? `(${sp.unreadable})` : parkingTimesText(x.times, sp.days)}`)),
      ...(f.maxMinutes === null ? [] : [fill(sp.maxStay, { min: fmt(f.maxMinutes) })]),
      ...(f.vehicles === null ? [] : [f.vehicles.map((v) => sp.vehicles[v]).join(", ")]),
      pluralWith(lang, sp.bays, f.bays, { n: fmt(f.bays) }),
    ].join("; "));
  };
  const blocks = kinds.map((k) => {
    const mine = items.filter((i) => i["kind"] === k);
    const rows = mine.map((i) => {
      const name = str(i["name"]);
      const m = num(i["distanceM"]);
      const q = pointAt(i);
      return `<li>${name === null ? "" : `${nameHtml(name)} `}(${wordsHtml(k, i)})${m === null ? "" : ` · ${esc(distanceText(lang, m))}`}${mapPart(lang, q?.lat, q?.lon)}</li>`;
    });
    const total = num(mine.map((i) => i["kindTotal"])[0]);
    const sp = c.streetParking;
    const note =
      k === "coach_parking"
        ? `${cap(c.coach.onSite)}.`
        : `${total === null ? "" : `${cap(pluralWith(lang, sp.inRadius, total, { n: fmt(total), m: fmt(STREET_BAYS_RADIUS_M) }))}. `}${cap(sp.partial)}. ${cap(sp.noOccupancy)}. ${cap(sp.onSite)}.`;
    return `<div><p class="pcard__subhead">${esc(c.head[k])}</p>${list(rows, k)}<p class="tile__note">${esc(note)}</p>${listDateHtml(lang, mine)}</div>`;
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
    const at = instant(b["messageAt"]);
    const t = at === null ? null : berlinWhen(lang, at, now);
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
    `<div class="pcard__osm"><p class="pcard__note"><strong>${esc(n("staticSites") === 0 ? w.head : w.headStatic)}</strong></p>${list(items, "bays")}` +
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
    // (a word of ViaFrei's own is no message of the publisher's: the what line says it)
    const title = publishedHeadline(s);
    const said = (s.description ?? "").trim() === "" ? { ...s, description: title } : s;
    const text = messageTextHtml(lang, said, page === null ? null : `${placePath("de", page)}#${id}`);
    // the German page quotes the description alone: the publisher's headline stands in the row's what line
    const headline = showsOriginal(lang) && text !== null ? title : "";
    const what = headline === "" || headline === (said.description ?? "").trim() ? {} : { what: `${whatText(lang, s)} · ${headline}` };
    const entry = { situation: s, sources: sourcesOfSituation(r.meta.attribution, s), ...what, ...(text === null ? {} : { wordingHtml: text.line, tail: text.fold }) };
    return `<li id="${id}">${entryHtml(lang, entry, at)}</li>`;
  });
}

/** The roads card's three counted kinds, in the order the summary names them. */
const ROAD_KINDS = ["closures", "jams", "roadworks"] as const;
export type RoadCounts = Readonly<Record<(typeof ROAD_KINDS)[number], number>>;

/**
 * Owner 2026-12-21: the roads card's summary names the kinds it counted first, in their order (closures, jams and
 * accidents, roadworks), each with its plural form, then the ring; the kinds it did not count follow in one "none"
 * clause, never with a source missing (`gap`): the card then says so. Closures listed
 * that are not in force are not counted, and then none is said to be missing: `idle` is the sentence for a card that holds
 * nothing else ("nothing in force is reported"). Nothing counted is one sentence for the ring. "2 ремонта в радиусе 5,0 km; перекрытий, пробок и аварий нет".
 */
export function roadsSummary(lang: Lang, n: RoadCounts, d: string, gap = false, idle: string | null = null): string {
  const c = BLOCKS_COPY[lang].place;
  const ring = fill(c.ring, { d });
  const some = ROAD_KINDS.filter((k) => n[k] > 0);
  const none = ROAD_KINDS.filter((k) => n[k] === 0 && !(k === "closures" && idle !== null));
  if (some.length === 0 && idle !== null) return idle;
  if (some.length === 0) return gap ? BLOCKS_COPY[lang].gap.note : fill(c.roads.allNone, { ring });
  const counts = some.map((k) => plural(lang, c.roads.n[k], n[k])).join(", ");
  const said = fill(c.roads.some, { counts, ring });
  if (none.length === 0 || gap) return said;
  // each zero kind's nouns (jams: jams and accidents), joined as the language lists them ("or"; "and" where its negation reads so)
  const kinds = listFormat(TAGS[lang], { style: "long", type: c.roads.list === "conjunction" ? "conjunction" : "disjunction" }).format(none.flatMap((k) => c.roads.zero[k]));
  return fill(c.roads.both, { some: said, none: fill(c.roads.none, { kinds }) });
}
/** Whether a row is a closure in force: what makes its card urgent. */
const shut = (s: Situation, now: Date): boolean => (s.kind === "closure" || s.blocked) && rowNow(s, now) === "in_force";

/** The sources that say something of their data at the place (`road-statements.ts`), but Autobahn GmbH's two and those of the road context, which have their own card and block. */
function statingRows(r: BlockRead): readonly { readonly sourceFamily: string }[] {
  const context = new Set(arr(r.meta.around?.["roadContext"]).map((x) => (isObj(x) ? x["sourceFamily"] : null)));
  return statingFamilies(r, (f) => AUTOBAHN_CARD_FAMILIES.has(f) || context.has(f)).map((sourceFamily) => ({ sourceFamily }));
}

/**
 * Roads: the messages around the point, each row the shared entry (the motorway pages' own), a message's own text as
 * prod web 0.11.7 printed it (`messageTextHtml`): on another language's page linked to its row on the German page of
 * `page` (the same rows in the same order in every language), and the translation's note under the list.
 * `around`: the city's measured traffic and the road context (#306, #307), blocks of their own after the card's own rows.
 */
function roadsCard(lang: Lang, r: BlockRead | null, around: string, now: Date, page: string | null, at: Point | null, fold = false): string {
  const c = BLOCKS_COPY[lang].place;
  const split = roadRowsOf(r, at);
  if (r === null || split === null) return errorCard(lang, "roads", c.title.roads, c.error, around);
  const rows = split.roads.map((x) => x.s);
  const gap = lacksSources(r);
  const d = ring(lang, PLACE_RINGS_M.roads);
  // Release B: the lorry networks' block (`include=lorry`), under the messages; none from an answer without it
  const lorry = placeLorry(lang, r);
  // no row: every source the answer names is credited, unless the lorry networks' credits stand in the foot
  if (rows.length === 0) return cardHtml(lang, "roads", c.title.roads, lead(gap ? BLOCKS_COPY[lang].gap.note : fill(c.roads.clear, { d })) + lorry.html + staleHtml(lang, r, now) + around, footOf(lang, r, lorry.foot.length === 0 ? [] : statingRows(r), true, lorry));
  const n = (k: (s: Situation) => boolean): number => rows.filter(k).length;
  const idle = rows.some((s) => s.kind === "closure" && rowNow(s, now) !== "in_force");
  const counts = roadsSummary(lang, { closures: n((s) => s.kind === "closure" && rowNow(s, now) === "in_force"), jams: n((s) => s.kind === "jam" || s.kind === "accident"), roadworks: n((s) => s.kind === "roadworks") }, d, gap, idle ? fill(BLOCKS_COPY[lang].mw.ampel.greenListed, { t: berlinWhen(lang, atOf(r), now) }) : null);
  const missing = gap && counts !== BLOCKS_COPY[lang].gap.note ? `<p class="pcard__note">${esc(BLOCKS_COPY[lang].gap.note)}</p>` : "";
  const items = roadItems(lang, r, split.listed, page);
  const note = translatedNoteHtml(lang, split.listed.map((x) => x.s));
  return cardHtml(lang, "roads", c.title.roads, lead(counts) + cardList(items, fold) + missing + limitsUnsaidHtml(lang, split.listed.map((x) => x.s)) + (note === null ? "" : `<p class="pcard__note">${note}</p>`) + lorry.html + staleHtml(lang, r, now) + around, footOf(lang, r, [...rows, ...statingRows(r)], true, lorry), rows.some((s) => shut(s, now)));
}

/**
 * The motorways near the point, nearest first, each at its nearest junction (Release B's `motorways`, the three
 * nearest with their lamp; else `listNearby`'s junctions), the junction a link to the motorway's page centred on it
 * (prod 0.11.7, #1000), and under
 * them Autobahn GmbH's rows near the place, moved here from the roads card (prod 0.11.7, #715), credited beside the
 * junctions' lines by the road read's own.
 */
function motorwaysCard(lang: Lang, r: BlockRead | null, now: Date, roads: BlockRead | null = null, page: string | null = null, fold = false): string {
  const c = BLOCKS_COPY[lang].place;
  const near = roads === null ? [] : (roadRowsOf(roads)?.motorways ?? []);
  const nearBlock = roads === null || near.length === 0 ? "" : `<div class="pcard__near"><p class="pcard__subhead">${esc(c.motorways.near)}</p>${list(roadItems(lang, roads, near, page), "near")}</div>`;
  const nearNote = translatedNoteHtml(lang, near.map((x) => x.s));
  const nearHtml = nearBlock + limitsUnsaidHtml(lang, near.map((x) => x.s)) + (nearBlock === "" || nearNote === null ? "" : `<p class="pcard__note">${nearNote}</p>`);
  const nearFoot = roads === null || near.length === 0 ? "" : footLines(lang, roads, near.map((x) => x.s), false);
  const urgent = near.some((x) => shut(x.s, now));
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["junctions"])) return errorCard(lang, "motorways", c.title.motorways);
  // `centred`: the junction is the location code list's (Release B's motorways), whose exits the motorway pages are;
  // a junction of the nearby answer's own list is named, not linked
  const nearest = new Map<string, { readonly name: string; readonly no: string | null; readonly distanceM: number; readonly centred: boolean; readonly location: unknown }>();
  const rowsOfMw = Array.isArray(r.data["motorways"]) ? r.data["motorways"].filter(isObj) : null;
  // Release B answers the nearest motorways themselves, each at its nearest junction; an answer without them is
  // judged from the junctions it lists
  for (const m of rowsOfMw ?? []) {
    const road = str(m["road"]);
    const j = isObj(m["junction"]) ? m["junction"] : null;
    const name = j === null ? null : str(j["name"]);
    const dist = j === null ? null : num(j["distanceM"]);
    if (road !== null && name !== null && dist !== null && /^A\d{1,3}$/u.test(road) && !nearest.has(road)) nearest.set(road, { name, no: j === null ? null : str(j["number"]), distanceM: dist, centred: true, location: j === null ? null : j["location"] });
  }
  if (nearest.size === 0) for (const j of r.data["junctions"].filter(isObj)) {
    const road = str(j["road"]);
    const name = str(j["name"]);
    const dist = num(j["distanceM"]);
    if (road === null || name === null || dist === null || !/^A\d{1,3}$/u.test(road)) continue;
    const had = nearest.get(road);
    if (had === undefined || dist < had.distanceM) nearest.set(road, { name, no: str(j["number"]), distanceM: dist, centred: false, location: j["location"] });
  }
  const d = ring(lang, PLACE_RINGS_M.nearby);
  // each row's lamp as 0.11.7's dot, the road's own (its catalogue row, `motorways[].motorway.lamp`): the contract
  // states no junction-local lamp (0.11.7 judged one; a Release B row, dropped for its cost per bundle); grey when the
  // answer states none; none from an answer that carries no `motorways` (a read that did not ask them)
  const lampOf = (road: string): string => {
    if (rowsOfMw === null) return "";
    const row = rowsOfMw.find((m) => m["road"] === road);
    const l = row !== undefined && isObj(row["motorway"]) ? row["motorway"]["lamp"] : null;
    return ` · ${lampHtml(lang, lampOn(r, isLamp(l) ? l : null))}`;
  };
  // the operator's switched strategies on the motorways listed (`motorways[].plans`), each line naming its motorway; an
  // old answer states none as in force
  const switched = r.stale ? NO_STRATEGIES : nearbyStrategies(rowsOfMw, now);
  const strategies = strategiesHtml(lang, switched, r, now, true);
  const strategyBlock = strategies === "" ? "" : `<div class="pcard__near">${strategies}</div>`;
  const strategyRows = [...strategyFamilies(switched)].map((sourceFamily) => ({ sourceFamily }));
  const foot = (rows: readonly unknown[]): string => sourcesFoot(lang, footLines(lang, r, [...rows, ...strategyRows]) + nearFoot);
  if (nearest.size === 0) return cardHtml(lang, "motorways", c.title.motorways, lead(fill(c.none, { d, list: c.title.motorways })) + nearHtml + staleHtml(lang, r, now), foot(r.data["junctions"]), urgent);
  const items = [...nearest.entries()]
    .sort((a, b) => a[1].distanceM - b[1].distanceM)
    .map(([road, j]) => {
      const exit = j.centred ? `<a href="${esc(motorwayExitPath(lang, road, exitSlug({ no: j.no, name: j.name })))}">${nameHtml(j.name)}</a>` : nameHtml(j.name);
      return `<li><a class="shield" href="${esc(motorwayPath(lang, road))}" translate="no">${esc(road)}</a> · ${exit} · ${esc(distanceText(lang, j.distanceM))}${locationMap(lang, j.location)}${lampOf(road)}</li>`;
    });
  // prod 0.11.7's links line: all reports on the nearest motorway, then the index of every motorway
  const first = [...nearest.entries()].sort((a, b) => a[1].distanceM - b[1].distanceM)[0]?.[0];
  const index = `<a href="${esc(pathFor("motorways", lang))}">${esc(c.motorways.indexLink)}</a>`;
  const links = `<p class="pcard__links">${first === undefined ? "" : `<a href="${esc(motorwayPath(lang, first))}">${esc(fill(c.motorways.pageLink, { road: first }))}</a> · `}${index}</p>`;
  return cardHtml(lang, "motorways", c.title.motorways, lead(fill(c.motorways.lead, { d })) + cardList(items, fold) + nearHtml + strategyBlock + staleHtml(lang, r, now) + links, foot(r.data["junctions"]), urgent);
}

/**
 * Charging: the nearest sites, each the main app's block (`chargingBlockHtml`, #1118): who and where, the power with
 * its class, the points and plugs, the live dots and words (or an ended source's line), the bay and the register
 * marker. The main app's order: an ended source's site yields `ENDED_SOURCE_YIELD_M` to a current one (#884), a site
 * whose every point is out of order comes last (#810). "No status data" is explained only where a site shows it.
 * On a charging site's own page (`own`) the site is no row of its card and no line of its sources (the main app's
 * `withoutOwnCharging`, then its credits of the rows shown): the rows the card holds, without the site.
 */
function chargingCard(lang: Lang, r: BlockRead | null, now: Date, own: OwnSite | null = null, ev?: PlaceChargingFilter, fold = false): string {
  const c = BLOCKS_COPY[lang].place;
  const k = c.charging;
  const filtered = ev === undefined ? null : filteredChargingCard(lang, ev, now, own, fold);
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
  if (kept.length === 0) return cardHtml(lang, "charging", c.title.charging, lead(fill(c.none, { d, list: c.title.charging })) + intro + staleHtml(lang, r, now), footOf(lang, r, kept, others.length === sites.length));
  const { items: rowsHtml, unknown } = chargingItems(lang, kept, now);
  const items = anchoredRows(rowsHtml);
  return cardHtml(lang, "charging", c.title.charging, lead(fill(c.ring, { d })) + intro + cardList(items, fold) + (unknown ? note(k.unknownNote) : "") + staleHtml(lang, r, now), footOf(lang, r, kept, false));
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
function filteredChargingCard(lang: Lang, ev: PlaceChargingFilter, now: Date, own: OwnSite | null, fold: boolean): { readonly intro: string; readonly rows: string | null } | null {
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
  if (kept.length === 0) return { intro, rows: cardHtml(lang, "charging", c.title.charging, lead(fill(c.ring, { d })) + intro + chargingNoMatchHtml(lang, v, anchor) + staleHtml(lang, from, now), footOf(lang, from, [], true)) };
  const { items, unknown } = chargingItems(lang, kept, now);
  return { intro, rows: cardHtml(lang, "charging", c.title.charging, lead(fill(c.ring, { d })) + intro + cardList(anchoredRows(items), fold) + (unknown ? note(c.charging.unknownNote) : "") + staleHtml(lang, from, now), footOf(lang, from, kept, false)) };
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
function needCard(lang: Lang, need: Need, r: BlockRead | null, now: Date, fold = false): string {
  const c = BLOCKS_COPY[lang].place;
  const title = c.title[need];
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["needs"])) return errorCard(lang, need, title);
  const part = r.data["needs"].filter(isObj).find((x) => x["need"] === need);
  if (part === undefined || !Array.isArray(part["places"])) return errorCard(lang, need, title);
  const d = ring(lang, num(part["radiusM"]) ?? 0);
  const rows = part["places"].filter(isObj);
  if (rows.length === 0) return cardHtml(lang, need, title, lead(fill(c.needs.none[need], { d })) + staleHtml(lang, r, now), footOf(lang, r, rows));
  const items = rows.map((x) => {
    const k = needKind(str(x["kind"]));
    const name = str(x["name"]);
    const dist = num(x["distanceM"]);
    const street = [str(x["street"]), str(x["houseNo"])].filter((t): t is string => t !== null).join(" ");
    const sub = [dist === null ? "" : esc(distanceText(lang, dist)), street === "" ? "" : nameHtml(street)].filter((t) => t !== "").join(" · ");
    const kindHtml = k === null ? "" : `<span class="pcard__need">${esc(c.needs.kind[k])}</span> `;
    const nameSpan = name === null ? "" : `<span class="pcard__stop">${nameHtml(name)}</span> `;
    return `<li>${kindHtml}${nameSpan}<span class="pcard__sub">${sub}${locationMap(lang, x["location"])}</span></li>`;
  });
  return cardHtml(lang, need, title, lead(fill(part["widened"] === true ? c.needs.leadWide : c.needs.lead, { d })) + cardList(items, fold) + staleHtml(lang, r, now), footOf(lang, r, rows));
}

/** The reach a town's motorways are read within, by its size (today's site's `CITY_REACH`): a Großstadt's, a Mittelstadt's, any other's. */
export const MOTORWAY_REACH_M = { large: SETTINGS.motorwayReachLargeM, mid: SETTINGS.motorwayReachMidM, small: SETTINGS.motorwayReachSmallM } as const;
export function motorwayReachM(population: number | null): number {
  if (population !== null && population >= 100_000) return MOTORWAY_REACH_M.large;
  return population !== null && population >= 20_000 ? MOTORWAY_REACH_M.mid : MOTORWAY_REACH_M.small;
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
  return `<span class="pcard__sub mwp-state">${esc(fill(n.along, { roads: "\u0000" })).replace("\u0000", () => links)} · ${lampHtml(lang, lamp)}</span>`;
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
function neighboursCard(lang: Lang, r: BlockRead | null, now: Date, fold = false): string {
  const c = BLOCKS_COPY[lang].place;
  const n = c.neighbours;
  if (r === null || !Array.isArray(r.data)) return errorCard(lang, "neighbours", c.title.neighbours, n.unread);
  const rows = r.data.filter(isObj);
  const d = ring(lang, 60_000);
  if (rows.length === 0) return cardHtml(lang, "neighbours", c.title.neighbours, lead(fill(n.none, { d })) + staleHtml(lang, r, now), footOf(lang, r, rows));
  const items = rows.map((t) => {
    const name = str(t["name"]) ?? "";
    const slug = str(t["slug"]);
    const town = slug !== null && isPlaceSlug(slug) ? `<a href="${esc(placePath(lang, slug))}" translate="no">${esc(name)}</a>` : nameHtml(name);
    const pop = num(t["population"]);
    const size = pop === null ? "" : pop >= 100_000 ? n.big : pop >= 20_000 ? n.mid : "";
    const clsName = pop !== null && pop >= 100_000 ? "mwcity__cls mwcity__cls--big" : "mwcity__cls";
    const cls = size === "" ? "" : ` <span class="${clsName}">${esc(size)}</span>`;
    const dist = num(t["distanceM"]);
    const lamp = lampOn(r, isLamp(t["lamp"]) ? t["lamp"] : null);
    const loc = isObj(t["location"]) ? t["location"] : {};
    return `<li>${town}${cls}${dist === null ? "" : ` · ${esc(distanceText(lang, dist))}`}${mapPart(lang, num(loc["lat"]), num(loc["lon"]))}${neighbourState(lang, roadsOf(t), lamp, pop)}</li>`;
  });
  // a state not read is said apart, never shown as "no motorway" (today's `neighboursPiece` and its `stateRead`)
  const notes = rows.every((t) => roadsOf(t) !== null) ? n.note : n.stateUnread;
  return cardHtml(lang, "neighbours", c.title.neighbours, lead(fill(n.lead, { d })) + cardList(items, fold) + note(notes) + staleHtml(lang, r, now), footOf(lang, r, rows));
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

/** The rows the card reads at the point itself, the ended checks left out: the official ones, then OpenStreetMap's. */
function ringSpeedRows(r: BlockRead | null, now: Date): { readonly official: readonly Row[]; readonly osm: readonly Row[] } | null {
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["official"]) || !Array.isArray(r.data["osm"])) return null;
  const official = speedRowsOn(arr(r.data["official"]), now).filter(isObj).slice(0, PLACE_LIMITS.speed);
  return { official, osm: arr(r.data["osm"]).filter(isObj).slice(0, PLACE_LIMITS.speed - official.length) };
}

/** Whether the speed card lists rows by street alone: its chip then names no radius, since such a row has no distance. */
const listsStreets = (reads: PlaceCardReads, now: Date): boolean => {
  const ring = ringSpeedRows(reads.speed, now);
  return ring !== null && townSpeedRows(reads.speedTown, ring.official, now).rows.length > 0;
};

/**
 * One line per located site, and per street, direction, check and limit for the rows with no point: those that would read
 * the same are one line, an announced check's days joined on it. A row of a list over a year old says which year's it is, so it never reads as a current camera.
 */
function speedItems(lang: Lang, rows: readonly Row[], pageOf: (x: Row) => string | null, now: Date): string[] {
  const s = BLOCKS_COPY[lang].place.speed;
  const lines = new Map<string, { readonly head: string; readonly tail: string; readonly days: Set<string> }>();
  for (const x of rows) {
    const kind = str(x["kind"]);
    const enforces = str(x["enforces"]);
    const where = checkPlace(x);
    const direction = checkedDirection(x);
    const limit = num(x["limitKmh"]);
    const lorry = num(x["lorryLimitKmh"]);
    const old = oldListOf(x, now);
    const head = [
      kind !== null && kind in s.kinds ? `<strong>${esc(s.kinds[kind as keyof typeof s.kinds])}</strong>` : "",
      where === null ? esc(s.unnamed) : nameHtml(where),
      direction === null ? "" : esc(fill(s.direction, { d: "\u0000" })).replace("\u0000", () => nameHtml(direction)),
    ].filter((t) => t !== "").join(" · ");
    const facts = [
      enforces !== null && enforces in s.enforces ? esc(s.enforces[enforces as keyof typeof s.enforces]) : "",
      limit === null ? "" : esc(`${String(limit)} km/h`),
      lorry === null ? "" : esc(`${s.hgv} ${String(lorry)} km/h`),
      old === null ? "" : esc(fill(old.yearly ? s.yearly : s.stale, { year: old.year })),
      ...speedFactsHtml(lang, x, pageOf(x)),
    ].filter((t) => t !== "");
    const tail = facts.map((t) => ` · ${t}`).join("") + locationMap(lang, x["location"]);
    const days = checkDays(lang, x, now);
    // a located site is a site of its own; rows by street that read the same tell the reader one thing
    const key = isObj(x["location"]) ? `site ${String(lines.size)}` : `${head}\u0000${tail}`;
    const line = lines.get(key) ?? { head, tail, days: new Set<string>() };
    if (days !== null) line.days.add(days);
    lines.set(key, line);
  }
  return [...lines.values()].map((l) => `<li>${l.head}${l.days.size === 0 ? "" : ` · ${esc([...l.days].join("; "))}`}${l.tail}</li>`);
}

/** `town`: the town's official list by its key, whose rows by street stand after the located official ones. */
function speedCard(lang: Lang, r: BlockRead | null, town: BlockRead | null | undefined, now: Date, fold = false): string {
  const c = BLOCKS_COPY[lang].place;
  const s = c.speed;
  const ring = ringSpeedRows(r, now);
  if (r === null || ring === null) return errorCard(lang, "speed", c.title.speed);
  const streets = townSpeedRows(town, ring.official, now);
  const official = [...ring.official, ...streets.rows];
  const rows = [...official, ...ring.osm];
  // no site in the ring and none by street: no card, as prod 0.11.7's digest judged it (its speed judge `speedCardOf`,
  // line 91 at the digest release web 0.11.7 pinned: no official and no OpenStreetMap row is null, the card not written)
  if (rows.length === 0) return "";
  // the list's further entries behind a fold, each opening one read; an API without pages gives their number alone, as
  // does this part of the list for its rows with a place beyond the ring
  const rest = townFold(lang, town, townSizes(town).here, heldPast(town, ring.official.map((x) => String(x["id"]))));
  const size = townSizes(town);
  const unlisted = streets.more - (rest === "" ? 0 : Math.max(0, size.total - size.here));
  const more = (unlisted <= 0 ? "" : note(fill(s.moreTown, { n: unlisted }))) + rest;
  const read = streets.rows.length === 0 && rest === "" ? r : withTownRead(r, town);
  return cardHtml(lang, "speed", c.title.speed, `<p class="pcard__note pcard__notice">${speedNoticeHtml(s.notice)}</p>` + cardList(speedItems(lang, rows, ownPageOf(official), now), fold) + speedNotesHtml(lang, official) + more + staleHtml(lang, read, now), footOf(lang, withoutSpeedNotice(read), rows));
}

/**
 * A further part of a town's speed-check list (`townFold`): its rows as the card writes them, their notes and credits,
 * then the next part's fold or the end of the list. Null when the read failed.
 */
export async function townSpeedStep(ask: TownMoreAsk, o: { readonly cache: ApiCache; readonly timeoutMs: number; readonly now?: () => Date }): Promise<string | null> {
  const { lang } = ask;
  const r = await readTownMore(o.cache, ask, { timeoutMs: o.timeoutMs });
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["official"])) return null;
  const now = o.now?.() ?? new Date();
  const { rows, past } = townPartRows(r, ask.held, now);
  const { here, total } = townSizes(r);
  const end = `<p class="pcard__note pager__end">${esc(fill(BLOCKS_COPY[lang].pager.listEnd, { n: total }))}</p>`;
  const next = here === 0 ? "" : townFold(lang, r, ask.from + here, heldPast(r, ask.held));
  return (rows.length === 0 ? "" : `<ul class="pcard__list">${speedItems(lang, rows, ownPageOf(rows), now).join("")}</ul>` + speedNotesHtml(lang, rows)) + (past === 0 ? "" : `<p class="pcard__note">${esc(fill(BLOCKS_COPY[lang].place.speed.moreTown, { n: past }))}</p>`) + (next === "" ? end : next);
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
const withName = (copy: string, name: string, d = ""): string => esc(fill(copy, { name: "\u0000", d })).replace("\u0000", () => nameHtml(name));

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
  const source = e.source;
  const tail = (e.unconfirmed === null ? "" : ` ${esc(z.doubt)}`) + (source === null ? "" : ` ${esc(fill(z.source, { s: "\u0000" })).replace("\u0000", () => nameHtml(source))}`);
  if (liftedOn !== null) return withName(z.lifted, e.name, zoneDay(lang, liftedOn)) + tail;
  if (!e.covered) return withName(z.excluded, e.name) + tail;
  if (e.plakette !== "green") return "";
  const link = pageSlug === null ? "" : `<a href="${esc(placePath("de", pageSlug))}" hreflang="de">${esc(z.extentLink)}</a>`;
  const extent = lang === "de" || lang === "en" || link === "" ? "" : ` ${esc(fill(z.extent, { link: "\u0000" })).replace("\u0000", () => link)}`;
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
  const readAt = instant(v["boundaryReadAt"]);
  let date = "";
  if (dataDate !== null) date = ` ${fill(z.zoneDate, { d: zoneDay(lang, dataDate) })}`;
  else if (readAt !== null) date = ` ${fill(z.zoneRead, { d: zoneDay(lang, berlinDayOf(readAt)) })}`;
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
  const q = esc(fill(BLOCKS_COPY[lang].place.zone.ask, { place: "\u0000" })).replace("\u0000", () => nameHtml(asked));
  return `<p class="pcard__ask"><span class="pcard__asklabel">${esc(BLOCKS_COPY[lang].place.ask.label)}:</span> <q class="pcard__q">${q}</q></p>${connectNoteLineHtml(lang, "place")}`;
}

/** A sentence as a note paragraph; nothing for an empty one. */
const noteOf = (html: string): string => (html === "" ? "" : `<p class="pcard__note">${html}</p>`);

/**
 * Today's low-emission-zone block after the cards of a point (today's site's `rulesHtml`): shown when the published
 * boundary answers for the point (inside, in a released area, outside within reach; a lifted zone's boundary is not
 * shown) or the curated list's entry for the point's Gemeinde says something. Its boundary sentence, its entry's
 * sentence, the review date, the question to an assistant and the answer's credits. A read that failed shows nothing,
 * as today's. Without the point's Gemeinde (its read was late or failed) its own entry was not asked, and a town whose
 * zone data may not be passed on speaks through that entry alone: "outside the zone of <neighbour>" would then read as
 * all clear, so only a point inside a published boundary is told.
 */
function zoneHtml(lang: Lang, r: BlockRead | null, town: string | null, pageSlug: string | null, centre: boolean): string {
  if (r === null || !isObj(r.data)) return "";
  if (town === null && !(isObj(r.data["zoneVerdict"]) && r.data["zoneVerdict"]["kind"] === "inside")) return "";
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
  // a card is shown or quiet, never both: with the road forecast the warnings card stands and says the all-clear itself;
  // with old warnings nothing is clear, and that card says so
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["warnings"]) || r.data["warnings"].length > 0 || oldWarningsOf(r) !== null || roadForecastHtml(lang, r.data, now) !== "") return "";
  const c = BLOCKS_COPY[lang].place;
  return (
    `<div class="place__clear"><p class="place__clearlead"><span aria-hidden="true">✓</span> <strong>${esc(c.clearLead)}</strong></p>` +
    `<ul class="place__clearlist"><li><span class="pcard__icon" aria-hidden="true">⛈</span> <strong>${esc(c.title.warnings)}</strong> — ${esc(c.warnings.clear)}</li></ul>${staleHtml(lang, r, now)}` +
    `<footer class="place__clearsrc" id="pcard-warnings-sources">${footOf(lang, r)}</footer></div>`
  );
}

/**
 * #1177/#1176 (owner 2026-11-05, decision 1), prod 0.11.7's `CARDS_OPEN`: on a phone a place's cards WITHOUT ROWS after the first stand
 * as their head, a legal notice if they carry one (#1040), and one "show" line; the rest of the card is a `.fold` that the
 * wide stylesheet opens from 601 px up with no script, and the whole card stays in the HTML (a crawler reads every row).
 * On a station page ({@link STATION_CARDS_OPEN}) the station's own block stands first and open, so every card of its area folds.
 */
export const CARDS_OPEN = 1;
export const STATION_CARDS_OPEN = 0;

/** A card carrying a badge (a line's, a stop's): a class attribute that starts with `pcard__badge`. The quote is a
 * character class so the source never opens a class literal the class register would read (`class-vocabulary`). */
const BADGE_CLASS = /\bclass=["]pcard__badge/u;
const NOTICE = /<p class="[^"]*\bpcard__notice\b[^"]*"[^>]*>[\s\S]*?<\/p>/gu;

/**
 * A card after its head folded (the digest's `foldAround`). Data-steward ruling FS-2026-11-06: the card's credit lines fold
 * WITH its data in the same `<details>` (FS1); the summary names every publisher of those lines (FS3); when some of the
 * card's data stands outside the fold (its "attention" state, or the Ampel's link to it) the lines the sources component
 * keeps in view (`mustShow`) are lifted out under the fold (FS4); a line of a class the ruling did not read always is
 * (FS8). The fuel card, and any card carrying a Tankerkönig price line, never folds (FS5), and neither does a card with
 * rows (owner 2026-12-22, `hasRows`): its first rows stand in view at every width, the rest behind the list's own fold.
 */
export function foldCard(lang: Lang, id: PlaceCardId, title: string, html: string, outside: boolean): string {
  if (id === "fuel" || html.includes("credit--fuel") || hasRows(html)) return html;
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

/** #1070: one motorway border crossing near a position outside Germany (`describeLocation`'s `borderCrossings`). */
export type BorderCrossing = { readonly road: string; readonly name: string; readonly metres: number };

/**
 * #1070: the nearest German town of a position outside Germany, and how far it lies; the motorway border crossings
 * near the position, and the credit line of the register they come from (HTML; empty when the answer credits none).
 */
export type PlaceOutside = { readonly place: string; readonly metres: number; readonly crossings?: readonly BorderCrossing[]; readonly credit?: string };

/**
 * #1070 (0.11.7's `outsideHtml`): the honest line over a border position's cards ("Außerhalb Deutschlands — nächster
 * deutscher Ort: Kehl, 4 km") and the nearest motorway border crossings, each linking its motorway page, under the
 * credit of the location code list they come from.
 */
export function outsideHtml(lang: Lang, o: PlaceOutside): string {
  const lead = `<p class="place__outside-lead"><strong>${esc(t(lang, "place.outsideLead", { place: "\u0000", d: distanceText(lang, o.metres) })).replace("\u0000", () => nameHtml(o.place))}</strong></p>`;
  const crossings = o.crossings ?? [];
  if (crossings.length === 0) return `<div class="place__outside">${lead}</div>`;
  const items = crossings
    .map((c) => `<li><a href="${esc(motorwayPath(lang, c.road))}" translate="no">${esc(c.road)}</a>${c.name === "" ? "" : ` · <span translate="no">${esc(c.name)}</span>`} · ${esc(distanceText(lang, c.metres))}</li>`)
    .join("");
  const foot = o.credit === undefined || o.credit === "" ? "" : `<footer class="place__outside-src">${o.credit}</footer>`;
  return `<div class="place__outside">${lead}<p class="place__outside-cross">${esc(t(lang, "place.outsideCrossings"))}</p><ul class="place__outside-list">${items}</ul>${foot}</div>`;
}

/**
 * The whole set in the digest's root (`<section class="place" id="place-cards">`, the shape the place page and the
 * around block of an object page embed): the heading, the Ampel, then each card in the main app's order.
 */
export function renderPlaceCards(lang: Lang, reads: PlaceCardReads, o: PlaceCardsOptions): string {
  const c = BLOCKS_COPY[lang].place;
  // the main app's two headings: a place's own cards ("Für Köln"), or the cards near a point ("In der Nähe von A2 …")
  const heading = esc(fill(o.slug === null ? c.headingNear : c.heading, { place: "\u0000" })).replace("\u0000", () => nameHtml(o.label));
  const page = o.slug ?? o.pageSlug ?? null;
  const share = page === null ? "" : `<p class="place__share"><a class="place__page" href="${esc(placePath(lang, page))}">${esc(c.pageLink)}</a></p>`;
  // #1088 AC 3: each card's head names the place it was read for (on a point's cards, the Gemeinde's page links it)
  const chipHref = o.slug !== null ? "#place" : o.pageSlug === undefined ? null : placePath(lang, o.pageSlug);
  // 0.11.7 paged a Gemeinde's own cards, first rows open (#1176); a point's cards stood whole (`cardList`)
  const fold = o.slug !== null;
  // an object page's cards read as its Gemeinde's (`townRead`): the town's chip, linking its page
  const townOwns = (id: PlaceCardId): boolean => reads.townRead?.ids.includes(id) ?? false;
  const cards: Record<PlaceCardId, () => string> = {
    warnings: () => warningsCard(lang, reads.weather, o.now, fold),
    stations: () => stationsCard(lang, reads.stops, reads.coaches, o.now, o.stations, o.ownStation ?? null, placePunctualityOf(reads.punctKreis, reads.punctLand), fold),
    fuel: () => (o.fuel === undefined ? fuelFrame(lang) : o.fuel === "" ? "" : cardHtml(lang, "fuel", c.title.fuel, o.fuel)),
    parking: () => parkingCard(lang, "parking", reads.parking, PLACE_RINGS_M.parking, o.now, reads.nearby, reads.at ?? null, reads.bays ?? null, fold),
    // a point's rows are not its Gemeinde's: only a place's own cards link their rows to its German page
    roads: () => roadsCard(lang, reads.roads, cityTrafficHtml(lang, reads.cityTraffic, o.now) + roadContextHtml(lang, reads.roadContext, o.now), o.now, o.slug, reads.at ?? null, fold),
    motorways: () => motorwaysCard(lang, reads.nearby, o.now, reads.roads, o.slug, fold),
    lorry: () => parkingCard(lang, "lorry", reads.lorry, PLACE_RINGS_M.lorry, o.now, null, (townOwns("lorry") ? reads.townRead?.at : reads.at) ?? null, null, fold),
    charging: () => chargingCard(lang, reads.charging, o.now, o.ownCharging ?? null, o.chargingFilter, fold),
    groceries: () => needCard(lang, "groceries", reads.nearby, o.now, fold),
    health: () => needCard(lang, "health", reads.nearby, o.now, fold),
    money: () => needCard(lang, "money", reads.nearby, o.now, fold),
    food: () => needCard(lang, "food", reads.nearby, o.now, fold),
    lodging: () => needCard(lang, "lodging", reads.nearby, o.now, fold),
    garage: () => needCard(lang, "garage", reads.nearby, o.now, fold),
    police: () => needCard(lang, "police", reads.nearby, o.now, fold),
    toilets: () => needCard(lang, "toilets", reads.nearby, o.now, fold),
    neighbours: () => (reads.neighbours === undefined ? "" : neighboursCard(lang, reads.neighbours, o.now, fold)),
    speed: () => speedCard(lang, reads.speed, reads.speedTown, o.now, fold),
  };
  const ampel = placeAmpelHtml(lang, o.label, reads.roads, reads.weather, o.now, reads.at ?? null, placeMapMarks(lang, reads, o));
  const open = o.open ?? CARDS_OPEN;
  const reason = firstReason(lang, reads.roads, reads.weather, o.now);
  let shown = 0;
  const jumps: { id: PlaceCardId; title: string; html: string }[] = [];
  const bodies = PLACE_CARD_ORDER.map((id) => {
    const html = withFresh(townOwns(id) && reads.townRead !== undefined ? withPlaceChip(lang, id, cards[id](), reads.townRead.label, placePath(lang, reads.townRead.slug)) : withPlaceChip(lang, id, cards[id](), o.label, chipHref, id !== "speed" || !listsStreets(reads, o.now)), cardFreshHtml(lang, id, reads, o.now)).replace(ASK_SLOT, () => cardAskHtml(lang, id, o.label));
    if (!html.startsWith("<article")) return html;
    jumps.push({ id, title: c.title[id], html });
    shown += 1;
    if (shown <= open) return html;
    // the card's data stands outside its fold when it asks for attention, the Ampel links a reason to it, it carries a
    // badge (a line's, a stop's), or its count stands in the first block's jump links (FS4)
    const outside = html.startsWith(`<article class="pcard pcard--attention"`) || ampel.includes(`href="#pcard-${id}"`) || BADGE_CLASS.test(html) || (o.slug !== null && (rowsCountOf(html) ?? 0) > 0);
    return foldCard(lang, id, c.title[id], html, outside);
  }).filter((x) => x !== "");
  // the stops with their departure boards take the full width, and so does the card before them (`site.css`,
  // `.pcard__board`); in three columns the speed cameras' card does too
  const board = (i: number): boolean => bodies[i]?.includes("pcard__board") ?? false;
  const body = packed(bodies, (i, columns) => board(i) || board(i + 1) || (columns === 3 && bodies[i]!.includes(' id="pcard-speed"')));
  return (
    `<section class="place" id="place-cards" aria-labelledby="place-title">${o.slug === null ? "" : placeFirstHtml(lang, ampel, reason?.text, reads.roads, jumps, o.now, reads.at ?? null, reason?.credits)}<h2 class="place__title" id="place-title">${heading}</h2>${o.outside === undefined ? "" : outsideHtml(lang, o.outside)}${share}` +
    ampel +
    (body === "" ? "" : `<div class="place__cards">${body}</div>`) +
    placeZoneHtml(lang, reads, o, page) +
    quietHtml(lang, reads.weather, o.now) +
    `</section>`
  );
}

/**
 * The set's frame when its cards are read in the browser (`lib/place-cards-later.ts`): the heading and the page link a
 * render of the cards carries, then each card of the order with its head (icon, title, the place and radius chip) and
 * no data — the error sentence a page without script keeps, and the loading one the page's script shows while it asks
 * the cards (`ask`, the fragment's address, on the section). Nothing is read for it; the neighbouring towns, a place's
 * own card, are none of an object's area.
 */
export function placeCardFramesHtml(lang: Lang, ask: string, o: { readonly label: string; readonly pageSlug?: string; readonly town?: string }): string {
  const c = BLOCKS_COPY[lang].place;
  const heading = esc(fill(c.headingNear, { place: "\u0000" })).replace("\u0000", () => nameHtml(o.label));
  const share = o.pageSlug === undefined ? "" : `<p class="place__share"><a class="place__page" href="${esc(placePath(lang, o.pageSlug))}">${esc(c.pageLink)}</a></p>`;
  const chipHref = o.pageSlug === undefined ? null : placePath(lang, o.pageSlug);
  const later = `<p class="pcard__note pcard__laterjs">${esc(c.laterNoScript)}</p><p class="pcard__note pcard__laterloading" hidden>${esc(t(lang, "tile.loading"))}</p><p class="pcard__note pcard__latererror" hidden>${esc(t(lang, "tile.errorNote"))}</p>`;
  const body = PLACE_CARD_ORDER.filter((id) => id !== "neighbours")
    // the town's cards (`TOWN_CARD_IDS`) wear the town's chip, as the cards that replace them will
    .map((id) => withPlaceChip(lang, id, cardHtml(lang, id, c.title[id], later).replace(ASK_SLOT, ""), o.town !== undefined && (TOWN_CARD_IDS as readonly PlaceCardId[]).includes(id) ? o.town : o.label, chipHref))
    .join("");
  return `<section class="place place--later" id="place-cards" aria-labelledby="place-title" data-vf-cards="${esc(ask)}"><h2 class="place__title" id="place-title">${heading}</h2>${share}<div class="place__cards">${body}</div></section>`;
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
        const m = roadMark(lang, x.s, x.anchor, card, roads, o.now);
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
 * `ringed` false: the card holds rows of no known distance, so no radius is named.
 */
export function placeChipHtml(lang: Lang, id: PlaceCardId, at: string, href: string | null, ringed = true): string {
  const ring = ringed ? CHIP_RING_M[id] : undefined;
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
  return r === null || r === undefined || r.stale ? "" : id === "warnings" ? warningsFreshHtml(lang, r, now) : freshHtml(lang, r, now);
}

/** A card with its sign at the end of its head, after the chip; "" stays "". */
function withFresh(html: string, fresh: string): string {
  const end = html.indexOf("</header>");
  if (fresh === "" || !html.startsWith("<article") || end < 0) return html;
  return html.slice(0, end) + fresh + html.slice(end);
}

/** A card with its chip at the end of its head; "" stays "". */
function withPlaceChip(lang: Lang, id: PlaceCardId, html: string, at: string, href: string | null, ringed = true): string {
  const end = html.indexOf("</header>");
  if (!html.startsWith("<article") || end < 0) return html;
  return html.slice(0, end) + placeChipHtml(lang, id, at, href, ringed) + html.slice(end);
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

/** The Gemeinde a point's cards resolve to: its name, its place page's slug and its official key when named (`gemeindeOf`). */
export type PointGemeinde = { readonly label: string; readonly slug: string; readonly ags?: string };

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
    readonly reads?: PlaceCardReads | Promise<PlaceCardReads>;
    /** How many cards stand open before the rest fold (`PlaceCardsOptions.open`). */
    readonly open?: number;
    /** #1070: the position lay outside Germany; its nearest German town (`PlaceCardsOptions.outside`). */
    readonly outside?: PlaceOutside;
    /** #1081: the charging filter the page's address names (a station's page): the charging card's bar and choice. */
    readonly chargingFilter?: ChargingFilter;
    /**
     * #1166: where the caller's one deadline for these cards ends (epoch ms): every read here gets what is left of it,
     * never a fresh `timeoutMs` of its own after the caller's earlier reads. Absent, each read has `timeoutMs`.
     */
    readonly endsAt?: number;
    /** The point's own card reads (`readPlaceCards` at `at`), already asked by the caller beside its earlier reads. */
    readonly cardReads?: Promise<PlaceCardReads>;
    /**
     * A place page's cards (a point's `pt:` page): the stations card's region lead and the rows by street of the
     * municipality's speed-check list (`readTownSpeed`) are read too, by the Gemeinde's key,
     * as on the place page by its slug. An object page's area (a station's, a charging site's, an exit's) reads none.
     */
    readonly regionLead?: boolean;
  } = {},
): Promise<ObjectArea> {
  const t = o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs };
  const left = (): { readonly timeoutMs?: number } => (o.endsAt === undefined ? t : { timeoutMs: Math.max(1, o.endsAt - Date.now()) });
  // the point's Gemeinde beside the cards' reads: the link by which the page's script reads the fuel card's prices, the
  // place whose neighbouring towns are listed and whose zone entry is read. `place`: the caller's own `describeLocation`
  // read of the same point (a station's, a charging site's), so the point is described once per page, or null for none;
  // else read here (a page's own point is kept, `SITE_CACHE_RULES`).
  const place: Promise<PointGemeinde | null> = Promise.resolve(o.place === undefined ? gemeindeOfPoint(cache, lang, at, { ...t, nearest: true }) : o.place);
  const singleReads = async (): Promise<PlaceCardReads> => {
    // the Gemeinde's own cards are asked once it is named, with what is left of the deadline then
    const aroundPoint = place.then((g) => {
      const l = left();
      // a place page's stations card's region lead (its Kreis and its Land) beside them, within the same deadline
      return Promise.all([g === null ? Promise.resolve(undefined) : readBlock(cache, lang, NEIGHBOURS_PATH, { placeId: g.slug }, l), readBlock(cache, lang, ZONE_PATH, zoneQuery(at, g?.label ?? null), l), o.regionLead === true ? readPlacePunctuality(cache, lang, g?.ags, l) : Promise.resolve(undefined), o.regionLead === true ? readTownSpeed(cache, lang, speedCellAt(at), g?.ags, l) : Promise.resolve(undefined)]);
    });
    const [cardReads, [neighbours, zone, punct, speedTown]] = await Promise.all([o.cardReads ?? readPlaceCards(cache, lang, at, left()), aroundPoint]);
    return { ...cardReads, ...(neighbours === undefined ? {} : { neighbours }), zone, ...(punct ?? {}), ...(speedTown === undefined ? {} : { speedTown }) };
  };
  const evReads = o.chargingFilter === undefined ? Promise.resolve(null) : placeChargingReads(cache, lang, at, o.chargingFilter, left());
  const [reads, fuel, g, ev] = await Promise.all([
    o.reads ?? singleReads(),
    o.fuel,
    place,
    evReads,
  ]);
  // no card answered inside the deadline (a 5xx, a refusal, the deadline): the loading state, asked again by the page
  if (blockReads(reads).every((x) => x === null || x === undefined)) return { kind: "loading", html: areaLoading(lang) };
  // a read another page runs (joined) may end after this deadline: the stops are then named, not linked
  const links = stationLinksOf(cache, reads.stops, left().timeoutMs);
  const stations = await (o.endsAt === undefined ? links : withDeadline(links, Math.max(1, o.endsAt - Date.now()), null));
  return {
    kind: "ok",
    html: renderPlaceCards(lang, reads, { label, slug: null, now: placeCardsNow(reads, o.now ?? new Date()), ...(o.chargingFilter === undefined ? {} : { chargingFilter: placeChargingFilter(o.chargingFilter, reads.charging, ev) }), ...(o.open === undefined ? {} : { open: o.open }), ...(o.outside === undefined ? {} : { outside: o.outside }), ...(stations === undefined ? {} : { stations }), ...(fuel === undefined ? {} : { fuel }), ...(g === null ? {} : { pageSlug: g.slug, town: g.label }), ...(o.ownCharging === undefined ? {} : { ownCharging: o.ownCharging }), ...(o.ownStation === undefined ? {} : { ownStation: o.ownStation }) }),
  };
}
