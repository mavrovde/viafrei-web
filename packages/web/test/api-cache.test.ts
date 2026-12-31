/**
 * The site's own cache of viafrei-api reads (viafrei-web#52), one block per acceptance criterion. AC 7 (the
 * edge's headers) is a review item, and AC 8 is read on production.
 */
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { createApiCache, cacheClassOf, cacheKey, isDefinitive4xx, CONSENT_PARAM, ESSENTIAL_MIN_ATTEMPT_MS, ESSENTIAL_RETRY_PAUSE_MS, DEFAULT_BUDGET_BYTES, ENTRY_OVERHEAD_BYTES, HEAP_FACTOR, NEVER_CACHED, SITE_CACHE_RULES, type ApiCacheOptions } from "../src/api/cache.js";
import { API_GET_OPERATIONS, API_MAX_TIMEOUT_MS, type ApiFetch, type ApiGetPath } from "../src/api/client.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { SETTINGS } from "../src/lib/settings.js";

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

/** An envelope shaped like the API's list answers: records with strings, numbers, booleans and nulls. */
function fixtureEnvelope(rows: number, rnd: () => number): unknown {
  const data = Array.from({ length: rows }, () => ({
    id: `st-${String(Math.floor(rnd() * 1e9))}`,
    name: `Station ${String(Math.floor(rnd() * 1e6))} Nord`,
    lat: 52 + rnd(),
    lon: 13 + rnd(),
    price: rnd() < 0.2 ? null : Math.round(rnd() * 2000) / 1000,
    open: rnd() < 0.5,
    distance_m: Math.floor(rnd() * 5000),
    brand: rnd() < 0.3 ? null : "ARAL",
    updated_at: "2026-12-01T17:00:00Z",
  }));
  return { data, meta: { attribution: "Tankerkönig, CC BY 4.0", freshness: { age_s: Math.floor(rnd() * 300) } }, links: { self: "/v1/fuel-options" } };
}

describe("AC1: fresh from the heap; expired revalidates, a 304 keeps it", () => {
  it("serves a fresh entry without an API call", async () => {
    const c = clock();
    const api = fakeApi(() => ({ status: 200, body: env1({ n: 1 }), etag: '"v1"' }));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl, now: c.now }));
    const a = await cache.get("/v1/germany", undefined, { apiLang: "de" });
    c.advance(29_999);
    const b = await cache.get("/v1/germany", undefined, { apiLang: "de" });
    expect(api.calls).toHaveLength(1);
    expect(a).toEqual({ state: "fresh", envelope: env1({ n: 1 }), ageMs: 0 });
    expect(b).toEqual({ state: "fresh", envelope: env1({ n: 1 }), ageMs: 29_999 });
  });

  it("revalidates an expired entry with If-None-Match; a 304 keeps it and restarts its clock", async () => {
    const c = clock();
    const api = fakeApi((_c, n) => (n === 1 ? { status: 200, body: env1({ n: 1 }), etag: '"v1"' } : { status: 304 }));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl, now: c.now }));
    await cache.get("/v1/germany", undefined, {});
    c.advance(30_001);
    const b = await cache.get("/v1/germany", undefined, {});
    expect(api.calls[1]?.headers["if-none-match"]).toBe('"v1"');
    expect(api.calls[0]?.headers["if-none-match"]).toBeUndefined();
    expect(b).toEqual({ state: "fresh", envelope: env1({ n: 1 }), ageMs: 0 });
    c.advance(10_000);
    await cache.get("/v1/germany", undefined, {});
    expect(api.calls).toHaveLength(2);
  });

  it("replaces the copy when the revalidation answers 200", async () => {
    const c = clock();
    const api = fakeApi((_c, n) => ({ status: 200, body: env1({ n }), etag: `"v${String(n)}"` }));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl, now: c.now }));
    await cache.get("/v1/germany", undefined, {});
    c.advance(31_000);
    expect(await cache.get("/v1/germany", undefined, {})).toEqual({ state: "fresh", envelope: env1({ n: 2 }), ageMs: 0 });
    expect(cache.stats().entries).toBe(1);
  });

  it("a 304 to a read that sent no ETag is a failure, not an answer", async () => {
    const api = fakeApi(() => ({ status: 304 }));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl }));
    expect(await cache.get("/v1/germany", undefined, {})).toMatchObject({ state: "error" });
  });

  it("shares one API call between concurrent reads of one key", async () => {
    const api = fakeApi(() => ({ status: 200, body: env1(1) }));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl }));
    const rs = await Promise.all([1, 2, 3].map(() => cache.get("/v1/germany", undefined, {})));
    expect(api.calls).toHaveLength(1);
    for (const r of rs) expect(r.state).toBe("fresh");
  });
});

describe("AC2: the heap budget", () => {
  const big = (n: number) => env1("x".repeat(n));

  it("evicts the least recently used entry at the budget and never grows past it", async () => {
    const api = fakeApi((c) => ({ status: 200, body: big(Number(new URL(c.url).searchParams.get("limit"))) }));
    const one = Math.ceil(Buffer.byteLength(JSON.stringify(big(1000))) * HEAP_FACTOR) + ENTRY_OVERHEAD_BYTES + 200;
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl, budgetBytes: one * 3 }));
    for (const limit of [1000, 1000, 1000]) await cache.get("/v1/fuel-options", { limit, at: `${String(limit)}a${String(cache.stats().entries)}` }, {});
    expect(cache.stats().entries).toBe(3);
    // the first one read again becomes the newest; the next insert evicts the second
    await cache.get("/v1/fuel-options", { limit: 1000, at: "1000a0" }, {});
    expect(api.calls).toHaveLength(3);
    await cache.get("/v1/fuel-options", { limit: 1000, at: "new" }, {});
    expect(cache.stats().entries).toBe(3);
    expect(cache.stats().bytes).toBeLessThanOrEqual(one * 3);
    await cache.get("/v1/fuel-options", { limit: 1000, at: "1000a0" }, {});
    expect(api.calls).toHaveLength(4);
    await cache.get("/v1/fuel-options", { limit: 1000, at: "1000a1" }, {});
    expect(api.calls).toHaveLength(5);
  });

  it("serves but does not keep an answer larger than the whole budget", async () => {
    const api = fakeApi(() => ({ status: 200, body: big(5000) }));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl, budgetBytes: 1000 }));
    expect((await cache.get("/v1/germany", undefined, {})).state).toBe("fresh");
    expect(cache.stats()).toMatchObject({ entries: 0, bytes: 0 });
  });

  it("under load (5 000 distinct fixture-shaped answers) holds no more heap than its budget, and the count is not loose", async () => {
    const budget = 8 * 1024 * 1024;
    let seed = 7;
    const rnd = () => { seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648; return seed / 2_147_483_648; };
    // each answer is serialised and parsed again, as a real response is, so no two entries share an object
    const api = fakeApi(() => ({ status: 200, body: JSON.parse(JSON.stringify(fixtureEnvelope(5 + Math.floor(rnd() * 60), rnd))) as unknown }));
    let cache: ReturnType<typeof createApiCache> | null = createApiCache(base({ fetchImpl: api.fetchImpl, budgetBytes: budget }));
    let max = 0;
    for (let i = 0; i < 5_000; i++) {
      await cache.get("/v1/fuel-options", { at: `p${String(i)}` }, {});
      max = Math.max(max, cache.stats().bytes);
      if (i % 500 === 499) api.calls.length = 0;
    }
    expect(max).toBeLessThanOrEqual(budget);
    expect(cache.stats().entries).toBeLessThan(5_000);
    api.calls.length = 0;
    // what the cache holds is the heap that goes when the cache goes (the read's timers and the harness stay)
    collect();
    const withCache = process.memoryUsage().heapUsed;
    cache = null;
    collect();
    const held = withCache - process.memoryUsage().heapUsed;
    // the counted bytes bound the heap the cache holds, and are not a loose bound
    expect(held, `held ${String(held)} of a ${String(budget)} budget`).toBeLessThanOrEqual(budget);
    expect(held, `held ${String(held)} of a ${String(budget)} budget`).toBeGreaterThan(budget * 0.6);
  });

  it("refuses a budget of zero and a rule whose stale limit is under its fresh time", () => {
    const { fetchImpl } = fakeApi(() => "throw");
    expect(() => createApiCache(base({ fetchImpl, budgetBytes: 0 }))).toThrow(/heap budget/u);
    for (const maxTimeoutMs of [0, -1, Number.NaN]) expect(() => createApiCache(base({ fetchImpl, maxTimeoutMs }))).toThrow("api cache: the read deadline must be above zero");
    expect(() => createApiCache(base({ fetchImpl, defaultRule: { freshMs: 10, maxStaleMs: 5 } }))).toThrow(/freshMs <= maxStaleMs/u);
    expect(() => createApiCache(base({ fetchImpl, rules: { "/v1/germany": { freshMs: -1, maxStaleMs: 5 } } }))).toThrow(/\/v1\/germany/u);
    expect(DEFAULT_BUDGET_BYTES).toBe(64 * 1024 * 1024);
    expect(HEAP_FACTOR).toBe(1.5);
  });
});

describe("AC3: a failed or late API read serves the last good copy with its age, up to the maximum", () => {
  for (const [what, failure] of [["a refused connection", "throw"], ["a 503", { status: 503 }], ["a body that is no envelope", { status: 200, body: { nope: 1 } }], ["an HTML answer", { status: 200, body: env1(1), type: "text/html" }], ["a null body", { status: 200, body: null }]] as const) {
    it(`serves the last good copy labelled stale on ${what}`, async () => {
      const c = clock();
      const api = fakeApi((_c, n) => (n === 1 ? { status: 200, body: env1({ n: 1 }) } : failure));
      const cache = createApiCache(base({ fetchImpl: api.fetchImpl, now: c.now }));
      await cache.get("/v1/germany", undefined, {});
      c.advance(120_000);
      expect(await cache.get("/v1/germany", undefined, {})).toEqual({ state: "stale", envelope: env1({ n: 1 }), ageMs: 120_000 });
    });
  }

  it("a read that misses the deadline is a failure: the stale copy, within the deadline", async () => {
    const c = clock();
    const api = fakeApi((_c, n) => (n === 1 ? { status: 200, body: env1(1) } : "hang"));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl, now: c.now }));
    await cache.get("/v1/germany", undefined, {});
    c.advance(40_000);
    const t0 = Date.now();
    expect(await cache.get("/v1/germany", undefined, { timeoutMs: 50 })).toMatchObject({ state: "stale", ageMs: 40_000 });
    expect(Date.now() - t0).toBeLessThan(API_MAX_TIMEOUT_MS);
  });

  it("past the maximum age, the error state", async () => {
    const c = clock();
    const api = fakeApi((_c, n) => (n === 1 ? { status: 200, body: env1(1) } : "throw"));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl, now: c.now }));
    await cache.get("/v1/germany", undefined, {});
    c.advance(600_000);
    expect((await cache.get("/v1/germany", undefined, {})).state).toBe("stale");
    c.advance(1);
    expect(await cache.get("/v1/germany", undefined, {})).toMatchObject({ state: "error" });
  });

  it("with no copy, the error state", async () => {
    const api = fakeApi(() => "throw");
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl }));
    expect(await cache.get("/v1/germany", undefined, {})).toMatchObject({ state: "error" });
  });

  it("caps the caller's deadline at the site's two seconds", async () => {
    // the read's deadline is its own timer (`readDeadline`, viafrei-web#116), cleared once the read is done
    const spy = vi.spyOn(globalThis, "setTimeout");
    const still = vi.spyOn(performance, "now").mockReturnValue(0); // time spent is rounded up: a slow machine would read 1 ms less
    try {
      const api = fakeApi(() => ({ status: 200, body: env1(1) }));
      const cache = createApiCache(base({ fetchImpl: api.fetchImpl }));
      // three different URLs (the key is the URL), so each is its own read
      await cache.get("/v1/fuel-options", { at: "a" }, { timeoutMs: 60_000 });
      await cache.get("/v1/fuel-options", { at: "b" }, { timeoutMs: 300 });
      await cache.get("/v1/fuel-options", { at: "c" }, {});
      await cache.get("/v1/fuel-options", { at: "a" }, { visitor: true, timeoutMs: 60_000 });
      expect(spy.mock.calls.map((c) => c[1])).toEqual([API_MAX_TIMEOUT_MS, 300, API_MAX_TIMEOUT_MS, API_MAX_TIMEOUT_MS]);
      expect(API_MAX_TIMEOUT_MS).toBe(2_000);
    } finally {
      still.mockRestore();
      spy.mockRestore();
    }
  });

  it("an essential read's attempts share the caller's one deadline: a slow 429, then a slow attempt, stay within it", async () => {
    // worst case: the 429 comes late (1.2 s of 2 s), the second attempt runs to its own deadline (the 550 ms left)
    let clock = 0;
    const spy = vi.spyOn(globalThis, "setTimeout");
    const still = vi.spyOn(performance, "now").mockReturnValue(0); // time spent is rounded up: a slow machine would read 1 ms less
    try {
      const api = fakeApi((_c, n) => {
        clock += n === 1 ? 1_200 : 550;
        return { status: 429, body: {} };
      });
      const pauses: number[] = [];
      const cache = createApiCache(base({ fetchImpl: api.fetchImpl, now: () => clock, sleep: (ms) => ((clock += ms), pauses.push(ms), Promise.resolve()) }));
      expect(await cache.get("/v1/germany", undefined, { essential: true, timeoutMs: 2_000 })).toMatchObject({ state: "error" });
      // the second attempt is given what is left after the pause; no third: nothing is left for its pause and an attempt
      expect(spy.mock.calls.map((c) => c[1])).toEqual([2_000, 2_000 - 1_200 - ESSENTIAL_RETRY_PAUSE_MS]);
      expect(pauses).toEqual([ESSENTIAL_RETRY_PAUSE_MS]);
      expect(api.calls).toHaveLength(2);
      expect(clock).toBeLessThanOrEqual(2_000);
    } finally {
      still.mockRestore();
      spy.mockRestore();
    }
  });

  it("an essential read refused with less left than a pause and a least attempt is not asked again", async () => {
    let clock = 0;
    const api = fakeApi(() => ((clock += 2_000 - ESSENTIAL_RETRY_PAUSE_MS - ESSENTIAL_MIN_ATTEMPT_MS + 1), { status: 429, body: {} }));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl, now: () => clock, sleep: () => Promise.resolve() }));
    expect(await cache.get("/v1/germany", undefined, { essential: true, timeoutMs: 2_000 })).toMatchObject({ state: "error" });
    expect(api.calls).toHaveLength(1);
  });

  it("a hanging API asked with 60 s answers within the two-second cap", async () => {
    const api = fakeApi(() => "hang");
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl }));
    const t0 = Date.now();
    expect(await cache.get("/v1/germany", undefined, { timeoutMs: 60_000 })).toMatchObject({ state: "error" });
    const took = Date.now() - t0;
    expect(took).toBeGreaterThanOrEqual(API_MAX_TIMEOUT_MS - 50);
    expect(took).toBeLessThan(API_MAX_TIMEOUT_MS + 1_000);
  });
});

describe("a definitive 4xx drops the copy; a passing one serves it stale", () => {
  it("a 410 is not kept, and leaves no copy to serve: a later failure is an error, and an answer again a page at once", async () => {
    const c = clock();
    const status = [200, 410, 503, 410, 200];
    const api = fakeApi((_c, n) => (status[n - 1] === 200 ? { status: 200, body: env1(n) } : { status: status[n - 1]!, body: { type: "https://api.viafrei.de/problems/gone" } }));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl, now: c.now }));
    const ask = () => cache.get("/v1/germany", undefined, {});
    expect((await ask()).state).toBe("fresh");
    c.advance(60_000);
    expect(await ask()).toEqual({ state: "not-found", said: true, gone: true });
    expect(await ask()).toMatchObject({ state: "error" });
    expect(await ask()).toEqual({ state: "not-found", said: true, gone: true });
    expect(await ask()).toMatchObject({ state: "fresh", envelope: env1(5) });
    expect(api.calls).toHaveLength(5);
  });
  it("the API's word on an address is its own JSON problem: any other 410 is an error, any other 404 is not `said`", async () => {
    const json = "application/problem+json";
    const own = (name: string): unknown => ({ type: `https://api.viafrei.de/problems/${name}`, code: name });
    const cases: [number, string | null, unknown, unknown][] = [
      [410, json, own("gone"), { state: "not-found", said: true, gone: true }],
      [410, json, own("not-found"), { state: "error", why: "status 410" }],
      [410, json, { type: "about:blank", code: "gone" }, { state: "error", why: "status 410" }],
      [410, "text/html", own("gone"), { state: "error", why: "status 410" }],
      [410, null, undefined, { state: "error", why: "status 410" }],
      [404, json, own("not-found"), { state: "not-found", said: true }],
      [404, json, own("gone"), { state: "not-found" }],
      [404, json, { type: "about:blank", title: "Not Found" }, { state: "not-found" }],
      [404, "text/html", own("not-found"), { state: "not-found" }],
      [404, json, "no object", { state: "not-found" }],
    ];
    for (const [status, type, body, want] of cases) {
      const cache = createApiCache(base({ fetchImpl: () => Promise.resolve({ status, headers: { get: (n) => (n === "content-type" ? type : null) }, json: () => (body === undefined ? Promise.reject(new Error("no body")) : Promise.resolve(body)) }) }));
      const at = `${String(status)} ${String(type)} ${JSON.stringify(body)}`;
      expect(await cache.get("/v1/germany", undefined, {}), at).toEqual(want);
      expect(await cache.get("/v1/germany", undefined, { visitor: true }), `${at}, a visitor's read`).toEqual(want);
    }
  });
  for (const [status, state] of [[404, "not-found"], [410, "error"], [400, "error"], [401, "error"], [403, "error"], [422, "error"], [408, "stale"], [429, "stale"], [500, "stale"], [503, "stale"]] as const) {
    it(`${String(status)} after a good copy: ${state}`, async () => {
      const c = clock();
      const api = fakeApi((_c, n) => (n === 1 ? { status: 200, body: env1(1) } : { status }));
      const cache = createApiCache(base({ fetchImpl: api.fetchImpl, now: c.now }));
      await cache.get("/v1/germany", undefined, {});
      c.advance(60_000);
      const a = await cache.get("/v1/germany", undefined, {});
      expect(a.state).toBe(state);
      expect(cache.stats().entries).toBe(state === "stale" ? 1 : 0);
      expect(isDefinitive4xx(status)).toBe(state !== "stale");
    });
  }

  it("a visitor read and a never path answer not-found on a 404 too", async () => {
    const api = fakeApi(() => ({ status: 404 }));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl }));
    expect(await cache.get("/v1/germany", undefined, { visitor: true })).toEqual({ state: "not-found" });
    expect(await cache.get("/v1/key", undefined, {})).toEqual({ state: "not-found" });
  });
});

describe("AC4: null and zero stay apart", () => {
  it("in the key: an omitted parameter and a 0 are two entries", async () => {
    const api = fakeApi((c) => ({ status: 200, body: env1(new URL(c.url).searchParams.get("limit")) }));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl }));
    const none = await cache.get("/v1/fuel-options", { at: "p", limit: undefined }, {});
    const zero = await cache.get("/v1/fuel-options", { at: "p", limit: 0 }, {});
    expect(api.calls).toHaveLength(2);
    expect(none).toMatchObject({ envelope: { data: null } });
    expect(zero).toMatchObject({ envelope: { data: "0" } });
  });

  it("in the answer: a cached null is null and a cached 0 is 0, fresh and stale", async () => {
    const c = clock();
    const api = fakeApi((cl, n) => (n > 2 ? "throw" : { status: 200, body: env1({ price: new URL(cl.url).searchParams.get("fuel") === "e5" ? null : 0 }) }));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl, now: c.now }));
    await cache.get("/v1/fuel-options", { at: "p", fuel: "e5" }, {});
    await cache.get("/v1/fuel-options", { at: "p", fuel: "diesel" }, {});
    expect(await cache.get("/v1/fuel-options", { at: "p", fuel: "e5" }, {})).toMatchObject({ state: "fresh", envelope: { data: { price: null } } });
    c.advance(60_000);
    expect(await cache.get("/v1/fuel-options", { at: "p", fuel: "diesel" }, {})).toMatchObject({ state: "stale", envelope: { data: { price: 0 } } });
    expect(await cache.get("/v1/fuel-options", { at: "p", fuel: "e5" }, {})).toMatchObject({ state: "stale", envelope: { data: { price: null } } });
  });
});

describe("AC5: an answer in one language never answers a request for another; a language-neutral read is shared", () => {
  it("a lang=de entry is never served to a request whose URL asks lang=en", async () => {
    const api = fakeApi((cl, n) => ({ status: 200, body: env1({ n, lang: new URL(cl.url).searchParams.get("lang") }) }));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl }));
    expect(await cache.get("/v1/germany", undefined, { apiLang: "de" })).toMatchObject({ state: "fresh", envelope: { data: { lang: "de" } } });
    const en = await cache.get("/v1/germany", undefined, { apiLang: "en" });
    expect(en).toMatchObject({ state: "fresh", envelope: { data: { n: 2, lang: "en" } } });
    expect(api.calls.map((c) => new URL(c.url).searchParams.get("lang"))).toEqual(["de", "en"]);
    expect(cacheKey("http://api.test/v1/germany?lang=de")).not.toBe(cacheKey("http://api.test/v1/germany?lang=en"));
  });

  it("the 21 site languages that ask lang=en (English and the 20 others) share ONE API read; German has its own", async () => {
    const api = fakeApi((cl, n) => ({ status: 200, body: env1({ n, lang: new URL(cl.url).searchParams.get("lang") }) }));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl }));
    expect(LIVE_LANGS).toHaveLength(22);
    const got = new Map<string, unknown>();
    for (const l of LIVE_LANGS) got.set(l, await cache.get("/v1/germany", undefined, { apiLang: l === "de" ? "de" : "en" }));
    expect(api.calls).toHaveLength(2);
    const en = LIVE_LANGS.filter((l) => l !== "de");
    expect(en).toHaveLength(21);
    for (const l of en) expect(got.get(l)).toMatchObject({ envelope: { data: { lang: "en" } } });
    expect(got.get("de")).toMatchObject({ envelope: { data: { lang: "de" } } });
  });
});

describe("AC6: per-visitor answers are never cached", () => {
  it("a visitor read goes to the API every time and leaves nothing behind", async () => {
    const api = fakeApi((_c, n) => ({ status: 200, body: env1(n), etag: '"v"' }));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl }));
    for (let i = 0; i < 3; i++) await cache.get("/v1/fuel-options", { at: "52.5,13.4" }, { visitor: true });
    expect(api.calls).toHaveLength(3);
    for (const c of api.calls) expect(c.headers["if-none-match"]).toBeUndefined();
    expect(cache.stats().entries).toBe(0);
  });

  it("a path whose rule is never is never kept, and a failure has no stale copy to fall back to", async () => {
    const api = fakeApi((_c, n) => (n === 1 ? { status: 200, body: env1(1) } : "throw"));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl, rules: { "/v1/fuel-options": "never" } }));
    expect((await cache.get("/v1/fuel-options", { at: "p" }, {})).state).toBe("fresh");
    expect(await cache.get("/v1/fuel-options", { at: "p" }, {})).toMatchObject({ state: "error" });
    expect(cache.stats().entries).toBe(0);
  });

  it("a visitor read does not answer from an entry a shared read left", async () => {
    const api = fakeApi((_c, n) => ({ status: 200, body: env1(n) }));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl }));
    await cache.get("/v1/germany", undefined, {});
    expect(await cache.get("/v1/germany", undefined, { visitor: true })).toMatchObject({ envelope: { data: 2 } });
  });
});

describe("AC6: the built-in classes", () => {
  /** Every GET operation of the contract and its class, stated here: a new operation fails until it is placed. */
  const CLASSES: Readonly<Record<ApiGetPath, "shared" | "never" | "answer">> = {
    "/v1/addresses": "shared",
    "/v1/pois/{poiId}": "shared",
    "/v1/fuel/national": "never",
    "/v1/affected-stations": "shared",
    // the fuel page's national board: held only as the API's answer says (owner 2026-12-11, FB8 amended)
    "/v1/fuel/board": "answer",
    // the stations along a motorway with their prices: a person's view only, private, never kept
    "/v1/motorways/{road}/fuel-options": "never",
    // held without the filling stations it lists (`road-facts-kept.test.ts`)
    "/v1/roads/{road}/facts": "shared",
    "/v1/roads/{road}/situations": "shared",
    "/v1/map/layers/rail-delays": "shared",
    "/v1/place-cards": "shared",
    "/v1/city-traffic": "shared",
    "/v1/road-context": "shared",
    "/v1/coach-departures": "shared",
    "/v1/charging-options": "shared",
    "/v1/catalogue/{kind}": "shared",
    "/v1/motorways/{road}/timeline": "shared",
    "/v1/motorways/{road}/crossings": "shared",
    "/v1/motorways/{road}/weather": "shared",
    "/v1/motorways/{road}/road-weather": "shared",
    "/v1/motorways/{road}/places": "shared",
    "/v1/motorways/{road}/along": "shared",
    "/v1/motorways/{road}/around": "shared",
    "/v1/motorways/{road}/exits/{exitId}": "shared",
    "/v1/motorways/{road}/plans": "shared",
    "/v1/lorry-rules/outlook": "shared",
    "/v1/map/layers/streets": "shared",
    "/v1/map/layers/towns": "shared",
    "/v1/neighbours": "shared",
    "/v1/places/{placeId}/neighbours": "shared",
    "/v1/states/{state}/facts": "shared",
    "/v1/states/{state}/timeline": "shared",
    "/v1/charging-options/{chargingId}": "shared",
    "/v1/driving-rules": "shared",
    "/v1/fuel-options": "shared",
    "/v1/fuel-options/{fuelId}": "shared",
    "/v1/germany": "shared",
    "/v1/map/layers/motorways": "shared",
    "/v1/map/layers/rail-stations": "shared",
    "/v1/map/layers/weather-districts": "shared",
    "/v1/map/motorway-states": "shared",
    "/v1/germany/now": "shared",
    "/v1/hydrogen-options": "shared",
    "/v1/key": "never",
    "/v1/location": "shared",
    "/v1/lorry-rules": "shared",
    "/v1/meta": "shared",
    "/v1/motorways": "shared",
    "/v1/motorways/{road}/conditions": "shared",
    "/v1/motorways/{road}/parking-options": "shared",
    "/v1/motorways/{road}/car-parks": "shared",
    "/v1/motorways/{road}/charging": "shared",
    "/v1/motorways/{road}/speed-cameras": "shared",
    "/v1/nearby": "shared",
    "/v1/ops/statements": "shared",
    "/v1/parking-bays": "shared",
    "/v1/parking-options": "shared",
    "/v1/places": "shared",
    "/v1/places/by-ags/{ags}": "shared",
    "/v1/places/{placeId}/overview": "shared",
    "/v1/places/resolve": "shared",
    "/v1/places/coverage": "shared",
    "/v1/pois": "shared",
    "/v1/pressure": "never",
    "/v1/refreshes/{id}": "never",
    "/v1/road-conditions": "shared",
    "/v1/road-situations/{situationId}": "shared",
    "/v1/sharing-options": "shared",
    "/v1/sources": "shared",
    "/v1/speed-cameras": "shared",
    "/v1/states/{state}/road-conditions": "shared",
    "/v1/states/{state}/service-alerts": "shared",
    "/v1/states/{state}/weather": "shared",
    "/v1/stations": "shared",
    "/v1/stations/{stationId}/departures": "shared",
    "/v1/stations/{stationId}/facilities": "shared",
    "/v1/stations/{stationId}/page": "shared",
    "/v1/stop-boards": "shared",
    "/v1/train-boards/{eva}": "shared",
    "/v1/transit-disruptions": "shared",
    "/v1/watch": "never",
    "/v1/weather-risk": "shared",
  };

  it("places every GET operation of the contract in a class", () => {
    expect(Object.keys(CLASSES).sort()).toEqual(Object.keys(API_GET_OPERATIONS).sort());
    for (const [p, c] of Object.entries(CLASSES) as [ApiGetPath, "shared" | "never" | "answer"][]) expect(cacheClassOf(p), p).toBe(c);
    expect([...NEVER_CACHED].sort()).toEqual(["/v1/fuel/national", "/v1/key", "/v1/motorways/{road}/fuel-options", "/v1/pressure", "/v1/refreshes/{id}", "/v1/watch"]);
  });

  it("never keeps a never path, even when the caller's rules say otherwise", async () => {
    const api = fakeApi((_c, n) => ({ status: 200, body: env1(n) }));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl, rules: { "/v1/key": { freshMs: 60_000, maxStaleMs: 60_000 } } }));
    for (const p of ["/v1/key", "/v1/pressure", "/v1/watch"] as const) {
      await cache.get(p, undefined, {});
      await cache.get(p, undefined, {});
    }
    await cache.get("/v1/refreshes/{id}", { id: "r1" }, {});
    expect(api.calls).toHaveLength(7);
    expect(cache.stats().entries).toBe(0);
  });

  it("keeps a page's own point (/v1/location by SITE_CACHE_RULES) and never a visitor's point (prod 2026-12-09: 1 670 reads in 5 min)", async () => {
    const api = fakeApi((_c, n) => ({ status: 200, body: env1(n) }));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl, rules: SITE_CACHE_RULES }));
    expect(SITE_CACHE_RULES["/v1/location"]).toEqual({ freshMs: SETTINGS.locationFreshMs, maxStaleMs: SETTINGS.locationMaxStaleMs });
    for (let i = 0; i < 3; i++) await cache.get("/v1/location", { at: "50.94,6.96" }, {});
    expect(api.calls).toHaveLength(1);
    for (let i = 0; i < 3; i++) await cache.get("/v1/location", { at: "52.5,13.4" }, { visitor: true });
    expect(api.calls).toHaveLength(4);
    expect(cache.stats().entries).toBe(1);
  });

  it("never keeps a read that carries the visitor's acceptance of the terms", async () => {
    const api = fakeApi((_c, n) => ({ status: 200, body: env1(n) }));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl }));
    expect(CONSENT_PARAM).toBe("accept_terms");
    for (let i = 0; i < 2; i++) {
      await cache.get("/v1/parking-options", { at: "52.5,13.4", accept_terms: true }, {});
      await cache.get("/v1/motorways/{road}/parking-options", { road: "A9", accept_terms: true }, {});
      await cache.get("/v1/places/{placeId}/overview", { placeId: "p1", accept_terms: false }, {});
    }
    expect(api.calls).toHaveLength(6);
    expect(cache.stats().entries).toBe(0);
    // without it, the same read is shared
    await cache.get("/v1/parking-options", { at: "52.5,13.4" }, {});
    await cache.get("/v1/parking-options", { at: "52.5,13.4" }, {});
    expect(api.calls).toHaveLength(7);
  });
});

describe("the read itself", () => {
  it("sends the key header and the contract's URL; a per-path rule overrides the default", async () => {
    const c = clock();
    const api = fakeApi(() => ({ status: 200, body: env1(1) }));
    const cache = createApiCache({ baseUrl: "http://api.test", env: { VIAFREI_API_KEY: "k" }, fetchImpl: api.fetchImpl, now: c.now, rules: { "/v1/germany": { freshMs: 1_000, maxStaleMs: 2_000 } } });
    await cache.get("/v1/germany", undefined, { apiLang: "en" });
    expect(api.calls[0]?.url).toBe("http://api.test/v1/germany?lang=en");
    expect(api.calls[0]?.headers["authorization"]).toBe("Bearer k");
    c.advance(1_001);
    await cache.get("/v1/germany", undefined, { apiLang: "en" });
    expect(api.calls).toHaveLength(2);
  });

  it("refuses a path outside the contract before any call", async () => {
    const api = fakeApi(() => ({ status: 200, body: env1(1) }));
    const cache = createApiCache(base({ fetchImpl: api.fetchImpl }));
    await expect(cache.get("/v1/nothing" as "/v1/germany", undefined, {})).rejects.toThrow(/not a GET operation/u);
    expect(api.calls).toHaveLength(0);
  });
});
