/**
 * The home's national reads under a crawler burst (prod 2026-12-11: 8 of 9 home tiles in error while station and
 * charging pages filled the site cache's heap budget and the limiter's permits). The site cache never evicts them
 * (`HOME_PINNED`), one keeper refreshes them ahead of expiry, and a home view then needs no permit for them; when the
 * API does not answer, they still go stale and then to error by the cache's rule.
 */
import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_RULE, createApiCache, createApiLimiter, type ApiCache } from "../src/api/cache.js";
import type { ApiFetch } from "../src/api/client.js";
import { NOW_NEEDS, fetchTilesFromApi } from "../src/home/from-api.js";
import { HOME_PINNED, createNationalKeeper, nationalKeeperOf } from "../src/home/national-keeper.js";
import { readNational } from "../src/home/national.js";
import { readNow } from "../src/home/germany-now.js";
import { clearHomeKept } from "../src/lib/home-kept.js";
import { EMBEDDED_TILES } from "../src/lib/tiles.js";
import { API_BASE, createApiMock, exampleOf } from "./api-mock.js";

const HOME_OPS = ["getGermanyNow", "getNationalSummary", "listMotorways"];
const BUDGET = 400_000;

/** A site cache over the mock, its clock `clock.t`; reads of `/v1/location` answer a large body (a crawler's page reads). */
function siteOf(o: { readonly down?: () => boolean; readonly limiter?: ReturnType<typeof createApiLimiter> } = {}) {
  const fail = () => ({ status: 503, body: { type: "about:blank", title: "Service Unavailable", status: 503 } });
  const down = o.down ?? (() => false);
  const m = createApiMock({
    respond: {
      getGermanyNow: () => (down() ? fail() : { status: 200, body: exampleOf("getGermanyNow", "example") }),
      ...(o.down === undefined ? {} : { getNationalSummary: () => (down() ? fail() : { status: 200, body: exampleOf("getNationalSummary") }), listMotorways: () => (down() ? fail() : { status: 200, body: exampleOf("listMotorways") }) }),
    },
  });
  let floods = 0;
  const big = JSON.stringify({ data: { filler: "x".repeat(40_000) }, meta: {} });
  const fetchImpl: ApiFetch = async (url, init) => {
    if (new URL(url).pathname === "/v1/location") {
      floods++;
      return new Response(big, { status: 200, headers: { "content-type": "application/json" } });
    }
    return m.fetch(url, init);
  };
  const clock = { t: Date.parse("2026-12-11T03:00:00Z") };
  const cache = createApiCache({ baseUrl: API_BASE, fetchImpl, env: {}, budgetBytes: BUDGET, pinned: HOME_PINNED, now: () => clock.t, ...(o.limiter === undefined ? {} : { limiter: o.limiter }) });
  return { m, cache, clock, floods: () => floods };
}
const homeCalls = (m: ReturnType<typeof createApiMock>): number => m.calls.filter((c) => HOME_OPS.includes(c.operationId)).length;
/** A crawler's burst: `n` distinct page reads of ~60 kB held each, far past the budget. */
async function flood(cache: ApiCache, n: number): Promise<void> {
  for (let i = 0; i < n; i++) await cache.get("/v1/location" as never, { at: `${(50 + i / 1000).toFixed(3)},7.000` } as never, { timeoutMs: 2_000 });
}
const caches: ApiCache[] = [];
afterEach(() => {
  for (const c of caches.splice(0)) nationalKeeperOf(c).stop();
  clearHomeKept();
});

describe("the home's national reads in the site cache", () => {
  it("survive a flood past the heap budget: the home is answered from them, no API call", async () => {
    const { m, cache, floods } = siteOf();
    caches.push(cache);
    clearHomeKept();
    const first = await fetchTilesFromApi("en", { cache, timeoutMs: 2_000, fuel: false });
    for (const id of EMBEDDED_TILES) if (id !== "fuel") expect(first[id].fetched, id).toBe("ok");
    const before = homeCalls(m);
    expect(before).toBe(3);
    await flood(cache, 40);
    expect(floods()).toBe(40);
    // the budget held: the flood evicted its own entries, the cache stayed within it
    expect(cache.stats().bytes).toBeLessThanOrEqual(BUDGET);
    expect(cache.stats().entries).toBeLessThan(40);
    clearHomeKept();
    const again = await fetchTilesFromApi("en", { cache, timeoutMs: 2_000, fuel: false });
    for (const id of EMBEDDED_TILES) if (id !== "fuel") expect(again[id].fetched, id).toBe("ok");
    expect(homeCalls(m), "the home's reads were held, not asked again").toBe(before);
  });

  it("without the pin the same flood evicts them (the control: what prod saw)", async () => {
    const m = createApiMock({ respond: { getGermanyNow: () => ({ status: 200, body: exampleOf("getGermanyNow", "example") }) } });
    const big = JSON.stringify({ data: { filler: "x".repeat(40_000) }, meta: {} });
    const fetchImpl: ApiFetch = async (url, init) => (new URL(url).pathname === "/v1/location" ? new Response(big, { status: 200, headers: { "content-type": "application/json" } }) : m.fetch(url, init));
    const t = Date.parse("2026-12-11T03:00:00Z");
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl, env: {}, budgetBytes: BUDGET, now: () => t });
    caches.push(cache);
    await readNational(cache, "en", { timeoutMs: 2_000 });
    await flood(cache, 40);
    await readNational(cache, "en", { timeoutMs: 2_000 });
    expect(m.calls.filter((c) => c.operationId === "getNationalSummary").length).toBe(2);
  });

  it("a saturated limiter still yields a home with live tiles: the keeper refreshed them ahead, the view takes no permit", async () => {
    const own = createApiLimiter(1);
    // every ask for a permit counted: a view served from the held copies asks for none
    let asks = 0;
    const limiter = { ...own, acquire: (...a: Parameters<typeof own.acquire>) => (asks++, own.acquire(...a)) };
    const { m, cache, clock } = siteOf({ limiter });
    caches.push(cache);
    const keeper = createNationalKeeper(cache, { timer: false, now: () => clock.t });
    keeper.watch("en", NOW_NEEDS, 2_000);
    await keeper.tick();
    expect(homeCalls(m)).toBe(3);
    // past the first answers' fresh time, but refreshed ahead of it
    clock.t += DEFAULT_RULE.freshMs - 5_000;
    await keeper.tick();
    expect(homeCalls(m)).toBe(6);
    clock.t += 10_000;
    // the crawler burst holds every permit
    const hold = await own.acquire("first", 1_000);
    expect(hold).not.toBeNull();
    try {
      clearHomeKept();
      const asked = asks;
      const page = await fetchTilesFromApi("en", { cache, timeoutMs: 400, fuel: false });
      expect(asks - asked, "the view asked the limiter for no permit").toBe(0);
      for (const id of EMBEDDED_TILES) if (id !== "fuel") expect(page[id].fetched, id).toBe("ok");
      expect(homeCalls(m), "no home read reached the limiter").toBe(6);
    } finally {
      hold?.();
    }
  });

  it("keeps the API's freshness: when the API does not answer, the reads go stale, then to error after maxStaleMs", async () => {
    let isDown = false;
    const { cache, clock } = siteOf({ down: () => isDown });
    caches.push(cache);
    const keeper = createNationalKeeper(cache, { timer: false, now: () => clock.t, forgetMs: 10 * DEFAULT_RULE.maxStaleMs });
    keeper.watch("en", NOW_NEEDS, 2_000);
    await keeper.tick();
    isDown = true;
    clock.t += DEFAULT_RULE.freshMs + 1_000;
    await keeper.tick();
    const stale = await cache.get("/v1/germany" as never, undefined, { apiLang: "en", timeoutMs: 2_000 });
    expect(stale.state).toBe("stale");
    clock.t += DEFAULT_RULE.maxStaleMs;
    await keeper.tick();
    expect(await readNational(cache, "en", { timeoutMs: 2_000 })).toBeNull();
    expect(await readNow(cache, "en", NOW_NEEDS, { timeoutMs: 2_000 })).toBeNull();
  });

  it("asks each key once at a time: a second round while one runs joins it", async () => {
    const { m, cache, clock } = siteOf();
    caches.push(cache);
    const keeper = createNationalKeeper(cache, { timer: false, now: () => clock.t });
    keeper.watch("en", NOW_NEEDS, 2_000);
    keeper.watch("fr", NOW_NEEDS, 2_000);
    expect(keeper.kept()).toHaveLength(1);
    await Promise.all([keeper.tick(), keeper.tick()]);
    expect(homeCalls(m)).toBe(3);
  });
});
