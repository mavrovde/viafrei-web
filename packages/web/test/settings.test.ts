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
import { SEARCH_HELD_RULE, SEARCH_HELD_TIMEOUT_MS } from "../src/blocks/site-search.js";
import { CATALOGUE_RULE, SITEMAP_API_TIMEOUT_MS } from "../src/lib/sitemap-api.js";
import { LIVE_MAX_FRACTION } from "../scripts/place-heap-load.js";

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

describe("the ranges are plausible", () => {
  it("about a tenth to ten times each default (a fraction at most 1), or the bound named for it", () => {
    for (const k of KEYS) {
      const s = SETTING_SPECS[k];
      // the reviewer's named bounds: the trip at most 100 in 10 minutes, an unverified crawler's verdict at most a day, an unknown one an hour
      const named: Partial<Record<SettingKey, number>> = { tripLimit: 100, tripWindowMs: 600_000, unverifiedTtlMs: 86_400_000, unknownTtlMs: 3_600_000 };
      expect(s.max, k).toBeLessThanOrEqual(s.kind === "frac" ? 1 : (named[k] ?? s.def * 10));
      // the named lower bound: the limiter's wide bypass at 0 is strictly first in, first out (the rollback)
      const namedMin: Partial<Record<SettingKey, number>> = { limiterWideBypassMs: 0 };
      expect(s.min, k).toBeGreaterThanOrEqual(s.kind === "frac" ? s.def / 10 - 1e-9 : (namedMin[k] ?? Math.floor(s.def / 10)));
    }
  });

  it.each([
    ["powBits", 10, 20], ["passMaxUses", 60, 6_000], ["passMaxAgeS", 4_320, 86_400], ["challengeTtlS", 60, 3_600],
    ["tripLimit", 1, 100], ["tripWindowMs", 1_000, 600_000], ["verifiedTtlMs", 8_640_000, 604_800_000],
    ["unverifiedTtlMs", 360_000, 86_400_000], ["unknownTtlMs", 6_000, 3_600_000], ["verdictMax", 5_000, 500_000],
    ["passMemoryMax", 5_000, 500_000], ["tripMaxClients", 2_000, 200_000], ["fuelStationsRead", 3, 25],
    // the whole list ends at 9 s at the latest, under the edge's 12 s proxy timeout with the reads after it
    ["motorwayWholeListBudgetMs", 2_000, 9_000],
  ] as const)("%s: %i to %i, the default inside, both edges taken and one past each refused", (k, lo, hi) => {
    const s = SETTING_SPECS[k];
    expect([s.min, s.max]).toEqual([lo, hi]);
    expect(s.def).toBeGreaterThanOrEqual(lo);
    expect(s.def).toBeLessThanOrEqual(hi);
    expect(readSettings(env(k, String(lo)))[k]).toBe(lo);
    expect(readSettings(env(k, String(hi)))[k]).toBe(hi);
    const refused = new RegExp(`^${s.env} must be an integer between ${String(lo)} and ${String(hi)}`, "u");
    expect(() => readSettings(env(k, String(lo - 1)))).toThrow(refused);
    expect(() => readSettings(env(k, String(hi + 1)))).toThrow(refused);
  });
});

describe("the cross-checks", () => {
  it("every API read deadline above the limiter's start floor", () => {
    for (const k of READ_DEADLINES) {
      const floor = Math.max(SETTING_SPECS[k].min, SETTING_SPECS.limiterMinStartMs.min);
      expect(() => readSettings({ ...floorAt(floor), ...env(k, String(floor)) }), k).toThrow(new RegExp(`${SETTING_SPECS[k].env} .* must be above WEB_LIMITER_MIN_START_MS`, "u"));
    }
  });

  it.each(["searchSuggestDeadlineMs", "searchResultsDeadlineMs", "liveMapReadMs", "headerSuggestTimeoutMs", "essentialMinAttemptMs", "placeAsksSsrMs", "placeAsksFillMs", "tileTimeoutMs", "placeTimeoutMs"] as const)("%s is one of them: at the start floor it is refused, above it taken", (k) => {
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
    expect(() => readSettings(env("sitemapHeldMaxBytes", "500000"))).toThrow(/WEB_SITEMAP_HELD_ENTRY_MAX_BYTES must be at most/u);
    expect(() => readSettings(env("placePageCardsMs", "1700"))).toThrow(/must fit in WEB_PLACE_PAGE_BUDGET_MS/u);
    expect(() => readSettings(env("fuelFillMaxMs", "30000"))).toThrow(/must be at most WEB_FUEL_FILL_MAX_MS/u);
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
    const island = islandScript({ lang: "de", server: { source: "none", at: null, label: null }, labels: {} as never, cell: { lat: 0, lon: 0 } });
    expect(island).toContain(`"holdMs":${String(SETTINGS.islandHoldMs)},"settleMs":${String(SETTINGS.islandSettleMs)}`);
    expect([ISLAND_HOLD_MS, ISLAND_SETTLE_MS]).toEqual([8_000, 10_000]);
    // every island the server prints carries all three waits, whatever the page passes (the island has no default)
    const configOf = (script: string): Record<string, unknown> => {
      // `(island)(window, <config JSON>, retry, waits);`: the JSON has no ", " of its own outside strings, and these pages' strings none
      const from = script.indexOf(")(window, ") + ")(window, ".length;
      return JSON.parse(script.slice(from, script.indexOf("}, ", from) + 1)) as Record<string, unknown>;
    };
    for (const page of [
      { lang: "de", server: { source: "none", at: null, label: null }, labels: {} as never, cell: { lat: 0, lon: 0 } },
      { lang: "en", server: { source: "page", at: "ags:05315000", label: "Köln" }, labels: {} as never, cell: { lat: 1, lon: 1 }, spot: false, around: { road: "A1", r: 5 } },
    ] as const) {
      const c = configOf(islandScript(page));
      expect([c["holdMs"], c["settleMs"], c["spotMs"]]).toEqual([SETTINGS.islandHoldMs, SETTINGS.islandSettleMs, SETTINGS.islandSpotMs]);
    }
    expect([SETTINGS.islandHoldMs, SETTINGS.islandSettleMs, SETTINGS.islandSpotMs]).toEqual([SETTING_SPECS.islandHoldMs.def, SETTING_SPECS.islandSettleMs.def, SETTING_SPECS.islandSpotMs.def]);
    // and the island's source keeps no number of its own for them
    const islandSrc = readFileSync(join(import.meta.dirname, "..", "src", "location", "island.ts"), "utf8");
    expect(islandSrc).not.toMatch(/cfg\.(?:holdMs|settleMs|spotMs)\s*\?\?/u);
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
