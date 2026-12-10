/**
 * viafrei-web#116: the API cache's budget is derived from the process's own old space, with the other heap stores,
 * and its stats are logged at its making and when it evicts at the budget. AC4 (a load test of distinct place pages
 * under the production heap flags, every store filled) is `scripts/place-heap-load-run.mjs` (`npm run web:heap-load`),
 * which bundles and runs `scripts/place-heap-load.ts`.
 */
import { getHeapStatistics, setFlagsFromString } from "node:v8";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it } from "vitest";
import { apiCacheBudgetBytes, createApiCache, DEFAULT_BUDGET_BYTES, ENTRY_OVERHEAD_BYTES, EVICTION_LOG_INTERVAL_MS, HEAP_FACTOR, type ApiCache } from "../src/api/cache.js";
import { readDeadline, type ApiFetch, type ApiGetPath } from "../src/api/client.js";
import { checkHeapShares, HEAP_HEADROOM_FRACTION, HEAP_LIMIT_BYTES, HEAP_SHARES, heapShareBytes, OLD_SPACE_BYTES, oldSpaceOf } from "../src/lib/heap-budget.js";
import { setLogSink } from "../src/lib/log.js";
import { snapshotOf } from "./api-mock.js";

const MiB = 1024 * 1024;
/** The old space under `--max-old-space-size=96 --max-semi-space-size=8` (the production flags); the heap limit is 120 MiB. */
const PROD_OLD = 96 * MiB;
const PROD_LIMIT = 120 * MiB;
/** The budgets on the production flags, each store's ceiling its fixed budget before #116. */
const PROD_BUDGETS = {
  api: apiCacheBudgetBytes(PROD_OLD),
  search: heapShareBytes("search", 24 * MiB, PROD_OLD),
  sitemap: heapShareBytes("sitemap", 24 * MiB, PROD_OLD),
  motorway: heapShareBytes("motorway", 16 * MiB, PROD_OLD),
  station: heapShareBytes("station", 8 * MiB, PROD_OLD),
  place: heapShareBytes("place", 8 * MiB, PROD_OLD),
} as const;

function collect(): void {
  setFlagsFromString("--expose-gc");
  (runInNewContext("gc") as () => void)();
}

describe("AC1: the budget is a documented share of the old space; an explicit budget only lowers it", () => {
  it("reads this process's own old space: the flag when given, else the heap limit less the young generation", () => {
    expect(HEAP_LIMIT_BYTES).toBe(getHeapStatistics().heap_size_limit);
    expect(OLD_SPACE_BYTES).toBe(oldSpaceOf(HEAP_LIMIT_BYTES, process.execArgv, process.env["NODE_OPTIONS"]));
    expect(apiCacheBudgetBytes()).toBe(apiCacheBudgetBytes(OLD_SPACE_BYTES));
    expect(oldSpaceOf(PROD_LIMIT, ["--max-old-space-size=96", "--max-semi-space-size=8"], undefined)).toBe(PROD_OLD);
    expect(oldSpaceOf(PROD_LIMIT, [], "--max_old_space_size 96 --max-semi-space-size=8")).toBe(PROD_OLD);
    expect(oldSpaceOf(PROD_LIMIT, [], "--max-semi-space-size=8")).toBe(PROD_OLD);
    expect(oldSpaceOf(296 * MiB, [], undefined)).toBe(200 * MiB);
    expect(oldSpaceOf(100 * MiB, [], "--max-semi-space-size=64")).toBe(50 * MiB);
  });

  it("an explicit budget lowers the derived one and never raises it", () => {
    expect(apiCacheBudgetBytes(PROD_OLD, 1 * MiB)).toBe(1 * MiB);
    expect(apiCacheBudgetBytes(PROD_OLD, 64 * MiB)).toBe(apiCacheBudgetBytes(PROD_OLD));
    const fetchImpl: ApiFetch = () => Promise.reject(new Error("no read"));
    expect(createApiCache({ baseUrl: "http://api.test", fetchImpl, env: {}, oldSpaceBytes: PROD_OLD, budgetBytes: 512 * MiB }).stats().budgetBytes).toBe(Math.floor(PROD_OLD * 0.16));
  });
});

describe("AC2: the budgets pinned for the 96 MiB old space and a larger heap, and the headroom kept", () => {
  it("the 96 MiB old space: 15.36 MiB for the API cache, at most 38.4 MiB of it for every heap store together", () => {
    expect(HEAP_SHARES).toEqual({ api: 0.16, search: 0.06, sitemap: 0.06, motorway: 0.07, station: 0.03, place: 0.02 });
    expect(PROD_BUDGETS.api).toBe(Math.floor(96 * MiB * 0.16));
    expect(PROD_BUDGETS.place).toBe(Math.floor(96 * MiB * 0.02));
    const all = Object.values(PROD_BUDGETS).reduce((a, b) => a + b, 0);
    expect(all).toBeLessThanOrEqual(38.4 * MiB);
    expect(PROD_OLD - all).toBeGreaterThanOrEqual(PROD_OLD * HEAP_HEADROOM_FRACTION);
  });

  it("a larger heap gets a larger cache, never above the fixed 64 MiB of before", () => {
    expect(apiCacheBudgetBytes(256 * MiB)).toBe(Math.floor(256 * MiB * 0.16));
    expect(apiCacheBudgetBytes(256 * MiB)).toBeGreaterThan(PROD_BUDGETS.api);
    expect(apiCacheBudgetBytes(2048 * MiB)).toBe(DEFAULT_BUDGET_BYTES);
    expect(heapShareBytes("motorway", 16 * MiB, 2048 * MiB)).toBe(16 * MiB);
  });

  it("refuses shares that leave less than the documented headroom, or a share that is not a part", () => {
    expect(HEAP_HEADROOM_FRACTION).toBe(0.6);
    expect(() => { checkHeapShares(HEAP_SHARES); }).not.toThrow();
    expect(() => { checkHeapShares({ ...HEAP_SHARES, api: 0.16 }); }).not.toThrow();
    expect(() => { checkHeapShares({ ...HEAP_SHARES, api: 0.17 }); }).toThrow(/less than 0.6 of the old space/u);
    expect(() => { checkHeapShares({ api: 0.41 }); }).toThrow(/headroom/u);
    for (const bad of [0, -0.1, 1, Number.NaN]) expect(() => { checkHeapShares({ api: bad }); }).toThrow(/share of api/u);
    expect(() => heapShareBytes("api", 64 * MiB, 0)).toThrow(/old space/u);
  });
});

/** A fake API that answers each URL with `body(url)`, serialised and parsed again as a real response is. */
function fakeApi(body: (u: URL) => unknown): ApiFetch {
  return (url) => {
    const text = JSON.stringify(body(new URL(url)));
    return Promise.resolve({ status: 200, headers: { get: (h: string) => (h === "content-type" ? "application/json" : null) }, json: () => Promise.resolve(JSON.parse(text) as unknown) });
  };
}

/**
 * Prod-sized catalogue lists (the contract's own bounds, generous where it states none): 8 500 stations (the station
 * register), 3 000 places (the contract's largest Gemeinden), 3 000 exits (every named junction), 2 000 roads (federal
 * and Land roads with a situation), the 16 Länder. Every field filled, the contract's nullable ones too.
 */
const PROD_LIST_SIZES = { stations: 8_500, places: 3_000, exits: 3_000, roads: 2_000, states: 16 } as const;
type ListKind = keyof typeof PROD_LIST_SIZES;
function catalogue(kind: ListKind): unknown {
  const items = Array.from({ length: PROD_LIST_SIZES[kind] }, (_, i) => ({ slug: `${kind}-musterstadt-sued-${String(i)}`, lastModified: "2026-12-01T18:44:09.352Z", name: `Musterstadt-Süd Bahnhof ${String(i)}`, town: `Musterstadt ${String(i % 400)}`, category: "regional", sourceFamily: "delfi_zhv" }));
  return { data: { kind, total: items.length, items }, meta: { requestId: "00000000-0000-0000-0000-000000000000", generatedAt: "2026-12-01T19:00:00Z", language: "de", asOf: null, freshness: [], attribution: [], notes: { condition: [], purpose: [] }, warnings: [], page: { limit: 50_000, hasMore: false, nextCursor: null }, query: {} } };
}
/** GET /v1/motorways with every motorway's junctions: 3 000 in all over the recorded motorways. */
function motorwaysWithExits(): unknown {
  const s = snapshotOf<{ data: Record<string, unknown>[] }>("listMotorways");
  if (s === undefined) throw new Error("no recorded motorway list");
  const per = Math.ceil(PROD_LIST_SIZES.exits / s.data.length);
  return { ...s, data: s.data.map((r) => ({ ...r, exits: Array.from({ length: per }, (_, i) => ({ id: `${String(r["road"])}-${String(i)}`, number: String(i), name: `Musterstadt-Süd ${String(i)}`, kind: "junction", state: "05", lat: 50.97, lon: 7.03 })) })) };
}
const answerOf = (u: URL): unknown => (u.pathname.startsWith("/v1/catalogue/") ? catalogue(u.pathname.split("/").at(-1) as ListKind) : u.searchParams.get("with_exits") === "true" ? motorwaysWithExits() : snapshotOf("listMotorways"));

/** Fills a cache with `reads` and reports what it counts and the heap it really holds. */
async function held(budgetBytes: number, reads: readonly (readonly [ApiGetPath, Readonly<Record<string, unknown>>])[]): Promise<{ entries: number; counted: number; real: number }> {
  let cache: ApiCache | null = createApiCache({ baseUrl: "http://api.test", fetchImpl: fakeApi(answerOf), env: {}, oldSpaceBytes: PROD_OLD, budgetBytes });
  for (const [path, params] of reads) await cache.get(path, params as never, { apiLang: "de" });
  const { entries, bytes } = cache.stats();
  collect();
  const before = process.memoryUsage().heapUsed;
  cache = null;
  collect();
  return { entries, counted: bytes, real: before - process.memoryUsage().heapUsed };
}

describe("AC2: each store's held set at prod-sized lists fits its budget on the production flags", () => {
  const cat = (kind: ListKind): readonly [ApiGetPath, Record<string, unknown>] => ["/v1/catalogue/{kind}", { kind, limit: 50_000 }];

  it("the search's held lists (stations, roads, motorways with and without junctions; one German copy) fit its 5.76 MiB", async () => {
    const r = await held(PROD_BUDGETS.search, [cat("stations"), cat("roads"), ["/v1/motorways", { with_exits: true }], ["/v1/motorways", {}]]);
    expect(r.entries).toBe(4);
    expect(r.counted).toBeLessThanOrEqual(PROD_BUDGETS.search);
    expect(r.real, `real ${String(r.real)}, counted ${String(r.counted)}`).toBeLessThanOrEqual(PROD_BUDGETS.search);
  });

  it("the sitemaps' lists (every catalogue kind and the motorways; one German copy) fit its 5.76 MiB", async () => {
    const r = await held(PROD_BUDGETS.sitemap, [cat("stations"), cat("places"), cat("exits"), cat("roads"), cat("states"), ["/v1/motorways", {}]]);
    expect(r.entries).toBe(6);
    expect(r.counted).toBeLessThanOrEqual(PROD_BUDGETS.sitemap);
    expect(r.real, `real ${String(r.real)}, counted ${String(r.counted)}`).toBeLessThanOrEqual(PROD_BUDGETS.sitemap);
  });

  it("the fragment caches' prod budgets hold this many of their largest fragments", () => {
    // an A7 page's fragment is 131–150 KB of text (lib/motorway.ts); a station page's 10–25 KB (lib/station.ts)
    expect(Math.floor(PROD_BUDGETS.motorway / 150_000)).toBe(46);
    expect(Math.floor(PROD_BUDGETS.station / 25_000)).toBe(120);
  });
});

describe("the API read's deadline goes with the read", () => {
  it("no read in src takes the platform's timeout signal, whose timer outlives the read (lint)", () => {
    const src = fileURLToPath(new URL("../src", import.meta.url));
    let hits = "";
    try {
      hits = execFileSync("git", ["grep", "--untracked", "-n", "-F", ["AbortSignal", "timeout"].join("."), "--", "."], { cwd: src, encoding: "utf8" });
    } catch (err) {
      // git grep exits 1 when nothing matches; anything else is a failure of the check itself
      if ((err as { status?: number }).status !== 1) throw err;
    }
    expect(hits).toBe("");
  });

  it("aborts at the deadline, and a cleared one never fires", async () => {
    const late = readDeadline(5);
    await new Promise((r) => setTimeout(r, 20));
    expect(late.signal.aborted).toBe(true);
    expect((late.signal.reason as DOMException).name).toBe("TimeoutError");
    const done = readDeadline(5);
    done.clear();
    await new Promise((r) => setTimeout(r, 20));
    expect(done.signal.aborted).toBe(false);
  });
});

describe("AC3: stats logged at the making and, at warn, when the budget evicts", () => {
  let restore: (() => void) | null = null;
  afterEach(() => { restore?.(); restore = null; });

  it("one info line when a named cache is made, a warn line a minute while it evicts, nothing for an unnamed one", async () => {
    const lines: Record<string, unknown>[] = [];
    restore = setLogSink((l) => { lines.push(JSON.parse(l) as Record<string, unknown>); });
    let t = 1_000_000;
    const body = { data: "x".repeat(1000), meta: {} };
    const fetchImpl = fakeApi(() => body);
    const one = Math.ceil(Buffer.byteLength(JSON.stringify(body)) * HEAP_FACTOR) + ENTRY_OVERHEAD_BYTES + 200;
    const unnamed = createApiCache({ baseUrl: "http://api.test", fetchImpl, env: {}, budgetBytes: one * 2 });
    for (let i = 0; i < 4; i++) await unnamed.get("/v1/fuel-options", { at: `u${String(i)}` }, {});
    expect(lines).toHaveLength(0);
    const cache = createApiCache({ baseUrl: "http://api.test", fetchImpl, env: {}, budgetBytes: one * 2, oldSpaceBytes: PROD_OLD, name: "site", now: () => t });
    expect(lines).toEqual([expect.objectContaining({ level: 30, kind: "api_cache_budget", key: "site", cache: { entries: 0, bytes: 0, budgetBytes: one * 2, oldSpaceBytes: PROD_OLD } })]);
    for (let i = 0; i < 2; i++) await cache.get("/v1/fuel-options", { at: `a${String(i)}` }, {});
    expect(lines).toHaveLength(1);
    // the third evicts: one warn line; the next evictions within the minute are counted into the following line
    for (let i = 2; i < 6; i++) await cache.get("/v1/fuel-options", { at: `a${String(i)}` }, {});
    expect(lines).toHaveLength(2);
    expect(lines[1]).toMatchObject({ level: 40, kind: "api_cache_evict", key: "site", count: 1, cache: { entries: 2, budgetBytes: one * 2, oldSpaceBytes: PROD_OLD } });
    t += EVICTION_LOG_INTERVAL_MS;
    await cache.get("/v1/fuel-options", { at: "a6" }, {});
    expect(lines).toHaveLength(3);
    expect(lines[2]).toMatchObject({ level: 40, kind: "api_cache_evict", count: 4 });
  });
});
