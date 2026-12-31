/**
 * The reads of a place's cards: each by itself (`readPlaceCards`), or all in one request (`readPlaceCardsBundle`). What is
 * read is what the registered cards ask for (`PlaceCard.asks`); where each read comes from is one row of `SOURCES`.
 */
import type { ApiCache, TellDeadline } from "../../api/cache.js";
import { apiTextLangOf } from "../../api/client.js";
import { type NewPlaceCardKey, offersCard, PLACE_CARDS_PATH, type PlaceCardKey } from "../../api/place-cards.js";
import { CHARGING_LIST_PATH, chargingCardQuery } from "../charging/rules.js";
import { type BlockRead, readBlock } from "../../blocks/common.js";
import { metaOf } from "../../shared/answer-meta.js";
import { noteFailedRead, type ReadFailure } from "../../lib/failed-reads.js";
import { SETTINGS } from "../../lib/settings.js";
import { arr, isObj, num, str } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import type { PlaceCard } from "./card.js";
import { type Point, pointOf } from "./cells.js";
import { mergedRows, readLorry } from "./lorry-read.js";
import { placeCards } from "./register.js";
import { BAY_RADIUS_M, BAY_ROWS, NEEDS, PLACE_LIMITS, PLACE_RINGS_M, ROADS_AHEAD_DAYS } from "./rules.js";
import { readSpeedCell } from "./speed-read.js";

/**
 * The reads of one place's cards; `neighbours` undefined: not asked (a point that is no place, an exit). A read no card of
 * the register asks for is absent, whatever its type says: `placeCard` lets no card see it.
 */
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
  readonly zone?: BlockRead | null | undefined;
  /**
   * The public transport card's region lead (`listTransitDisruptions` at the place's Kreis and its Land, read side by
   * side within the cards' deadline): undefined when not asked (no official key), null when a read failed.
   */
  readonly punctKreis?: BlockRead | null;
  readonly punctLand?: BlockRead | null;
};

/** The reads themselves, without the point they were read at. */
export const blockReads = (reads: PlaceCardReads): readonly (BlockRead | null | undefined)[] => Object.entries(reads).flatMap(([k, v]) => (k === "at" ? [] : [v as BlockRead | null | undefined]));

/** The nearby read's query at `at`: the junctions and every need. The station page asks the very same (one cached answer). */
/** `motorways`: each nearest motorway with its catalogue row and its lamp, in the same read (the motorways card's lamps). */
export const nearbyQuery = (at: string) => ({ at, radius_m: PLACE_RINGS_M.nearby, categories: ["junction", "motorways", ...NEEDS].join(",") });

/** The neighbouring towns' operation: the towns around a place, its own Gemeinde left out. */
export const NEIGHBOURS_PATH = "/v1/places/{placeId}/neighbours";

/** The driving rules' operation, asked with topic lez: the low-emission zone at a point. */
export const ZONE_PATH = "/v1/driving-rules";

/**
 * The town name the zone is asked with (`city`), as `zoneQuery` and the bundle pass it: 2 to 60 characters (code
 * points, as the API counts them), else none. The bundle refuses a city outside them with 400 for the whole request,
 * so such a name is never sent: the zone is then asked by the point alone.
 */
const cityOf = (town: string | null | undefined): string | null => {
  const n = town === null || town === undefined ? 0 : [...town].length;
  return n >= 2 && n <= 60 ? (town ?? null) : null;
};

/** The zone read's query at `at`; `town` (the point's Gemeinde) also asks the curated list's entry, as today's card reads it by the Gemeinde. */
export const zoneQuery = (at: string, town: string | null) => {
  const city = cityOf(town);
  return { topic: "lez", at, ...(city === null ? {} : { city }) };
};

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
 * What the stations card asks beside the departures (`listStopBoards` include), as the bundle's stops card asks it:
 * each stop's lifts and escalators, and its step-free survey (Release B).
 */
export const STOP_BOARD_INCLUDE = "facilities,survey";

/** What a read by itself is asked with: the point, and the place's id where the page has one. */
type Alone = { readonly cache: ApiCache; readonly lang: Lang; readonly at: string; readonly t: { readonly timeoutMs?: number; readonly signal?: AbortSignal }; readonly placeId?: string };
/** The bundle's answer: `card`, one of its cards (null: it failed); `offered`, one the API may not offer (undefined: it does not); `unlessOff`, a card that is absent, not failed, where the API has it switched off. */
type Bundled = { readonly card: (k: PlaceCardKey) => BlockRead | null; readonly offered: (k: NewPlaceCardKey) => BlockRead | null | undefined; readonly unlessOff: (k: PlaceCardKey) => BlockRead | null | undefined; readonly placeId?: string };
/** A read a card can ask for. The zone is none: it is the set's own block. */
export type ReadKey = Exclude<keyof PlaceCardReads, "at" | "zone">;

/** A read that is always made: both ways answer it, if only by null, that it failed. */
type WholeSource = { readonly alone: (q: Alone) => Promise<BlockRead | null>; readonly bundled: (b: Bundled) => BlockRead | null };
/** A read that may be absent (`PlaceCardReads` marks it optional). */
type PartSource = { readonly alone?: (q: Alone) => Promise<BlockRead | null> | undefined; readonly bundled?: (b: Bundled) => BlockRead | null | undefined };
/** One row for each read; one that is never absent does not compile without both ways. */
export type ReadSources = { readonly [K in ReadKey]: undefined extends PlaceCardReads[K] ? PartSource : WholeSource };

/**
 * Where each read comes from, in the order the single ones are asked: `alone`, a request of its own; `bundled`, its card
 * of the one request; undefined from either: not asked. A read with neither rests on the place's official key, so the
 * page that knows it asks (`readTownSpeed`, `readPlacePunctuality`).
 */
const SOURCES: ReadSources = {
  roads: {
    alone: ({ cache, lang, at, t }) => readBlock(cache, lang, "/v1/road-conditions", { at, radius_m: PLACE_RINGS_M.roads, limit: PLACE_LIMITS.roads, horizon_days: ROADS_AHEAD_DAYS }, t),
    bundled: (b) => b.card("roads"),
  },
  weather: { alone: ({ cache, lang, at, t }) => readBlock(cache, lang, "/v1/weather-risk", { at }, t), bundled: (b) => b.card("weather") },
  parking: { alone: ({ cache, lang, at, t }) => readBlock(cache, lang, "/v1/parking-options", { at, radius_m: PLACE_RINGS_M.parking, limit: PLACE_LIMITS.parking }, t), bundled: (b) => b.card("parking") },
  // the bundle asks both kinds at the point, as `readLorry` does where the cell's answer is not exact
  lorry: { alone: ({ cache, lang, at, t }) => readLorry(cache, lang, at, t), bundled: (b) => mergedRows(b.card("lorryParks"), b.card("restAreas")) },
  charging: { alone: ({ cache, lang, at, t }) => readBlock(cache, lang, CHARGING_LIST_PATH, chargingCardQuery(at), t), bundled: (b) => b.card("charging") },
  nearby: { alone: ({ cache, lang, at, t }) => readBlock(cache, lang, "/v1/nearby", nearbyQuery(at), t), bundled: (b) => b.card("nearby") },
  stops: { alone: ({ cache, lang, at, t }) => readBlock(cache, lang, "/v1/stop-boards", { at, radius_m: PLACE_RINGS_M.stops, include: STOP_BOARD_INCLUDE }, t), bundled: (b) => b.card("stops") },
  speed: { alone: ({ cache, lang, at, t }) => readSpeedCell(cache, lang, at, t), bundled: (b) => b.card("speed") },
  // a read of its own only until the API's parking answer carries the disabled-badge bays
  bays: { alone: ({ cache, lang, at, t }) => readBlock(cache, lang, "/v1/parking-bays", { at, kind: "disabled", radius_m: BAY_RADIUS_M, limit: BAY_ROWS }, t), bundled: (b) => b.unlessOff("bays") },
  neighbours: {
    alone: ({ cache, lang, t, placeId }) => (placeId === undefined ? undefined : readBlock(cache, lang, NEIGHBOURS_PATH, { placeId }, t)),
    bundled: (b) => (b.placeId === undefined ? undefined : b.card("neighbours")),
  },
  cityTraffic: { bundled: (b) => b.offered("cityTraffic") },
  roadContext: { bundled: (b) => b.offered("roadContext") },
  coaches: { bundled: (b) => b.offered("coaches") },
  speedTown: {},
  punctKreis: {},
  punctLand: {},
};

/**
 * The reads made whatever the cards ask for: the Ampel and the first block rest on the roads and the weather, the live
 * answers under the cards' questions (`lib/place-asks.ts`) on the weather, the charging and the parking.
 */
const SET_READS: readonly ReadKey[] = ["roads", "weather", "parking", "charging"];
/** The reads to make for the cards of `register`, in the order of `SOURCES`. */
function askedReads(register: readonly PlaceCard[]): readonly ReadKey[] {
  const asked = new Set([...SET_READS, ...register.flatMap((card) => card.asks)]);
  return (Object.keys(SOURCES) as ReadKey[]).filter((k) => asked.has(k));
}
/** The reads made, with their point: one that was not asked is absent. */
function gathered(at: string, made: readonly (readonly [ReadKey, BlockRead | null | undefined])[]): PlaceCardReads {
  const point = pointOf(at);
  return { ...(point === null ? {} : { at: point }), ...Object.fromEntries(made.filter(([, r]) => r !== undefined)) } as PlaceCardReads;
}

/**
 * Every read the cards of `register` ask for, in parallel, at `at` ("lat,lon"); `placeId` (a place's id or slug) also asks
 * its neighbouring towns.
 */
export async function readPlaceCards(
  cache: ApiCache,
  lang: Lang,
  at: string,
  o: { readonly timeoutMs?: number; readonly placeId?: string; readonly signal?: AbortSignal } = {},
  register: readonly PlaceCard[] = placeCards(),
): Promise<PlaceCardReads> {
  const { placeId, ...t } = o;
  const q: Alone = { cache, lang, at, t, ...(placeId === undefined ? {} : { placeId }) };
  return gathered(at, await Promise.all(askedReads(register).map(async (k) => [k, await SOURCES[k].alone?.(q)] as const)));
}

/**
 * The API permits a bundled read holds at the site key's admission (`WEB_PLACE_CARDS_BUNDLE_PERMITS`, the API's
 * `cards_inflight` share): the site's limiter counts them, so its calls in flight never ask the key for more than its
 * share (`VIAFREI_API_MAX_IN_FLIGHT`).
 */
export const PLACE_CARDS_BUNDLE_PERMITS = SETTINGS.placeCardsBundlePermits;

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

/** Why a card of the bundle gave no answer: its own status, or an answer of another shape. */
function cardFailure(data: unknown, k: PlaceCardKey | NewPlaceCardKey): ReadFailure {
  const c = isObj(data) ? data[k] : undefined;
  const status = isObj(c) ? num(c["status"]) : null;
  return status === null || status === 200 ? "unreadable" : `status ${status}`;
}

/**
 * Every read of `at` the registered cards ask for, in one request (`listPlaceCards`), as `readPlaceCards` and the zone read (`zoneQuery`) answer them,
 * with the neighbouring towns of `placeId` when it is given: each card is its own operation's answer at the query
 * the single read asks, so it renders as that read's. The read is the limiter's card lane, under the caller's deadline;
 * its freshness is the bundle's own (its age, stale or not), the shortest of its cards' (`honourCacheControl`).
 * A card whose status is no 200 is that card's failure alone: its last good answer kept beside the bundle
 * (`partsOf`), stale, while the site may still serve it, else the card's error, as a failed single read is; the
 * bundle not read at all is every card's error.
 *
 * `tell`: the call tells the API its deadline, so the cards that are ready arrive inside it (`CachedReadOptions.tell`).
 * `first`: the bundle is the answer's own read, so it starts with the pages' own reads (`CachedReadOptions.first`).
 */
export async function readPlaceCardsBundle(
  cache: ApiCache,
  lang: Lang,
  at: string,
  o: { readonly timeoutMs?: number; readonly tell?: TellDeadline; readonly first?: boolean; readonly placeId?: string; readonly town?: string | null } = {},
  register: readonly PlaceCard[] = placeCards(),
): Promise<PlaceCardReads & { readonly zone: BlockRead | null | undefined }> {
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
    const shown = now !== null || held === undefined ? now : cardOf({ [k]: held.value }, k, held.ageMs, true);
    if (shown === null) noteFailedRead(`${PLACE_CARDS_PATH} ${k}`, cardFailure(answer.envelope.data, k));
    return shown;
  };
  // a card the API does not offer is absent, no failure (`offersCard`); nor is one of a bundle that was not read, whose
  // other cards say so
  const offered = (k: NewPlaceCardKey): BlockRead | null | undefined => (read && offersCard(answer.envelope.data, k) ? card(k) : undefined);
  const unlessOff = (k: PlaceCardKey): BlockRead | null | undefined => (read && !offersCard(answer.envelope.data, k) ? undefined : card(k));
  const b: Bundled = { card, offered, unlessOff, ...(o.placeId === undefined ? {} : { placeId: o.placeId }) };
  return { ...gathered(at, askedReads(register).map((k) => [k, SOURCES[k].bundled?.(b)] as const)), zone: unlessOff("rules") };
}
