/**
 * What a Land page reads, each by the Land's code (01 to 16). The page stands or falls with the Land's motorways; every
 * other read that fails says so in its card, nothing is guessed. No fuel figure is read (MF1).
 */
import type { ApiCache } from "../../api/cache.js";
import { type BlockRead, readBlock } from "../../blocks/common.js";
import { asOneRead, type LongListRead, readLongList } from "../../blocks/long-list.js";
import type { LiveMapReads } from "../live-map/figure.js";
import { readLiveMapWithin } from "../live-map/read.js";
import { LIVE_MAP_READ_MS } from "../live-map/rules.js";
import { type PlaceIndexEntry, placesOfLand } from "../../lib/place-catalogue.js";
import { SETTINGS } from "../../lib/settings.js";
import type { Lang } from "../../site/pages.js";
import { AFFECTED_PATH } from "../station/top.js";
import { STATE_LIMITS } from "./rules.js";
import { longClosures } from "./situations.js";

/** A list of the Land the page chooses from; `cut`: not read to its end. */
export type ListRead = BlockRead & { readonly cut?: boolean };

/** Every read a Land page makes; null for a read that failed with nothing kept. */
export type StateReads = {
  /** The Land's motorways: the lamp, the time and the reports; its `roads` gives the counts by road and kind. */
  readonly roads: BlockRead;
  readonly jams: ListRead | null;
  /** The regional punctuality of the Land's kreisfreie Städte. */
  readonly national: BlockRead | null;
  readonly alerts: BlockRead | null;
  readonly weather: BlockRead | null;
  /** The area, the capitals, the neighbours and the largest towns with their lamps. */
  readonly facts: BlockRead | null;
  /** The motorway roadworks that begin in the next seven days (`horizon_days=7&starting=true`: each by its next window). */
  readonly week?: ListRead | null;
  /** The stations ranked by what affects them now (`listAffectedStations` with `state`, its most). */
  readonly stations?: BlockRead | null;
  /** Every motorway with the Länder it runs through (`listMotorways`, the motorway index's read): the map's links. */
  readonly motorways?: BlockRead | null;
  /** The motorway closures in force for at least a day (`min_age_h`). */
  readonly long?: ListRead | null;
  /** Today's jams placed in the Land, hour by hour (`getStateTimeline`). */
  readonly timeline?: BlockRead | null;
  /** The live map's reads, when they answered within the page's budget for its map (`LIVE_MAP_READ_MS`). */
  readonly live?: LiveMapReads | null;
  /** The Land's places of the place sitemap's size and more (`placesOfLand`). */
  readonly places?: readonly PlaceIndexEntry[] | null | undefined;
};

type Timeout = { readonly timeoutMs?: number };
const CONDITIONS = "/v1/states/{state}/road-conditions" as const;
const motorwaysOf = (code: string, more: Readonly<Record<string, string | number>> = {}) => ({ state: code, road_class: "motorway", limit: STATE_LIMITS.situations, ...more });

/** The hours a list of a Land is narrowed by: none for the jams and the week's works, which the API narrows by no hours of their own. */
type Hours = Omit<Parameters<typeof readLongList>[1], "reads">;
const EVERY: Hours = { first: 0, fewest: 0, most: 0, shown: 0, hoursOf: () => [] };
/** The oldest closures, by the hours they have been in force. */
const oldest = (now: Date): Hours => ({ first: STATE_LIMITS.longAgeH, fewest: STATE_LIMITS.longAgeH, most: 8760, shown: STATE_LIMITS.long, hoursOf: (pages) => longClosures(asOneRead({ pages, cut: true }), now).map((c) => (now.getTime() - c.since.getTime()) / 3_600_000) });

/** One list of the Land's motorways, read as far as the page's choice among it needs (`blocks/long-list.ts`). */
async function listOf(cache: ApiCache, lang: Lang, code: string, more: Readonly<Record<string, string | number>>, hours: Hours, o: Timeout): Promise<ListRead | null> {
  const read: LongListRead = await readLongList(CONDITIONS, { ...hours, reads: SETTINGS.stateListReads }, (least, cursor) => readBlock(cache, lang, CONDITIONS, motorwaysOf(code, { ...more, ...(least > 0 ? { min_age_h: least } : {}), ...(cursor === null ? {} : { cursor }) }), o));
  return asOneRead(read);
}

/** The page's reads but the first, in parallel; `index`: the cache that holds the sitemaps' lists. */
export async function readStateParts(cache: ApiCache, lang: Lang, code: string, o: Timeout = {}, index?: ApiCache, now: Date = new Date()): Promise<Omit<StateReads, "roads">> {
  const [jams, national, alerts, weather, facts, week, stations, long, timeline, motorways, live, places] = await Promise.all([
    listOf(cache, lang, code, { kinds: "jam" }, EVERY, o),
    readBlock(cache, lang, "/v1/germany", {}, o),
    readBlock(cache, lang, "/v1/states/{state}/service-alerts", { state: code, limit: STATE_LIMITS.alerts }, o),
    readBlock(cache, lang, "/v1/states/{state}/weather", { state: code }, o),
    readBlock(cache, lang, "/v1/states/{state}/facts", { state: code }, o),
    listOf(cache, lang, code, { kinds: "roadworks", horizon_days: STATE_LIMITS.weekDays, starting: "true" }, EVERY, o),
    readBlock(cache, lang, AFFECTED_PATH, { limit: STATE_LIMITS.affected, state: code }, o),
    listOf(cache, lang, code, { kinds: "closure" }, oldest(now), o),
    readBlock(cache, lang, "/v1/states/{state}/timeline", { state: code }, o),
    readBlock(cache, lang, "/v1/motorways", undefined, o),
    readLiveMapWithin(cache, lang, LIVE_MAP_READ_MS, o),
    index === undefined ? undefined : placesOfLand(index, code, o.timeoutMs),
  ]);
  return { jams, national, alerts, weather, facts, week, stations, long, timeline, motorways, live, places };
}

/**
 * The Land's motorways: the page's own read (`first`), started before every card read when calls queue; in the card lane
 * it waited behind other pages' cards and failed at its deadline.
 */
export const readStateRoads = (cache: ApiCache, lang: Lang, code: string, o: Timeout = {}): Promise<BlockRead | null> => readBlock(cache, lang, CONDITIONS, motorwaysOf(code), { ...o, first: true });

/** The index row's read: the lamp and the counts of one Land's motorways (one report asked, the counts are before the limit). */
export const readStateRow = (cache: ApiCache, lang: Lang, code: string, o: Timeout = {}): Promise<BlockRead | null> => readBlock(cache, lang, CONDITIONS, motorwaysOf(code, { limit: 1 }), o);
