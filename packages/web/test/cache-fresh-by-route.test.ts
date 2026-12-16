/**
 * Prod 2026-12-16: the live blocks a page reads most were all held for the default 30 s, whatever their data's own
 * change rate. Each now has a fresh time of its own, a validated setting set from the measured change rates of its
 * data (docs/settings.md): the parking occupancy and charging status lists, a motorway's conditions, and the bundled
 * place cards, whose own max-age still rules below the setting and whose no-store answer keeps the default's.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApiCache, DEFAULT_RULE, SITE_CACHE_RULES } from "../src/api/cache.js";
import type { ApiFetch, ApiGetPath, ApiResponse } from "../src/api/client.js";
import { readSettings, SETTING_SPECS, SETTINGS } from "../src/lib/settings.js";

const BASE = "http://api.test";
const json = (body: unknown, cc: string | null = null): ApiResponse => ({
  status: 200,
  headers: { get: (n: string) => (n === "content-type" ? "application/json" : n === "cache-control" ? cc : null) },
  json: () => Promise.resolve(structuredClone(body)),
});

describe("the live routes' fresh times", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("each live route is held for its own settings, each its own: set on prod without a release", async () => {
    // every key set apart, so a rule reading another's setting is caught
    const env: Record<string, string> = {
      WEB_PARKING_FRESH_MS: "121000", WEB_PARKING_MAX_STALE_MS: "601000",
      WEB_CHARGING_FRESH_MS: "122000", WEB_CHARGING_MAX_STALE_MS: "602000",
      WEB_CONDITIONS_FRESH_MS: "123000", WEB_CONDITIONS_MAX_STALE_MS: "603000",
      WEB_PLACE_CARDS_FRESH_MS: "124000", WEB_PLACE_CARDS_MAX_STALE_MS: "604000", WEB_PLACE_CARDS_BARE_FRESH_MS: "31000",
      WEB_SITE_LISTS_FRESH_MS: "3601000", WEB_SITE_LISTS_MAX_STALE_MS: "21601000",
    };
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
    vi.resetModules();
    const rules = (await import("../src/api/cache.js")).SITE_CACHE_RULES;
    const own: readonly (readonly [ApiGetPath, number, number])[] = [
      ["/v1/parking-options", 121_000, 601_000],
      ["/v1/motorways/{road}/parking-options", 121_000, 601_000],
      ["/v1/charging-options", 122_000, 602_000],
      ["/v1/motorways/{road}/charging", 122_000, 602_000],
      ["/v1/motorways/{road}/conditions", 123_000, 603_000],
      ["/v1/motorways/{road}/car-parks", 3_601_000, 21_601_000],
    ];
    // a motorway's conditions keep their evicted copy on the stale shelf (`keepStale`); the times are the settings'
    const shelved = new Set<string>(["/v1/motorways/{road}/conditions"]);
    for (const [path, fresh, stale] of own) expect(rules[path], path).toEqual({ freshMs: fresh, maxStaleMs: stale, ...(shelved.has(path) ? { keepStale: true } : {}) });
    expect(rules["/v1/place-cards"]).toMatchObject({ freshMs: 124_000, maxStaleMs: 604_000, bareFreshMs: 31_000, honourCacheControl: true });
  });

  it("by default: the stale times the default rule's, the bare bundle the default fresh time", () => {
    for (const p of ["/v1/parking-options", "/v1/charging-options", "/v1/motorways/{road}/conditions"] as const) expect(SITE_CACHE_RULES[p]?.maxStaleMs, p).toBe(DEFAULT_RULE.maxStaleMs);
    expect(SITE_CACHE_RULES["/v1/place-cards"]).toMatchObject({ maxStaleMs: DEFAULT_RULE.maxStaleMs, bareFreshMs: DEFAULT_RULE.freshMs });
    expect(SITE_CACHE_RULES["/v1/motorways/{road}/car-parks"]).toEqual({ freshMs: 3_600_000, maxStaleMs: 21_600_000 });
  });

  it("the settings: two minutes by default, from the measured change rates, never past the route's own stale time", () => {
    const pairs = [["parkingFreshMs", "parkingMaxStaleMs"], ["chargingFreshMs", "chargingMaxStaleMs"], ["conditionsFreshMs", "conditionsMaxStaleMs"], ["placeCardsFreshMs", "placeCardsMaxStaleMs"]] as const;
    for (const [k, stale] of pairs) {
      expect(SETTING_SPECS[k]).toMatchObject({ def: 120_000, min: 12_000, max: 1_200_000, kind: "int" });
      expect(SETTING_SPECS[stale]).toMatchObject({ def: 600_000, min: 60_000, max: 6_000_000, kind: "int" });
      const env = SETTING_SPECS[k].env;
      const staleEnv = SETTING_SPECS[stale].env;
      expect(readSettings({ [env]: "300000" })[k]).toBe(300_000);
      // longer than the route's stale time: refused, naming both
      expect(() => readSettings({ [env]: "900000" })).toThrow(new RegExp(`${env} \\(900000\\) must be at most ${staleEnv}`, "u"));
      expect(() => readSettings({ [env]: "900000", [staleEnv]: "900000" })).not.toThrow();
      expect(() => readSettings({ [env]: "11999" })).toThrow(new RegExp(env, "u"));
    }
    expect(() => readSettings({ WEB_PLACE_CARDS_BARE_FRESH_MS: "300000", WEB_PLACE_CARDS_MAX_STALE_MS: "200000" })).toThrow(/WEB_PLACE_CARDS_BARE_FRESH_MS \(300000\) must be at most WEB_PLACE_CARDS_MAX_STALE_MS/u);
    expect(() => readSettings({ WEB_SITE_LISTS_FRESH_MS: "30000000", WEB_SITE_LISTS_MAX_STALE_MS: "20000000" })).toThrow(/WEB_SITE_LISTS_FRESH_MS \(30000000\) must be at most WEB_SITE_LISTS_MAX_STALE_MS/u);
  });

  it("a site cache holds a parking answer for its fresh time and asks again after it", async () => {
    let t = 0;
    let calls = 0;
    const fetchImpl: ApiFetch = () => (calls++, Promise.resolve(json({ data: [], meta: {} })));
    const cache = createApiCache({ baseUrl: BASE, fetchImpl, env: {}, rules: SITE_CACHE_RULES, now: () => t });
    await cache.get("/v1/motorways/{road}/parking-options", { road: "A44" }, {});
    t = SETTINGS.parkingFreshMs;
    expect(await cache.get("/v1/motorways/{road}/parking-options", { road: "A44" }, {})).toMatchObject({ state: "fresh", ageMs: SETTINGS.parkingFreshMs });
    expect(calls).toBe(1);
    t += 1;
    await cache.get("/v1/motorways/{road}/parking-options", { road: "A44" }, {});
    expect(calls).toBe(2);
  });

  it("the bundled place cards: their max-age up to the setting; with none, the default's fresh time", async () => {
    const bundle = { data: { parking: { status: 200, answer: { data: [], meta: {} } } }, meta: {} };
    const run = async (cc: string, heldMs: number): Promise<void> => {
      let t = 0;
      let calls = 0;
      const fetchImpl: ApiFetch = () => (calls++, Promise.resolve(json(bundle, cc)));
      const cache = createApiCache({ baseUrl: BASE, fetchImpl, env: {}, rules: SITE_CACHE_RULES, now: () => t });
      await cache.get("/v1/place-cards", { at: "1,1" } as never, {});
      t = heldMs;
      await cache.get("/v1/place-cards", { at: "1,1" } as never, {});
      expect(calls, `${cc} held ${String(heldMs)}`).toBe(1);
      t = heldMs + 1;
      await cache.get("/v1/place-cards", { at: "1,1" } as never, {});
      expect(calls, `${cc} asked after ${String(heldMs)}`).toBe(2);
    };
    // a long max-age: the setting caps it
    await run("private, max-age=600", SETTINGS.placeCardsFreshMs);
    // a short one rules below it
    await run("private, max-age=45", 45_000);
    // no-store, kept for the card that answered: the default fresh time, never the setting's
    await run("no-store", DEFAULT_RULE.freshMs);
  });

  it("a rule's bare fresh time must lie within its stale time", () => {
    const fetchImpl: ApiFetch = () => Promise.resolve(json({ data: [], meta: {} }));
    expect(() => createApiCache({ baseUrl: BASE, fetchImpl, env: {}, rules: { "/v1/place-cards": { freshMs: 10, maxStaleMs: 100, bareFreshMs: 101 } } })).toThrow(/the rule of \/v1\/place-cards/u);
    expect(() => createApiCache({ baseUrl: BASE, fetchImpl, env: {}, rules: { "/v1/place-cards": { freshMs: 10, maxStaleMs: 100, bareFreshMs: -1 } } })).toThrow(/the rule of \/v1\/place-cards/u);
    expect(() => createApiCache({ baseUrl: BASE, fetchImpl, env: {}, rules: { "/v1/place-cards": { freshMs: 10, maxStaleMs: 100, bareFreshMs: 100 } } })).not.toThrow();
  });
});
