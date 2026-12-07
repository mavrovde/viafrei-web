/**
 * The site's operational settings (`src/lib/settings.ts`): each one's default, an override, its refusal, the
 * cross-checks, `readEnv` refusing at boot, the modules reading them, and `docs/settings.md` equal to the table.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BACKGROUND_MAX_IN_FLIGHT, DEFAULT_RULE, ESSENTIAL_MIN_ATTEMPT_MS, ESSENTIAL_RETRIES, ESSENTIAL_RETRY_PAUSE_MS, LIMITER_MIN_START_MS, SITE_CACHE_RULES } from "../src/api/cache.js";
import { HEAP_HEADROOM_FRACTION, HEAP_SHARES } from "../src/lib/heap-budget.js";
import { MAX_PLACE_TIMEOUT_MS, MIN_READ_TIMEOUT_MS, readEnv } from "../src/lib/env.js";
import { HEAP_SHARE_KEYS, READ_DEADLINES, readSettings, SETTING_DEFAULTS, SETTING_SPECS, SETTINGS, type SettingKey } from "../src/lib/settings.js";
import { SEARCH_HELD_RULE, SEARCH_HELD_TIMEOUT_MS } from "../src/blocks/site-search.js";
import { CATALOGUE_RULE, SITEMAP_API_TIMEOUT_MS } from "../src/lib/sitemap-api.js";
import { LIVE_MAX_FRACTION } from "../scripts/place-heap-load.js";

const KEYS = Object.keys(SETTING_SPECS) as SettingKey[];
/** A valid value other than the default, within the range and the cross-checks. */
const otherOf = (k: SettingKey): string => {
  const s = SETTING_SPECS[k];
  if (s.kind === "frac") return String(Math.round((s.def + 0.01) * 100) / 100);
  return String(s.def + 1 <= s.max ? s.def + 1 : s.def - 1);
};
const env = (k: SettingKey, v: string): Record<string, string> => ({ [SETTING_SPECS[k].env]: v });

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
    const bad = s.kind === "frac" ? ["0", "1.5", "-0.1", "half"] : [String(s.max + 1), "-1", "2.5", "soon", ...(s.min > 0 ? [String(s.min - 1)] : [])];
    for (const b of bad) expect(() => readSettings(env(k, b)), `${k}=${b}`).toThrow(new RegExp(`^${s.env} must be`, "u"));
  });
});

describe("the cross-checks", () => {
  it("every API read deadline above the limiter's start floor", () => {
    for (const k of READ_DEADLINES) {
      expect(() => readSettings(env(k, String(SETTING_DEFAULTS.limiterMinStartMs))), k).toThrow(new RegExp(`${SETTING_SPECS[k].env} .* must be above WEB_LIMITER_MIN_START_MS`, "u"));
    }
  });

  it("the heap shares: at most 1 together, the headroom left, under the live bound", () => {
    expect(() => readSettings({ ...env("heapShareApi", "0.9"), ...env("heapShareSearch", "0.2") })).toThrow(/heap shares .* must sum to at most 1/u);
    expect(() => readSettings(env("heapShareApi", "0.3"))).toThrow(/must leave WEB_HEAP_HEADROOM_FRACTION/u);
    expect(() => readSettings(env("liveMaxFraction", "0.3"))).toThrow(/WEB_LIVE_MAX_FRACTION .* must hold the heap shares/u);
    expect(HEAP_SHARE_KEYS.reduce((a, k) => a + SETTING_DEFAULTS[k], 0)).toBeCloseTo(0.38, 9);
  });

  it("the background cap below the calls in flight", () => {
    expect(() => readSettings(env("backgroundMaxInFlight", "4"))).toThrow(/WEB_BACKGROUND_MAX_IN_FLIGHT \(4\) must be below VIAFREI_API_MAX_IN_FLIGHT \(4\)/u);
    expect(readSettings({ ...env("backgroundMaxInFlight", "5"), VIAFREI_API_MAX_IN_FLIGHT: "8" }).backgroundMaxInFlight).toBe(5);
    expect(readSettings({ VIAFREI_API_MAX_IN_FLIGHT: "1" }).backgroundMaxInFlight).toBe(1);
    expect(() => readSettings({ ...env("backgroundMaxInFlight", "2"), VIAFREI_API_MAX_IN_FLIGHT: "1" })).toThrow(/must be 1 when VIAFREI_API_MAX_IN_FLIGHT is 1/u);
  });

  it("fresh within stale, held entries within their stores, the place page's parts within its budget, the fuel fill's waits within its most", () => {
    expect(() => readSettings(env("apiDefaultFreshMs", String(SETTING_DEFAULTS.apiDefaultMaxStaleMs + 1)))).toThrow(/WEB_API_DEFAULT_FRESH_MS .* must be at most WEB_API_DEFAULT_MAX_STALE_MS/u);
    expect(() => readSettings(env("catalogueMaxStaleMs", "1000"))).toThrow(/WEB_CATALOGUE_FRESH_MS .* must be at most WEB_CATALOGUE_MAX_STALE_MS/u);
    expect(() => readSettings(env("pageHeldEntryMaxBytes", String(SETTING_DEFAULTS.pageHeldMaxBytes + 1)))).toThrow(/WEB_PAGE_HELD_ENTRY_MAX_BYTES must be at most/u);
    expect(() => readSettings(env("sitemapHeldMaxBytes", "1000"))).toThrow(/WEB_SITEMAP_HELD_ENTRY_MAX_BYTES must be at most/u);
    expect(() => readSettings(env("placePageCardsMs", "1700"))).toThrow(/must fit in WEB_PLACE_PAGE_BUDGET_MS/u);
    expect(() => readSettings(env("fuelFillMinMs", String(SETTING_DEFAULTS.fuelFillMaxMs + 1)))).toThrow(/must be at most WEB_FUEL_FILL_MAX_MS/u);
  });
});

describe("at boot", () => {
  it("readEnv refuses a bad setting, and takes the deadline floor and ceiling from the configured ones", () => {
    expect(() => readEnv(env("limiterMinStartMs", "soon"))).toThrow(/WEB_LIMITER_MIN_START_MS must be/u);
    expect(() => readEnv(env("tripLimit", "0"))).toThrow(/WEB_TRIP_LIMIT must be/u);
    // a higher start floor raises the least deadline the tiles and places may be given
    expect(() => readEnv({ ...env("limiterMinStartMs", "500"), WEB_PLACE_TIMEOUT_MS: "450" })).toThrow(/WEB_PLACE_TIMEOUT_MS must be an integer between 501 and 2000/u);
    expect(readEnv({ ...env("limiterMinStartMs", "500"), WEB_PLACE_TIMEOUT_MS: "501" }).placeTimeoutMs).toBe(501);
    // the ceiling: a lower one is the default too, and a value above it is refused
    expect(readEnv(env("readTimeoutCeilingMs", "1500"))).toMatchObject({ tileTimeoutMs: 1500, placeTimeoutMs: 1500 });
    expect(() => readEnv({ ...env("readTimeoutCeilingMs", "1500"), WEB_TILE_TIMEOUT_MS: "1600" })).toThrow(/WEB_TILE_TIMEOUT_MS must be an integer between 201 and 1500/u);
    expect(MIN_READ_TIMEOUT_MS).toBe(SETTINGS.limiterMinStartMs + 1);
    expect(MAX_PLACE_TIMEOUT_MS).toBe(SETTINGS.readTimeoutCeilingMs);
  });

  it("the modules read their values from the settings", () => {
    expect([LIMITER_MIN_START_MS, BACKGROUND_MAX_IN_FLIGHT, ESSENTIAL_RETRIES, ESSENTIAL_RETRY_PAUSE_MS, ESSENTIAL_MIN_ATTEMPT_MS]).toEqual([SETTINGS.limiterMinStartMs, SETTINGS.backgroundMaxInFlight, SETTINGS.essentialRetries, SETTINGS.essentialRetryPauseMs, SETTINGS.essentialMinAttemptMs]);
    expect(DEFAULT_RULE).toEqual({ freshMs: SETTINGS.apiDefaultFreshMs, maxStaleMs: SETTINGS.apiDefaultMaxStaleMs });
    expect(SITE_CACHE_RULES["/v1/driving-rules"]).toEqual({ freshMs: SETTINGS.drivingRulesFreshMs, maxStaleMs: SETTINGS.drivingRulesMaxStaleMs });
    expect(SEARCH_HELD_RULE).toEqual({ freshMs: SETTINGS.searchHeldFreshMs, maxStaleMs: SETTINGS.searchHeldMaxStaleMs });
    expect(CATALOGUE_RULE).toEqual({ freshMs: SETTINGS.catalogueFreshMs, maxStaleMs: SETTINGS.catalogueMaxStaleMs });
    expect([SEARCH_HELD_TIMEOUT_MS, SITEMAP_API_TIMEOUT_MS]).toEqual([8_000, 8_000]);
    expect(HEAP_SHARES).toEqual({ api: 0.16, search: 0.06, sitemap: 0.06, motorway: 0.07, station: 0.03 });
    expect([HEAP_HEADROOM_FRACTION, LIVE_MAX_FRACTION]).toEqual([0.6, 0.8]);
    // no module keeps its own number for a setting: each reads SETTINGS (a named constant: its defining line)
    const src = join(import.meta.dirname, "..");
    for (const k of KEYS) {
      const m = /^(\S+) `([A-Z_]+)`/u.exec(SETTING_SPECS[k].usedIn);
      if (m === null) continue;
      const file = m[1]!.startsWith("scripts/") ? join(src, m[1]!) : join(src, "src", m[1]!);
      const text = readFileSync(file, "utf8");
      expect(text, `${k} in ${m[1]!}`).toContain(`SETTINGS.${k}`);
      if (SETTING_SPECS[k].usedIn === `${m[1]!} \`${m[2]!}\`` && !/RULES?$/u.test(m[2]!)) expect(text, `${k} in ${m[1]!}`).toMatch(new RegExp(`const ${m[2]!}(?::[^=]+)? = SETTINGS\\.${k};`, "u"));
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
      const range = s.kind === "int" ? `${String(s.min)}–${String(s.max)}` : "(0, 1]";
      expect(rows.some((r) => r.startsWith(`| \`${s.env}\` | ${String(s.def)} | ${range} |`)), s.env).toBe(true);
    }
  });
});
