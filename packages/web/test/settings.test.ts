/**
 * The site's operational settings (`src/lib/settings.ts`): each one's default, an override, its refusal, the
 * cross-checks, `readEnv` refusing at boot, the modules reading them, and `docs/settings.md` equal to the table.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { HEADERS_TIMEOUT_MS, KEEP_ALIVE_TIMEOUT_MS, UPSTREAM_IDLE_MS } from "@viafrei/design/http-idle";
import { API_MAX_IN_FLIGHT, API_MAX_IN_FLIGHT_ENV, BACKGROUND_MAX_IN_FLIGHT, DEFAULT_RULE, ESSENTIAL_MIN_ATTEMPT_MS, ESSENTIAL_RETRIES, ESSENTIAL_RETRY_PAUSE_MS, LIMITER_MIN_START_MS, SITE_CACHE_RULES } from "../src/api/cache.js";
import { HEAP_HEADROOM_FRACTION, HEAP_SHARES } from "../src/lib/heap-budget.js";
import { DEFAULT_PLACE_TIMEOUT_MS, DEFAULT_TILE_TIMEOUT_MS, MAX_PLACE_TIMEOUT_MS, MIN_READ_TIMEOUT_MS, readEnv } from "../src/lib/env.js";
import { ISLAND_HOLD_MS, ISLAND_SETTLE_MS, islandScript } from "../src/location/island.js";
import { HEAP_SHARE_KEYS, READ_DEADLINES, readSettings, SETTING_DEFAULTS, SETTING_SPECS, SETTINGS, type SettingKey } from "../src/lib/settings.js";
import { SEARCH_HELD_RULE, SEARCH_HELD_TIMEOUT_MS } from "../src/features/search/limits.js";
import { CATALOGUE_RULE, SITEMAP_API_TIMEOUT_MS } from "../src/lib/sitemap-api.js";
import { LIVE_MAX_FRACTION } from "../scripts/place-heap-load.js";
import { cellHalfDiagonalM } from "../src/lib/settings.js";
import { placeRefreshSeconds, STATION_REFRESH_SECONDS } from "../src/lib/card-hooks.js";
import { cardRefreshScript, STATION_CARD_PUBLIC } from "../src/lib/card-refresh.js";
import { cardPagerScript, DEPARTURES_STEP_SIZE } from "../src/lib/card-more.js";
import { UNAVAILABLE_RETRY_AFTER_S } from "../src/lib/degraded.js";
import { SITEMAP_RETRY_AFTER_S } from "../src/lib/sitemap-held.js";
import { XML_HEADERS } from "../src/site/sitemaps.js";
import { DISCOVERY_CACHE, JSON_HEADERS, TEXT_HEADERS } from "../src/site/discovery.js";
import { LORRY_CELL_DEG, LORRY_CELL_LIMIT, LORRY_CELL_MARGIN_M } from "../src/features/place/lorry-read.js";
import { motorwayReachM } from "../src/features/place/neighbours.js";
import { SPEED_CELL_DEG, SPEED_CELL_MARGIN_M } from "../src/features/place/speed-read.js";
import { FUEL_NEAR_RADIUS_M, FUEL_OUTER_RADIUS_M } from "../src/blocks/place-fuel.js";
import { CHARGING_CARD_LIMIT, CHARGING_CARD_RADIUS_M } from "../src/features/place/rules.js";
import { ADDRESS_SUGGEST_LIMIT, DISTRICT_ASK_LIMIT, DISTRICT_SUGGEST_LIMIT, PLACE_SUGGEST_LIMIT, POI_SUGGEST_LIMIT, RESULTS_PER_PAGE, SUGGEST_PER_KIND } from "../src/features/search/limits.js";
import { SID_MAX_IDS } from "../src/lib/sid.js";
import { STREETS_BYTES_OVERVIEW, STREETS_BYTES_ZOOMED } from "../src/features/map/streets.js";
import { AROUND_DEFAULT_KM } from "../src/lib/motorway-around.js";
import { STATION_NEAR_M } from "../src/features/station/rules.js";
import { CHALLENGE_MAX_BODY_BYTES, challengePage, POW_BATCH } from "../src/overload/challenge.js";
import { freshAgesScript } from "../src/lib/motorway-filter.js";
import { INLINE_SCRIPTS } from "../src/lib/inline-scripts.js";
import { ISLAND_SOURCE } from "./script-source.js";

const KEYS = Object.keys(SETTING_SPECS) as SettingKey[];
/** A valid value other than the default, within the range and the cross-checks. */
const otherOf = (k: SettingKey): string => {
  const s = SETTING_SPECS[k];
  // the heap shares together sit at the headroom the old space keeps: one hundredth less keeps them within it
  const atHeadroom = (HEAP_SHARE_KEYS as readonly SettingKey[]).includes(k) || k === "heapHeadroomFraction";
  if (s.kind === "frac") return String(Math.round((s.def + (atHeadroom ? -0.01 : 0.01)) * 100) / 100);
  // the tile and place deadlines sit at the ceiling: one lower keeps them under it
  if (k === "tileTimeoutMs" || k === "placeTimeoutMs") return String(s.def - 1);
  // the bundle's permits sit at the calls in flight: one fewer keeps them within it
  if (k === "placeCardsBundlePermits") return String(s.def - 1);
  // the trip window sits at the 429's Retry-After (10 s = 10 000 ms): one lower keeps it within it
  if (k === "tripWindowMs") return String(s.def - 1);
  // these sit at a bound of another setting: one lower keeps them within it (the whole list within a crawler's page,
  // the outer fuel ring within the API's 10 km for 25 rows, a cell within its margin)
  if (k === "motorwayWholeListBudgetMs" || k === "fuelOuterRadiusM" || k === "speedCellMillideg" || k === "lorryCellMillideg") return String(s.def - 1);
  return String(s.def + 1 <= s.max ? s.def + 1 : s.def - 1);
};
const env = (k: SettingKey, v: string): Record<string, string> => ({ [SETTING_SPECS[k].env]: v });
/** The start floor at `floor`, every API read deadline above it (its default, or one more than the floor). */
const floorAt = (floor: number): Record<string, string> => ({
  ...env("limiterMinStartMs", String(floor)),
  ...env("limiterLateStartMs", String(Math.min(SETTING_DEFAULTS.limiterLateStartMs, floor - 1))),
  ...Object.fromEntries(READ_DEADLINES.map((d) => [SETTING_SPECS[d].env, String(Math.max(SETTING_DEFAULTS[d], floor + 1))])),
});

describe("each setting", () => {
  it("is unique by variable, its default within its range, and the process's value is the default (no variable set)", () => {
    expect(new Set(KEYS.map((k) => SETTING_SPECS[k].env)).size).toBe(KEYS.length);
    for (const k of KEYS) {
      const s = SETTING_SPECS[k];
      expect(s.def, k).toBeGreaterThanOrEqual(s.min);
      expect(s.def, k).toBeLessThanOrEqual(s.max);
      expect(s.doc.length, k).toBeGreaterThan(10);
    }
    expect(readSettings({})).toEqual(SETTING_DEFAULTS);
    expect(SETTINGS).toEqual(SETTING_DEFAULTS);
  });

  it.each(KEYS)("%s: an override is read, and a value out of range or not a number is refused naming its variable", (k) => {
    const s = SETTING_SPECS[k];
    const v = otherOf(k);
    expect(readSettings(env(k, ` ${v} `))[k]).toBe(Number(v));
    const below = s.kind === "frac" ? String(s.min / 2) : String(s.min - 1);
    const above = s.kind === "frac" ? (s.max < 1 ? String(Math.round((s.max + 0.05) * 100) / 100) : "1.5") : String(s.max + 1);
    const bad = s.kind === "frac" ? ["0", below, above, "-0.1", "half"] : [above, "-1", "2.5", "soon", ...(s.min > 0 ? [below] : [])];
    for (const b of bad) expect(() => readSettings(env(k, b)), `${k}=${b}`).toThrow(new RegExp(`^${s.env} must be`, "u"));
  });
});

// the settings whose default 0 is today's behaviour (off): their bound is named, as no tenfold of 0 is one. The stale
// shelf at most 128 MiB (a third of a 384 MiB old space), the timing line a switch, its minimum at most a minute, the
// late hold's gate (LCP 3) every late-sheet page type's bit, a phone's own first page (0: the desktop's) a motorway card's page
const OFF_BY_DEFAULT_MAX: Partial<Record<SettingKey, number>> = { apiCacheStaleShelfBytes: 134_217_728, apiOwnLanguage: 1, pageTimingLine: 1, pageTimingMinMs: 60_000, lateHoldGatePages: 63, foldCardRowsPhone: 12 };

describe("the ranges are plausible", () => {
  it("about a tenth to ten times each default (a fraction at most 1), or the bound named for it", () => {
    for (const k of KEYS) {
      const s = SETTING_SPECS[k];
      // the reviewer's named bounds: the trip at most 100 in 10 minutes (the crawler verdicts' bounds left with the verifier, #55)
      const named: Partial<Record<SettingKey, number>> = { tripLimit: 100, tripWindowMs: 600_000, overShareRetryAfterS: 600, ...OFF_BY_DEFAULT_MAX };
      expect(s.max, k).toBeLessThanOrEqual(s.kind === "frac" ? 1 : (named[k] ?? s.def * 10));
      // the named lower bound: the limiter's wide bypass at 0 is strictly first in, first out (the rollback)
      // and the late hold's gate is a sum of page-type bits, 0 the rollback (every type lifts on the sheet alone)
      const namedMin: Partial<Record<SettingKey, number>> = { limiterWideBypassMs: 0, lateHoldGatePages: 0 };
      expect(s.min, k).toBeGreaterThanOrEqual(s.kind === "frac" ? s.def / 10 - 1e-9 : (namedMin[k] ?? Math.floor(s.def / 10)));
    }
  });

  it.each([
    ["powBits", 10, 20], ["passMaxUses", 60, 6_000], ["passMaxAgeS", 4_320, 86_400], ["challengeTtlS", 60, 3_600],
    ["tripLimit", 1, 100], ["tripWindowMs", 1_000, 600_000], ["overShareRetryAfterS", 1, 600],
    ["passMemoryMax", 5_000, 500_000], ["tripMaxClients", 2_000, 200_000], ["fuelStationsRead", 3, 25],
    // the whole list ends at 9 s at the latest, under the edge's 12 s proxy timeout with the reads after it
    ["motorwayWholeListBudgetMs", 2_000, 9_000],
    // the API's most for each read parameter (viafrei-api's contract): today's value is that most, a setting can only lower it
    ["departuresStepLimit", 2, 20], ["departuresStepPerStop", 2, 15], ["searchDistrictAskLimit", 1, 10], ["searchPlaceSuggestLimit", 1, 10],
    ["departuresStepRadiusM", 100, 1_000], ["fuelNearRadiusM", 1_000, 25_000], ["fuelOuterRadiusM", 1_000, 25_000], ["aroundDefaultKm", 2, 100],
    ["degradedRefreshS", 3, 50],
    // the late hold's gate: one bit per late-sheet page type (news 1 … station 32), so 0 to all six
    ["lateHoldGatePages", 0, 63],
  ] as const)("%s: %i to %i, the default inside, both edges taken and one past each refused", (k, lo, hi) => {
    const s = SETTING_SPECS[k];
    expect([s.min, s.max]).toEqual([lo, hi]);
    expect(s.def).toBeGreaterThanOrEqual(lo);
    expect(s.def).toBeLessThanOrEqual(hi);
    // the settings an edge would cross: moved with it, so only the range is judged here
    const clamp = (o: SettingKey, v: number): string => String(Math.min(SETTING_SPECS[o].max, Math.max(SETTING_SPECS[o].min, v)));
    const along: Partial<Record<SettingKey, (v: number) => Record<string, string>>> = {
      motorwayWholeListBudgetMs: (v) => env("crawlerPageBudgetMs", clamp("crawlerPageBudgetMs", Math.max(v, SETTING_DEFAULTS.crawlerPageBudgetMs))),
      departuresStepPerStop: (v) => env("departuresStepSize", clamp("departuresStepSize", Math.min(v, SETTING_DEFAULTS.departuresStepSize))),
      searchDistrictAskLimit: (v) => env("searchDistrictSuggestLimit", clamp("searchDistrictSuggestLimit", Math.min(v, SETTING_DEFAULTS.searchDistrictSuggestLimit))),
      fuelNearRadiusM: (v) => ({ ...env("fuelOuterRadiusM", clamp("fuelOuterRadiusM", Math.max(v, SETTING_DEFAULTS.fuelOuterRadiusM))), ...env("fuelStationsRead", "10") }),
      fuelOuterRadiusM: (v) => ({ ...env("fuelNearRadiusM", clamp("fuelNearRadiusM", Math.min(v, SETTING_DEFAULTS.fuelNearRadiusM))), ...env("fuelStationsRead", "10") }),
      tripWindowMs: (v) => env("overShareRetryAfterS", clamp("overShareRetryAfterS", Math.max(Math.ceil(v / 1000), SETTING_DEFAULTS.overShareRetryAfterS))),
      overShareRetryAfterS: (v) => env("tripWindowMs", clamp("tripWindowMs", Math.min(v * 1000, SETTING_DEFAULTS.tripWindowMs))),
      degradedRefreshS: (v) => env("degradedRefreshMaxS", clamp("degradedRefreshMaxS", Math.max(v, SETTING_DEFAULTS.degradedRefreshMaxS))),
    };
    const at = (v: number): Record<string, string> => ({ ...(along[k]?.(v) ?? {}), ...env(k, String(v)) });
    expect(readSettings(at(lo))[k]).toBe(lo);
    expect(readSettings(at(hi))[k]).toBe(hi);
    const refused = new RegExp(`^${s.env} must be an integer between ${String(lo)} and ${String(hi)}`, "u");
    expect(() => readSettings(at(lo - 1))).toThrow(refused);
    expect(() => readSettings(at(hi + 1))).toThrow(refused);
  });
});

describe("the cross-checks", () => {
  it("the 429's Retry-After (s) is at least the trip window (ms): equal is read, one second short or one ms over is refused at start", () => {
    expect(SETTING_DEFAULTS.overShareRetryAfterS * 1000).toBe(SETTING_DEFAULTS.tripWindowMs);
    expect(readSettings({}).overShareRetryAfterS).toBe(10);
    expect(readSettings({ ...env("overShareRetryAfterS", "20"), ...env("tripWindowMs", "20000") }).overShareRetryAfterS).toBe(20);
    expect(readSettings(env("tripWindowMs", "9999")).tripWindowMs).toBe(9999);
    const refused = /^WEB_OVER_SHARE_RETRY_AFTER_S \((\d+) s\) must be at least WEB_TRIP_WINDOW_MS \((\d+) ms\) in seconds/u;
    expect(() => readSettings(env("overShareRetryAfterS", "9"))).toThrow(refused);
    expect(() => readSettings(env("tripWindowMs", "10001"))).toThrow(/^WEB_OVER_SHARE_RETRY_AFTER_S \(10 s\) must be at least WEB_TRIP_WINDOW_MS \(10001 ms\)/u);
    expect(() => readSettings({ ...env("overShareRetryAfterS", "19"), ...env("tripWindowMs", "20000") })).toThrow(refused);
    expect(() => readEnv(env("overShareRetryAfterS", "1"))).toThrow(refused);
  });

  it("every API read deadline above the limiter's start floor", () => {
    for (const k of READ_DEADLINES) {
      const floor = Math.max(SETTING_SPECS[k].min, SETTING_SPECS.limiterMinStartMs.min);
      expect(() => readSettings({ ...floorAt(floor), ...env(k, String(floor)) }), k).toThrow(new RegExp(`${SETTING_SPECS[k].env} .* must be above WEB_LIMITER_MIN_START_MS`, "u"));
    }
  });

  it.each(["searchSuggestDeadlineMs", "searchResultsDeadlineMs", "liveMapReadMs", "roadFactsReadMs", "headerSuggestTimeoutMs", "essentialMinAttemptMs", "placeAsksSsrMs", "placeAsksFillMs", "tileTimeoutMs", "placeTimeoutMs", "sidDeadlineMs", "panelDeadlineMs", "motorwayWholeListBudgetMs", "cardsMinMs", "aroundMinMs"] as const)("%s is one of them: at the start floor it is refused, above it taken", (k) => {
    expect(READ_DEADLINES).toContain(k);
    const v = Math.max(SETTING_SPECS[k].min, SETTING_SPECS.limiterMinStartMs.min);
    expect(() => readSettings({ ...floorAt(v), ...env(k, String(v)) })).toThrow(new RegExp(`^${SETTING_SPECS[k].env} \\(${String(v)}\\) must be above WEB_LIMITER_MIN_START_MS \\(${String(v)}\\)`, "u"));
    expect(readSettings({ ...floorAt(v), ...env(k, String(v + 1)) })[k]).toBe(v + 1);
  });

  it("the late-start floor is below the start floor: at it refused, below it taken", () => {
    expect(() => readSettings(env("limiterLateStartMs", "200"))).toThrow(/^WEB_LIMITER_LATE_START_MS \(200\) must be below WEB_LIMITER_MIN_START_MS \(200\)/u);
    expect(readSettings(env("limiterLateStartMs", "199")).limiterLateStartMs).toBe(199);
  });

  it("the tile and place deadlines at most the ceiling; the idle timeouts in order; the degraded refresh within its most", () => {
    expect(() => readSettings(env("readTimeoutCeilingMs", "1500"))).toThrow(/WEB_TILE_TIMEOUT_MS \(2000\) must be at most WEB_READ_TIMEOUT_CEILING_MS \(1500\)/u);
    expect(readSettings({ ...env("readTimeoutCeilingMs", "1500"), ...env("tileTimeoutMs", "1500"), ...env("placeTimeoutMs", "1400") })).toMatchObject({ tileTimeoutMs: 1500, placeTimeoutMs: 1400 });
    expect(() => readSettings(env("keepAliveTimeoutMs", "90000"))).toThrow(/WEB_KEEP_ALIVE_TIMEOUT_MS \(90000\) must be above WEB_UPSTREAM_IDLE_MS \(90000\)/u);
    expect(() => readSettings(env("headersTimeoutMs", "120000"))).toThrow(/WEB_HEADERS_TIMEOUT_MS \(120000\) must be above WEB_KEEP_ALIVE_TIMEOUT_MS \(120000\)/u);
    expect(() => readSettings({ ...env("degradedRefreshS", "50"), ...env("degradedRefreshMaxS", "40") })).toThrow(/WEB_DEGRADED_REFRESH_S must be at most WEB_DEGRADED_REFRESH_MAX_S/u);
  });

  it("the heap shares: at most 1 together, the headroom left, under the live bound", () => {
    expect(() => readSettings({ ...env("heapShareApi", "0.9"), ...env("heapShareSearch", "0.2") })).toThrow(/heap shares .* must sum to at most 1/u);
    expect(() => readSettings(env("heapShareApi", "0.3"))).toThrow(/must leave WEB_HEAP_HEADROOM_FRACTION/u);
    expect(() => readSettings(env("liveMaxFraction", "0.25"))).toThrow(/WEB_LIVE_MAX_FRACTION .* must hold the heap shares/u);
    expect(HEAP_SHARE_KEYS.reduce((a, k) => a + SETTING_DEFAULTS[k], 0)).toBeCloseTo(0.28, 9);
  });

  it("the background cap below the calls in flight", () => {
    expect(() => readSettings(env("backgroundMaxInFlight", "4"))).toThrow(/WEB_BACKGROUND_MAX_IN_FLIGHT \(4\) must be below VIAFREI_API_MAX_IN_FLIGHT \(4\)/u);
    expect(readSettings({ ...env("backgroundMaxInFlight", "5"), VIAFREI_API_MAX_IN_FLIGHT: "8" }).backgroundMaxInFlight).toBe(5);
    // the calls in flight are a setting too: a value out of range is refused, never taken as the default
    expect(() => readSettings({ VIAFREI_API_MAX_IN_FLIGHT: "four" })).toThrow(/^VIAFREI_API_MAX_IN_FLIGHT must be an integer between 1 and 40/u);
    expect(readSettings({ VIAFREI_API_MAX_IN_FLIGHT: "1", ...env("placeCardsBundlePermits", "1") }).backgroundMaxInFlight).toBe(1);
    expect(() => readSettings({ ...env("backgroundMaxInFlight", "2"), ...env("placeCardsBundlePermits", "1"), VIAFREI_API_MAX_IN_FLIGHT: "1" })).toThrow(/must be 1 when VIAFREI_API_MAX_IN_FLIGHT is 1/u);
  });

  it("the bundle's permits at most the calls in flight: a weight above them is refused at boot, never left to wait for ever", () => {
    expect(SETTING_DEFAULTS.placeCardsBundlePermits).toBe(4);
    expect(SETTING_DEFAULTS.placeCardsBundlePermits).toBeLessThanOrEqual(SETTING_DEFAULTS.apiMaxInFlight);
    expect(() => readSettings(env("placeCardsBundlePermits", "5"))).toThrow(/^WEB_PLACE_CARDS_BUNDLE_PERMITS \(5\) must be at most VIAFREI_API_MAX_IN_FLIGHT \(4\)/u);
    expect(readSettings(env("placeCardsBundlePermits", "4")).placeCardsBundlePermits).toBe(4);
    expect(readSettings({ ...env("placeCardsBundlePermits", "8"), VIAFREI_API_MAX_IN_FLIGHT: "8" }).placeCardsBundlePermits).toBe(8);
    expect(() => readSettings({ VIAFREI_API_MAX_IN_FLIGHT: "3" })).toThrow(/^WEB_PLACE_CARDS_BUNDLE_PERMITS \(4\) must be at most VIAFREI_API_MAX_IN_FLIGHT \(3\)/u);
    // at boot: the server's own read of the variables
    expect(() => readEnv(env("placeCardsBundlePermits", "9"))).toThrow(/WEB_PLACE_CARDS_BUNDLE_PERMITS \(9\) must be at most VIAFREI_API_MAX_IN_FLIGHT/u);
  });

  it("fresh within stale, held entries within their stores, the place page's parts within its budget, the fuel fill's waits within its most", () => {
    expect(() => readSettings({ ...env("apiDefaultFreshMs", "300000"), ...env("apiDefaultMaxStaleMs", "200000") })).toThrow(/WEB_API_DEFAULT_FRESH_MS .* must be at most WEB_API_DEFAULT_MAX_STALE_MS/u);
    expect(() => readSettings(env("catalogueMaxStaleMs", "9000000"))).toThrow(/WEB_CATALOGUE_FRESH_MS .* must be at most WEB_CATALOGUE_MAX_STALE_MS/u);
    expect(() => readSettings(env("pageHeldEntryMaxBytes", String(SETTING_DEFAULTS.pageHeldMaxBytes + 1)))).toThrow(/WEB_PAGE_HELD_ENTRY_MAX_BYTES must be at most/u);
    // the held sitemaps' floor (1.25 MiB) is above the entry's default, so the entry is raised past the store
    expect(() => readSettings({ ...env("sitemapHeldMaxBytes", "1310720"), ...env("sitemapHeldEntryMaxBytes", "2000000") })).toThrow(/WEB_SITEMAP_HELD_ENTRY_MAX_BYTES must be at most/u);
    expect(() => readSettings(env("placePageCardsMs", "1700"))).toThrow(/must fit in WEB_PLACE_PAGE_BUDGET_MS/u);
    // a late place page's one reload goes after the page's reads have ended: the budget less the cards' wait (500 ms)
    expect(() => readSettings(env("placeLateReloadMs", "499"))).toThrow(/WEB_PLACE_LATE_RELOAD_MS must be at least the larger of WEB_PLACE_PAGE_BUDGET_MS and WEB_PAGE_BUDGET_MS less WEB_PLACE_PAGE_CARDS_MS \(500\)/u);
    // the page's budget is the larger of the two: a raised WEB_PAGE_BUDGET_MS counts
    expect(() => readSettings(env("pageBudgetMs", "2200"))).toThrow(/WEB_PLACE_LATE_RELOAD_MS must be at least .* \(700\)/u);
    expect(readSettings({ ...env("pageBudgetMs", "2200"), ...env("placeLateReloadMs", "700") }).placeLateReloadMs).toBe(700);
    expect(readSettings(env("placeLateReloadMs", "500")).placeLateReloadMs).toBe(500);
    expect(() => readSettings(env("placePageCardsMs", "1300"))).toThrow(/WEB_PLACE_LATE_RELOAD_MS must be at least/u);
    expect(() => readSettings(env("fuelFillMaxMs", "30000"))).toThrow(/must be at most WEB_FUEL_FILL_MAX_MS/u);
  });
});

describe("the cross-checks of the settings audit (owner 2026-12-16)", () => {
  it("the direct requests are not limiter reads: the fuel refresh's and the pressure reading's deadlines are not in the list", () => {
    expect(READ_DEADLINES).not.toContain("fuelRefreshBgMs");
    expect(READ_DEADLINES).not.toContain("pressureTimeoutMs");
  });

  it("the motorway's whole list within a crawler's page: above it refused, at it taken", () => {
    expect(() => readSettings(env("crawlerPageBudgetMs", "7999"))).toThrow(/^WEB_MOTORWAY_WHOLE_LIST_BUDGET_MS \(8000\) must be at most WEB_CRAWLER_PAGE_BUDGET_MS \(7999\)/u);
    expect(() => readSettings(env("motorwayWholeListBudgetMs", "8001"))).toThrow(/^WEB_MOTORWAY_WHOLE_LIST_BUDGET_MS \(8001\) must be at most WEB_CRAWLER_PAGE_BUDGET_MS \(8000\)/u);
    expect(readSettings({ ...env("motorwayWholeListBudgetMs", "9000"), ...env("crawlerPageBudgetMs", "9000") }).motorwayWholeListBudgetMs).toBe(9000);
  });

  it("the motorway reaches grow with the town", () => {
    expect(() => readSettings(env("motorwayReachSmallM", "8001"))).toThrow(/^WEB_MOTORWAY_REACH_SMALL_M \(8001\) <= WEB_MOTORWAY_REACH_MID_M \(8000\) <= WEB_MOTORWAY_REACH_LARGE_M \(15000\) must hold/u);
    expect(() => readSettings(env("motorwayReachMidM", "15001"))).toThrow(/WEB_MOTORWAY_REACH_MID_M \(15001\) <= WEB_MOTORWAY_REACH_LARGE_M \(15000\) must hold/u);
    expect(() => readSettings(env("motorwayReachLargeM", "7999"))).toThrow(/must hold/u);
    expect(readSettings({ ...env("motorwayReachSmallM", "8000"), ...env("motorwayReachLargeM", "8000") })).toMatchObject({ motorwayReachSmallM: 8000, motorwayReachMidM: 8000, motorwayReachLargeM: 8000 });
  });

  it("a cell's margin at least its half diagonal at 47 degrees north: the defaults' cells within theirs, a wider cell refused", () => {
    expect([cellHalfDiagonalM(20), cellHalfDiagonalM(50)]).toEqual([1348, 3369]);
    expect(cellHalfDiagonalM(SETTING_DEFAULTS.speedCellMillideg)).toBeLessThanOrEqual(SETTING_DEFAULTS.speedCellMarginM);
    expect(() => readSettings(env("speedCellMillideg", "21"))).toThrow(/^WEB_SPEED_CELL_MARGIN_M \(1400\) must be at least the half diagonal \(1415 m\) of a WEB_SPEED_CELL_MILLIDEG \(21\) cell/u);
    expect(() => readSettings(env("speedCellMarginM", "1347"))).toThrow(/^WEB_SPEED_CELL_MARGIN_M \(1347\) must be at least the half diagonal \(1348 m\)/u);
    expect(readSettings(env("speedCellMarginM", "1348")).speedCellMarginM).toBe(1348);
    expect(() => readSettings(env("lorryCellMarginM", "3368"))).toThrow(/^WEB_LORRY_CELL_MARGIN_M \(3368\) must be at least the half diagonal \(3369 m\) of a WEB_LORRY_CELL_MILLIDEG \(50\) cell/u);
    expect(readSettings({ ...env("lorryCellMillideg", "100"), ...env("lorryCellMarginM", String(cellHalfDiagonalM(100))) }).lorryCellMillideg).toBe(100);
  });

  it("the fuel rings: the near one within the outer, the outer within 10 km while more than 10 rows are read", () => {
    expect(() => readSettings(env("fuelNearRadiusM", "10001"))).toThrow(/^WEB_FUEL_NEAR_RADIUS_M \(10001\) must be at most WEB_FUEL_OUTER_RADIUS_M \(10000\)/u);
    expect(() => readSettings(env("fuelOuterRadiusM", "10001"))).toThrow(/^WEB_FUEL_OUTER_RADIUS_M \(10001\) must be at most 10000 while WEB_FUEL_STATIONS_READ \(25\) is above 10/u);
    expect(readSettings({ ...env("fuelOuterRadiusM", "25000"), ...env("fuelStationsRead", "10") }).fuelOuterRadiusM).toBe(25000);
    expect(() => readSettings({ ...env("fuelOuterRadiusM", "25000"), ...env("fuelStationsRead", "11") })).toThrow(/is above 10/u);
  });

  it("a departures step shows at most what it read; the districts listed at most those asked; the position asked before the island gives up", () => {
    expect(() => readSettings(env("departuresStepPerStop", "7"))).toThrow(/^WEB_DEPARTURES_STEP_SIZE \(8\) must be at most WEB_DEPARTURES_STEP_PER_STOP \(7\)/u);
    expect(readSettings(env("departuresStepPerStop", "8")).departuresStepPerStop).toBe(8);
    expect(() => readSettings(env("searchDistrictAskLimit", "4"))).toThrow(/^WEB_SEARCH_DISTRICT_SUGGEST_LIMIT \(5\) must be at most WEB_SEARCH_DISTRICT_ASK_LIMIT \(4\)/u);
    expect(readSettings(env("searchDistrictAskLimit", "5")).searchDistrictAskLimit).toBe(5);
    expect(() => readSettings(env("islandLocateGiveUpMs", "15000"))).toThrow(/^WEB_ISLAND_GEO_PRECISE_TIMEOUT_MS \(15000\) must be below WEB_ISLAND_LOCATE_GIVE_UP_MS \(15000\)/u);
    expect(() => readSettings({ ...env("islandGeoPreciseTimeoutMs", "5000"), ...env("islandLocateGiveUpMs", "7000") })).toThrow(/^WEB_ISLAND_GEO_COARSE_TIMEOUT_MS \(7000\) must be below WEB_ISLAND_LOCATE_GIVE_UP_MS \(7000\)/u);
    expect(readSettings(env("islandLocateGiveUpMs", "15001")).islandLocateGiveUpMs).toBe(15001);
  });
});

describe("the defaults reproduce today's values (no change unless a variable is set)", () => {
  it("the cards' cadences, the station card's caching, the answers' Retry-After and Cache-Control", () => {
    expect(placeRefreshSeconds()).toMatchObject({ ampel: 120, stations: 60, roads: 120, motorways: 120, charging: 300, parking: 300, warnings: 300, lorry: null, speed: null });
    expect(STATION_REFRESH_SECONDS).toEqual({ board: 60, arrivals: 60, alerts: 120, nearby: 60, lifts: 300, platforms: 300, around: 300 });
    expect(STATION_CARD_PUBLIC).toBe("public, max-age=60, stale-while-revalidate=600, stale-if-error=600");
    expect([UNAVAILABLE_RETRY_AFTER_S, SITEMAP_RETRY_AFTER_S, SETTINGS.sitemapExitsRetryAfterS]).toEqual([60, 300, 180]);
    expect(XML_HEADERS["Cache-Control"]).toBe("public, max-age=3600");
    expect([TEXT_HEADERS["Cache-Control"], JSON_HEADERS["Cache-Control"], DISCOVERY_CACHE]).toEqual(["public, max-age=3600", "public, max-age=3600", "public, max-age=3600"]);
    expect([SETTINGS.legacyRedirectMaxAgeS, SETTINGS.liveMapOverlayMaxAgeS, SETTINGS.mapLayerMaxAgeS]).toEqual([86_400, 600, 86_400]);
  });

  it("the reads' sizes and reaches", () => {
    expect([motorwayReachM(100_000), motorwayReachM(99_999), motorwayReachM(20_000), motorwayReachM(19_999), motorwayReachM(null)]).toEqual([15_000, 8_000, 8_000, 3_000, 3_000]);
    expect([SPEED_CELL_DEG, SPEED_CELL_MARGIN_M, LORRY_CELL_DEG, LORRY_CELL_MARGIN_M, LORRY_CELL_LIMIT]).toEqual([0.02, 1_400, 0.05, 3_500, 50]);
    expect([FUEL_NEAR_RADIUS_M, FUEL_OUTER_RADIUS_M, CHARGING_CARD_RADIUS_M, CHARGING_CARD_LIMIT]).toEqual([5_000, 10_000, 5_000, 5]);
    expect([SUGGEST_PER_KIND, RESULTS_PER_PAGE, PLACE_SUGGEST_LIMIT, ADDRESS_SUGGEST_LIMIT, DISTRICT_SUGGEST_LIMIT, POI_SUGGEST_LIMIT, DISTRICT_ASK_LIMIT]).toEqual([4, 20, 8, 3, 5, 3, 10]);
    expect([DEPARTURES_STEP_SIZE, SID_MAX_IDS, STREETS_BYTES_ZOOMED, STREETS_BYTES_OVERVIEW, AROUND_DEFAULT_KM, STATION_NEAR_M]).toEqual([8, 40, 32_000, 24_000, 25, 25_000]);
    expect([SETTINGS.departuresStepRadiusM, SETTINGS.departuresStepLimit, SETTINGS.departuresStepPerStop, SETTINGS.departuresStepWindowMin]).toEqual([100, 20, 15, 60]);
    expect([POW_BATCH, CHALLENGE_MAX_BODY_BYTES]).toEqual([128, 512]);
  });

  it("the browser's values reach it through what the server renders, today's numbers at the defaults", () => {
    expect(cardRefreshScript()).toMatch(/\)\(\{"backoff":3,"sample":0\.1\}\);$/u);
    expect(cardPagerScript()).toMatch(/\)\(\{"reload":1200\}\);$/u);
    expect(freshAgesScript("de")).toMatch(/\)\(\{"lang":"de-DE","every":30000\}\);$/u);
    expect(challengePage("de", "c1.1.x.y", "n")).toContain('data-batch="128"');
    const island = islandScript({ lang: "de", server: { source: "none", at: null, label: null }, labels: {} as never });
    expect(island).toContain('"suggestMs":200,"geoPreciseMs":15000,"geoCoarseMs":7000,"geoMaxAgeMs":300000,"giveUpMs":20000,"rd":25,"rMin":1,"rMax":100');
    // the minified scripts read their configuration, never a number of their own
    expect(INLINE_SCRIPTS.refresh).toMatch(/^\(function\((\w+)\)\{/u);
    expect(INLINE_SCRIPTS.pager).toMatch(/^\(function\((\w+)\)\{/u);
  });
});

describe("at boot", () => {
  it("readEnv refuses a bad setting, and takes the deadline floor and ceiling from the configured ones", () => {
    expect(() => readEnv(env("limiterMinStartMs", "soon"))).toThrow(/WEB_LIMITER_MIN_START_MS must be/u);
    expect(() => readEnv(env("tripLimit", "0"))).toThrow(/WEB_TRIP_LIMIT must be/u);
    // a higher start floor raises the least deadline the tiles and places may be given
    expect(() => readEnv({ ...floorAt(500), WEB_PLACE_TIMEOUT_MS: "450" })).toThrow(/WEB_PLACE_TIMEOUT_MS \(450\) must be above WEB_LIMITER_MIN_START_MS \(500\)/u);
    expect(readEnv({ ...floorAt(500), WEB_PLACE_TIMEOUT_MS: "501" }).placeTimeoutMs).toBe(501);
    // the ceiling: a lower one needs the deadlines set under it (no hidden default), and a value above it is refused
    expect(() => readEnv(env("readTimeoutCeilingMs", "1500"))).toThrow(/WEB_TILE_TIMEOUT_MS \(2000\) must be at most WEB_READ_TIMEOUT_CEILING_MS \(1500\)/u);
    expect(readEnv({ ...env("readTimeoutCeilingMs", "1500"), WEB_TILE_TIMEOUT_MS: "1500", WEB_PLACE_TIMEOUT_MS: "1500" })).toMatchObject({ tileTimeoutMs: 1500, placeTimeoutMs: 1500 });
    expect(() => readEnv({ ...env("readTimeoutCeilingMs", "1500"), WEB_TILE_TIMEOUT_MS: "1600", WEB_PLACE_TIMEOUT_MS: "1500" })).toThrow(/WEB_TILE_TIMEOUT_MS \(1600\) must be at most WEB_READ_TIMEOUT_CEILING_MS \(1500\)/u);
    expect(readEnv({ VIAFREI_API_MAX_IN_FLIGHT: "6" }).apiMaxInFlight).toBe(6);
    expect(MIN_READ_TIMEOUT_MS).toBe(SETTINGS.limiterMinStartMs + 1);
    expect(MAX_PLACE_TIMEOUT_MS).toBe(SETTINGS.readTimeoutCeilingMs);
  });

  it("the modules read their values from the settings", () => {
    expect([LIMITER_MIN_START_MS, BACKGROUND_MAX_IN_FLIGHT, ESSENTIAL_RETRIES, ESSENTIAL_RETRY_PAUSE_MS, ESSENTIAL_MIN_ATTEMPT_MS]).toEqual([SETTINGS.limiterMinStartMs, SETTINGS.backgroundMaxInFlight, SETTINGS.essentialRetries, SETTINGS.essentialRetryPauseMs, SETTINGS.essentialMinAttemptMs]);
    expect(DEFAULT_RULE).toEqual({ freshMs: SETTINGS.apiDefaultFreshMs, maxStaleMs: SETTINGS.apiDefaultMaxStaleMs });
    expect(SITE_CACHE_RULES["/v1/driving-rules"]).toEqual({ freshMs: SETTINGS.drivingRulesFreshMs, maxStaleMs: SETTINGS.drivingRulesMaxStaleMs });
    expect(SITE_CACHE_RULES["/v1/location"]).toEqual({ freshMs: SETTINGS.locationFreshMs, maxStaleMs: SETTINGS.locationMaxStaleMs });
    expect(SEARCH_HELD_RULE).toEqual({ freshMs: SETTINGS.searchHeldFreshMs, maxStaleMs: SETTINGS.searchHeldMaxStaleMs });
    expect(CATALOGUE_RULE).toEqual({ freshMs: SETTINGS.catalogueFreshMs, maxStaleMs: SETTINGS.catalogueMaxStaleMs });
    expect([SEARCH_HELD_TIMEOUT_MS, SITEMAP_API_TIMEOUT_MS]).toEqual([8_000, 8_000]);
    expect(HEAP_SHARES).toEqual({ api: 0.16, search: 0.06, sitemap: 0.06 });
    expect([HEAP_HEADROOM_FRACTION, LIVE_MAX_FRACTION]).toEqual([0.6, 0.8]);
    expect([API_MAX_IN_FLIGHT, API_MAX_IN_FLIGHT_ENV, DEFAULT_TILE_TIMEOUT_MS, DEFAULT_PLACE_TIMEOUT_MS]).toEqual([4, "VIAFREI_API_MAX_IN_FLIGHT", 2_000, 2_000]);
    expect([SETTINGS.upstreamIdleMs, SETTINGS.keepAliveTimeoutMs, SETTINGS.headersTimeoutMs]).toEqual([UPSTREAM_IDLE_MS, KEEP_ALIVE_TIMEOUT_MS, HEADERS_TIMEOUT_MS]);
    // the browser's timers reach it through what the server renders
    const island = islandScript({ lang: "de", server: { source: "none", at: null, label: null }, labels: {} as never });
    expect(island).toContain(`"holdMs":${String(SETTINGS.islandHoldMs)},"settleMs":${String(SETTINGS.islandSettleMs)}`);
    expect([ISLAND_HOLD_MS, ISLAND_SETTLE_MS]).toEqual([8_000, 10_000]);
    // every island the server prints carries all three waits, whatever the page passes (the island has no default)
    const configOf = (script: string): Record<string, unknown> => {
      // `(island)(window, <config JSON>, retry, waits);`: the JSON has no ", " of its own outside strings, and these pages' strings none
      const from = script.indexOf(")(window, ") + ")(window, ".length;
      return JSON.parse(script.slice(from, script.indexOf("}, ", from) + 1)) as Record<string, unknown>;
    };
    for (const page of [
      { lang: "de", server: { source: "none", at: null, label: null }, labels: {} as never },
      { lang: "en", server: { source: "page", at: "ags:05315000", label: "Köln" }, labels: {} as never, spot: false, around: { road: "A1", r: 5 } },
    ] as const) {
      const c = configOf(islandScript(page));
      expect([c["holdMs"], c["settleMs"], c["spotMs"]]).toEqual([SETTINGS.islandHoldMs, SETTINGS.islandSettleMs, SETTINGS.islandSpotMs]);
    }
    expect([SETTINGS.islandHoldMs, SETTINGS.islandSettleMs, SETTINGS.islandSpotMs]).toEqual([SETTING_SPECS.islandHoldMs.def, SETTING_SPECS.islandSettleMs.def, SETTING_SPECS.islandSpotMs.def]);
    // and the island's source keeps no number of its own for them
    expect(ISLAND_SOURCE).not.toMatch(/cfg_\.(?:holdMs|settleMs|spotMs)\s*\?\?/u);
    // no module keeps its own number for a setting: each reads SETTINGS (a named constant: its defining line)
    const src = join(import.meta.dirname, "..");
    for (const k of KEYS) {
      const m = /^(\S+) `([A-Z_]+)`/u.exec(SETTING_SPECS[k].usedIn);
      if (m === null) continue;
      const file = m[1]!.startsWith("scripts/") ? join(src, m[1]!) : join(src, "src", m[1]!);
      const text = readFileSync(file, "utf8");
      expect(text, `${k} in ${m[1]!}`).toMatch(new RegExp(`SETTINGS\\.${k}\\b|SETTING_SPECS\\.${k}\\b|readSetting\\("${k}"`, "u"));
      if (SETTING_SPECS[k].usedIn === `${m[1]!} \`${m[2]!}\`` && !/RULES?$/u.test(m[2]!) && !m[1]!.startsWith("server/")) expect(text, `${k} in ${m[1]!}`).toMatch(new RegExp(`const ${m[2]!}(?::[^=]+)? = SETTINGS\\.${k};`, "u"));
    }
  });
});

describe("what lies on a road (viafrei-web#358)", () => {
  it("is kept a day at most: the licence ruling covers no longer time", () => {
    expect(SETTING_SPECS.roadFactsMaxStaleMs.max).toBe(24 * 3_600_000);
    expect(readSettings(env("roadFactsMaxStaleMs", "86400000")).roadFactsMaxStaleMs).toBe(86_400_000);
    expect(() => readSettings(env("roadFactsMaxStaleMs", "86400001"))).toThrow(/WEB_ROAD_FACTS_MAX_STALE_MS/u);
  });
});

describe("docs/settings.md", () => {
  it("lists every setting with its default and range, and nothing else", () => {
    const doc = readFileSync(join(import.meta.dirname, "../../../docs/settings.md"), "utf8");
    const rows = doc.split("\n").filter((l) => /^\| `[A-Z_]+` \|/u.test(l));
    expect(rows).toHaveLength(KEYS.length);
    for (const k of KEYS) {
      const s = SETTING_SPECS[k];
      const range = `${String(s.min)}–${String(s.max)}`;
      expect(rows.some((r) => r.startsWith(`| \`${s.env}\` | ${String(s.def)} | ${range} |`)), s.env).toBe(true);
    }
  });
});
