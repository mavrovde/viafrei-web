/**
 * The home's national reads under a crawler burst (prod 2026-12-11: 8 of 9 home tiles in error while station and
 * charging pages filled the site cache's heap budget and the limiter's permits). The keeper pins the home's own keys
 * (never a motorway page's), capped at their share of the budget, and asks the API only for a copy near the end of its
 * fresh time; a home view then needs no permit for them, a visitor never waits on the keeper's ask, and when the API
 * does not answer the reads still go stale and then to error by the cache's rule.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_RULE, answerHoldMs, cacheClassOf, createApiCache, createApiLimiter, type ApiCache, type ApiLimiter } from "../src/api/cache.js";
import { fuelBoardFromApi } from "../src/features/fuel-board/read.js";
import { FUEL_BOARD_PATH } from "../src/features/fuel-board/rules.js";
import { FIXTURE } from "./fuel-board-report.js";
import type { ApiFetch } from "../src/api/client.js";
import { NOW_NEEDS, fetchTilesFromApi } from "../src/home/from-api.js";
import { createNationalKeeper, type NationalKeeper } from "../src/home/national-keeper.js";
import { readNational } from "../src/home/national.js";
import { readNow } from "../src/home/germany-now.js";
import { clearHomeKept } from "../src/lib/home-kept.js";
import { setLogSink } from "../src/lib/log.js";
import { EMBEDDED_TILES } from "../src/lib/tiles.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { API_BASE, createApiMock, exampleOf } from "./api-mock.js";

// each home's own `/v1/germany/now`: the most keys the keeper can hold (the settings are read when they are first imported)
vi.hoisted(() => {
  process.env["WEB_API_OWN_LANGUAGE"] = "1";
});

const HOME_OPS = ["getGermanyNow", "getNationalSummary", "listMotorways"];
const BUDGET = 1_000_000;
/** The pinned share the tests' small budget needs for the home's six answers (production's budget is ~64 MB at 5 %). */
const PIN_PERCENT = 25;
const AHEAD = 10_000;
const FRESH = DEFAULT_RULE.freshMs;

/** A body of ~60 kB held: one crawler page's read. */
const BIG = JSON.stringify({ data: { filler: "x".repeat(40_000) }, meta: {} });
const big = (): Response => new Response(BIG, { status: 200, headers: { "content-type": "application/json" } });

const keepers: NationalKeeper[] = [];
/**
 * A site cache over the mock, its clock `clock.t`, and a keeper of it with no timer. `/v1/location` and a motorway
 * page's `/v1/motorways?road=…` answer a large body (a crawler's page reads); the home's own reads go to the mock.
 */
function siteOf(o: { readonly down?: () => boolean; readonly limiter?: ApiLimiter; readonly pinPercent?: number; readonly name?: string } = {}) {
  const fail = () => ({ status: 503, body: { type: "about:blank", title: "Service Unavailable", status: 503 } });
  const down = o.down ?? (() => false);
  const m = createApiMock({
    respond: {
      getGermanyNow: () => (down() ? fail() : { status: 200, body: exampleOf("getGermanyNow", "example") }),
      getNationalSummary: () => (down() ? fail() : { status: 200, body: exampleOf("getNationalSummary") }),
      listMotorways: () => (down() ? fail() : { status: 200, body: exampleOf("listMotorways") }),
    },
  });
  const fetchImpl: ApiFetch = async (url, init) => {
    const u = new URL(url);
    if (u.pathname === "/v1/location" || (u.pathname === "/v1/motorways" && u.searchParams.has("road"))) return big();
    return m.fetch(url, init);
  };
  const clock = { t: Date.parse("2026-12-11T03:00:00Z") };
  const cache = createApiCache({ baseUrl: API_BASE, fetchImpl, env: {}, budgetBytes: BUDGET, now: () => clock.t, ...(o.limiter === undefined ? {} : { limiter: o.limiter }), pinPercent: o.pinPercent ?? PIN_PERCENT, ...(o.name === undefined ? {} : { name: o.name }) });
  const keeper = createNationalKeeper(cache, { timer: false, aheadMs: AHEAD, now: () => clock.t, forgetMs: 10 * DEFAULT_RULE.maxStaleMs });
  keepers.push(keeper);
  return { m, cache, clock, keeper };
}
const homeCalls = (m: ReturnType<typeof createApiMock>): number => m.calls.filter((c) => HOME_OPS.includes(c.operationId)).length;
/** A crawler's burst of station-area reads: `n` distinct points, far past the budget. */
async function flood(cache: ApiCache, n: number): Promise<void> {
  for (let i = 0; i < n; i++) await cache.get("/v1/location" as never, { at: `${(50 + i / 1000).toFixed(3)},7.000` } as never, { timeoutMs: 2_000 });
}
/** A crawler's burst of motorway pages: `n` roads, each `/v1/motorways?road=…` (the same path as the home's read). */
async function motorwayFlood(cache: ApiCache, n: number, lang: "de" | "en"): Promise<void> {
  for (let i = 0; i < n; i++) await cache.get("/v1/motorways" as never, { road: `A${String(i + 1)}` } as never, { apiLang: lang, timeoutMs: 2_000 });
}
afterEach(() => {
  for (const k of keepers.splice(0)) k.stop();
  clearHomeKept();
});

describe("many languages", () => {
  it("one look asks at most the set number of reads at once, and all of them", async () => {
    let [open, most, asked] = [0, 0, 0];
    const get = async (): Promise<unknown> => {
      most = Math.max(most, ++open);
      asked += 1;
      await new Promise((r) => setTimeout(r, 1));
      open -= 1;
      return { state: "fresh" };
    };
    const keeper = createNationalKeeper({ get, pin: () => undefined, holds: () => false } as unknown as ApiCache, { timer: false, atOnce: 3 });
    keepers.push(keeper);
    for (const l of LIVE_LANGS) keeper.watch(l, NOW_NEEDS, 1_000);
    await keeper.tick();
    expect([most, asked]).toEqual([3, LIVE_LANGS.length + 4]);
  });
});

describe("the home's national reads in the site cache", () => {
  it("survive a flood past the heap budget: the home is answered from them, no API call", async () => {
    const { m, cache, keeper } = siteOf();
    clearHomeKept();
    const first = await fetchTilesFromApi("en", { cache, keeper, timeoutMs: 2_000, fuel: false });
    for (const id of EMBEDDED_TILES) if (id !== "fuel") expect(first[id].fetched, id).toBe("ok");
    expect(homeCalls(m)).toBe(3);
    await flood(cache, 40);
    expect(cache.stats().bytes).toBeLessThanOrEqual(BUDGET);
    expect(cache.stats().entries).toBeLessThan(40);
    clearHomeKept();
    const again = await fetchTilesFromApi("en", { cache, keeper, timeoutMs: 2_000, fuel: false });
    for (const id of EMBEDDED_TILES) if (id !== "fuel") expect(again[id].fetched, id).toBe("ok");
    expect(homeCalls(m), "the home's reads were held, not asked again").toBe(3);
  });

  it("without a keeper nothing is pinned and the same flood evicts them (the control: what prod saw)", async () => {
    const { m, cache } = siteOf();
    await fetchTilesFromApi("en", { cache, keeper: null, timeoutMs: 2_000, fuel: false });
    await flood(cache, 40);
    expect(cache.stats().pinned).toBe(0);
    await readNational(cache, "en", { timeoutMs: 2_000 });
    expect(m.calls.filter((c) => c.operationId === "getNationalSummary").length).toBe(2);
  });

  it("pins only the home's own keys: a motorway-page flood leaves each home's reads pinned, the heap within budget", async () => {
    const { m, cache, keeper } = siteOf();
    keeper.watch("en", NOW_NEEDS, 2_000);
    keeper.watch("de", NOW_NEEDS, 2_000);
    // every other language shares the two English reads and adds its own `/v1/germany/now`
    keeper.watch("fr", NOW_NEEDS, 2_000);
    await keeper.tick();
    expect(cache.stats().pinned).toBe(3 * 2 + 1);
    await motorwayFlood(cache, 30, "de");
    await motorwayFlood(cache, 30, "en");
    expect(cache.stats().pinned, "no motorway page's key is pinned").toBe(3 * 2 + 1);
    expect(cache.stats().bytes).toBeLessThanOrEqual(BUDGET);
    // the flood's own entries went first: the home's seven are all still held
    const calls = homeCalls(m);
    for (const lang of ["de", "en", "fr"] as const) await fetchTilesFromApi(lang, { cache, keeper, timeoutMs: 2_000, fuel: false });
    expect(homeCalls(m)).toBe(calls);
  });

  it("caps the pinned entries at their share of the budget: past it an answer is kept evictable", async () => {
    // 1 % of 1 MB = 10 kB: room for some of the home's answers, not all six
    const lines: string[] = [];
    const restore = setLogSink((l) => lines.push(l));
    try {
      const { cache, keeper } = siteOf({ pinPercent: 1, name: "site" });
      keeper.watch("en", NOW_NEEDS, 2_000);
      keeper.watch("de", NOW_NEEDS, 2_000);
      await keeper.tick();
      expect(cache.stats().entries).toBe(6);
      expect(cache.stats().pinned).toBeGreaterThanOrEqual(1);
      expect(cache.stats().pinned).toBeLessThan(6);
      expect(cache.stats().pinnedBytes).toBeLessThanOrEqual(BUDGET / 100);
      // the refused pin is said, with the bytes pinned and the cap
      const refused = lines.map((l) => JSON.parse(l) as { kind: string; key?: string; pin?: { pinnedBytes: number; capBytes: number } }).filter((l) => l.kind === "api_cache_pin_refused");
      expect(refused).toHaveLength(1);
      expect(refused[0]).toMatchObject({ key: "site", pin: { pinnedBytes: cache.stats().pinnedBytes, capBytes: BUDGET / 100 } });
    } finally {
      restore();
    }
  });

  it("asks only for a copy near the end of its fresh time: none while it has more than the ahead time left", async () => {
    const { m, clock, keeper } = siteOf();
    keeper.watch("en", NOW_NEEDS, 2_000);
    await keeper.tick();
    expect(homeCalls(m)).toBe(3);
    await keeper.tick();
    clock.t += FRESH - AHEAD - 1;
    await keeper.tick();
    expect(homeCalls(m), "more than the ahead time left: no ask").toBe(3);
    clock.t += 2;
    await keeper.tick();
    expect(homeCalls(m)).toBe(6);
  });

  it("looking every half of the ahead time, a copy never expires between looks; at most 3 calls a minute per key", async () => {
    const { m, cache, clock, keeper } = siteOf();
    keeper.watch("en", NOW_NEEDS, 2_000);
    await keeper.tick();
    const start = homeCalls(m);
    const minutes = 3;
    for (let t = 0; t < (minutes * 60_000) / (AHEAD / 2); t++) {
      clock.t += AHEAD / 2;
      // a visitor between looks: always a fresh copy, so no API call of its own
      const before = homeCalls(m);
      expect(await readNational(cache, "en", { timeoutMs: 2_000 }), `look ${String(t)}`).not.toBeNull();
      expect(homeCalls(m), `look ${String(t)}: the visitor found the copy fresh`).toBe(before);
      await keeper.tick();
    }
    const perKeyPerMinute = (homeCalls(m) - start) / 3 / minutes;
    expect(perKeyPerMinute).toBeGreaterThanOrEqual(2.4);
    expect(perKeyPerMinute).toBeLessThanOrEqual(3);
  });

  it("a saturated limiter still yields a home with live tiles: the keeper refreshed them ahead, the view takes no permit", async () => {
    const own = createApiLimiter(1);
    // every ask for a permit counted: a view served from the held copies asks for none
    let asks = 0;
    const limiter: ApiLimiter = { ...own, acquire: (...a: Parameters<typeof own.acquire>) => (asks++, own.acquire(...a)) };
    const { m, cache, clock, keeper } = siteOf({ limiter });
    keeper.watch("en", NOW_NEEDS, 2_000);
    await keeper.tick();
    expect(homeCalls(m)).toBe(3);
    // inside the ahead time: asked again
    clock.t += FRESH - AHEAD / 2;
    await keeper.tick();
    expect(homeCalls(m)).toBe(6);
    // past the first answers' fresh time, inside the refreshed ones'
    clock.t += AHEAD;
    const hold = await own.acquire("first", 1_000);
    expect(hold).not.toBeNull();
    try {
      clearHomeKept();
      const asked = asks;
      const page = await fetchTilesFromApi("en", { cache, keeper, timeoutMs: 400, fuel: false });
      expect(asks - asked, "the view asked the limiter for no permit").toBe(0);
      for (const id of EMBEDDED_TILES) if (id !== "fuel") expect(page[id].fetched, id).toBe("ok");
      expect(homeCalls(m), "no home read reached the API").toBe(6);
    } finally {
      hold?.();
    }
  });

  it("a visitor never joins the keeper's ask while the copy is fresh: with every permit held and a look in flight, the copy answers at once", async () => {
    const own = createApiLimiter(1);
    const { cache, clock, keeper } = siteOf({ limiter: own });
    keeper.watch("en", NOW_NEEDS, 2_000);
    await keeper.tick();
    clock.t += FRESH - AHEAD / 2;
    const hold = await own.acquire("first", 1_000);
    expect(hold).not.toBeNull();
    let looked = false;
    const look = keeper.tick().then(() => {
      looked = true;
    });
    try {
      // the look's asks wait at the limiter; the visitor's read does not wait on them
      const t0 = performance.now();
      const a = await cache.get("/v1/germany" as never, undefined, { apiLang: "en", timeoutMs: 2_000 });
      expect(a.state).toBe("fresh");
      expect(performance.now() - t0).toBeLessThan(200);
      expect(looked, "the look is still waiting for a permit").toBe(false);
    } finally {
      hold?.();
    }
    await look;
  });

  it("keeps the API's freshness: when the API does not answer, the reads go stale, then to error after maxStaleMs", async () => {
    let isDown = false;
    const { cache, clock, keeper } = siteOf({ down: () => isDown });
    keeper.watch("en", NOW_NEEDS, 2_000);
    await keeper.tick();
    isDown = true;
    clock.t += FRESH + 1_000;
    await keeper.tick();
    const stale = await cache.get("/v1/germany" as never, undefined, { apiLang: "en", timeoutMs: 2_000 });
    expect(stale.state).toBe("stale");
    clock.t += DEFAULT_RULE.maxStaleMs;
    await keeper.tick();
    expect(await readNational(cache, "en", { timeoutMs: 2_000 })).toBeNull();
    expect(await readNow(cache, "en", NOW_NEEDS, { timeoutMs: 2_000 })).toBeNull();
  });

  it("backs off while the API is down: at most one ask per fresh time per key once its copy is not fresh", async () => {
    let isDown = false;
    const { m, clock, keeper } = siteOf({ down: () => isDown });
    keeper.watch("en", NOW_NEEDS, 2_000);
    await keeper.tick();
    isDown = true;
    // past the copies' fresh time: from here no copy is fresh
    clock.t += FRESH + 1;
    const start = homeCalls(m);
    const minutes = 3;
    for (let t = 0; t < (minutes * 60_000) / (AHEAD / 2); t++) {
      await keeper.tick();
      clock.t += AHEAD / 2;
    }
    const perKey = (homeCalls(m) - start) / 3;
    // one ask per fresh time, the first at once: 180 s / 30 s = 6
    expect(perKey).toBeLessThanOrEqual((minutes * 60_000) / FRESH);
    expect(perKey).toBeGreaterThanOrEqual((minutes * 60_000) / FRESH - 1);
    // the API back: the next ask past the back-off is fresh again, and the looks return to the steady state
    isDown = false;
    clock.t += FRESH;
    const before = homeCalls(m);
    await keeper.tick();
    const back = homeCalls(m);
    expect(back - before, "past the back-off each of the 3 keys is asked again").toBe(3);
    await keeper.tick();
    expect(homeCalls(m), "a fresh copy again: no ask at the next look").toBe(back);
  });

  it("one look at a time: a tick while one runs is that look", async () => {
    const { m, keeper } = siteOf();
    keeper.watch("en", NOW_NEEDS, 2_000);
    keeper.watch("fr", NOW_NEEDS, 2_000);
    expect(keeper.kept()).toHaveLength(2);
    const a = keeper.tick();
    const b = keeper.tick();
    expect(b).toBe(a);
    await Promise.all([a, b]);
    expect(keeper.rounds()).toBe(1);
    // the two shared reads once, `/v1/germany/now` once for each language
    expect(homeCalls(m)).toBe(4);
  });
});

/**
 * The fuel page's national board (owner 2026-12-11, FB8 amended): held only as the API's answer says, from its
 * generation (max-age minus Age), the one latest copy, refreshed ahead of its end by the keeper; under no-store (the
 * API today) nothing is held and the keeper asks nothing.
 */
describe("the fuel board, held only as the API's answer says", () => {
  // the fuel board's own fixture (`fixtures/fuel-board.json`), whose ruling lines let the page render it
  const BOARD = structuredClone(FIXTURE) as { data: unknown; meta: Record<string, unknown> };
  /** A site cache whose `/v1/fuel/board` answers with `headers()` (body: `body()`), its calls counted; the rest the mock. */
  function boardSite(headers: () => Readonly<Record<string, string>>, body: () => unknown = () => BOARD) {
    const m = createApiMock();
    let boardCalls = 0;
    const fetchImpl: ApiFetch = async (url, init) => {
      if (new URL(url).pathname !== FUEL_BOARD_PATH) return m.fetch(url, init);
      boardCalls++;
      return new Response(JSON.stringify(body()), { status: 200, headers: { "content-type": "application/json", ...headers() } });
    };
    const clock = { t: Date.parse("2026-12-11T09:00:00Z") };
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl, env: {}, budgetBytes: BUDGET, now: () => clock.t, pinPercent: PIN_PERCENT });
    const keeper = createNationalKeeper(cache, { timer: false, aheadMs: AHEAD, now: () => clock.t, forgetMs: 10 * DEFAULT_RULE.maxStaleMs });
    keepers.push(keeper);
    return { cache, clock, keeper, calls: () => boardCalls };
  }
  const view = (cache: ApiCache, keeper: NationalKeeper | null, lang: "de" | "en" | "tr" = "de") => fuelBoardFromApi(cache, lang, { timeoutMs: 2_000, keeper });
  const held = (cache: ApiCache) => cache.holds(FUEL_BOARD_PATH, undefined, {});

  it("reads the hold from the headers: max-age minus Age; none for no-store, no max-age or an Age at its max-age", () => {
    expect(answerHoldMs("private, max-age=60", "20")).toBe(40_000);
    expect(answerHoldMs("private, max-age=60", null)).toBe(60_000);
    expect(answerHoldMs("private, no-store", null)).toBeNull();
    expect(answerHoldMs("private", null)).toBeNull();
    expect(answerHoldMs(null, null)).toBeNull();
    expect(answerHoldMs("private, max-age=60", "60")).toBeNull();
    expect(answerHoldMs("private, max-age=60", "61")).toBeNull();
    expect(answerHoldMs("private, max-age=60", "soon"), "an Age that is no number of seconds: not held").toBeNull();
    expect(cacheClassOf(FUEL_BOARD_PATH)).toBe("answer");
    expect(cacheClassOf("/v1/fuel/national"), "the home's fuel figures stay never kept").toBe("never");
  });

  it("no-store, as the API answers today: nothing held, every view reads, the keeper asks nothing", async () => {
    const { cache, clock, keeper, calls } = boardSite(() => ({ "cache-control": "private, no-store" }));
    expect(await view(cache, keeper)).toContain('id="tile-fuel"');
    expect(held(cache)).toBe(false);
    expect(await view(cache, keeper)).toContain('id="tile-fuel"');
    expect(calls(), "each view asked").toBe(2);
    for (let i = 0; i < 4; i++) {
      clock.t += AHEAD / 2;
      await keeper.tick();
    }
    expect(calls(), "the keeper asked nothing").toBe(2);
  });

  it("the hold ends at max-age minus Age, never later; the held copy is the API's answer unchanged", async () => {
    const { cache, clock, calls } = boardSite(() => ({ "cache-control": "private, max-age=60", age: "20" }));
    const first = await view(cache, null);
    const t0 = clock.t;
    expect(calls()).toBe(1);
    clock.t = t0 + 40_000;
    expect(await view(cache, null), "the same board, its rows' times and current as they came").toBe(first);
    const env = await cache.get<unknown>(FUEL_BOARD_PATH, undefined, { timeoutMs: 2_000 });
    expect(env.state === "fresh" ? env.envelope : null, "generatedAt, observedAt and current unchanged").toEqual(BOARD);
    expect(calls(), "held through max-age minus Age").toBe(1);
    clock.t = t0 + 40_001;
    expect(held(cache)).toBe(false);
    await view(cache, null);
    expect(calls(), "past it, asked again: never N on top").toBe(2);
  });

  it("one copy for every language, the newest replacing the old; a later no-store ends it", async () => {
    let n = 0;
    let cc = "private, max-age=60";
    const { cache, clock, calls } = boardSite(
      () => ({ "cache-control": cc }),
      () => ({ ...BOARD, meta: { ...BOARD.meta, generatedAt: `2026-12-11T09:0${String(n++)}:00Z` } }),
    );
    const generatedAt = async (): Promise<unknown> => {
      const a = await cache.get<unknown>(FUEL_BOARD_PATH, undefined, { timeoutMs: 2_000 });
      return a.state === "fresh" ? a.envelope.meta?.["generatedAt"] : null;
    };
    for (const lang of ["de", "en", "tr"] as const) await view(cache, null, lang);
    expect(calls(), "one read for de, en and tr").toBe(1);
    expect(cache.stats().entries, "one copy").toBe(1);
    clock.t += 61_000;
    await view(cache, null, "en");
    expect(await generatedAt(), "the newer answer replaced the old").toBe("2026-12-11T09:01:00Z");
    expect(cache.stats().entries, "still one copy").toBe(1);
    cc = "private, no-store";
    clock.t += 61_000;
    await view(cache, null);
    expect(held(cache), "a no-store answer ends the held copy").toBe(false);
    expect(cache.stats().entries).toBe(0);
  });

  it("the keeper refreshes a held copy ahead of its end; a view meanwhile gets the held copy", async () => {
    const { cache, clock, keeper, calls } = boardSite(() => ({ "cache-control": "private, max-age=60", age: "0" }));
    await view(cache, keeper);
    expect(keeper.kept()).toContain(`held|${FUEL_BOARD_PATH}`);
    const t0 = clock.t;
    clock.t = t0 + 60_000 - AHEAD - 1;
    await keeper.tick();
    expect(calls(), "more than the ahead time left: not asked").toBe(1);
    clock.t = t0 + 60_000 - AHEAD + 1;
    await keeper.tick();
    expect(calls(), "within the ahead time: asked once").toBe(2);
    clock.t = t0 + 60_000 + 30_000;
    expect(held(cache), "the refreshed copy holds past the first one's end").toBe(true);
    await view(cache, keeper);
    expect(calls(), "the view read the held copy").toBe(2);
    expect(cache.stats().pinned, "the board's one key pinned").toBe(1);
  });
});
