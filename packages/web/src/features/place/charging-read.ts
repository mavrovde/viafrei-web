/** The reads of the charging card's filter. */
import type { ApiCache } from "../../api/cache.js";
import { type ChargingFilter, chargingApiQueryOf, isChargingFiltered } from "../../blocks/charging-filter-bar.js";
import { CHARGING_LIST_PATH } from "../../blocks/charging-page.js";
import { type BlockRead, readBlock } from "../../blocks/common.js";
import type { Lang } from "../../site/pages.js";
import { CHARGING_CARD_LIMIT, CHARGING_CARD_RADIUS_M } from "./rules.js";

/**
 * The charging filter over the card's circle (`CHARGING_CARD_RADIUS_M`). `circle` is a read of the circle asked for at
 * most `limit` sites (the card's own read on a page with no choice; under a choice the circle's read); fewer sites than
 * `limit` is the whole circle. `narrowed` is the read narrowed to the filter as the API keeps it, asked only under a
 * choice. The page filters the circle's sites itself, as the station page does.
 */
export type PlaceChargingFilter = { readonly filter: ChargingFilter; readonly circle: BlockRead | null; readonly limit: number; readonly narrowed?: BlockRead | null };
type FilterReads = { readonly circle: BlockRead | null; readonly narrowed: BlockRead | null };

/** The most sites one circle read holds (the API's `limit` maximum for `listChargingOptions`): a read under it held the whole circle. */
const CIRCLE_LIMIT = 100;

/**
 * The reads a charging filter adds at `at`, asked beside the cards' own: none with no choice (the bar is drawn from the
 * card's own read, so a page with no choice reads nothing more than its cards); under a choice, a person's view kept out
 * of every index, the circle's read and the API's read narrowed to the choice.
 */
export async function placeChargingReads(cache: ApiCache, lang: Lang, at: string, filter: ChargingFilter, t: { readonly timeoutMs?: number }): Promise<FilterReads | null> {
  if (!isChargingFiltered(filter)) return null;
  const q = { at, radius_m: CHARGING_CARD_RADIUS_M, limit: CIRCLE_LIMIT };
  const [circle, narrowed] = await Promise.all([readBlock(cache, lang, CHARGING_LIST_PATH, q, t), readBlock(cache, lang, CHARGING_LIST_PATH, { ...q, ...chargingApiQueryOf(filter) }, t)]);
  return { circle, narrowed };
}

/** The charging card's filter from the card's own read and the filter's reads (`placeChargingReads`). */
export function placeChargingFilter(filter: ChargingFilter, card: BlockRead | null | undefined, extra: FilterReads | null): PlaceChargingFilter {
  return extra === null ? { filter, circle: card ?? null, limit: CHARGING_CARD_LIMIT } : { filter, ...extra, limit: CIRCLE_LIMIT };
}
