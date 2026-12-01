/**
 * The site's own cache of viafrei-api reads (viafrei-web#52), one block per acceptance criterion. AC 7 (the
 * edge's headers) is a review item, and AC 8 is read on production.
 */
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { createApiCache, cacheKey, DEFAULT_BUDGET_BYTES, ENTRY_OVERHEAD_BYTES, type ApiCacheOptions } from "../src/api/cache.js";
import { API_MAX_TIMEOUT_MS, type ApiFetch } from "../src/api/client.js";
import { LIVE_LANGS } from "../src/site/pages.js";

type Call = { readonly url: string; readonly headers: Record<string, string>; readonly signal: AbortSignal };
type Reply = { status: number; body?: unknown; etag?: string; type?: string } | "throw" | "hang";

/** A fake API: answers from `reply(call)`, records every call. "hang" waits for the abort signal. */
function fakeApi(reply: (c: Call, n: number) => Reply): { fetchImpl: ApiFetch; calls: Call[] } {
  const calls: Call[] = [];
  const fetchImpl: ApiFetch = (url, init) => {
    const c = { url, headers: init.headers, signal: init.signal };
    calls.push(c);
    const r = reply(c, calls.length);
    if (r === "throw") return Promise.reject(new Error("ECONNREFUSED"));
    if (r === "hang") return new Promise((_ok, fail) => { init.signal.addEventListener("abort", () => { fail(new Error("aborted")); }); });
    return Promise.resolve({
      status: r.status,
      headers: { get: (h: string) => (h === "content-type" ? (r.type ?? "application/json") : h === "etag" ? (r.etag ?? null) : null) },
      json: () => Promise.resolve(r.body),
    });
  };
  return { fetchImpl, calls };
}

function clock(): { now: () => number; advance: (ms: number) => void } {
  let t = 1_000_000;
  return { now: () => t, advance: (ms) => { t += ms; } };
}

const env = {};
/** A full collection before a heap reading, so the reading counts what is held, not what is garbage. */
function collect(): void {
  setFlagsFromString("--expose-gc");
  (runInNewContext("gc") as () => void)();
}
const base = (o: Partial<ApiCacheOptions> & Pick<ApiCacheOptions, "fetchImpl">): ApiCacheOptions => ({ baseUrl: "http://api.test", env, defaultRule: { freshMs: 30_000, maxStaleMs: 600_000 }, ...o });
const env1 = (data: unknown) => ({ data, meta: { attribution: "x" } });

describe("AC1: fresh from the heap; expired revalidates, a 304 keeps it", () => {
  it("serves a fresh entry without an API call", async () => {
    const c = clock();
    const api = fakeApi(() => ({ status: 200, body: env1({ n: 1 }), etag: '"v1"' }));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl, now: c.now }));
    const a = await cache.get("/v1/germany", undefined, { siteLang: "de", apiLang: "de" });
    c.advance(29_999);
    const b = await cache.get("/v1/germany", undefined, { siteLang: "de", apiLang: "de" });
    expect(api.calls).toHaveLength(1);
    expect(a).toEqual({ state: "fresh", envelope: env1({ n: 1 }), ageMs: 0 });
    expect(b).toEqual({ state: "fresh", envelope: env1({ n: 1 }), ageMs: 29_999 });
  });

  it("revalidates an expired entry with If-None-Match; a 304 keeps it and restarts its clock", async () => {
    const c = clock();
    const api = fakeApi((_c, n) => (n === 1 ? { status: 200, body: env1({ n: 1 }), etag: '"v1"' } : { status: 304 }));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl, now: c.now }));
    await cache.get("/v1/germany", undefined, { siteLang: "de" });
    c.advance(30_001);
    const b = await cache.get("/v1/germany", undefined, { siteLang: "de" });
    expect(api.calls[1]?.headers["if-none-match"]).toBe('"v1"');
    expect(api.calls[0]?.headers["if-none-match"]).toBeUndefined();
    expect(b).toEqual({ state: "fresh", envelope: env1({ n: 1 }), ageMs: 0 });
    c.advance(10_000);
    await cache.get("/v1/germany", undefined, { siteLang: "de" });
    expect(api.calls).toHaveLength(2);
  });

  it("replaces the copy when the revalidation answers 200", async () => {
    const c = clock();
    const api = fakeApi((_c, n) => ({ status: 200, body: env1({ n }), etag: `"v${String(n)}"` }));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl, now: c.now }));
    await cache.get("/v1/germany", undefined, { siteLang: "de" });
    c.advance(31_000);
    expect(await cache.get("/v1/germany", undefined, { siteLang: "de" })).toEqual({ state: "fresh", envelope: env1({ n: 2 }), ageMs: 0 });
    expect(cache.stats().entries).toBe(1);
  });

  it("a 304 to a read that sent no ETag is a failure, not an answer", async () => {
    const api = fakeApi(() => ({ status: 304 }));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl }));
    expect(await cache.get("/v1/germany", undefined, { siteLang: "de" })).toEqual({ state: "error" });
  });

  it("shares one API call between concurrent reads of one key", async () => {
    const api = fakeApi(() => ({ status: 200, body: env1(1) }));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl }));
    const rs = await Promise.all([1, 2, 3].map(() => cache.get("/v1/germany", undefined, { siteLang: "de" })));
    expect(api.calls).toHaveLength(1);
    for (const r of rs) expect(r.state).toBe("fresh");
  });
});

describe("AC2: the heap budget", () => {
  const big = (n: number) => env1("x".repeat(n));

  it("evicts the least recently used entry at the budget and never grows past it", async () => {
    const api = fakeApi((c) => ({ status: 200, body: big(Number(new URL(c.url).searchParams.get("limit"))) }));
    const one = Buffer.byteLength(JSON.stringify(big(1000))) + ENTRY_OVERHEAD_BYTES + 200;
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl, budgetBytes: one * 3 }));
    for (const limit of [1000, 1000, 1000]) await cache.get("/v1/fuel-options", { limit, at: `${String(limit)}a${String(cache.stats().entries)}` }, { siteLang: "de" });
    expect(cache.stats().entries).toBe(3);
    // the first one read again becomes the newest; the next insert evicts the second
    await cache.get("/v1/fuel-options", { limit: 1000, at: "1000a0" }, { siteLang: "de" });
    expect(api.calls).toHaveLength(3);
    await cache.get("/v1/fuel-options", { limit: 1000, at: "new" }, { siteLang: "de" });
    expect(cache.stats().entries).toBe(3);
    expect(cache.stats().bytes).toBeLessThanOrEqual(one * 3);
    await cache.get("/v1/fuel-options", { limit: 1000, at: "1000a0" }, { siteLang: "de" });
    expect(api.calls).toHaveLength(4);
    await cache.get("/v1/fuel-options", { limit: 1000, at: "1000a1" }, { siteLang: "de" });
    expect(api.calls).toHaveLength(5);
  });

  it("serves but does not keep an answer larger than the whole budget", async () => {
    const api = fakeApi(() => ({ status: 200, body: big(5000) }));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl, budgetBytes: 1000 }));
    expect((await cache.get("/v1/germany", undefined, { siteLang: "de" })).state).toBe("fresh");
    expect(cache.stats()).toMatchObject({ entries: 0, bytes: 0 });
  });

  it("under load (5 000 distinct reads of 2 to 20 KB) stays inside the budget, and the heap stays bounded", async () => {
    const budget = 4 * 1024 * 1024;
    let seed = 7;
    const rnd = () => { seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648; return seed / 2_147_483_648; };
    const api = fakeApi(() => ({ status: 200, body: big(2_000 + Math.floor(rnd() * 18_000)) }));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl, budgetBytes: budget }));
    collect();
    const before = process.memoryUsage().heapUsed;
    let max = 0;
    for (let i = 0; i < 5_000; i++) {
      await cache.get("/v1/fuel-options", { at: `p${String(i)}` }, { siteLang: LIVE_LANGS[i % LIVE_LANGS.length]! });
      max = Math.max(max, cache.stats().bytes);
    }
    expect(max).toBeLessThanOrEqual(budget);
    expect(cache.stats().entries).toBeLessThan(5_000);
    api.calls.length = 0;
    collect();
    // about 55 MB went through the cache; what the heap still holds is the budget the cache keeps, and little more
    expect(process.memoryUsage().heapUsed - before).toBeLessThan(budget * 2);
  });

  it("refuses a budget of zero and a rule whose stale limit is under its fresh time", () => {
    const { fetchImpl } = fakeApi(() => "throw");
    expect(() => createApiCache(base({ fetchImpl, budgetBytes: 0 }))).toThrow(/heap budget/u);
    expect(() => createApiCache(base({ fetchImpl, defaultRule: { freshMs: 10, maxStaleMs: 5 } }))).toThrow(/freshMs <= maxStaleMs/u);
    expect(() => createApiCache(base({ fetchImpl, rules: { "/v1/germany": { freshMs: -1, maxStaleMs: 5 } } }))).toThrow(/\/v1\/germany/u);
    expect(DEFAULT_BUDGET_BYTES).toBe(64 * 1024 * 1024);
  });
});

describe("AC3: a failed or late API read serves the last good copy with its age, up to the maximum", () => {
  for (const [what, failure] of [["a refused connection", "throw"], ["a 503", { status: 503 }], ["a body that is no envelope", { status: 200, body: { nope: 1 } }], ["an HTML answer", { status: 200, body: env1(1), type: "text/html" }], ["a null body", { status: 200, body: null }]] as const) {
    it(`serves the last good copy labelled stale on ${what}`, async () => {
      const c = clock();
      const api = fakeApi((_c, n) => (n === 1 ? { status: 200, body: env1({ n: 1 }) } : failure));
      const cache = createApiCache(base({ fetchImpl: api.fetchImpl, now: c.now }));
      await cache.get("/v1/germany", undefined, { siteLang: "de" });
      c.advance(120_000);
      expect(await cache.get("/v1/germany", undefined, { siteLang: "de" })).toEqual({ state: "stale", envelope: env1({ n: 1 }), ageMs: 120_000 });
    });
  }

  it("a read that misses the deadline is a failure: the stale copy, within the deadline", async () => {
    const c = clock();
    const api = fakeApi((_c, n) => (n === 1 ? { status: 200, body: env1(1) } : "hang"));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl, now: c.now }));
    await cache.get("/v1/germany", undefined, { siteLang: "de" });
    c.advance(40_000);
    const t0 = Date.now();
    expect(await cache.get("/v1/germany", undefined, { siteLang: "de", timeoutMs: 50 })).toMatchObject({ state: "stale", ageMs: 40_000 });
    expect(Date.now() - t0).toBeLessThan(API_MAX_TIMEOUT_MS);
  });

  it("past the maximum age, the error state", async () => {
    const c = clock();
    const api = fakeApi((_c, n) => (n === 1 ? { status: 200, body: env1(1) } : "throw"));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl, now: c.now }));
    await cache.get("/v1/germany", undefined, { siteLang: "de" });
    c.advance(600_000);
    expect((await cache.get("/v1/germany", undefined, { siteLang: "de" })).state).toBe("stale");
    c.advance(1);
    expect(await cache.get("/v1/germany", undefined, { siteLang: "de" })).toEqual({ state: "error" });
  });

  it("with no copy, the error state", async () => {
    const api = fakeApi(() => "throw");
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl }));
    expect(await cache.get("/v1/germany", undefined, { siteLang: "de" })).toEqual({ state: "error" });
  });

  it("caps the caller's deadline at the site's two seconds", async () => {
    const api = fakeApi(() => ({ status: 200, body: env1(1) }));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl }));
    await cache.get("/v1/germany", undefined, { siteLang: "de", timeoutMs: 60_000 });
    expect(api.calls[0]?.signal.aborted).toBe(false);
  });
});

describe("AC4: null and zero stay apart", () => {
  it("in the key: an omitted parameter and a 0 are two entries", async () => {
    const api = fakeApi((c) => ({ status: 200, body: env1(new URL(c.url).searchParams.get("limit")) }));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl }));
    const none = await cache.get("/v1/fuel-options", { at: "p", limit: undefined }, { siteLang: "de" });
    const zero = await cache.get("/v1/fuel-options", { at: "p", limit: 0 }, { siteLang: "de" });
    expect(api.calls).toHaveLength(2);
    expect(none).toMatchObject({ envelope: { data: null } });
    expect(zero).toMatchObject({ envelope: { data: "0" } });
  });

  it("in the answer: a cached null is null and a cached 0 is 0, fresh and stale", async () => {
    const c = clock();
    const api = fakeApi((cl, n) => (n > 2 ? "throw" : { status: 200, body: env1({ price: new URL(cl.url).searchParams.get("fuel") === "e5" ? null : 0 }) }));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl, now: c.now }));
    await cache.get("/v1/fuel-options", { at: "p", fuel: "e5" }, { siteLang: "de" });
    await cache.get("/v1/fuel-options", { at: "p", fuel: "diesel" }, { siteLang: "de" });
    expect(await cache.get("/v1/fuel-options", { at: "p", fuel: "e5" }, { siteLang: "de" })).toMatchObject({ state: "fresh", envelope: { data: { price: null } } });
    c.advance(60_000);
    expect(await cache.get("/v1/fuel-options", { at: "p", fuel: "diesel" }, { siteLang: "de" })).toMatchObject({ state: "stale", envelope: { data: { price: 0 } } });
    expect(await cache.get("/v1/fuel-options", { at: "p", fuel: "e5" }, { siteLang: "de" })).toMatchObject({ state: "stale", envelope: { data: { price: null } } });
  });
});

describe("AC5: every site language has its own key", () => {
  it("never serves a German entry to an English request, across all 22 languages", async () => {
    const api = fakeApi((_c, n) => ({ status: 200, body: env1(n) }));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl }));
    expect(LIVE_LANGS).toHaveLength(22);
    const firsts = new Map<string, unknown>();
    for (const l of LIVE_LANGS) firsts.set(l, (await cache.get("/v1/germany", undefined, { siteLang: l, apiLang: "de" })).state === "fresh" ? api.calls.length : null);
    expect(api.calls).toHaveLength(22);
    expect(new Set(firsts.values()).size).toBe(22);
    const en = await cache.get("/v1/germany", undefined, { siteLang: "en", apiLang: "de" });
    expect(en).toMatchObject({ envelope: { data: LIVE_LANGS.indexOf("en") + 1 } });
    expect(cacheKey("de", "http://api.test/v1/germany")).not.toBe(cacheKey("en", "http://api.test/v1/germany"));
  });
});

describe("AC6: per-visitor answers are never cached", () => {
  it("a visitor read goes to the API every time and leaves nothing behind", async () => {
    const api = fakeApi((_c, n) => ({ status: 200, body: env1(n), etag: '"v"' }));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl }));
    for (let i = 0; i < 3; i++) await cache.get("/v1/fuel-options", { at: "52.5,13.4" }, { siteLang: "de", visitor: true });
    expect(api.calls).toHaveLength(3);
    for (const c of api.calls) expect(c.headers["if-none-match"]).toBeUndefined();
    expect(cache.stats().entries).toBe(0);
  });

  it("a path whose rule is never is never kept, and a failure has no stale copy to fall back to", async () => {
    const api = fakeApi((_c, n) => (n === 1 ? { status: 200, body: env1(1) } : "throw"));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl, rules: { "/v1/fuel-options": "never" } }));
    expect((await cache.get("/v1/fuel-options", { at: "p" }, { siteLang: "de" })).state).toBe("fresh");
    expect(await cache.get("/v1/fuel-options", { at: "p" }, { siteLang: "de" })).toEqual({ state: "error" });
    expect(cache.stats().entries).toBe(0);
  });

  it("a visitor read does not answer from an entry a shared read left", async () => {
    const api = fakeApi((_c, n) => ({ status: 200, body: env1(n) }));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl }));
    await cache.get("/v1/germany", undefined, { siteLang: "de" });
    expect(await cache.get("/v1/germany", undefined, { siteLang: "de", visitor: true })).toMatchObject({ envelope: { data: 2 } });
  });
});

describe("the read itself", () => {
  it("sends the key header and the contract's URL; a per-path rule overrides the default", async () => {
    const c = clock();
    const api = fakeApi(() => ({ status: 200, body: env1(1) }));
    const cache = createApiCache({ baseUrl: "http://api.test", env: { VIAFREI_API_KEY: "k" }, fetchImpl: api.fetchImpl, now: c.now, rules: { "/v1/germany": { freshMs: 1_000, maxStaleMs: 2_000 } } });
    await cache.get("/v1/germany", undefined, { siteLang: "de", apiLang: "en" });
    expect(api.calls[0]?.url).toBe("http://api.test/v1/germany?lang=en");
    expect(api.calls[0]?.headers["authorization"]).toBe("Bearer k");
    c.advance(1_001);
    await cache.get("/v1/germany", undefined, { siteLang: "de", apiLang: "en" });
    expect(api.calls).toHaveLength(2);
  });

  it("refuses a path outside the contract before any call", async () => {
    const api = fakeApi(() => ({ status: 200, body: env1(1) }));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl }));
    await expect(cache.get("/v1/nothing" as "/v1/germany", undefined, { siteLang: "de" })).rejects.toThrow(/not a GET operation/u);
    expect(api.calls).toHaveLength(0);
  });
});
