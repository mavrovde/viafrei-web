/** How long the site search waits, how much it keeps and how many it lists; every one a setting. */
import type { CacheRule } from "../../api/cache.js";
import { heapShareBytes } from "../../lib/heap-budget.js";
import { SETTINGS } from "../../lib/settings.js";

/** The held lists (motorways, junctions, roads, stations): asked at most hourly, the last good list kept a day. */
export const SEARCH_HELD_RULE: CacheRule = { freshMs: SETTINGS.searchHeldFreshMs, maxStaleMs: SETTINGS.searchHeldMaxStaleMs };
/** A held list's own read deadline: the station list is ~8,500 records; no page waits this long, so a slow first read still lands for the next search. */
export const SEARCH_HELD_TIMEOUT_MS = SETTINGS.searchHeldTimeoutMs;
/** The held lists' heap: the station and junction lists of one language with room, at most; a share of the old space (viafrei-web#116). */
export const SEARCH_API_BUDGET_BYTES = heapShareBytes("search", SETTINGS.searchStoreCeilingBytes);
/** How long a kind may take: for a suggestion list, and for a results page. */
export const SEARCH_SUGGEST_DEADLINE_MS = SETTINGS.searchSuggestDeadlineMs;
export const SEARCH_RESULTS_DEADLINE_MS = SETTINGS.searchResultsDeadlineMs;
/**
 * #1111 AC 7: how long the results page waits at most; its kinds answer within `SEARCH_RESULTS_DEADLINE_MS`, so this
 * leaves the render inside the two-second ceiling of a cold page even when the API does not answer at all.
 */
export const SEARCH_PAGE_TIMEOUT_MS = SETTINGS.searchPageTimeoutMs;
/** #1111 AC 7: how long the header's suggestions wait at most, a suggestion at p95 within 300 ms. */
export const HEADER_SUGGEST_TIMEOUT_MS = SETTINGS.headerSuggestTimeoutMs;
/** The hits of each kind: a suggestion list's first few, or a results page's page. */
export const SUGGEST_PER_KIND = SETTINGS.searchSuggestPerKind;
export const RESULTS_PER_PAGE = SETTINGS.searchResultsPerPage;
/** The place list's most entries, across places, areas and points of interest. */
export const PLACE_SUGGEST_LIMIT = SETTINGS.searchPlaceSuggestLimit;
/** The addresses, the city districts and the points of interest in that list. */
export const ADDRESS_SUGGEST_LIMIT = SETTINGS.searchAddressSuggestLimit;
export const DISTRICT_SUGGEST_LIMIT = SETTINGS.searchDistrictSuggestLimit;
export const POI_SUGGEST_LIMIT = SETTINGS.searchPoiSuggestLimit;
/** How many city districts the read asks: the API's largest `limit` for `listPlaces`, so the five listed are chosen from more. */
export const DISTRICT_ASK_LIMIT = SETTINGS.searchDistrictAskLimit;
