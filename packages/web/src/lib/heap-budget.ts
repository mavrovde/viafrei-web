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
import { readFileSync } from "node:fs";
import { getHeapStatistics } from "node:v8";
import { SETTINGS } from "./settings.js";
import { processEnv } from "./process-env.js";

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
  // V8 takes a flag with dashes or underscores after its leading "--" (`--max_old_space_size`)
  const forms = [name, `--${name.slice(2).replaceAll("-", "_")}`];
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

/**
 * The whole V8 heap an explicit `--max-old-space-size` fixes (the old space and three semi-spaces), bytes, or null when
 * the process was given no old-space size: V8 then sizes its heap from the container's memory by itself.
 */
export function explicitHeapBytesOf(execArgv: readonly string[], nodeOptions: string | undefined): number | null {
  const flags = [...(nodeOptions ?? "").split(/\s+/u).filter((x) => x !== ""), ...execArgv];
  const old = sizeFlag("--max-old-space-size", flags);
  if (old === null) return null;
  return (old + 3 * (sizeFlag("--max-semi-space-size", flags) ?? DEFAULT_SEMI_SPACE_MIB)) * MiB;
}

/** The container's memory limit, bytes (cgroup v2 `memory.max`, else v1 `memory.limit_in_bytes`), or null without one. */
export function containerMemoryLimitOf(read: (path: string) => string | null): number | null {
  for (const path of ["/sys/fs/cgroup/memory.max", "/sys/fs/cgroup/memory/memory.limit_in_bytes"]) {
    const v = read(path)?.trim();
    // cgroup v1 writes a page-rounded maximum of the 64-bit range for "no limit"
    if (v !== undefined && /^\d+$/u.test(v) && Number(v) < 2 ** 60) return Number(v);
  }
  return null;
}

/** The part of the container's memory limit the whole V8 heap must leave free (`checkPodMemory`). */
export const POD_MEMORY_HEADROOM = SETTINGS.podMemoryHeadroomFraction;

/**
 * Refuses a heap the container cannot hold with `headroom` of its memory to spare: the whole V8 heap an explicit
 * old-space size fixes (`explicitHeapBytesOf`) must be at most (1 − `headroom`) of the container's limit. The rest is
 * the process off the heap: the held pages' gzip buffers, the code, the sockets. Nothing is checked without both.
 * Prod 2026-12-16: 256 MiB old space + 24 MiB young generation = 280 MiB of the web pod's 512 MiB, 0.55 (the bound
 * at the default 0.3 is 358 MiB); the pod used 321 to 334 MiB with its API cache full.
 */
export function checkPodMemory(heapBytes: number | null, limitBytes: number | null, headroom: number = POD_MEMORY_HEADROOM): void {
  if (heapBytes === null || limitBytes === null) return;
  if (heapBytes > (1 - headroom) * limitBytes) {
    throw new Error(`heap budget: the V8 heap (${String(heapBytes)} bytes) must leave ${String(headroom)} of the container's memory limit (${String(limitBytes)} bytes) free`);
  }
}

/** This process's heap limit, bytes, read once at load. */
export const HEAP_LIMIT_BYTES: number = getHeapStatistics().heap_size_limit;
/** This process's old space, bytes, read once at load: what the stores' budgets are shares of. */
export const OLD_SPACE_BYTES: number = oldSpaceOf(HEAP_LIMIT_BYTES, process.execArgv, processEnv()["NODE_OPTIONS"]);

/**
 * Each heap store's share of the old space (budgets on the production flags' 96 MiB in brackets; the held sets they
 * were sized against are measured in `test/heap-budget-116.test.ts`):
 * - `api` (15.36 MiB): the site's API cache (`home/from-api.ts` `siteApiCache`, every page group read from the API);
 * - `search` (5.76 MiB): the site search's held lists (`features/search/store.ts`), one German copy;
 * - `sitemap` (5.76 MiB): the sitemaps' lists of every kind (`lib/sitemap-api.ts`), one German copy.
 */
export const HEAP_SHARES = { api: SETTINGS.heapShareApi, search: SETTINGS.heapShareSearch, sitemap: SETTINGS.heapShareSitemap } as const;
type HeapStore = keyof typeof HEAP_SHARES;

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

/**
 * Refuses an API cache stale shelf (`WEB_API_CACHE_STALE_SHELF_BYTES`, heap beside the stores' shares) that, with the
 * shares at their full size, leaves less than `headroom` of the old space: the shelf is counted as the stores are, so
 * no legal combination of the two can grow the held heap past what the headroom promises.
 */
export function checkShelfHeadroom(shelfBytes: number, shares: Readonly<Record<string, number>>, oldSpaceBytes: number, headroom: number = HEAP_HEADROOM_FRACTION): void {
  if (shelfBytes === 0) return;
  const stores = Object.values(shares).reduce((a, f) => a + f, 0) * oldSpaceBytes;
  if (stores + shelfBytes > (1 - headroom) * oldSpaceBytes + 1e-3) {
    throw new Error(`heap budget: the stale shelf (${String(shelfBytes)} bytes) and the shares (${String(Math.floor(stores))} bytes) leave less than ${String(headroom)} of the old space (${String(oldSpaceBytes)} bytes) as headroom`);
  }
}
checkShelfHeadroom(SETTINGS.apiCacheStaleShelfBytes, HEAP_SHARES, OLD_SPACE_BYTES);
checkPodMemory(
  explicitHeapBytesOf(process.execArgv, processEnv()["NODE_OPTIONS"]),
  containerMemoryLimitOf((path) => {
    try {
      return readFileSync(path, "utf8");
    } catch {
      // no such cgroup file: not in a container with that controller, so no limit to hold the heap to
      return null;
    }
  }),
);

/** A store's budget, bytes: its share of `oldSpaceBytes`, never above `ceilingBytes` (its fixed budget before #116). */
export function heapShareBytes(store: HeapStore, ceilingBytes: number, oldSpaceBytes: number = OLD_SPACE_BYTES): number {
  if (Number.isNaN(oldSpaceBytes) || oldSpaceBytes <= 0) throw new Error("heap budget: the old space must be above zero");
  return Math.min(ceilingBytes, Math.floor(oldSpaceBytes * HEAP_SHARES[store]));
}
