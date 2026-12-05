/**
 * viafrei-web#116: the API cache's budget is derived from the process's own heap limit, with the other heap stores,
 * and its stats are logged at its making and when it evicts at the budget. AC4 (a load test of distinct place pages
 * under the production heap flags) is `scripts/place-heap-load.ts`.
 */
import { getHeapStatistics } from "node:v8";
import { afterEach, describe, expect, it } from "vitest";
import { apiCacheBudgetBytes, createApiCache, DEFAULT_BUDGET_BYTES, ENTRY_OVERHEAD_BYTES, EVICTION_LOG_INTERVAL_MS, HEAP_FACTOR } from "../src/api/cache.js";
import type { ApiFetch } from "../src/api/client.js";
import { checkHeapShares, HEAP_HEADROOM_FRACTION, HEAP_LIMIT_BYTES, HEAP_SHARES, heapShareBytes } from "../src/lib/heap-budget.js";
import { setLogSink } from "../src/lib/log.js";

const MiB = 1024 * 1024;
/** `heap_size_limit` under `--max-old-space-size=96 --max-semi-space-size=8` (the production flags): 96 MiB old space + 3 × 8 MiB young generation. */
const PROD_HEAP_LIMIT = 120 * MiB;

describe("AC1: the budget is a documented share of the heap limit; an explicit budget only lowers it", () => {
  it("reads this process's own heap limit", () => {
    expect(HEAP_LIMIT_BYTES).toBe(getHeapStatistics().heap_size_limit);
    expect(apiCacheBudgetBytes()).toBe(apiCacheBudgetBytes(HEAP_LIMIT_BYTES));
  });

  it("an explicit budget lowers the derived one and never raises it", () => {
    expect(apiCacheBudgetBytes(PROD_HEAP_LIMIT, 1 * MiB)).toBe(1 * MiB);
    expect(apiCacheBudgetBytes(PROD_HEAP_LIMIT, 64 * MiB)).toBe(apiCacheBudgetBytes(PROD_HEAP_LIMIT));
    const fetchImpl: ApiFetch = () => Promise.reject(new Error("no read"));
    expect(createApiCache({ baseUrl: "http://api.test", fetchImpl, env: {}, heapLimitBytes: PROD_HEAP_LIMIT, budgetBytes: 512 * MiB }).stats().budgetBytes).toBe(Math.floor(PROD_HEAP_LIMIT * 0.2));
  });
});

describe("AC2: the budget pinned for a 96 MiB old space and a larger heap, and the headroom kept", () => {
  it("a 120 MiB heap limit (96 MiB old space): 24 MiB for the API cache, 48 MiB for every heap store together", () => {
    expect(HEAP_SHARES).toEqual({ api: 0.2, search: 0.08, sitemap: 0.06, motorway: 0.04, station: 0.02 });
    expect(apiCacheBudgetBytes(PROD_HEAP_LIMIT)).toBe(Math.floor(24 * MiB));
    const all = heapShareBytes("api", 64 * MiB, PROD_HEAP_LIMIT) + heapShareBytes("search", 24 * MiB, PROD_HEAP_LIMIT) + heapShareBytes("sitemap", 24 * MiB, PROD_HEAP_LIMIT) + heapShareBytes("motorway", 16 * MiB, PROD_HEAP_LIMIT) + heapShareBytes("station", 8 * MiB, PROD_HEAP_LIMIT);
    expect(all).toBeLessThanOrEqual(48 * MiB);
    expect(PROD_HEAP_LIMIT - all).toBeGreaterThanOrEqual(PROD_HEAP_LIMIT * HEAP_HEADROOM_FRACTION);
  });

  it("a larger heap gets a larger cache, never above the fixed 64 MiB of before", () => {
    expect(apiCacheBudgetBytes(256 * MiB)).toBe(Math.floor(256 * MiB * 0.2));
    expect(apiCacheBudgetBytes(256 * MiB)).toBeGreaterThan(apiCacheBudgetBytes(PROD_HEAP_LIMIT));
    expect(apiCacheBudgetBytes(2048 * MiB)).toBe(DEFAULT_BUDGET_BYTES);
    expect(heapShareBytes("motorway", 16 * MiB, 2048 * MiB)).toBe(16 * MiB);
  });

  it("refuses shares that leave less than the documented headroom, or a share that is not a part", () => {
    expect(HEAP_HEADROOM_FRACTION).toBe(0.6);
    expect(() => { checkHeapShares(HEAP_SHARES); }).not.toThrow();
    expect(() => { checkHeapShares({ ...HEAP_SHARES, api: 0.21 }); }).toThrow(/less than 0.6 of the heap limit/u);
    expect(() => { checkHeapShares({ api: 0.41 }); }).toThrow(/headroom/u);
    for (const bad of [0, -0.1, 1, Number.NaN]) expect(() => { checkHeapShares({ api: bad }); }).toThrow(/share of api/u);
    expect(() => heapShareBytes("api", 64 * MiB, 0)).toThrow(/heap limit/u);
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
    const fetchImpl: ApiFetch = () => Promise.resolve({ status: 200, headers: { get: (h: string) => (h === "content-type" ? "application/json" : null) }, json: () => Promise.resolve(body) });
    const one = Math.ceil(Buffer.byteLength(JSON.stringify(body)) * HEAP_FACTOR) + ENTRY_OVERHEAD_BYTES + 200;
    createApiCache({ baseUrl: "http://api.test", fetchImpl, env: {}, budgetBytes: one * 2 });
    expect(lines).toHaveLength(0);
    const cache = createApiCache({ baseUrl: "http://api.test", fetchImpl, env: {}, budgetBytes: one * 2, heapLimitBytes: PROD_HEAP_LIMIT, name: "site", now: () => t });
    expect(lines).toEqual([expect.objectContaining({ level: 30, kind: "api_cache_budget", key: "site", cache: { entries: 0, bytes: 0, budgetBytes: one * 2, heapLimitBytes: PROD_HEAP_LIMIT } })]);
    for (let i = 0; i < 2; i++) await cache.get("/v1/fuel-options", { at: `a${String(i)}` }, { siteLang: "de" });
    expect(lines).toHaveLength(1);
    // the third evicts: one warn line; the next evictions within the minute are counted into the following line
    for (let i = 2; i < 6; i++) await cache.get("/v1/fuel-options", { at: `a${String(i)}` }, { siteLang: "de" });
    expect(lines).toHaveLength(2);
    expect(lines[1]).toMatchObject({ level: 40, kind: "api_cache_evict", key: "site", count: 1, cache: { entries: 2, budgetBytes: one * 2, heapLimitBytes: PROD_HEAP_LIMIT } });
    t += EVICTION_LOG_INTERVAL_MS;
    await cache.get("/v1/fuel-options", { at: "a6" }, { siteLang: "de" });
    expect(lines).toHaveLength(3);
    expect(lines[2]).toMatchObject({ level: 40, kind: "api_cache_evict", count: 4 });
  });
});
