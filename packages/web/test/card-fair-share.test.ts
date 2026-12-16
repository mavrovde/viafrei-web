/**
 * The card lane's fair share (`createApiLimiter`, `WEB_API_CARD_FAIR_SHARE`). Prod 2026-12-09 (web 0.11.3): nearly
 * every degraded charging view had `problems.limiter: 1` and took its whole budget (p50 1.81 s of 2 s, the budget less
 * `LIMITER_MIN_START_MS`): its one card read, the bundled cards, read last with what was left of the page's deadline,
 * queued first in, first out behind the card bursts of station pages (each its own ten reads and its bundle at once)
 * and was failed by the limiter at its deadline. Under the fair share the queued card read of the page holding the
 * fewest card permits starts first, so a page of one card read waits for permits, not for another page's burst.
 */
import { describe, expect, it } from "vitest";
import { createApiLimiter, API_CARD_FAIR_SHARE, createApiCache, SITE_CACHE_RULES } from "../src/api/cache.js";
import { apiProblemsNow, apiRequestNow, withApiProblems } from "../src/lib/api-problems.js";
import { SETTING_SPECS } from "../src/lib/settings.js";
import { PLACE_CARDS_BUNDLE_PERMITS } from "../src/blocks/place-cards.js";
import type { ApiFetch } from "../src/api/client.js";
import { API_BASE } from "./api-mock.js";

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/**
 * One station page's burst and one charging page's bundle on a limiter of 8; the order the queued card reads start in.
 * Strictly first in, first out past a head that does not fit unless `wideBypassMs` is given (`WEB_LIMITER_WIDE_BYPASS_MS`).
 */
async function burstThenBundle(fairShare: boolean, wideBypassMs = 0): Promise<readonly string[]> {
  const station = {};
  const charging = {};
  let page: object = station;
  const l = createApiLimiter(8, { fairShare, ownerOf: () => page, wideBypassMs });
  const order: string[] = [];
  // the station page holds all 8 permits and has its further reads queued: eight more single reads and its bundle
  const running = await Promise.all(Array.from({ length: 8 }, () => l.acquire("card", 5_000)));
  const queued = [
    ...Array.from({ length: 8 }, (_, i) => l.acquire("card", 5_000).then((r) => (order.push(`station${String(i)}`), r?.(), r))),
    l.acquire("card", 5_000, PLACE_CARDS_BUNDLE_PERMITS).then((r) => (order.push("stationBundle"), r?.(), r)),
  ];
  // then a charging page asks its one card read, the bundle
  page = charging;
  const bundle = l.acquire("card", 5_000, PLACE_CARDS_BUNDLE_PERMITS).then((r) => (order.push("chargingBundle"), r?.(), r));
  await sleep(0);
  expect(order).toEqual([]);
  // the station page's running reads answer one by one; each read that starts answers at once (its release in its then)
  for (const r of running) {
    r!();
    await sleep(0);
  }
  const grants = await Promise.all([...queued, bundle]);
  expect(grants.every((g) => g !== null)).toBe(true);
  for (let i = 0; i < 20 && l.stats().inFlight > 0; i++) await sleep(0);
  expect(l.stats()).toEqual({ max: 8, inFlight: 0, background: 0, queued: 0 });
  // every queued read started once: the station page's eight and its bundle, and the charging bundle
  expect(order).toHaveLength(10);
  return order;
}

describe("the card lane's fair share", () => {
  it("is a validated setting, on by default", () => {
    expect(SETTING_SPECS.apiCardFairShare).toMatchObject({ env: "WEB_API_CARD_FAIR_SHARE", def: 1, min: 0, max: 1 });
    expect(API_CARD_FAIR_SHARE).toBe(true);
  });

  it("a charging page's one bundle starts once its permits are free, not after a station page's whole burst", async () => {
    const order = await burstThenBundle(true);
    // four permits free: the charging page holds none, the station page four: the charging bundle is the head
    expect(order[0]).toBe("chargingBundle");
    // the station page's own reads keep their order
    expect(order.filter((x) => x !== "chargingBundle")).toEqual([...Array.from({ length: 8 }, (_, i) => `station${String(i)}`), "stationBundle"]);
  });

  it("off (the rollback): first in, first out, the charging bundle last", async () => {
    expect(await burstThenBundle(false)).toEqual([...Array.from({ length: 8 }, (_, i) => `station${String(i)}`), "stationBundle", "chargingBundle"]);
  });

  it("reads outside any request share one page: among themselves first in, first out", async () => {
    const l = createApiLimiter(1, { fairShare: true, ownerOf: () => undefined });
    const order: number[] = [];
    const held = await l.acquire("card", 1_000);
    const reads = [1, 2, 3].map((n) => l.acquire("card", 1_000).then((r) => (order.push(n), r!(), r)));
    held!();
    await Promise.all(reads);
    expect(order).toEqual([1, 2, 3]);
  });

  it("reads outside any request are charged what they hold: a queued one does not pass a page holding fewer", async () => {
    const page = {};
    let now: object | undefined;
    const l = createApiLimiter(5, { fairShare: true, ownerOf: () => now });
    // three permits held outside any request, two by the page: the limiter is full
    now = undefined;
    const outside = await Promise.all([l.acquire("card", 1_000), l.acquire("card", 1_000), l.acquire("card", 1_000)]);
    now = page;
    const pages = await Promise.all([l.acquire("card", 1_000), l.acquire("card", 1_000)]);
    const order: string[] = [];
    // the read outside a request queues first, the page's after it
    now = undefined;
    const late = l.acquire("card", 1_000).then((r) => (order.push("outside"), r));
    now = page;
    const mine = l.acquire("card", 1_000).then((r) => (order.push("page"), r));
    await sleep(0);
    expect(order).toEqual([]);
    // one permit free: the page holds one, the reads outside a request three: the page's read starts
    pages[0]!();
    await sleep(0);
    expect(order).toEqual(["page"]);
    // another free: now the page holds two (its queued read started), the reads outside three, and theirs is the only one queued
    pages[1]!();
    await sleep(0);
    expect(order).toEqual(["page", "outside"]);
    for (const r of [...outside, await mine, await late]) r!();
    expect(l.stats()).toEqual({ max: 5, inFlight: 0, background: 0, queued: 0 });
  });

  it("a later read of a page holding none passes a blocked head: a station bundle waiting for 4 permits while 1 is free", async () => {
    const station = {};
    const charging = {};
    let now: object = station;
    const l = createApiLimiter(8, { fairShare: true, ownerOf: () => now });
    const order: string[] = [];
    // the station page holds 7 card permits, one is free; its bundle queues at the head and waits for 4
    const running = await Promise.all(Array.from({ length: 7 }, () => l.acquire("card", 1_000)));
    const bundle = l.acquire("card", 1_000, PLACE_CARDS_BUNDLE_PERMITS).then((r) => (order.push("stationBundle"), r));
    await sleep(0);
    expect(l.stats()).toMatchObject({ inFlight: 7, queued: 1 });
    // a one-permit read of a page holding none starts at once in the free permit (it is queued, then started on its push)
    now = charging;
    const one = l.acquire("card", 1_000).then((r) => (order.push("charging"), r));
    await sleep(0);
    expect(order).toEqual(["charging"]);
    expect(l.stats()).toMatchObject({ inFlight: 8, queued: 1 });
    // the bundle's wait ends once its permits are free
    (await one)!();
    for (const r of running.slice(0, 3)) r!();
    const b = await bundle;
    expect(order).toEqual(["charging", "stationBundle"]);
    for (const r of [b, ...running.slice(3)]) r!();
    expect(l.stats()).toEqual({ max: 8, inFlight: 0, background: 0, queued: 0 });
  });

  it("the page is the request (`apiRequestNow`): through a cache, a charging page's bundle is not failed behind a station page's burst", async () => {
    // reads answer after 120 ms; the charging page's bundle has 600 ms: behind the burst (8 running, 32 queued, its
    // bundle) first in, first out it would start after about 600 ms, and the limiter fails it
    const answer = (): ReturnType<ApiFetch> => sleep(120).then(() => ({ status: 200, headers: { get: (n: string) => (n === "content-type" ? "application/json" : null) }, json: () => Promise.resolve({ data: [], meta: {} }) }));
    const run = async (fairShare: boolean) => {
      const limiter = createApiLimiter(8, { fairShare });
      const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: answer, env: {}, rules: SITE_CACHE_RULES, limiter });
      const burst = withApiProblems(async () => {
        await Promise.all([
          ...Array.from({ length: 40 }, (_, i) => cache.get("/v1/road-conditions", { at: `50.${String(i)},6.9`, radius_m: 600, limit: 20 }, { apiLang: "de", timeoutMs: 2_000 })),
          cache.get("/v1/place-cards", { at: "50.9,6.9" }, { apiLang: "de", timeoutMs: 2_000, permits: PLACE_CARDS_BUNDLE_PERMITS }),
        ]);
      });
      await sleep(0);
      const charging = await withApiProblems(async () => {
        expect(apiRequestNow()).toBeDefined();
        const r = await cache.get("/v1/place-cards", { at: "48.1,11.5" }, { apiLang: "de", timeoutMs: 600, permits: PLACE_CARDS_BUNDLE_PERMITS });
        return { state: r.state, problems: apiProblemsNow() };
      });
      await burst;
      return charging;
    };
    expect(await run(true)).toEqual({ state: "fresh", problems: undefined });
    expect(await run(false)).toMatchObject({ state: "error", problems: { limiter: 1, limiter_in_flight: 8 } });
  }, 10_000);
});
