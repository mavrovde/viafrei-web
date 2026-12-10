/**
 * viafrei-web#116: every store the process keeps on V8's heap is sized from the process's own OLD SPACE, never from a
 * fixed figure. The stores' entries live there once they survive a collection; the young generation, the rest of
 * `v8.getHeapStatistics().heap_size_limit`, is the allocation nursery and holds nothing for long. On the production
 * flags (`--max-old-space-size=96 --max-semi-space-size=8`) the old space is 96 MiB (the heap limit 120 MiB: 96 MiB +
 * 3 × 8 MiB young generation). The API cache's fixed 64 MiB, beside the other stores' fixed budgets (136 MiB in all),
 * was more than the old space, and the process ran out of heap twice in eleven minutes with the place pages on.
 *
 * Each store takes a share of the old space (`HEAP_SHARES`), at most the fixed budget it had before (its ceiling), so
 * a small heap gets small stores and a large heap never gets more than before. The shares together leave at least
 * `HEAP_HEADROOM_FRACTION` of the old space to everything else: the modules, the catalogues and copy the site loads
 * (35.4 MiB live in the built server once ten routes are loaded, 11.8 MiB at boot), and the pages being rendered. On
 * a 96 MiB old space that is 38.4 MiB for the stores (0.40 × 96) and 57.6 MiB of headroom (0.6 × 96), of which
 * 38.4 MiB are under the live bound (0.8 × 96 − 38.4). The load test, `scripts/place-heap-load-run.mjs`
 * (`npm run web:heap-load`), fills every store in a bundled run and holds the live heap to 0.8 of the old space.
 *
 * Off the V8 heap, and so not counted here: the held pages and sitemaps (`page-held.ts`, `sitemap-held.ts`), kept
 * as gzip in Buffers of their own.
 */
import { getHeapStatistics } from "node:v8";
import { SETTINGS } from "./settings.js";

const MiB = 1024 * 1024;
/** V8's young generation is three semi-spaces; without the flag, the default this Node's V8 sizes (measured: 32 MiB). */
const DEFAULT_SEMI_SPACE_MIB = 32;

/** The value `flag` carries at `flags[i]` (`--flag=96`, or `--flag 96` with the value next), or undefined. */
function flagValue(flag: string, flags: readonly string[], i: number): string | undefined {
  const f = flags[i]!;
  if (f === flag) return flags[i + 1];
  return f.startsWith(`${flag}=`) ? f.slice(flag.length + 1) : undefined;
}

/** A size flag of V8 (`--max-old-space-size=96`, `--max_old_space_size 96`), MiB, from the process's flags; null when not given. The last one given wins, as in V8. */
function sizeFlag(name: string, flags: readonly string[]): number | null {
  const forms = [name, name.replaceAll("-", "_")];
  let found: number | null = null;
  for (let i = 0; i < flags.length; i++) {
    for (const form of forms) {
      const v = flagValue(form, flags, i);
      if (v !== undefined && /^\d+$/u.test(v)) found = Number(v);
    }
  }
  return found;
}

/**
 * The old space, bytes: `--max-old-space-size` when the process was given it (on the command line or in
 * `NODE_OPTIONS`); else the heap limit less the young generation (three semi-spaces), never under half the limit.
 */
export function oldSpaceOf(heapLimitBytes: number, execArgv: readonly string[], nodeOptions: string | undefined): number {
  const flags = [...(nodeOptions ?? "").split(/\s+/u).filter((x) => x !== ""), ...execArgv];
  const old = sizeFlag("--max-old-space-size", flags);
  if (old !== null) return Math.min(old * MiB, heapLimitBytes);
  const semi = sizeFlag("--max-semi-space-size", flags) ?? DEFAULT_SEMI_SPACE_MIB;
  return Math.max(heapLimitBytes - 3 * semi * MiB, Math.floor(heapLimitBytes / 2));
}

/** This process's heap limit, bytes, read once at load. */
export const HEAP_LIMIT_BYTES: number = getHeapStatistics().heap_size_limit;
/** This process's old space, bytes, read once at load: what the stores' budgets are shares of. */
export const OLD_SPACE_BYTES: number = oldSpaceOf(HEAP_LIMIT_BYTES, process.execArgv, process.env["NODE_OPTIONS"]);

/**
 * Each heap store's share of the old space (budgets on the production flags' 96 MiB in brackets; the held sets they
 * were sized against are measured in `test/heap-budget-116.test.ts`):
 * - `api` (15.36 MiB): the site's API cache (`home/from-api.ts` `siteApiCache`, every page group read from the API);
 * - `search` (5.76 MiB): the site search's held lists (`blocks/site-search.ts`), one German copy;
 * - `sitemap` (5.76 MiB): the sitemaps' lists of every kind (`lib/sitemap-api.ts`), one German copy;
 * - `motorway` (6.72 MiB), `station` (2.88 MiB): the digest fragments kept for revalidation (`lib/motorway.ts`,
 *   `lib/station.ts`);
 * - `place` (1.92 MiB): the place keys kept per slug and per picked district or postcode (`lib/place.ts`), counted by
 *   what each answer holds. 12 000 slugs with key and name measured 2.75 MiB live and 12 000 picks 1.95 MiB, so
 *   on a small heap the oldest kept are asked of the digest again.
 */
export const HEAP_SHARES = { api: SETTINGS.heapShareApi, search: SETTINGS.heapShareSearch, sitemap: SETTINGS.heapShareSitemap, motorway: SETTINGS.heapShareMotorway, station: SETTINGS.heapShareStation, place: SETTINGS.heapSharePlace } as const;
export type HeapStore = keyof typeof HEAP_SHARES;

/** The least part of the old space the stores together leave to everything else. */
export const HEAP_HEADROOM_FRACTION = SETTINGS.heapHeadroomFraction;

/** Refuses shares that are not each above zero, or that together leave less than `HEAP_HEADROOM_FRACTION`. */
export function checkHeapShares(shares: Readonly<Record<string, number>>): void {
  let sum = 0;
  for (const [name, f] of Object.entries(shares)) {
    if (!(f > 0 && f < 1)) throw new Error(`heap budget: the share of ${name} must be above 0 and below 1`);
    sum += f;
  }
  if (sum > 1 - HEAP_HEADROOM_FRACTION + 1e-9) throw new Error(`heap budget: the shares leave less than ${String(HEAP_HEADROOM_FRACTION)} of the old space as headroom`);
}
checkHeapShares(HEAP_SHARES);

/** A store's budget, bytes: its share of `oldSpaceBytes`, never above `ceilingBytes` (its fixed budget before #116). */
export function heapShareBytes(store: HeapStore, ceilingBytes: number, oldSpaceBytes: number = OLD_SPACE_BYTES): number {
  if (Number.isNaN(oldSpaceBytes) || oldSpaceBytes <= 0) throw new Error("heap budget: the old space must be above zero");
  return Math.min(ceilingBytes, Math.floor(oldSpaceBytes * HEAP_SHARES[store]));
}
