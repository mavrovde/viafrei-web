/** What a named cache writes about itself: its budget once, its evictions and its answers by route at most once a minute. */
import { getHeapStatistics } from "node:v8";
import type { ApiGetPath } from "../client.js";
import { HEAP_LIMIT_BYTES } from "../../lib/heap-budget.js";
import { logLine } from "../../lib/log.js";
import { SETTINGS } from "../../lib/settings.js";

/** At most one eviction line a minute per cache; each counts the evictions since the last. */
export const EVICTION_LOG_INTERVAL_MS = SETTINGS.evictionLogIntervalMs;
/** Whether a named cache writes its answers by route (`api_cache_routes`), on at 1. */
const ROUTES_LINE_ON = SETTINGS.apiCacheRoutesLine;
/**
 * What one caller of a shared path was answered with, counted by the path's template on the cache's minute line
 * (`api_cache_routes`): `fresh`, a held copy inside its fresh time, no call; `joined`, a read already running for the
 * key, shared; `read`, a new answer; `revalidated`, the held copy confirmed (304); `stale`, the held copy past its fresh
 * time after a read that failed, or while it is asked for anew (`CacheRule.askBehind`); `error`, nothing to answer with (a 4xx, or a failed read with no copy in its stale
 * time); `refused_cold` and `refused_stale`, of the failed reads, those the site's own limiter refused, with no copy to
 * answer and with one.
 */
export const ROUTE_OUTCOMES = ["fresh", "joined", "read", "revalidated", "stale", "error", "refused_cold", "refused_stale"] as const;
export type RouteOutcome = (typeof ROUTE_OUTCOMES)[number];

/** What the store holds, as the lines write it. */
export type StoreView = {
  readonly cache: () => { readonly entries: number; readonly bytes: number; readonly budgetBytes: number; readonly oldSpaceBytes: number };
  readonly shelf: () => { readonly entries: number; readonly bytes: number; readonly capBytes: number };
  readonly pin: () => { readonly pinnedBytes: number; readonly capBytes: number };
  /** Each held entry's path and bytes. */
  readonly held: () => Iterable<{ readonly path: ApiGetPath; readonly bytes: number }>;
};

export type CacheLines = {
  /** The cache is made: its budget. */
  readonly made: (view: StoreView) => void;
  /** One caller's answer, counted by its route; the minute's line when it is due. */
  readonly count: (path: ApiGetPath, outcome: RouteOutcome, view: StoreView) => void;
  /** One entry evicted, held for `heldMs`; `byQuota`: its route's quota made it go, not the budget. */
  readonly evicted: (heldMs: number, byQuota: boolean) => void;
  /** The evictions one new entry made are over: their line when it is due. */
  readonly evictionsOver: (view: StoreView) => void;
  /** An answer of a pinned key past the pinned share. */
  readonly pinRefused: (view: StoreView) => void;
};

type RouteFigures = Partial<Record<RouteOutcome | "entries" | "bytes", number>>;

/** The minute line's figures by route: the outcomes counted, those above zero, and the entries held with their bytes. */
export function routeFigures(outcomes: ReadonlyMap<ApiGetPath, Readonly<Record<RouteOutcome, number>>>, held: Iterable<{ readonly path: ApiGetPath; readonly bytes: number }>): Readonly<Record<string, RouteFigures>> {
  const routes: Record<string, RouteFigures> = {};
  for (const [p, c] of outcomes) routes[p] = Object.fromEntries(Object.entries(c).filter(([, n]) => n > 0));
  for (const e of held) {
    const r = (routes[e.path] ??= {});
    r.entries = (r.entries ?? 0) + 1;
    r.bytes = (r.bytes ?? 0) + e.bytes;
  }
  return routes;
}

const noOutcomes = (): Record<RouteOutcome, number> => Object.fromEntries(ROUTE_OUTCOMES.map((k) => [k, 0])) as Record<RouteOutcome, number>;

/** The lines of the cache `name`; a cache without a name writes none. */
export function createCacheLines(o: { readonly name: string | undefined; readonly routesLine: boolean | undefined; readonly heapUsed: (() => number) | undefined; readonly now: () => number }): CacheLines {
  const { name, now } = o;
  const routesOn = o.routesLine ?? ROUTES_LINE_ON === 1;
  // the heap the whole process uses beside the cache's own estimate, on each line: what a larger share would leave
  const heapUsed = o.heapUsed ?? ((): number => getHeapStatistics().used_heap_size);
  const heap = (): { usedBytes: number; limitBytes: number } => ({ usedBytes: heapUsed(), limitBytes: HEAP_LIMIT_BYTES });
  // the answers by route since the last minute line
  let outcomes = new Map<ApiGetPath, Record<RouteOutcome, number>>();
  let routesLoggedAt = now();
  // the evictions since the last eviction line: how many, those of a quota, and how long they had been held together
  let evictions = { count: 0, byQuota: 0, heldMs: 0 };
  let evictionLoggedAt = Number.NEGATIVE_INFINITY;
  let pinRefusedLoggedAt = Number.NEGATIVE_INFINITY;
  const due = (since: number): boolean => now() - since >= EVICTION_LOG_INTERVAL_MS;
  const routesLine = (view: StoreView): void => {
    if (name === undefined || !routesOn || !due(routesLoggedAt)) return;
    logLine(30, { kind: "api_cache_routes", key: name, ms: now() - routesLoggedAt, routes: routeFigures(outcomes, view.held()), heap: heap(), cache: view.cache() }, "api cache: its answers and held entries by route since the last line");
    outcomes = new Map();
    routesLoggedAt = now();
  };
  return {
    made: (view) => {
      if (name !== undefined) logLine(30, { kind: "api_cache_budget", key: name, cache: view.cache() }, "api cache made: its heap budget");
    },
    count: (path, outcome, view) => {
      let c = outcomes.get(path);
      if (c === undefined) {
        c = noOutcomes();
        outcomes.set(path, c);
      }
      c[outcome]++;
      routesLine(view);
    },
    evicted: (heldMs, byQuota) => {
      evictions.count++;
      evictions.heldMs += heldMs;
      if (byQuota) evictions.byQuota++;
    },
    evictionsOver: (view) => {
      if (name === undefined || !due(evictionLoggedAt)) return;
      logLine(40, { kind: "api_cache_evict", key: name, count: evictions.count, byQuota: evictions.byQuota, heldMs: Math.round(evictions.heldMs / evictions.count), shelf: view.shelf(), heap: heap(), cache: view.cache() }, "api cache at its heap budget: least recently used entries evicted");
      evictions = { count: 0, byQuota: 0, heldMs: 0 };
      evictionLoggedAt = now();
    },
    pinRefused: (view) => {
      if (name === undefined || !due(pinRefusedLoggedAt)) return;
      pinRefusedLoggedAt = now();
      logLine(40, { kind: "api_cache_pin_refused", key: name, pin: view.pin(), cache: view.cache() }, "api cache: a pinned answer past the pinned share, kept evictable");
    },
  };
}
