/**
 * The site cache's route quota and stale shelf (2026-12-16 final round: the bundled card read held 71 % of the site
 * cache, its evictions held a motorway's conditions about 36 s against a 120 s fresh time, so 1,882 of 2,144 conditions
 * answers were blocking reads). The quota keeps one route from evicting the others; the shelf keeps an evicted copy of
 * a `keepStale` route within its stale time, so a failed read still answers it. Both default to today's behaviour.
 */
import { describe, expect, it } from "vitest";
import { createApiCache, ENTRY_OVERHEAD_BYTES, HEAP_FACTOR, ROUTE_QUOTA_PERCENT, SITE_CACHE_RULES, STALE_SHELF_BYTES, DEFAULT_RULE, type ApiCacheOptions, type CacheRule } from "../src/api/cache.js";
import type { ApiFetch, ApiGetPath } from "../src/api/client.js";
import { SETTING_SPECS } from "../src/lib/settings.js";
import { setLogSink } from "../src/lib/log.js";

type Call = { readonly url: string; readonly headers: Record<string, string> };
type Reply = { status: number; body?: unknown; etag?: string } | "throw";

function fakeApi(reply: (c: Call, n: number) => Reply): { fetchImpl: ApiFetch; calls: Call[] } {
  const calls: Call[] = [];
  const fetchImpl: ApiFetch = (url, init) => {
    const c = { url, headers: init.headers };
    calls.push(c);
    const r = reply(c, calls.length);
    if (r === "throw") return Promise.reject(new Error("ECONNREFUSED"));
    return Promise.resolve({
      status: r.status,
      headers: { get: (h: string) => (h === "content-type" ? "application/json" : h === "etag" ? (r.etag ?? null) : null) },
      json: () => Promise.resolve(r.body),
    });
  };
  return { fetchImpl, calls };
}

function clock(): { now: () => number; advance: (ms: number) => void } {
  let t = 1_000_000;
  return { now: () => t, advance: (ms) => { t += ms; } };
}

const body = { data: "x".repeat(1000), meta: { attribution: "x" } };
// one entry's held bytes, with room for the longest key of these tests
const ONE = Math.ceil(Buffer.byteLength(JSON.stringify(body)) * HEAP_FACTOR) + ENTRY_OVERHEAD_BYTES + 200;
const CONDITIONS = "/v1/motorways/{road}/conditions" as const;
const FUEL = "/v1/fuel-options" as const;
const rule: CacheRule = { freshMs: 30_000, maxStaleMs: 600_000 };
const rules: Partial<Record<ApiGetPath, CacheRule>> = { [CONDITIONS]: { ...rule, keepStale: true }, [FUEL]: rule };
const base = (o: Partial<ApiCacheOptions> & Pick<ApiCacheOptions, "fetchImpl">): ApiCacheOptions => ({ baseUrl: "http://api.test", env: {}, defaultRule: rule, rules, ...o });
const ok = (): Reply => ({ status: 200, body, etag: '"v1"' });

const road = (cache: ReturnType<typeof createApiCache>, r: string) => cache.get(CONDITIONS, { road: r }, { apiLang: "de" });
const fuel = (cache: ReturnType<typeof createApiCache>, at: string) => cache.get(FUEL, { at } as never, { apiLang: "de" });

describe("the defaults are today's behaviour", () => {
  it("no route quota and no stale shelf unless set", () => {
    expect(ROUTE_QUOTA_PERCENT).toBe(100);
    expect(STALE_SHELF_BYTES).toBe(0);
    expect(SETTING_SPECS.apiCacheRouteQuotaPercent.def).toBe(100);
    expect(SETTING_SPECS.apiCacheStaleShelfBytes.def).toBe(0);
  });

  it("a motorway's conditions and its exits keep their evicted copy; their times are unchanged", () => {
    expect(SITE_CACHE_RULES[CONDITIONS]?.keepStale).toBe(true);
    const exits = SITE_CACHE_RULES["/v1/motorways/{road}/exits/{exitId}"];
    expect(exits).toEqual({ freshMs: DEFAULT_RULE.freshMs, maxStaleMs: DEFAULT_RULE.maxStaleMs, keepStale: true });
    expect(SITE_CACHE_RULES["/v1/place-cards"]?.keepStale).toBeUndefined();
  });

  it("refuses a quota that is no whole percentage and a shelf below zero", () => {
    const { fetchImpl } = fakeApi(ok);
    for (const q of [0, 101, 50.5]) expect(() => createApiCache(base({ fetchImpl, routeQuotaPercent: q }))).toThrow(/route quota/u);
    for (const b of [-1, 1.5]) expect(() => createApiCache(base({ fetchImpl, staleShelfBytes: b }))).toThrow(/stale shelf/u);
  });
});

describe("the route quota", () => {
  it("without it, one route's reads evict another's least recently used entry (today)", async () => {
    const api = fakeApi(ok);
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl, budgetBytes: ONE * 4 }));
    await road(cache, "A1");
    await road(cache, "A2");
    for (const at of ["a", "b", "c"]) await fuel(cache, at);
    expect(api.calls).toHaveLength(5);
    expect((await road(cache, "A1")).state).toBe("fresh");
    expect(api.calls).toHaveLength(6);
  });

  it("at 50 %, a route past its share evicts its own oldest entry, never another route's", async () => {
    const api = fakeApi(ok);
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl, budgetBytes: ONE * 4, routeQuotaPercent: 50 }));
    await road(cache, "A1");
    await road(cache, "A2");
    for (const at of ["a", "b", "c"]) await fuel(cache, at);
    expect(cache.stats().entries).toBe(4);
    expect(api.calls).toHaveLength(5);
    // both conditions held: no call
    await road(cache, "A1");
    await road(cache, "A2");
    expect(api.calls).toHaveLength(5);
    // the route's own oldest (a) went, its newest (c) stays
    await fuel(cache, "c");
    expect(api.calls).toHaveLength(5);
    await fuel(cache, "a");
    expect(api.calls).toHaveLength(6);
  });

  it("the eviction line counts the quota's evictions and the shelf's copies", async () => {
    const lines: string[] = [];
    const restore = setLogSink((l) => lines.push(l));
    try {
      const api = fakeApi(ok);
      const cache = createApiCache(base({ fetchImpl: api.fetchImpl, name: "site", budgetBytes: ONE * 4, routeQuotaPercent: 50, staleShelfBytes: ONE * 2 }));
      await road(cache, "A1");
      await road(cache, "A2");
      await road(cache, "A3");
    } finally {
      restore();
    }
    const evict = lines.map((l) => JSON.parse(l) as Record<string, unknown>).filter((l) => l["kind"] === "api_cache_evict");
    expect(evict).toHaveLength(1);
    expect(evict[0]).toMatchObject({ count: 1, byQuota: 1, shelf: { entries: 1, capBytes: ONE * 2 } });
  });

  it("serves but does not keep an answer larger than its route's whole quota", async () => {
    const api = fakeApi(ok);
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl, budgetBytes: Math.floor(ONE * 1.5), routeQuotaPercent: 50 }));
    expect((await road(cache, "A1")).state).toBe("fresh");
    expect(cache.stats().entries).toBe(0);
    expect(cache.stats().bytes).toBe(0);
  });

  it("frees a route's share when its entry is replaced, so the bytes by route never drift", async () => {
    const c = clock();
    const api = fakeApi(ok);
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl, now: c.now, budgetBytes: ONE * 4, routeQuotaPercent: 50 }));
    await road(cache, "A1");
    await road(cache, "A2");
    // both renewed many times: still two entries of the route, no eviction of either
    for (let i = 0; i < 5; i++) {
      c.advance(31_000);
      await road(cache, "A1");
      await road(cache, "A2");
    }
    expect(cache.stats().entries).toBe(2);
    c.advance(1);
    await road(cache, "A1");
    expect(api.calls).toHaveLength(12);
  });
});

describe("the stale shelf", () => {
  // two conditions, then two fuel reads evict both conditions at a budget of two entries
  const evictedRoads = async (o: Partial<ApiCacheOptions>, reply: (c: Call, n: number) => Reply) => {
    const c = clock();
    const api = fakeApi(reply);
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl, now: c.now, budgetBytes: ONE * 2, ...o }));
    await road(cache, "A1");
    await road(cache, "A2");
    await fuel(cache, "a");
    await fuel(cache, "b");
    return { c, api, cache };
  };
  const failsAfter = (n: number) => (_c: Call, k: number): Reply => (k <= n ? ok() : "throw");

  it("off (0 bytes), an evicted copy is gone: a failed read is an error (today)", async () => {
    const { c, cache } = await evictedRoads({ staleShelfBytes: 0 }, failsAfter(4));
    expect(cache.stats().shelved).toBe(0);
    c.advance(40_000);
    expect((await road(cache, "A1")).state).toBe("error");
  });

  it("on, a failed read answers the evicted copy as stale, with its age", async () => {
    const { c, cache } = await evictedRoads({ staleShelfBytes: ONE * 2 }, failsAfter(4));
    expect(cache.stats().shelved).toBe(2);
    c.advance(40_000);
    expect(await road(cache, "A1")).toEqual({ state: "stale", envelope: body, ageMs: 40_000 });
  });

  it("an evicted copy still in its fresh time answers fresh, with no call", async () => {
    const { c, api, cache } = await evictedRoads({ staleShelfBytes: ONE * 2 }, ok);
    c.advance(10_000);
    expect(await road(cache, "A2")).toEqual({ state: "fresh", envelope: body, ageMs: 10_000 });
    expect(api.calls).toHaveLength(4);
    // taken back into the cache, off the shelf
    expect(cache.stats().shelved).toBe(1);
  });

  it("an evicted copy past its fresh time is asked again with its ETag; a 304 keeps it", async () => {
    const { c, api, cache } = await evictedRoads({ staleShelfBytes: ONE * 2 }, (_c, k) => (k <= 4 ? ok() : { status: 304 }));
    c.advance(40_000);
    expect(await road(cache, "A1")).toEqual({ state: "fresh", envelope: body, ageMs: 0 });
    expect(api.calls[4]?.headers["if-none-match"]).toBe('"v1"');
  });

  it("past its stale time an evicted copy answers nothing", async () => {
    const { c, cache } = await evictedRoads({ staleShelfBytes: ONE * 2 }, failsAfter(4));
    c.advance(600_001);
    expect((await road(cache, "A1")).state).toBe("error");
    expect(cache.stats().shelved).toBe(1);
  });

  it("keeps no copy of a route without keepStale", async () => {
    const c = clock();
    const api = fakeApi((_c, k) => (k <= 4 ? ok() : "throw"));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl, now: c.now, budgetBytes: ONE * 2, staleShelfBytes: ONE * 4 }));
    await fuel(cache, "a");
    await fuel(cache, "b");
    await road(cache, "A1");
    await road(cache, "A2");
    expect(cache.stats().shelved).toBe(0);
    c.advance(40_000);
    expect((await fuel(cache, "a")).state).toBe("error");
  });

  it("at its cap the shelf drops its oldest copy first, and its bytes never pass the cap", async () => {
    const { c, cache } = await evictedRoads({ staleShelfBytes: ONE }, failsAfter(4));
    expect(cache.stats().shelved).toBe(1);
    expect(cache.stats().shelfBytes).toBeLessThanOrEqual(ONE);
    c.advance(40_000);
    expect((await road(cache, "A1")).state).toBe("error");
    expect((await road(cache, "A2")).state).toBe("stale");
  });

  it("a copy taken back and renewed is held once: the other copy stays shelved, the shelf's bytes are its own", async () => {
    const { c, api, cache } = await evictedRoads({ staleShelfBytes: ONE * 2 }, ok);
    c.advance(10_000);
    await road(cache, "A1");
    c.advance(25_000);
    await road(cache, "A1");
    expect(api.calls).toHaveLength(5);
    expect(cache.stats().shelved).toBe(1);
    expect(cache.stats().shelfBytes).toBeLessThanOrEqual(ONE);
    expect(cache.stats().bytes).toBeLessThanOrEqual(ONE * 2);
  });
});
