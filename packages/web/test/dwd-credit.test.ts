/**
 * The credit under a warning of the DWD (data-steward's ruling of 2026-12-23): where the site's own words stand for it — a
 * level or hazard translated or reworded, a count, a merge, the highest level — the register's summary line and never
 * the source note; the DWD's own German text on the motorway card keeps the source note. German in every language.
 */
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { startApiStandIn } from "../e2e/api-stand-in.js";
import { createApiCache, SITE_CACHE_RULES } from "../src/api/cache.js";
import { creditsOf, contextOf, type BlockRead } from "../src/blocks/common.js";
import { ampelHtml } from "../src/blocks/motorway-page.js";
import { renderPlaceCards, type PlaceCardReads } from "../src/blocks/place-cards.js";
import { weatherCard as stateWeather } from "../src/blocks/state-page.js";
import { resolveMotorwayPage } from "../src/lib/motorway-page.js";
import { motorwayAroundRoute } from "../src/lib/motorway-around.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { creditTextOf, underOurWords } from "../src/site/summary-credit.js";
import catalogue from "../src/generated/catalogue.json" with { type: "json" };
import { API_BASE, createApiMock, exampleOf, snapshotOf } from "./api-mock.js";

const SUMMARY = "Datenbasis: Deutscher Wetterdienst, zusammengefasst";
/** The source note of the warnings; the road weather's own ("Quelle: Deutscher Wetterdienst. Datenquelle: …") is another line. */
const SOURCE = /Quelle: Deutscher Wetterdienst(?!\. Datenquelle)/u;
const NOW = new Date("2026-12-22T09:00:00Z");
type Body = { data: Record<string, unknown>; meta: BlockRead["meta"] };
const read = (op: string, data: Record<string, unknown> = {}): BlockRead => {
  const s = structuredClone(snapshotOf<Body>(op))!;
  return { data: { ...s.data, ...data }, meta: { ...s.meta, notesByFamily: {} }, heldMs: 0, stale: false };
};
/** SYNTHETIC junctions of the road, the ids the around example names. */
const EXITS = ["Nordheim", "Nesselwang", "Kempten", "Mitte", "Pentling", "Suedheim"].map((name, i) => ({ id: `58:1:${String(10518 + i)}`, number: String(i + 1), name: `AS ${name}`, kind: "junction", state: "09", lat: 49.1 - i * 0.03, lon: 12.05, km: i * 4, order: i }));
const motorways = (): unknown => {
  const s = snapshotOf<{ data: Record<string, unknown>[]; meta: unknown }>("listMotorways")!;
  return { ...s, data: [{ ...s.data[0], road: "A7", name: "A7", exits: EXITS }] };
};
const ok = (body: unknown) => ({ status: 200, body });
const none: PlaceCardReads = { roads: null, weather: null, parking: null, lorry: null, charging: null, nearby: null, stops: null, speed: null };
const WARNING = { headline: "Amtliche WARNUNG vor FROST", event: "FROST", level: 2, inForce: true, validity: { until: "2026-12-22T20:00:00Z" }, sourceFamily: "dwd_warnings" };

describe.each(LIVE_LANGS)("our words for a warning, %s", (lang) => {
  it("place page: with a warning in force and with none, the summary line, the source note nowhere", () => {
    for (const warnings of [[WARNING], [WARNING, { ...WARNING, level: 3 }], []]) {
      const html = renderPlaceCards(lang, { ...none, weather: read("getWeatherRisk", { warnings, roadForecast: [] }) }, { label: "Köln", slug: "koeln", now: NOW });
      expect(html, String(warnings.length)).toContain(SUMMARY);
      expect(html).not.toMatch(SOURCE);
      expect(html.split(SUMMARY)).toHaveLength(2);
    }
  });
  it("Land page: the levels counted by area, and none in force", () => {
    for (const r of [read("listStateWeatherWarnings"), read("listStateWeatherWarnings", { warnings: [], cells: [] })]) {
      const html = stateWeather(lang, "05", r, NOW);
      expect(html).toContain(SUMMARY);
      expect(html).not.toMatch(SOURCE);
      expect(html.split(SUMMARY)).toHaveLength(2);
    }
  });
  it("the motorway's Ampel: a reason that counts warnings carries the line; without one it does not", () => {
    const r = read("getMotorwayConditions");
    const ampel = (reason: string): string => ampelHtml(lang, "A3", { lamp: "amber", lampReasons: [{ reason, lamp: "amber", count: 2 }], situations: [], roadWide: null, roadStatus: null, sight: [], sourceStamps: [] } as unknown as Parameters<typeof ampelHtml>[2], r, NOW);
    expect(ampel("weather_warning")).toContain(SUMMARY);
    expect(ampel("weather_warning")).not.toMatch(SOURCE);
    expect(ampel("jam")).not.toContain(SUMMARY);
  });
});

describe("the motorway page and its block around a position", () => {
  let api: Awaited<ReturnType<typeof startApiStandIn>>;
  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    api = await startApiStandIn({ city: { mode: "answer", clock: NOW.getTime() } });
  });
  afterAll(async () => {
    vi.useRealTimers();
    await api.close();
  });
  it.each(["de", "en", "tr"] as const)("the sources of the page, %s: the DWD's own German keeps its source note, a translated level does not", async (lang) => {
    const cache = createApiCache({ baseUrl: api.url, fetchImpl: fetch, env: {}, rules: SITE_CACHE_RULES });
    const a = await resolveMotorwayPage(lang, "a7", undefined, new URLSearchParams(), { cache, catalogue: cache, cardsBundle: true });
    const html = a.kind === "page" ? a.html : "";
    expect(all(first(html, "#mwk-weather")!, "li[id]").length).toBeGreaterThan(0);
    const foot = text(first(html, "#mw-sources")!);
    if (lang === "de") {
      expect(foot).toMatch(SOURCE);
      expect(foot).not.toContain(SUMMARY);
    } else {
      expect(foot).toContain(SUMMARY);
      expect(foot).not.toMatch(SOURCE);
    }
  });
  it.each(["de", "tr"] as const)("a warning around a position is credited to the DWD, by the summary line, %s", async (lang) => {
    const answer = exampleOf<{ data: { items: Record<string, unknown>[] }; meta: { attribution: Record<string, unknown>[] } }>("getMotorwayAround", "a3");
    answer.data.items = [{ ...answer.data.items[0]!, kind: "dwd", name: "Amtliche WARNUNG vor FROST", situation: null, jam: null }];
    const dwd = snapshotOf<Body>("getWeatherRisk")!.meta.attribution.find((x) => x.family === "dwd_warnings")!;
    answer.meta.attribution = [...answer.meta.attribution.filter((x) => x["family"] !== "dwd_warnings"), dwd];
    const m = createApiMock({ offered: ["getMotorwayAround", "getMotorwayAround.from_exit", "getMotorwayAround.to_exit", "getMotorwayAround.direction"], respond: { listMotorways: () => ok(motorways()), getMotorwayAround: () => ok(answer) } });
    const req = new Request("http://shell/fragment/motorway-around", { method: "POST", headers: { "content-type": "application/json", "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 15_8 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Mobile/15E148 Safari/604.1" }, body: JSON.stringify({ at: "pt:51.31,9.4875", road: "A7", r: 10, how: "browser", lang }) });
    const html = await (await motorwayAroundRoute(req, { api: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), timeoutMs: 1_000 }, true)).text();
    expect(html).toContain("mwa__list");
    // the block's own credits; the page's foot below it keeps the German card's source note
    const own = text(first(html, ".mwa__map .motorway__mapsrc")!);
    expect(own).toContain(SUMMARY);
    expect(own).not.toMatch(SOURCE);
  });
});

describe("every other line", () => {
  it("any answer that credits the warnings, by the one line renderer: both families one line; the German card's own words keep the note", () => {
    const r = read("listStateWeatherWarnings");
    const ctx = contextOf("de", r);
    expect(creditsOf(ctx).split(SUMMARY)).toHaveLength(2);
    expect(creditsOf({ ...ctx, verbatimWarnings: true })).toMatch(SOURCE);
    expect(creditTextOf({ family: "autobahn", text: "Verkehrsdaten" })).toBe("Verkehrsdaten");
    // the road weather is no warning: its line stays the answer's
    expect(creditTextOf({ family: "dwd_road_forecast", text: "x" })).toBe("x");
  });
  it("a recorded answer about warnings is our sentence: its components credit it so", () => {
    expect(underOurWords(catalogue.credits.find((c) => c.id === "dwd")!).text).toBe(SUMMARY);
    const other = catalogue.credits.find((c) => c.altered === null)!;
    expect(underOurWords(other)).toBe(other);
    for (const f of ["Answer", "LiveCard"]) expect(readFileSync(new URL(`../src/components/${f}.astro`, import.meta.url), "utf8"), f).toContain(".map(underOurWords);");
  });
});
