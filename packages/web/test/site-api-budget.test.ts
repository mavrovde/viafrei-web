/**
 * The site key's budget at the API (the 2026-12-07 charging switch: the site's reads met the key's share of the API's
 * admission, and its cache evicted what pages re-read):
 *  - the limiter: at most `API_MAX_IN_FLIGHT` calls at once, the page's own reads first, a queued card read failed at
 *    its deadline as that card's error;
 *  - a refusal's Retry-After longer than what is left fails the read at once;
 *  - each 429 and 503 counted by the API's problem type, for the page's own line;
 *  - the trimmed answers: what no renderer reads is not kept, the pages render the same, and a warmed sweep evicts
 *    nothing a page of it re-reads.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { API_MAX_IN_FLIGHT, API_MAX_IN_FLIGHT_ENV, BACKGROUND_MAX_IN_FLIGHT, createApiCache, createApiLimiter, type ApiLane, type ApiLimiter, ENTRY_OVERHEAD_BYTES, HEAP_FACTOR, LIMITER_MIN_START_MS, maxInFlightOf, NEVER_CACHED, retryAfterMsOf, SITE_CACHE_RULES, type ApiCacheOptions } from "../src/api/cache.js";
import { API_GET_OPERATIONS, type ApiFetch, type ApiGetPath, type ApiResponse } from "../src/api/client.js";
import { ROAD_FORECAST_READ, trimSiteAnswer } from "../src/api/trim.js";
import { apiProblemsNow, problemTypeOf, withApiProblems } from "../src/lib/api-problems.js";
import { readEnv } from "../src/lib/env.js";
import { formatLogLine, setLogSink } from "../src/lib/log.js";
import { createSearchApiCache, readHeldCatalogue } from "../src/blocks/site-search.js";
import { PLACE_CARDS_BUNDLE_PERMITS, readPlaceCardsBundle } from "../src/blocks/place-cards.js";
import { PLACE_CARDS_PATH } from "../src/api/place-cards.js";
import { resolveChargingPageFromApi } from "../src/lib/energy-page.js";
import { resolveStateIndexFromApi, resolveStatePageFromApi } from "../src/lib/state-page.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { API_BASE, createApiMock, problem, snapshotOf, type ApiMock, type MockReply } from "./api-mock.js";

type Env = { data: Record<string, unknown>; meta: Record<string, unknown> & { generatedAt: string } };
const snap = (id: string): Env => {
  const s = snapshotOf<Env>(id);
  if (s === undefined) throw new Error(`no recorded ${id}`);
  return s;
};
const MiB = 1024 * 1024;
/** The production old space (`--max-old-space-size=96`): the site cache's budget derives from it. */
const PROD_OLD = 96 * MiB;
const SLUG = "tanke-koeln-ludwigstr-6-qwertzuiop";
const NEIGHBOUR = "tanke-koeln-gereonstr-yxcvbnmlkj";
const NOW = new Date(snap("getChargingSite").meta.generatedAt);
const ok = (body: unknown): MockReply => ({ status: 200, body });
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** The recorded site under `slug`, moved by `dLat` degrees (SYNTHETIC: the slug and the move). */
const siteAt = (slug: string, dLat = 0): Env => {
  const s = snap("getChargingSite");
  const loc = s.data["location"] as { lat: number; lon: number };
  s.data["slug"] = slug;
  s.data["location"] = { lat: loc.lat + dLat, lon: loc.lon };
  return s;
};
const locationAnswer = (): Env => {
  const s = snap("describeLocation");
  s.data["gemeinde"] = { ...(s.data["gemeinde"] as object), slug: "koeln" };
  return s;
};
/** Ten distinct slugs, each its own site, cells apart (SYNTHETIC). */
const SLUGS = Array.from({ length: 10 }, (_, i) => `tanke-koeln-ludwigstr-6-qwertzuio${"abcdefghij"[i]!}`);

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
const mockOf = (): ApiMock => {
  const m = createApiMock({
    respond: {
      getChargingSite: (u) => {
        const slug = decodeURIComponent(u.pathname.split("/").pop() ?? "");
        const i = SLUGS.indexOf(slug);
        return ok(siteAt(slug, slug === NEIGHBOUR ? -0.002 : i >= 0 ? 0.2 * (i + 1) : 0));
      },
      describeLocation: () => ok(locationAnswer()),
    },
  });
  mocks.push(m);
  return m;
};
const site = (fetchImpl: ApiFetch, o: Partial<ApiCacheOptions> = {}) => createApiCache({ baseUrl: API_BASE, fetchImpl, env: {}, rules: SITE_CACHE_RULES, ...o });
const refusal = (status: number, code: string, retryAfter: string | null = null): ApiResponse => ({
  status,
  headers: { get: (n: string) => (n === "content-type" ? "application/problem+json" : n === "retry-after" ? retryAfter : null) },
  json: () => Promise.resolve({ type: `https://api.viafrei.de/problems/${code}`, title: code, status, code }),
});

describe("the limiter", () => {
  it("at most its calls in flight; the default is the key's share, 4, and another is set by its variable", async () => {
    expect(API_MAX_IN_FLIGHT).toBe(4);
    expect(maxInFlightOf({})).toBe(4);
    expect(maxInFlightOf({ [API_MAX_IN_FLIGHT_ENV]: " 6 " })).toBe(6);
    for (const bad of ["0", "-1", "2.5", "four"]) expect(() => maxInFlightOf({ [API_MAX_IN_FLIGHT_ENV]: bad })).toThrow(/^VIAFREI_API_MAX_IN_FLIGHT must be an integer between 1 and 40/u);
    const l = createApiLimiter(2);
    const a = await l.acquire("card", 1_000);
    const b = await l.acquire("card", 1_000);
    expect(l.stats()).toEqual({ max: 2, inFlight: 2, background: 0, queued: 0 });
    const order: string[] = [];
    const list = l.acquire("background", 1_000).then((r) => (order.push("background"), r));
    const card = l.acquire("card", 1_000).then((r) => (order.push("card"), r));
    const own = l.acquire("first", 1_000).then((r) => (order.push("first"), r));
    expect(l.stats().queued).toBe(3);
    a!();
    a!(); // a release is counted once
    (await own)!();
    b!();
    (await card)!();
    (await list)!();
    expect(order).toEqual(["first", "card", "background"]);
    expect(l.stats()).toEqual({ max: 2, inFlight: 0, background: 0, queued: 0 });
  });

  it("the variable is read at boot (`readEnv`): a value that is not a positive integer stops the start, another is kept", () => {
    for (const bad of ["0", "-1", "2.5", "four"]) expect(() => readEnv({ [API_MAX_IN_FLIGHT_ENV]: bad }), bad).toThrow(/^VIAFREI_API_MAX_IN_FLIGHT must be an integer between 1 and 40/u);
    expect(readEnv({ [API_MAX_IN_FLIGHT_ENV]: "6" }).apiMaxInFlight).toBe(6);
    expect(readEnv({})).not.toHaveProperty("apiMaxInFlight");
    expect(readEnv({ [API_MAX_IN_FLIGHT_ENV]: String(API_MAX_IN_FLIGHT) })).not.toHaveProperty("apiMaxInFlight");
  });

  it("background lists hold at most BACKGROUND_MAX_IN_FLIGHT permits: the rest stay the pages'", async () => {
    expect(BACKGROUND_MAX_IN_FLIGHT).toBe(1);
    const l = createApiLimiter(4);
    const bg = await l.acquire("background", 1_000);
    expect(bg).not.toBeNull();
    const second = l.acquire("background", 1_000);
    expect(l.stats()).toMatchObject({ inFlight: 1, background: 1, queued: 1 });
    const cards = await Promise.all([l.acquire("card", 1_000), l.acquire("card", 1_000), l.acquire("first", 1_000)]);
    expect(cards.every((r) => r !== null)).toBe(true);
    bg!();
    (await second)!();
    for (const r of cards) r!();
    expect(l.stats()).toMatchObject({ inFlight: 0, background: 0, queued: 0 });
  });

  it("a queued read that cannot start before its deadline fails at once, counted as the limiter's; one with no wait left is never queued", async () => {
    const l = createApiLimiter(1);
    const held = await l.acquire("first", 1_000);
    expect(await l.acquire("card", 0)).toBeNull();
    const t0 = Date.now();
    expect(await l.acquire("card", 50)).toBeNull();
    expect(Date.now() - t0).toBeLessThan(500);
    held!();
    // a free permit does not start a read with no wait left
    expect(await createApiLimiter(1).acquire("first", 0)).toBeNull();
    // through a cache: one slot held by a hanging read, the next read of 300 ms waits 300 - LIMITER_MIN_START_MS, then fails
    let release: () => void = () => undefined;
    const hang: ApiFetch = (_u, init) => new Promise((_r, reject) => { release = () => reject(new Error("done")); init.signal.addEventListener("abort", () => reject(new Error("aborted"))); });
    const cache = site(hang, { maxInFlight: 1 });
    await withApiProblems(async () => {
      const first = cache.get("/v1/weather-risk", { at: "1,1" }, { timeoutMs: 2_000 });
      const s0 = Date.now();
      expect(await cache.get("/v1/weather-risk", { at: "2,2" }, { timeoutMs: 300 })).toEqual({ state: "error" });
      expect(Date.now() - s0).toBeGreaterThanOrEqual(300 - LIMITER_MIN_START_MS - 20);
      expect(Date.now() - s0).toBeLessThan(300);
      // the refusal's diagnostics: one permit in flight, held since the first read started; nothing else queued
      const p = apiProblemsNow() ?? {};
      expect(Object.keys(p).sort()).toEqual(["limiter", "limiter_cold", "limiter_in_flight", "limiter_late_ms", "limiter_oldest_ms", "limiter_queued"]);
      // no copy held for the key: a cold refusal (the block's error), told apart from one a stale copy answered
      expect(p).toMatchObject({ limiter: 1, limiter_cold: 1, limiter_in_flight: 1, limiter_queued: 0 });
      expect(p.limiter_oldest_ms).toBeGreaterThanOrEqual(300 - LIMITER_MIN_START_MS - 20);
      release();
      expect(await first).toEqual({ state: "error" });
    });
    expect(cache.stats().apiCalls).toBe(1);
  });

  it("a read of 50 ms, a permit free: no API call, it fails at once (less than LIMITER_MIN_START_MS of its deadline)", async () => {
    expect(LIMITER_MIN_START_MS).toBeGreaterThan(50);
    let calls = 0;
    const cache = site(() => (calls++, Promise.resolve(refusal(200, "never"))));
    await withApiProblems(async () => {
      expect(await cache.get("/v1/weather-risk", { at: "1,1" }, { timeoutMs: 50 })).toEqual({ state: "error" });
      // refused at once with no wait left: told apart from a queued read's refusal, with the limiter idle
      expect(apiProblemsNow()).toEqual({ limiter: 1, limiter_cold: 1, limiter_no_time: 1, limiter_in_flight: 0, limiter_queued: 0, limiter_oldest_ms: 0 });
    });
    expect(calls).toBe(0);
    expect(cache.stats().apiCalls).toBe(0);
  });

  it("4 slow catalogue reads (the sitemaps' 8 s lists) and a charging page on one key: the page is a 200 with its cards", async () => {
    const limiter = createApiLimiter(4);
    let slow = 0;
    const hanging: ApiFetch = (_u, init) => new Promise((_r, reject) => { slow++; init.signal.addEventListener("abort", () => reject(new Error("aborted"))); });
    const lists = site(hanging, { limiter, background: true, maxTimeoutMs: 8_000 });
    const held = ["stations", "roads", "places", "exits"].map((kind) => lists.get("/v1/catalogue/{kind}", { kind }, { timeoutMs: 1_500 }));
    const m = mockOf();
    const pages = site(m.fetch, { limiter });
    const page = await resolveChargingPageFromApi("de", SLUG, { cache: pages, now: () => NOW, cardsBundle: false });
    expect(slow).toBe(1);
    expect(page.kind).toBe("page");
    if (page.kind !== "page" || page.area.kind !== "ok") throw new Error("no cards");
    expect(m.calls.length).toBe(14);
    expect(await Promise.all(held)).toEqual(held.map(() => ({ state: "error" })));
  });

  it("a visitor's typed search through the search cache is never the background's: with the held lists' permit taken and another list queued, it starts at once", async () => {
    const limiter = createApiLimiter(4);
    const asked: string[] = [];
    const api: ApiFetch = (url, init) => {
      const path = new URL(url).pathname;
      asked.push(path);
      if (path.startsWith("/v1/catalogue/")) return new Promise((_r, reject) => init.signal.addEventListener("abort", () => reject(new Error("aborted"))));
      return Promise.resolve({ status: 200, headers: { get: (n: string) => (n === "content-type" ? "application/json" : null) }, json: () => Promise.resolve({ data: [], meta: {} }) });
    };
    const search = createSearchApiCache(API_BASE, { fetchImpl: api, limiter });
    const held = [readHeldCatalogue(search, "stations"), readHeldCatalogue(search, "roads")];
    await sleep(0);
    expect(limiter.stats()).toMatchObject({ inFlight: 1, background: 1, queued: 1 });
    // the page's other reads hold two more permits
    const cards = [await limiter.acquire("card", 1_000), await limiter.acquire("card", 1_000)];
    const t0 = Date.now();
    expect(await search.get("/v1/places", { q: "Köln", kind: "municipality", limit: 5 }, { apiLang: "de", timeoutMs: 1_000, visitor: true })).toMatchObject({ state: "fresh" });
    expect(Date.now() - t0).toBeLessThan(100);
    expect(asked.filter((p) => p === "/v1/places")).toHaveLength(1);
    for (const r of cards) r!();
    expect(await Promise.all(held)).toEqual([null, null]);
  }, 20_000);

  it("10 cold charging pages at once against an API that refuses past 4 in flight and answers in ~100 ms: no 429, no page 503, every site read answered", async () => {
    const m = mockOf();
    let inFlight = 0;
    let peak = 0;
    let refused = 0;
    const api: ApiFetch = async (url, init) => {
      if (inFlight >= 4) {
        refused++;
        return refusal(429, "overloaded");
      }
      inFlight++;
      peak = Math.max(peak, inFlight);
      try {
        await sleep(100);
        return await m.fetch(url, init);
      } finally {
        inFlight--;
      }
    };
    const cache = site(api);
    const t0 = Date.now();
    const { pages, problems } = await withApiProblems(async () => ({ pages: await Promise.all(SLUGS.map((s) => resolveChargingPageFromApi("de", s, { cache, now: () => NOW, cardsBundle: false }))), problems: apiProblemsNow() }));
    const ms = Date.now() - t0;
    expect(refused).toBe(0);
    expect(peak).toBe(4);
    expect(pages.map((p) => p.kind)).toEqual(SLUGS.map(() => "page"));
    // the page's own read is never starved: each site read was asked once and answered, none failed by the limiter
    const sites = m.calls.filter((c) => c.operationId === "getChargingSite");
    expect(sites).toHaveLength(10);
    // what did not fit the deadline is the limiter's, never the API's
    expect(Object.keys(problems ?? {}).filter((k) => !k.startsWith("limiter"))).toEqual([]);
    const late = problems?.limiter ?? 0;
    // within the pages' one deadline (2 s) and the cards' last answer
    expect(ms).toBeLessThan(2_000 + 300);
    // each card read either reached the API or was failed by the limiter at its deadline
    expect(m.calls.length + late).toBeGreaterThan(10 * 10);
  }, 10_000);
});

describe("the limiter counts API permits: a bundled read holds the API's cards share", () => {
  type Grant = (() => void) | null;
  /** Whether `p` has settled, after the microtasks run. */
  const settled = async (p: Promise<Grant>): Promise<boolean> => {
    let done = false;
    void p.then(() => (done = true));
    await sleep(0);
    return done;
  };

  it("the permits held add up to the most, never more: a read that does not fit waits", async () => {
    const l = createApiLimiter(8);
    const a = await l.acquire("card", 1_000, 4);
    const b = await l.acquire("card", 1_000, 4);
    expect(l.stats()).toEqual({ max: 8, inFlight: 8, background: 0, queued: 0 });
    const one = l.acquire("first", 1_000);
    expect(await settled(one)).toBe(false);
    a!();
    (await one)!();
    b!();
    expect(l.stats()).toEqual({ max: 8, inFlight: 0, background: 0, queued: 0 });
    // a random mix of weights, lanes and holds on 8 permits: the permits in flight never pass 8, every read starts
    let seed = 7;
    const rnd = (n: number): number => ((seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648), seed % n);
    let peak = 0;
    const reads = Array.from({ length: 60 }, async (_, i) => {
      const lane = (["first", "card", "background"] as const)[rnd(3)]!;
      const permits = lane === "card" && rnd(2) === 0 ? 4 : 1;
      await sleep(rnd(20));
      const r = await l.acquire(lane, 10_000, permits);
      peak = Math.max(peak, l.stats().inFlight);
      expect(l.stats().inFlight, `read ${String(i)}`).toBeLessThanOrEqual(8);
      await sleep(1 + rnd(10));
      r!();
      return r !== null;
    });
    expect(await Promise.all(reads)).toEqual(reads.map(() => true));
    expect(peak).toBeLessThanOrEqual(8);
    expect(l.stats()).toEqual({ max: 8, inFlight: 0, background: 0, queued: 0 });
  });

  it("a bundle of 4 permits waits until 4 are free, then starts alone on a limiter of 4", async () => {
    const l = createApiLimiter(4);
    const held = await Promise.all([l.acquire("first", 1_000), l.acquire("first", 1_000), l.acquire("card", 1_000)]);
    const bundle = l.acquire("card", 1_000, 4);
    expect(l.stats()).toMatchObject({ inFlight: 3, queued: 1 });
    held[0]!();
    expect(await settled(bundle)).toBe(false);
    held[1]!();
    expect(await settled(bundle)).toBe(false);
    expect(l.stats()).toMatchObject({ inFlight: 1, queued: 1 });
    held[2]!();
    const r = await bundle;
    expect(r).not.toBeNull();
    expect(l.stats()).toMatchObject({ inFlight: 4, queued: 0 });
    r!();
    r!(); // released once
    expect(l.stats()).toMatchObject({ inFlight: 0, queued: 0 });
  });

  it("fairness, strictly first in, first out (`WEB_LIMITER_WIDE_BYPASS_MS` 0, the rollback): no card or background read fills around a waiting bundle; the page's own reads still go first; then FIFO", async () => {
    const l = createApiLimiter(4, { wideBypassMs: 0 });
    const order: string[] = [];
    const held = await l.acquire("card", 1_000);
    const bundle = l.acquire("card", 1_000, 4).then((r) => (order.push("bundle"), r));
    // three permits are free, but each of these is behind the bundle: none starts
    const cards = [1, 2, 3].map((n) => l.acquire("card", 1_000).then((r) => (order.push(`card${String(n)}`), r)));
    const list = l.acquire("background", 1_000).then((r) => (order.push("background"), r));
    await sleep(0);
    expect(order).toEqual([]);
    expect(l.stats()).toMatchObject({ inFlight: 1, queued: 5 });
    // the page's own read is of an earlier lane: it starts at once in a free permit (lane order)
    const own = await l.acquire("first", 1_000);
    expect(own).not.toBeNull();
    expect(l.stats()).toMatchObject({ inFlight: 2, queued: 5 });
    held!();
    await sleep(0);
    expect(order).toEqual([]);
    own!();
    const b = await bundle;
    await sleep(0);
    expect(order).toEqual(["bundle"]);
    expect(l.stats()).toMatchObject({ inFlight: 4, queued: 4 });
    b!();
    const rest = await Promise.all([...cards, list]);
    expect(order).toEqual(["bundle", "card1", "card2", "card3", "background"]);
    for (const r of rest) r!();
    expect(l.stats()).toMatchObject({ inFlight: 0, background: 0, queued: 0 });
  });

  it("a bundle that cannot start before its deadline fails at once, and the reads it held back start (strictly first in, first out)", async () => {
    const l = createApiLimiter(4, { wideBypassMs: 0 });
    const held = await l.acquire("card", 1_000);
    const bundle = l.acquire("card", 50, 4);
    const card = l.acquire("card", 1_000);
    expect(await settled(card)).toBe(false);
    expect(await bundle).toBeNull();
    const r = await card;
    expect(r).not.toBeNull();
    expect(l.stats()).toMatchObject({ inFlight: 2, queued: 0 });
    r!();
    held!();
  });

  it("through the site cache: a bundled read that cannot start in time is failed by the limiter, no API call, the page's cards their errors", async () => {
    const limiter = createApiLimiter(4);
    let calls = 0;
    const cache = site(() => (calls++, Promise.resolve(refusal(200, "never"))), { limiter });
    const held = await limiter.acquire("first", 5_000);
    const t0 = Date.now();
    await withApiProblems(async () => {
      const cards = await readPlaceCardsBundle(cache, "de", "50.9,6.9", { timeoutMs: 400 });
      expect(Date.now() - t0).toBeGreaterThanOrEqual(400 - LIMITER_MIN_START_MS - 20);
      expect(Date.now() - t0).toBeLessThan(400);
      expect(cards.weather).toBeNull();
      expect(apiProblemsNow()).toMatchObject({ limiter: 1, limiter_in_flight: 1, limiter_queued: 0 });
    });
    held!();
    expect(calls).toBe(0);
    expect(limiter.stats()).toMatchObject({ inFlight: 0, queued: 0 });
  });

  it("a read of more permits than its lane may hold is refused, never queued: more than the most, a background read past its cap, no whole number", async () => {
    const l = createApiLimiter(4);
    await expect(l.acquire("card", 1_000, 5)).rejects.toThrow(/^api limiter: a card read of 5 permits, the lane holds at most 4$/u);
    await expect(l.acquire("first", 1_000, 5)).rejects.toThrow(RangeError);
    await expect(l.acquire("background", 1_000, 2)).rejects.toThrow(/^api limiter: a background read of 2 permits, the lane holds at most 1$/u);
    for (const bad of [0, -1, 1.5, Number.NaN]) await expect(l.acquire("card", 1_000, bad), String(bad)).rejects.toThrow(RangeError);
    // even with no wait left, the weight is checked first
    await expect(l.acquire("card", 0, 5)).rejects.toThrow(RangeError);
    expect(await l.acquire("card", 0, 4)).toBeNull();
    const all = await l.acquire("card", 1_000, 4);
    expect(l.stats()).toEqual({ max: 4, inFlight: 4, background: 0, queued: 0 });
    all!();
  });

  it("with a background cap of 2 (WEB_BACKGROUND_MAX_IN_FLIGHT), a background read of 2 permits waits until the cap holds both", async () => {
    const before = process.env["WEB_BACKGROUND_MAX_IN_FLIGHT"];
    process.env["WEB_BACKGROUND_MAX_IN_FLIGHT"] = "2";
    vi.resetModules();
    try {
      const fresh = await import("../src/api/cache.js");
      expect(fresh.BACKGROUND_MAX_IN_FLIGHT).toBe(2);
      const l = fresh.createApiLimiter(4);
      const one = await l.acquire("background", 1_000);
      const two = l.acquire("background", 1_000, 2);
      expect(await settled(two)).toBe(false);
      expect(l.stats()).toMatchObject({ inFlight: 1, background: 1, queued: 1 });
      one!();
      (await two)!();
      expect(l.stats()).toMatchObject({ inFlight: 0, background: 0, queued: 0 });
    } finally {
      if (before === undefined) delete process.env["WEB_BACKGROUND_MAX_IN_FLIGHT"];
      else process.env["WEB_BACKGROUND_MAX_IN_FLIGHT"] = before;
      vi.resetModules();
    }
  });

  it("a read's permits reach the limiter on every path: a stored read, a visitor's, an essential read asked again", async () => {
    const asked: [ApiLane, number | undefined][] = [];
    const limiter: ApiLimiter = { acquire: (lane, _w, permits) => (asked.push([lane, permits]), Promise.resolve(() => undefined)), stats: () => ({ max: 4, inFlight: 0, background: 0, queued: 0 }) };
    let n = 0;
    const api: ApiFetch = () => Promise.resolve(n++ === 2 ? refusal(429, "overloaded") : refusal(200, "never"));
    const cache = site(api, { limiter, sleep: () => Promise.resolve() });
    await cache.get("/v1/weather-risk", { at: "1,1" }, { timeoutMs: 2_000, permits: 3 });
    await cache.get("/v1/weather-risk", { at: "2,2" }, { timeoutMs: 2_000, permits: 2, visitor: true });
    await cache.get("/v1/weather-risk", { at: "3,3" }, { timeoutMs: 2_000, permits: 3, essential: true });
    await cache.get("/v1/weather-risk", { at: "4,4" }, { timeoutMs: 2_000 });
    expect(asked).toEqual([["card", 3], ["card", 2], ["first", 3], ["first", 3], ["card", 1]]);
  });

  it.each([4, 8])("parity: 10 cold charging pages at once, bundled cards, %i permits: the API permits in flight never pass the setting, every page answers", async (max) => {
    const m = mockOf();
    let held = 0;
    let peak = 0;
    const api: ApiFetch = async (url, init) => {
      const permits = new URL(url).pathname === PLACE_CARDS_PATH ? PLACE_CARDS_BUNDLE_PERMITS : 1;
      held += permits;
      peak = Math.max(peak, held);
      try {
        await sleep(20);
        return await m.fetch(url, init);
      } finally {
        held -= permits;
      }
    };
    const limiter = createApiLimiter(max);
    const cache = site(api, { limiter });
    const pages = await withApiProblems(() => Promise.all(SLUGS.map((s) => resolveChargingPageFromApi("de", s, { cache, now: () => NOW, cardsBundle: true }))));
    expect(pages.map((p) => p.kind)).toEqual(SLUGS.map(() => "page"));
    expect(m.calls.filter((c) => c.operationId === "listPlaceCards").length).toBeGreaterThan(0);
    expect(peak).toBeGreaterThanOrEqual(PLACE_CARDS_BUNDLE_PERMITS);
    expect(peak).toBeLessThanOrEqual(max);
    expect(limiter.stats()).toMatchObject({ inFlight: 0, queued: 0 });
  }, 10_000);
});

describe("Retry-After", () => {
  it("reads the header: delay seconds or an HTTP date", () => {
    expect(retryAfterMsOf("2")).toBe(2_000);
    expect(retryAfterMsOf(new Date(10_000).toUTCString(), 7_000)).toBe(3_000);
    expect(retryAfterMsOf(null)).toBeUndefined();
    expect(retryAfterMsOf("soon")).toBeUndefined();
  });

  it("an essential read refused with a Retry-After longer than what is left fails at once, never asked again", async () => {
    let calls = 0;
    const pauses: number[] = [];
    const cache = site(() => (calls++, Promise.resolve(refusal(429, "overloaded", "5"))), { sleep: (ms) => (pauses.push(ms), Promise.resolve()) });
    expect(await cache.get("/v1/germany", undefined, { essential: true, timeoutMs: 2_000 })).toEqual({ state: "error" });
    expect(calls).toBe(1);
    expect(pauses).toEqual([]);
  });

  it("one within what is left is waited, not the shorter pause", async () => {
    let calls = 0;
    const pauses: number[] = [];
    const cache = site(() => (++calls === 1 ? Promise.resolve(refusal(429, "overloaded", "1")) : Promise.resolve({ status: 200, headers: { get: (n: string) => (n === "content-type" ? "application/json" : null) }, json: () => Promise.resolve({ data: {}, meta: {} }) })), { sleep: (ms) => (pauses.push(ms), Promise.resolve()) });
    expect(await cache.get("/v1/germany", undefined, { essential: true, timeoutMs: 2_000 })).toMatchObject({ state: "fresh" });
    expect(pauses).toEqual([1_000]);
  });
});

describe("each 429 and 503 by the API's problem type", () => {
  it("counted per request, by status and type; outside a request nothing is kept", async () => {
    expect(problemTypeOf({ type: "https://api.viafrei.de/problems/overloaded" })).toBe("overloaded");
    expect(problemTypeOf({ code: "rate-limited" })).toBe("rate-limited");
    expect(problemTypeOf({ code: "quota-exceeded" })).toBe("other");
    expect(problemTypeOf("not json")).toBe("other");
    const replies = [refusal(429, "overloaded"), refusal(429, "rate-limited"), refusal(503, "deadline-exhausted"), refusal(429, "overloaded")];
    let i = 0;
    const cache = site(() => Promise.resolve(replies[i++]!));
    const seen = await withApiProblems(async () => {
      for (const at of ["1,1", "2,2", "3,3", "4,4"]) await cache.get("/v1/weather-risk", { at }, {});
      return apiProblemsNow();
    });
    expect(seen).toEqual({ "429 overloaded": 2, "429 rate-limited": 1, "503 other": 1 });
    await cache.get("/v1/weather-risk", { at: "5,5" }, {});
    expect(apiProblemsNow()).toBeUndefined();
  });

  it("the page's line carries them, and only the fixed keys", () => {
    const line = JSON.parse(formatLogLine(40, { kind: "page_degraded", key: "/de/charging/:slug", status: 200, problems: { "429 overloaded": 3, limiter: 2, "<script>": 1 } }, "m", () => 0)) as Record<string, unknown>;
    expect(line["problems"]).toEqual({ "429 overloaded": 3, limiter: 2 });
    const none = JSON.parse(formatLogLine(50, { kind: "route_5xx", status: 503 }, "m", () => 0)) as Record<string, unknown>;
    expect(none).not.toHaveProperty("problems");
  });

  // the middleware's lines, behavioural: `page-held-middleware-1205.test.ts` (a layout's 429 while the body streams)
});

describe("the trimmed answers", () => {
  const entryOf = (e: unknown): number => Math.ceil(Buffer.byteLength(JSON.stringify(e)) * HEAP_FACTOR) + ENTRY_OVERHEAD_BYTES;
  const kept = (Object.entries(API_GET_OPERATIONS) as [ApiGetPath, { operationId: string }][]).filter(([p, op]) => !NEVER_CACHED.has(p) && snapshotOf(op.operationId) !== undefined);

  it("keep every row and every credit; on the recorded answers an entry is smaller", () => {
    let before = 0;
    let after = 0;
    for (const [path, op] of kept) {
      const whole = snap(op.operationId);
      const t = trimSiteAnswer(path, whole) as Env;
      expect(t.meta["attribution"], op.operationId).toEqual(whole.meta["attribution"]);
      expect(t.meta["notes"], op.operationId).toEqual(whole.meta["notes"]);
      if (Array.isArray(whole.data)) expect(t.data, op.operationId).toEqual(whole.data);
      before += entryOf(whole);
      after += entryOf(t);
    }
    expect(after).toBeLessThan(before);
    const road = snap("listRoadConditions");
    const tr = trimSiteAnswer("/v1/road-conditions", road) as Env;
    expect(tr.data["situations"]).toEqual(road.data["situations"]);
    expect(tr.data).not.toHaveProperty("sight");
    const w = trimSiteAnswer("/v1/weather-risk", snap("getWeatherRisk")) as Env;
    expect((w.data["roadForecast"] as unknown[]).length).toBeLessThanOrEqual(ROAD_FORECAST_READ);
  });

  it("no source reads what is dropped: the road conditions' sight, any answer's links, terms or query, the forecast past its read", () => {
    const dir = join(import.meta.dirname, "../src");
    const files = (readdirSync(dir, { recursive: true }) as string[]).filter((f) => (f.endsWith(".ts") || f.endsWith(".astro")) && !f.endsWith("api/trim.ts"));
    const hits: string[] = [];
    for (const f of files) {
      const s = readFileSync(join(dir, f), "utf8");
      for (const re of [/\["sight"\]/u, /\.sight\b/u, /\.links\b/u, /\["links"\]/u, /meta(\?)?\.(terms|query)\b/u, /\["(terms|query)"\]/u, /roadForecast/u]) if (re.test(s)) hits.push(`${f} ${re.source}`);
    }
    // none an answer's: the contract's own query parameters (a type), the copy's words for sight (`mw.ampel.sight`,
    // `c.sight`), the sight of a motorway's own conditions (another operation's, whole), the police coverage rows of the motorway page (`policeSight`, another operation's), and the place
    // card's look-ahead, sliced to its read
    expect(hits.sort()).toEqual([
      "api/client.ts \\[\"(terms|query)\"\\]",
      "blocks/motorway-along.ts \\[\"sight\"\\]",
      "blocks/motorway-around.ts \\.sight\\b",
      "blocks/motorway-page.ts \\.sight\\b",
      "blocks/place-cards.ts \\.sight\\b",
      "blocks/place-cards.ts roadForecast",
      "blocks/station-first.ts \\.sight\\b",
    ]);
    // the two card files read the copy's words alone, never an answer's sight
    for (const f of ["blocks/motorway-around.ts", "blocks/place-cards.ts"]) {
      const owners = [...readFileSync(join(dir, f), "utf8").matchAll(/([\w.]+)\.sight\b/gu)].map((m) => m[1]);
      expect(owners.filter((o) => o !== "c" && o !== "mw" && o !== "mw.ampel"), f).toEqual([]);
    }
    expect(readFileSync(join(dir, "blocks/place-cards.ts"), "utf8")).toContain('arr(d["roadForecast"]).filter(isObj).slice(0, ROAD_FORECAST_READ)');
  });

  it.each([true, false])("a charging page renders the same from the trimmed answers as from the whole ones (cards bundled: %s)", async (cardsBundle) => {
    const whole = site(mockOf().fetch);
    const trimmed = site(mockOf().fetch, { trim: trimSiteAnswer });
    for (const lang of ["de", "en"] as const) {
      const a = await resolveChargingPageFromApi(lang, SLUG, { cache: whole, now: () => NOW, cardsBundle });
      const b = await resolveChargingPageFromApi(lang, SLUG, { cache: trimmed, now: () => NOW, cardsBundle });
      expect(a.kind).toBe("page");
      expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    }
  });

  it("a state page (the Land's road conditions, /v1/states/{state}/road-conditions) and the states' index render the same from the trimmed answers", async () => {
    const whole = site(mockOf().fetch);
    const trimmed = site(mockOf().fetch, { trim: trimSiteAnswer });
    const now = new Date(snap("listStateRoadConditions").meta.generatedAt);
    for (const lang of ["de", "en"] as const) {
      const page = async (c: typeof whole): Promise<unknown> => ({ page: await resolveStatePageFromApi(lang, "bayern", { cache: c, now: () => now }), index: await resolveStateIndexFromApi(lang, { cache: c, now: () => now }) });
      const a = (await page(whole)) as { page: { kind: string; head?: unknown } };
      expect(a.page.kind).toBe("page");
      expect(JSON.stringify(await page(trimmed))).toBe(JSON.stringify(a));
    }
  });

  it("a warmed sweep (22 languages, and a second charging page of the same cell) evicts nothing a page of it re-reads", async () => {
    const m = mockOf();
    const lines: string[] = [];
    const restore = setLogSink((l) => lines.push(l));
    try {
      const cache = site(m.fetch, { trim: trimSiteAnswer, oldSpaceBytes: PROD_OLD, name: "site" });
      const sweep = async (): Promise<void> => {
        for (const l of LIVE_LANGS) {
          expect((await resolveChargingPageFromApi(l, SLUG, { cache, now: () => NOW })).kind, l).toBe("page");
          expect((await resolveChargingPageFromApi(l, NEIGHBOUR, { cache, now: () => NOW })).kind, l).toBe("page");
        }
      };
      await sweep();
      const warm = m.calls.length;
      const { entries, bytes, budgetBytes } = cache.stats();
      await sweep();
      // the second sweep asks nothing: every read is kept, the whereabouts at the sites' own points too
      const again = m.calls.slice(warm);
      expect(again).toEqual([]);
      expect(cache.stats().entries).toBe(entries);
      expect(bytes).toBeLessThanOrEqual(budgetBytes);
      expect(lines.filter((l) => l.includes('"api_cache_evict"'))).toEqual([]);
    } finally {
      restore();
    }
  });
});

describe("a refused card under the limiter is that card's error; the page answers", () => {
  it("every card refused: the page still stands", async () => {
    const m = createApiMock({
      respond: {
        getChargingSite: () => ok(siteAt(SLUG)),
        describeLocation: () => ok(locationAnswer()),
        ...Object.fromEntries(["listRoadConditions", "getWeatherRisk", "listParkingOptions", "listChargingOptions", "listNearby", "listStopBoards", "listSpeedCameras", "listParkingBays", "listNeighbouringPlaces", "getDrivingRules"].map((k) => [k, () => problem(429, "overloaded")])),
      },
    });
    mocks.push(m);
    const cache = site(m.fetch);
    const r = await withApiProblems(async () => ({ page: await resolveChargingPageFromApi("de", SLUG, { cache, now: () => NOW, cardsBundle: false }), p: apiProblemsNow() }));
    expect(r.page.kind).toBe("page");
    expect(r.p?.["429 overloaded"]).toBeGreaterThan(5);
  });
});
