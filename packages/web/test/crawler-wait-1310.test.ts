/**
 * #1310 (owner: a verified search engine or AI assistant is never refused while anything can answer it): a verified
 * crawler's page read waits for its limiter permit through what is left of ITS page budget, not through the cache's
 * two-second `maxTimeoutMs`. Behind a full limiter its page was otherwise a 503 with nothing held: 16.9 % of 4 000
 * distinct station and charging pages for a verified Googlebot at 80 in flight (the site's probe, 2026-12-13). Pinned:
 *  - the crawler's read waits for a permit past the cache's ceiling, inside its own deadline, and is answered;
 *  - its API call, once started, still ends at the ceiling (the API's own hard deadline);
 *  - a person's read is unchanged: it waits and calls within `min(timeoutMs, maxTimeoutMs)`, and fails where it failed;
 *  - a person joining a crawler's longer read of one key waits no longer than its own deadline;
 *  - a crawler joining a person's read of one key that misses reads the key itself with its budget left, once;
 *  - a crawler's queued read whose client is gone (the request's signal) leaves the queue at once.
 * No network: the fetch is a stub. The ceiling is lowered (`maxTimeoutMs`) so the waits stay short.
 */
import { describe, expect, it } from "vitest";
import { createApiCache, createApiLimiter, crawlerWaitMs, LIMITER_MIN_START_MS, SITE_CACHE_RULES, type ApiCacheOptions } from "../src/api/cache.js";
import type { ApiFetch, ApiResponse } from "../src/api/client.js";
import { withAgentClass } from "../src/lib/agent-class.js";
import { API_BASE } from "./api-mock.js";

/** The cache's ceiling in these tests: above `LIMITER_MIN_START_MS`, so a person's read may wait a little. */
const CEILING = LIMITER_MIN_START_MS + 200;
/** A verified crawler's deadline: what is left of its page budget, well past the ceiling. */
const CRAWLER_MS = CEILING * 5;
/** How long the one permit is held by another read: past the ceiling, inside the crawler's deadline. */
const HOLD_MS = CEILING * 2;

const answer = (): ApiResponse => ({
  status: 200,
  headers: { get: (n: string) => (n === "content-type" ? "application/json" : null) },
  json: () => Promise.resolve({ data: { ok: true }, meta: { generatedAt: new Date().toISOString() } }),
});
/** Every call answers after `ms`, or is aborted by its deadline first (then it rejects, as fetch does). */
const slowApi = (ms: number, calls: { n: number; aborted: number }): ApiFetch => (_u, init) =>
  new Promise((resolve, reject) => {
    calls.n++;
    const t = setTimeout(() => resolve(answer()), ms);
    init.signal.addEventListener("abort", () => {
      clearTimeout(t);
      calls.aborted++;
      reject(new Error("aborted"));
    });
  });
const cacheOf = (fetchImpl: ApiFetch, o: Partial<ApiCacheOptions> = {}) =>
  createApiCache({ baseUrl: API_BASE, fetchImpl, env: {}, rules: SITE_CACHE_RULES, maxInFlight: 1, maxTimeoutMs: CEILING, ...o });
/** A limiter of one permit, taken now by another read and given back after HOLD_MS. */
const fullLimiter = async () => {
  const limiter = createApiLimiter(1);
  const release = await limiter.acquire("first", 1_000);
  if (release === null) throw new Error("the permit was not granted");
  const freed = new Promise<void>((r) => setTimeout(() => (release(), r()), HOLD_MS));
  return { limiter, freed };
};

describe("a verified crawler's read waits through its own budget (crawlerWaitMs)", () => {
  it("the whole deadline: the caller's for a verified crawler, the call's for anyone else", () => {
    expect(withAgentClass("search", () => crawlerWaitMs(8_000, 2_000))).toBe(8_000);
    // never shorter than the call's own
    expect(withAgentClass("search", () => crawlerWaitMs(1_500, 1_500))).toBe(1_500);
    expect(withAgentClass("search", () => crawlerWaitMs(undefined, 2_000))).toBe(2_000);
    // a person, an unverified crawler and an SEO tool: the call's deadline, as before
    expect(crawlerWaitMs(8_000, 2_000)).toBe(2_000);
    expect(withAgentClass(null, () => crawlerWaitMs(8_000, 2_000))).toBe(2_000);
    expect(withAgentClass("crawler", () => crawlerWaitMs(8_000, 2_000))).toBe(2_000);
    expect(withAgentClass("seo", () => crawlerWaitMs(8_000, 2_000))).toBe(2_000);
  });

  it("behind a full limiter: the crawler's page read waits past the ceiling and is answered; the same read of a person fails at the ceiling, as before", async () => {
    const calls = { n: 0, aborted: 0 };
    const { limiter, freed } = await fullLimiter();
    const cache = cacheOf(slowApi(10, calls), { limiter });
    // a person's read: waits CEILING - LIMITER_MIN_START_MS for the permit, then fails unstarted
    const p0 = Date.now();
    expect(await cache.get("/v1/weather-risk", { at: "2,2" }, { timeoutMs: CRAWLER_MS, first: true })).toEqual({ state: "error" });
    expect(Date.now() - p0).toBeLessThan(CEILING);
    // a verified crawler's same read: waits for the permit (past the ceiling) and is answered
    const c0 = Date.now();
    const crawled = await withAgentClass("search", () => cache.get("/v1/weather-risk", { at: "3,3" }, { timeoutMs: CRAWLER_MS, essential: true }));
    expect(crawled.state).toBe("fresh");
    expect(Date.now() - c0).toBeGreaterThan(CEILING);
    await freed;
    // the person's read never reached the API
    expect(calls).toEqual({ n: 1, aborted: 0 });
  });

  it("the crawler's API call itself still ends at the ceiling, however much of its budget is left", async () => {
    const calls = { n: 0, aborted: 0 };
    const cache = cacheOf(slowApi(CRAWLER_MS * 2, calls));
    const t0 = Date.now();
    expect(await withAgentClass("search", () => cache.get("/v1/weather-risk", { at: "1,1" }, { timeoutMs: CRAWLER_MS, essential: true }))).toEqual({ state: "error" });
    expect(Date.now() - t0).toBeGreaterThanOrEqual(CEILING - 20);
    expect(Date.now() - t0).toBeLessThan(CEILING + 150);
    expect(calls).toEqual({ n: 1, aborted: 1 });
  });

  it("a person's read is unchanged: with a free permit its call ends at min(timeoutMs, ceiling)", async () => {
    const calls = { n: 0, aborted: 0 };
    const cache = cacheOf(slowApi(CRAWLER_MS * 2, calls));
    const t0 = Date.now();
    expect(await cache.get("/v1/weather-risk", { at: "1,1" }, { timeoutMs: CRAWLER_MS })).toEqual({ state: "error" });
    expect(Date.now() - t0).toBeLessThan(CEILING + 150);
    const t1 = Date.now();
    expect(await cache.get("/v1/weather-risk", { at: "2,2" }, { timeoutMs: CEILING - 100 })).toEqual({ state: "error" });
    expect(Date.now() - t1).toBeLessThan(CEILING);
    expect(calls).toEqual({ n: 2, aborted: 2 });
  });

  it("a person joining a crawler's longer read of the same key waits no longer than its own deadline", async () => {
    const calls = { n: 0, aborted: 0 };
    const { limiter, freed } = await fullLimiter();
    const cache = cacheOf(slowApi(10, calls), { limiter });
    // the permit held, so the crawler's read of the key waits in the queue past the ceiling
    const crawler = withAgentClass("search", () => cache.get("/v1/weather-risk", { at: "9,9" }, { timeoutMs: CRAWLER_MS, essential: true }));
    await new Promise((r) => setTimeout(r, 10));
    const t0 = Date.now();
    expect(await cache.get("/v1/weather-risk", { at: "9,9" }, { timeoutMs: CEILING })).toEqual({ state: "error" });
    expect(Date.now() - t0).toBeLessThan(CEILING + 100);
    // the crawler's own read is not cut by the person's leaving
    expect((await crawler).state).toBe("fresh");
    await freed;
    expect(calls).toEqual({ n: 1, aborted: 0 });
    // two persons of one key join as before: the second shares the first's call and answer
    const first = cache.get("/v1/weather-risk", { at: "5,5" }, { timeoutMs: CEILING });
    const second = cache.get("/v1/weather-risk", { at: "5,5" }, { timeoutMs: CEILING - 100 });
    expect(await second).toEqual(await first);
  });

  it("a crawler joining a person's read of the same key that misses reads it itself, with its own budget left", async () => {
    const calls = { n: 0, aborted: 0 };
    const { limiter, freed } = await fullLimiter();
    const cache = cacheOf(slowApi(10, calls), { limiter });
    // the person's read queues behind the held permit and fails at the ceiling, unstarted
    const person = cache.get("/v1/weather-risk", { at: "7,7" }, { timeoutMs: CEILING });
    await new Promise((r) => setTimeout(r, 10));
    const crawler = withAgentClass("search", () => cache.get("/v1/weather-risk", { at: "7,7" }, { timeoutMs: CRAWLER_MS, essential: true }));
    expect(await person).toEqual({ state: "error" });
    // the person's miss is not the crawler's answer: it waits for its own permit and is answered
    expect((await crawler).state).toBe("fresh");
    await freed;
    expect(calls).toEqual({ n: 1, aborted: 0 });
  });

  it("a crawler's queued read leaves the queue when its request's signal aborts (the client is gone)", async () => {
    const calls = { n: 0, aborted: 0 };
    const { limiter, freed } = await fullLimiter();
    const cache = cacheOf(slowApi(10, calls), { limiter });
    const gone = new AbortController();
    const t0 = Date.now();
    const crawler = withAgentClass("search", () => cache.get("/v1/weather-risk", { at: "6,6" }, { timeoutMs: CRAWLER_MS, essential: true }), gone.signal);
    await new Promise((r) => setTimeout(r, 20));
    expect(limiter.stats().queued).toBe(1);
    gone.abort();
    expect(await crawler).toEqual({ state: "error" });
    // left at the abort, long before the permit came back or its own deadline
    expect(Date.now() - t0).toBeLessThan(HOLD_MS);
    expect(limiter.stats().queued).toBe(0);
    await freed;
    expect(calls).toEqual({ n: 0, aborted: 0 });
  });

  it("web 0.12.13: a read's own longer wait (`waitMs`, a motorway's whole list) waits past the ceiling as a crawler's does; its call still ends at it", async () => {
    // the pure rule: the longer wait for anyone who asks it, never shorter than the call
    expect(crawlerWaitMs(CEILING, CEILING, CRAWLER_MS)).toBe(CRAWLER_MS);
    expect(crawlerWaitMs(CEILING, CEILING, CEILING - 1)).toBe(CEILING);
    expect(crawlerWaitMs(CEILING, CEILING)).toBe(CEILING);
    expect(withAgentClass("search", () => crawlerWaitMs(CRAWLER_MS, CEILING, CEILING * 2))).toBe(CRAWLER_MS);
    // behind a full limiter: a person's read with a longer wait is answered after the permit comes back
    const calls = { n: 0, aborted: 0 };
    const { limiter, freed } = await fullLimiter();
    const cache = cacheOf(slowApi(10, calls), { limiter });
    const t0 = Date.now();
    const r = await cache.get("/v1/weather-risk", { at: "4,4" }, { timeoutMs: CRAWLER_MS, waitMs: CRAWLER_MS, first: true });
    expect(r.state).toBe("fresh");
    expect(Date.now() - t0).toBeGreaterThan(CEILING);
    await freed;
    // its call, with a free permit, still ends at the ceiling
    const slow = cacheOf(slowApi(CRAWLER_MS * 2, calls));
    const t1 = Date.now();
    expect(await slow.get("/v1/weather-risk", { at: "4,5" }, { timeoutMs: CRAWLER_MS, waitMs: CRAWLER_MS })).toEqual({ state: "error" });
    expect(Date.now() - t1).toBeLessThan(CEILING + 150);
    expect(calls).toEqual({ n: 2, aborted: 1 });
  });

  it("web 0.12.13: a queued read with a longer wait of its own leaves the queue when its request's signal aborts", async () => {
    const calls = { n: 0, aborted: 0 };
    const { limiter, freed } = await fullLimiter();
    const cache = cacheOf(slowApi(10, calls), { limiter });
    const gone = new AbortController();
    const t0 = Date.now();
    const read = withAgentClass(null, () => cache.get("/v1/weather-risk", { at: "6,7" }, { timeoutMs: CRAWLER_MS, waitMs: CRAWLER_MS, first: true }), gone.signal);
    await new Promise((r) => setTimeout(r, 20));
    expect(limiter.stats().queued).toBe(1);
    gone.abort();
    expect(await read).toEqual({ state: "error" });
    expect(Date.now() - t0).toBeLessThan(HOLD_MS);
    expect(limiter.stats().queued).toBe(0);
    await freed;
    expect(calls).toEqual({ n: 0, aborted: 0 });
  });

  it("web 0.12.13 (security review of #208): two long-wait reads of one key, the first one's client gone: the shared read stays queued and the second is answered", async () => {
    const calls = { n: 0, aborted: 0 };
    const { limiter, freed } = await fullLimiter();
    const cache = cacheOf(slowApi(10, calls), { limiter });
    const gone = new AbortController();
    const stays = new AbortController();
    const opt = { timeoutMs: CRAWLER_MS, waitMs: CRAWLER_MS, first: true } as const;
    // the first request starts the shared read; the second (a crawler's, the other long wait) joins it on the same key
    const first = withAgentClass(null, () => cache.get("/v1/weather-risk", { at: "6,8" }, opt), gone.signal);
    await new Promise((r) => setTimeout(r, 10));
    const second = withAgentClass("search", () => cache.get("/v1/weather-risk", { at: "6,8" }, opt), stays.signal);
    await new Promise((r) => setTimeout(r, 10));
    expect(limiter.stats().queued).toBe(1);
    gone.abort();
    // the first leaves at once, with what a miss of its own would give
    expect(await first).toEqual({ state: "error" });
    await new Promise((r) => setTimeout(r, 10));
    // the shared read is still queued for the second
    expect(limiter.stats().queued).toBe(1);
    const answered = await second;
    expect(answered.state).toBe("fresh");
    await freed;
    expect(calls).toEqual({ n: 1, aborted: 0 });
    // the second's own client gone, alone on its key: the read leaves the queue (no caller left waiting)
    const { limiter: l2, freed: f2 } = await fullLimiter();
    const lone = cacheOf(slowApi(10, calls), { limiter: l2 });
    const gone2 = new AbortController();
    const only = withAgentClass("search", () => lone.get("/v1/weather-risk", { at: "6,9" }, opt), gone2.signal);
    await new Promise((r) => setTimeout(r, 10));
    gone2.abort();
    expect(await only).toEqual({ state: "error" });
    expect(l2.stats().queued).toBe(0);
    await f2;
    expect(calls).toEqual({ n: 1, aborted: 0 });
  });

  it("web 0.12.13: an unshared long-wait read (a visitor's) still leaves the queue when its own request's signal aborts", async () => {
    const calls = { n: 0, aborted: 0 };
    const { limiter, freed } = await fullLimiter();
    const cache = cacheOf(slowApi(10, calls), { limiter });
    const gone = new AbortController();
    const t0 = Date.now();
    const read = withAgentClass(null, () => cache.get("/v1/weather-risk", { at: "7,7" }, { timeoutMs: CRAWLER_MS, waitMs: CRAWLER_MS, visitor: true }), gone.signal);
    await new Promise((r) => setTimeout(r, 20));
    expect(limiter.stats().queued).toBe(1);
    gone.abort();
    expect(await read).toEqual({ state: "error" });
    expect(Date.now() - t0).toBeLessThan(HOLD_MS);
    expect(limiter.stats().queued).toBe(0);
    await freed;
    expect(calls).toEqual({ n: 0, aborted: 0 });
  });

  it("web 0.12.13: a read with a longer wait that joined a person's read which missed reads the key itself, within its own wait only", async () => {
    const calls = { n: 0, aborted: 0 };
    // the one permit held past the longer read's own wait
    const limiter = createApiLimiter(1);
    const release = await limiter.acquire("first", 1_000);
    if (release === null) throw new Error("the permit was not granted");
    const cache = cacheOf(slowApi(10, calls), { limiter });
    const person = cache.get("/v1/weather-risk", { at: "8,8" }, { timeoutMs: CEILING });
    await new Promise((r) => setTimeout(r, 10));
    const t0 = Date.now();
    const patient = cache.get("/v1/weather-risk", { at: "8,8" }, { timeoutMs: CEILING * 3, waitMs: CEILING * 3, first: true });
    expect(await person).toEqual({ state: "error" });
    // its own read after the person's miss waits no longer than what was left of its wait, not until the permit is back
    expect(await patient).toEqual({ state: "error" });
    expect(Date.now() - t0).toBeLessThan(CEILING * 4);
    release();
    expect(calls).toEqual({ n: 0, aborted: 0 });
  });

  it("the limiter: an aborted waiter's place goes to the next one, and a signal aborted before the ask is refused at once", async () => {
    const limiter = createApiLimiter(1);
    const release = await limiter.acquire("first", 1_000);
    if (release === null) throw new Error("the permit was not granted");
    const gone = new AbortController();
    const first = limiter.acquire("first", 1_000, 1, gone.signal);
    const second = limiter.acquire("first", 1_000);
    gone.abort();
    expect(await first).toBeNull();
    release();
    const next = await second;
    expect(next).not.toBeNull();
    next?.();
    expect(await limiter.acquire("first", 1_000, 1, AbortSignal.abort())).toBeNull();
    expect(limiter.stats()).toMatchObject({ inFlight: 0, queued: 0 });
  });
});
