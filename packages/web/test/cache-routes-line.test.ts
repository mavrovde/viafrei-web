/**
 * Prod 2026-12-16: the cache's hit rate by route, and whether a limiter refusal had a copy to answer, could not be read
 * from the logs. Each shared read's answer is now counted by its path's template (`ROUTE_OUTCOMES`) and written once a
 * minute on the cache's line (`api_cache_routes`) with each route's held entries and bytes and the process's heap; a
 * refusal of the site's limiter is told apart on the page's line as `limiter_cold` (no copy) or `limiter_stale` (a
 * copy answered); the eviction line says how long the evicted entries had been held, and the heap.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createApiCache, createApiLimiter, EVICTION_LOG_INTERVAL_MS, ROUTE_OUTCOMES } from "../src/api/cache.js";
import type { ApiFetch, ApiResponse } from "../src/api/client.js";
import { apiProblemsNow, withApiProblems } from "../src/lib/api-problems.js";
import { setLogSink } from "../src/lib/log.js";
import { HEAP_LIMIT_BYTES } from "../src/lib/heap-budget.js";

const BASE = "http://api.test";
const ok = (etag = '"v1"'): ApiResponse => ({ status: 200, headers: { get: (n: string) => (n === "content-type" ? "application/json" : n === "etag" ? etag : null) }, json: () => Promise.resolve({ data: { x: 1 }, meta: {} }) });
const notModified: ApiResponse = { status: 304, headers: { get: () => null }, json: () => Promise.resolve(null) };
const failed: ApiResponse = { status: 500, headers: { get: () => null }, json: () => Promise.resolve(null) };
const gone: ApiResponse = { status: 404, headers: { get: () => null }, json: () => Promise.resolve(null) };

let restore: (() => void) | null = null;
afterEach(() => {
  restore?.();
  restore = null;
});
const sink = (): Record<string, unknown>[] => {
  const lines: Record<string, unknown>[] = [];
  restore = setLogSink((l) => lines.push(JSON.parse(l) as Record<string, unknown>));
  return lines;
};

describe("the cache's minute line: its answers by route", () => {
  it("counts every outcome by the path's template, with the held entries, bytes and heap, then starts again", async () => {
    const lines = sink();
    let t = 1_000_000;
    let next: ApiResponse = ok();
    const fetchImpl: ApiFetch = () => Promise.resolve(next);
    const cache = createApiCache({ baseUrl: BASE, fetchImpl, env: {}, name: "site", now: () => t, heapUsed: () => 4242 });
    const get = (at: string) => cache.get("/v1/weather-risk", { at }, {});
    await get("1,1"); // read
    await get("1,1"); // fresh
    t += 31_000;
    next = notModified;
    await get("1,1"); // revalidated
    expect(lines.filter((l) => l["kind"] === "api_cache_routes")).toEqual([]);
    t += 31_000;
    next = failed;
    // the minute is over: this answer is the last of the line
    await get("1,1"); // stale
    const routes = lines.filter((l) => l["kind"] === "api_cache_routes");
    expect(routes).toHaveLength(1);
    const line = routes[0]!;
    expect(line).toMatchObject({ level: 30, key: "site", ms: 62_000, heap: { usedBytes: 4242, limitBytes: HEAP_LIMIT_BYTES }, cache: { entries: 1 } });
    expect((line["routes"] as Record<string, Record<string, number>>)["/v1/weather-risk"]).toEqual({ read: 1, fresh: 1, revalidated: 1, stale: 1, entries: 1, bytes: expect.any(Number) as number });
    // the count starts again: the next line holds only what came after, each route by its own template
    await get("2,2"); // error
    next = gone;
    await get("3,3"); // error (a 404)
    await cache.get("/v1/motorways/{road}/parking-options", { road: "A44" }, {}); // error
    t += EVICTION_LOG_INTERVAL_MS;
    next = ok();
    await get("4,4"); // read
    const again = lines.filter((l) => l["kind"] === "api_cache_routes");
    expect(again).toHaveLength(2);
    const r = again[1]!["routes"] as Record<string, Record<string, number>>;
    expect(r["/v1/weather-risk"]).toEqual({ error: 2, read: 1, entries: 2, bytes: expect.any(Number) as number });
    expect(r["/v1/motorways/{road}/parking-options"]).toEqual({ error: 1 });
    expect(r["/v1/weather-risk"]!["bytes"]).toBe((again[1]!["cache"] as { bytes: number }).bytes);
  });

  it("switched off (WEB_API_CACHE_ROUTES_LINE=0), a named cache writes no routes line", async () => {
    const lines = sink();
    let t = 0;
    const cache = createApiCache({ baseUrl: BASE, fetchImpl: () => Promise.resolve(ok()), env: {}, name: "site", now: () => t, routesLine: false });
    await cache.get("/v1/weather-risk", { at: "1,1" }, {});
    t += EVICTION_LOG_INTERVAL_MS * 2;
    await cache.get("/v1/weather-risk", { at: "2,2" }, {});
    expect(lines.filter((l) => l["kind"] === "api_cache_routes")).toEqual([]);
  });

  it("an unnamed cache writes no line", async () => {
    const lines = sink();
    let t = 0;
    const cache = createApiCache({ baseUrl: BASE, fetchImpl: () => Promise.resolve(ok()), env: {}, now: () => t });
    await cache.get("/v1/weather-risk", { at: "1,1" }, {});
    t += EVICTION_LOG_INTERVAL_MS * 2;
    await cache.get("/v1/weather-risk", { at: "2,2" }, {});
    expect(lines).toEqual([]);
  });

  it("a read joined to a running one is counted as joined", async () => {
    const lines = sink();
    let t = 0;
    let open: (r: ApiResponse) => void = () => undefined;
    let calls = 0;
    // the first call waits for the test; any later one answers at once
    const fetchImpl: ApiFetch = () => (calls++ === 0 ? new Promise((resolve) => { open = resolve; }) : Promise.resolve(ok()));
    const cache = createApiCache({ baseUrl: BASE, fetchImpl, env: {}, name: "site", now: () => t });
    const a = cache.get("/v1/weather-risk", { at: "1,1" }, {});
    const b = cache.get("/v1/weather-risk", { at: "1,1" }, {});
    for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
    open(ok());
    await Promise.all([a, b]);
    t += EVICTION_LOG_INTERVAL_MS;
    await cache.get("/v1/weather-risk", { at: "1,1" }, {});
    const line = lines.find((l) => l["kind"] === "api_cache_routes")!;
    expect((line["routes"] as Record<string, Record<string, number>>)["/v1/weather-risk"]).toMatchObject({ read: 2, joined: 1 });
  });

  it("names exactly the outcomes it counts", () => {
    expect(ROUTE_OUTCOMES).toEqual(["fresh", "joined", "read", "revalidated", "stale", "error", "refused_cold", "refused_stale"]);
  });
});

describe("a limiter refusal: with a copy held or none", () => {
  it("is counted cold with no copy and stale with one, on the page's line and the minute line", async () => {
    const lines = sink();
    let t = 1_000_000;
    const limiter = createApiLimiter(1);
    const fetchImpl: ApiFetch = () => Promise.resolve(ok());
    const cache = createApiCache({ baseUrl: BASE, fetchImpl, env: {}, name: "site", now: () => t, limiter });
    await cache.get("/v1/weather-risk", { at: "1,1" }, {});
    t += 31_000;
    // the one permit held elsewhere: both reads below are refused (no wait left, so at once)
    const held = await limiter.acquire("first", 1000);
    await withApiProblems(async () => {
      expect((await cache.get("/v1/weather-risk", { at: "1,1" }, { timeoutMs: 50 })).state).toBe("stale");
      expect(apiProblemsNow()).toMatchObject({ limiter: 1, limiter_stale: 1 });
      expect(apiProblemsNow()?.limiter_cold).toBeUndefined();
    });
    await withApiProblems(async () => {
      expect((await cache.get("/v1/weather-risk", { at: "9,9" }, { timeoutMs: 50 })).state).toBe("error");
      expect(apiProblemsNow()).toMatchObject({ limiter: 1, limiter_cold: 1 });
      expect(apiProblemsNow()?.limiter_stale).toBeUndefined();
    });
    held?.();
    t += EVICTION_LOG_INTERVAL_MS;
    await cache.get("/v1/weather-risk", { at: "1,1" }, {});
    const line = lines.find((l) => l["kind"] === "api_cache_routes")!;
    expect((line["routes"] as Record<string, Record<string, number>>)["/v1/weather-risk"]).toMatchObject({ read: 2, stale: 1, error: 1, refused_stale: 1, refused_cold: 1 });
  });

  it("an API failure (no refusal of the limiter) is neither", async () => {
    let t = 0;
    let next: ApiResponse = ok();
    const cache = createApiCache({ baseUrl: BASE, fetchImpl: () => Promise.resolve(next), env: {}, now: () => t });
    await cache.get("/v1/weather-risk", { at: "1,1" }, {});
    t += 31_000;
    next = failed;
    await withApiProblems(async () => {
      expect((await cache.get("/v1/weather-risk", { at: "1,1" }, {})).state).toBe("stale");
      expect((await cache.get("/v1/weather-risk", { at: "2,2" }, {})).state).toBe("error");
      expect(apiProblemsNow()).toBeUndefined();
    });
  });

  it("a failed ahead refresh inside the copy's fresh time answers fresh, a refusal of it counted stale", async () => {
    let t = 0;
    const limiter = createApiLimiter(1);
    const cache = createApiCache({ baseUrl: BASE, fetchImpl: () => Promise.resolve(ok()), env: {}, now: () => t, limiter });
    await cache.get("/v1/weather-risk", { at: "1,1" }, {});
    t += 25_000;
    const held = await limiter.acquire("first", 1000);
    await withApiProblems(async () => {
      expect((await cache.get("/v1/weather-risk", { at: "1,1" }, { aheadMs: 10_000, timeoutMs: 50 })).state).toBe("fresh");
      expect(apiProblemsNow()).toMatchObject({ limiter_stale: 1 });
    });
    held?.();
  });
});

describe("the eviction line", () => {
  it("says how long the evicted entries had been held, on average, and the heap", async () => {
    const lines = sink();
    let t = 1_000_000;
    const body = { data: "x".repeat(1000), meta: {} };
    const fetchImpl: ApiFetch = () => Promise.resolve({ status: 200, headers: { get: (n: string) => (n === "content-type" ? "application/json" : null) }, json: () => Promise.resolve(body) });
    const cache = createApiCache({ baseUrl: BASE, fetchImpl, env: {}, budgetBytes: 4000, name: "site", now: () => t, heapUsed: () => 7 });
    await cache.get("/v1/weather-risk", { at: "1,1" }, {});
    t += 1000;
    await cache.get("/v1/weather-risk", { at: "2,2" }, {});
    t += 3000;
    await cache.get("/v1/weather-risk", { at: "3,3" }, {});
    const evict = lines.find((l) => l["kind"] === "api_cache_evict")!;
    // one evicted, the first, held 4 s
    expect(evict).toMatchObject({ count: 1, heldMs: 4000, heap: { usedBytes: 7, limitBytes: HEAP_LIMIT_BYTES } });
    t += EVICTION_LOG_INTERVAL_MS;
    await cache.get("/v1/weather-risk", { at: "4,4" }, {});
    const next = lines.filter((l) => l["kind"] === "api_cache_evict")[1]!;
    // the next line counts only the evictions since: the second entry, held from t+1000 to now
    expect(next).toMatchObject({ count: 1, heldMs: EVICTION_LOG_INTERVAL_MS + 3000 });
  });
});
