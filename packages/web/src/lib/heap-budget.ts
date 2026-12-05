/**
 * viafrei-web#116: every store the process keeps on V8's heap is sized from the process's own heap limit
 * (`v8.getHeapStatistics().heap_size_limit`), never from a fixed figure. On the production flags
 * (`--max-old-space-size=96 --max-semi-space-size=8`) that limit is 120 MiB: 96 MiB of old space and 24 MiB of young
 * generation. The API cache's fixed 64 MiB, beside the other stores' fixed budgets, added up to more than the heap,
 * and the process ran out of it twice in eleven minutes with the place pages on.
 *
 * Each store takes a share of the limit (`HEAP_SHARES`), at most the fixed budget it had before (its ceiling), so a
 * small heap gets small stores and a large heap never gets more than before. The shares together leave at least
 * `HEAP_HEADROOM_FRACTION` of the limit to everything else: the young generation, the modules, the catalogues and
 * copy the site loads, and the pages being rendered. On the production flags that is 48 MiB for the stores and 72 MiB
 * of headroom.
 *
 * Off the V8 heap, and so not counted here: the held pages and sitemaps (`page-held.ts`, `sitemap-held.ts`), kept
 * as gzip in Buffers of their own.
 */
import { getHeapStatistics } from "node:v8";

/** This process's heap limit, bytes, read once at load. */
export const HEAP_LIMIT_BYTES: number = getHeapStatistics().heap_size_limit;

/**
 * Each heap store's share of the heap limit:
 * - `api`: the site's API cache (`home/from-api.ts` `siteApiCache`, every page group read from the API);
 * - `search`: the site search's held lists (`blocks/site-search.ts`);
 * - `sitemap`: the sitemaps' lists (`lib/sitemap-api.ts`);
 * - `motorway`, `station`: the digest fragments kept for revalidation (`lib/motorway.ts`, `lib/station.ts`).
 */
export const HEAP_SHARES = { api: 0.2, search: 0.08, sitemap: 0.06, motorway: 0.04, station: 0.02 } as const;
export type HeapStore = keyof typeof HEAP_SHARES;

/** The least part of the heap limit the stores together leave to everything else. */
export const HEAP_HEADROOM_FRACTION = 0.6;

/** Refuses shares that are not each above zero, or that together leave less than `HEAP_HEADROOM_FRACTION`. */
export function checkHeapShares(shares: Readonly<Record<string, number>>): void {
  let sum = 0;
  for (const [name, f] of Object.entries(shares)) {
    if (!(f > 0 && f < 1)) throw new Error(`heap budget: the share of ${name} must be above 0 and below 1`);
    sum += f;
  }
  if (sum > 1 - HEAP_HEADROOM_FRACTION + 1e-9) throw new Error(`heap budget: the shares leave less than ${String(HEAP_HEADROOM_FRACTION)} of the heap limit as headroom`);
}
checkHeapShares(HEAP_SHARES);

/** A store's budget, bytes: its share of `heapLimitBytes`, never above `ceilingBytes` (its fixed budget before #116). */
export function heapShareBytes(store: HeapStore, ceilingBytes: number, heapLimitBytes: number = HEAP_LIMIT_BYTES): number {
  if (!(heapLimitBytes > 0)) throw new Error("heap budget: the heap limit must be above zero");
  return Math.min(ceilingBytes, Math.floor(heapLimitBytes * HEAP_SHARES[store]));
}
