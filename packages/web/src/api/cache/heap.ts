/** The heap a cache may hold and what each entry is counted as: the budget, its shares, and which entries make room. */
import { HEAP_SHARES, OLD_SPACE_BYTES, checkShelfHeadroom, heapShareBytes } from "../../lib/heap-budget.js";
import { SETTINGS } from "../../lib/settings.js";

/** The most held heap a cache may have, whatever the heap limit: the fixed budget before viafrei-web#116. */
export const DEFAULT_BUDGET_BYTES = SETTINGS.apiCacheCeilingBytes;
/**
 * The share of a cache's heap budget, percent, its pinned entries may hold together (`ApiCache.pin`). Pinned entries are
 * never evicted, so the cache's total held heap can pass its budget by at most this cap.
 */
const PIN_SHARE_PERCENT = SETTINGS.apiCachePinPercent;
/**
 * The share of a cache's heap budget, percent, one route's entries may hold together: past it the route's own least
 * recently used entries are evicted first, so one large route cannot evict every other route's reads (100: none).
 */
export const ROUTE_QUOTA_PERCENT = SETTINGS.apiCacheRouteQuotaPercent;
/** The heap, bytes, a cache keeps beside its budget for the evicted copies of the `keepStale` routes (0: none). */
export const STALE_SHELF_BYTES = SETTINGS.apiCacheStaleShelfBytes;

/**
 * A cache's heap budget, bytes: `HEAP_SHARES.api` of the old space `oldSpaceBytes`, at most `DEFAULT_BUDGET_BYTES`,
 * and an explicit budget only lowers it (viafrei-web#116).
 */
export function apiCacheBudgetBytes(oldSpaceBytes: number = OLD_SPACE_BYTES, explicitBytes?: number): number {
  const derived = heapShareBytes("api", DEFAULT_BUDGET_BYTES, oldSpaceBytes);
  return explicitBytes === undefined ? derived : Math.min(derived, explicitBytes);
}
/**
 * Heap held per serialised byte of a parsed envelope. Measured at 1.37 on fixture-shaped envelopes (records
 * with strings, numbers, booleans and nulls) under Node 26; 1.5 leaves room above that.
 */
export const HEAP_FACTOR = 1.5;
/** What one entry costs beyond its body and key: the entry object, the map slot and the ETag. */
export const ENTRY_OVERHEAD_BYTES = 256;

/** The heap one stored answer costs, by its bytes and its key. */
export const heldBytesOf = (key: string, answerBytes: number): number => Math.ceil(answerBytes * HEAP_FACTOR) + key.length * 2 + ENTRY_OVERHEAD_BYTES;

/** A cache's bounds, bytes: its budget, the shares of it pinned entries and one route may hold, and the stale shelf beside it. */
export type HeapBounds = { readonly budgetBytes: number; readonly pinCapBytes: number; readonly routeQuotaBytes: number; readonly shelfCapBytes: number };

/** The bounds of a cache made with these options, each checked; the defaults are the settings'. */
export function heapBoundsOf(o: { readonly budgetBytes?: number; readonly pinPercent?: number; readonly routeQuotaPercent?: number; readonly staleShelfBytes?: number }, oldSpaceBytes: number): HeapBounds {
  const budgetBytes = apiCacheBudgetBytes(oldSpaceBytes, o.budgetBytes);
  if (!(budgetBytes > 0)) throw new Error("api cache: the heap budget must be above zero");
  const pinPercent = o.pinPercent ?? PIN_SHARE_PERCENT;
  if (!(pinPercent > 0 && pinPercent <= 100)) throw new Error("api cache: the pinned share must be a percentage above zero");
  const routeQuotaPercent = o.routeQuotaPercent ?? ROUTE_QUOTA_PERCENT;
  if (!(Number.isInteger(routeQuotaPercent) && routeQuotaPercent > 0 && routeQuotaPercent <= 100)) throw new Error("api cache: the route quota must be a whole percentage above zero");
  const shelfCapBytes = o.staleShelfBytes ?? STALE_SHELF_BYTES;
  if (!(Number.isInteger(shelfCapBytes) && shelfCapBytes >= 0)) throw new Error("api cache: the stale shelf must be whole bytes, zero or more");
  // the shelf is heap beside the shares: refused when, with them, it leaves less than the headroom of this old space
  checkShelfHeadroom(shelfCapBytes, HEAP_SHARES, oldSpaceBytes);
  return { budgetBytes, pinCapBytes: Math.floor((budgetBytes * pinPercent) / 100), routeQuotaBytes: Math.floor((budgetBytes * routeQuotaPercent) / 100), shelfCapBytes };
}

/**
 * The entries that make room for `overBytes`: the first ones `may` lets go, in the order given (least recently used
 * first), until they free that much; all of them when they cannot. None for nothing to free.
 */
export function makeRoom<E extends { readonly bytes: number }>(entries: Iterable<readonly [string, E]>, overBytes: number, may: (e: E) => boolean): (readonly [string, E])[] {
  const out: (readonly [string, E])[] = [];
  if (overBytes <= 0) return out;
  let freed = 0;
  for (const x of entries) {
    if (!may(x[1])) continue;
    out.push(x);
    freed += x[1].bytes;
    if (freed >= overBytes) break;
  }
  return out;
}
