/**
 * #1310 (owner: a verified search engine or AI assistant is never refused while anything can answer it): a verified
 * crawler's page read waits for its limiter permit through what is left of ITS page budget, not through the cache's
 * two-second `maxTimeoutMs`. Behind a full limiter its page was otherwise a 503 with nothing held: 16.9 % of 4 000
 * distinct station and charging pages for a verified Googlebot at 80 in flight (the site's probe, 2026-12-13). Pinned:
 *  - the crawler's read waits for a permit past the cache's ceiling, inside its own deadline, and is answered;
 *  - its API call, once started, still ends at the ceiling (the API's own hard deadline);
 *  - a person's read is unchanged: it waits and calls within `min(timeoutMs, maxTimeoutMs)`, and fails where it failed;
 *  - a person joining a crawler's longer read of one key waits no longer than its own deadline;
 *  - the crawler's wait never runs past its request's budget, however many phases the page reads in (2026-12-13 mixed
 *    probe: station pages read in phases, each handed the route's 8 s, took 12 s at p95 and 17 s at most for an 8 s budget).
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

  it("a verified crawler's wait ends with its request's budget, whatever phase of the page asks it; a person's is the call's", () => {
    const now = 1_000_000;
    // a phase asking with the 8 s it was handed at the route, 3 s before the budget ends: 3 s
    expect(withAgentClass("search", () => crawlerWaitMs(8_000, 2_000, now), now + 3_000)).toBe(3_000);
    // less left than one call: what is left, not the call's 2 s
    expect(withAgentClass("search", () => crawlerWaitMs(8_000, 2_000, now), now + 500)).toBe(500);
    // the budget spent: nothing, so the limiter starts no read
    expect(withAgentClass("search", () => crawlerWaitMs(8_000, 2_000, now), now - 10)).toBe(0);
    // the caller's own deadline is shorter than what is left: the caller's
    expect(withAgentClass("search", () => crawlerWaitMs(1_000, 1_000, now), now + 6_000)).toBe(1_000);
    // a person inside an open budget: the call's deadline, as before
    expect(withAgentClass(null, () => crawlerWaitMs(8_000, 2_000, now), now + 6_000)).toBe(2_000);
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
});
