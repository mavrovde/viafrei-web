/**
 * The credit under a warning of the DWD (data-steward's ruling of 2026-12-23): where the site's own words stand for it — a
 * level or hazard translated or reworded, a count, a merge, the highest level — the register's summary line and never
 * the source note, on the German pages too. The line is German in every language.
 */
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { startApiStandIn } from "../e2e/api-stand-in.js";
import { createApiCache, SITE_CACHE_RULES } from "../src/api/cache.js";
import { contextOf, type BlockRead } from "../src/blocks/common.js";
import { creditsOf } from "../src/shared/credit-lines.js";
import { ampelHtml } from "../src/features/motorway/ampel.js";
import { marksCreditHtml } from "../src/features/motorway/map.js";
import { renderPlaceCards } from "../src/features/place/set.js";
import type { PlaceCardReads } from "../src/features/place/reads.js";
import { weatherCard as stateWeather } from "../src/features/state/warnings.js";
import { answerCreditsHtml } from "../src/lib/answer-html.js";
import { projectSiteExample } from "../src/lib/site-examples-project.js";
import { resolveMotorwayPage } from "../src/lib/motorway-page.js";
import { motorwayAroundRoute } from "../src/lib/motorway-around.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { creditTextOf, underOurWords } from "../src/site/summary-credit.js";
import catalogue from "../src/generated/catalogue.json" with { type: "json" };
import { API_BASE, createApiMock, exampleOf, snapshotOf } from "./api-mock.js";
import { PAGES_OF_LISTS } from "./list-pages.js";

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
      const html = renderPlaceCards(lang, { ...none, weather: read("getWeatherRisk", { lamp: warnings.length === 0 ? "green" : "amber", warnings, roadForecast: [] }) }, { label: "Köln", slug: "koeln", now: NOW });
      expect(html, String(warnings.length)).toContain(SUMMARY);
      expect(html).not.toMatch(SOURCE);
      // once in the card (or the quiet block), and once beside the Ampel's reason that counts them
      expect(html.split(SUMMARY)).toHaveLength(warnings.length === 0 ? 2 : 3);
      expect(first(html, "#place-ampel .ampel__text")).not.toBeNull();
      expect(text(first(html, "#place-ampel .ampel__text")!).includes(SUMMARY)).toBe(warnings.length > 0);
    }
  });
  it("place page's first block: credited where its sentence is the warnings' count, never where they could not be read", () => {
    const roads = read("listRoadConditions", { lamp: "green", lampReasons: [], situations: [] });
    const amber = read("getWeatherRisk", { lamp: "amber", warnings: [WARNING], roadForecast: [] });
    const page = (reads: Partial<PlaceCardReads>): string => renderPlaceCards(lang, { ...none, ...reads }, { label: "Köln", slug: "koeln", now: NOW });
    const block = (html: string): string => text(first(html, "#page-first")!);
    const html = page({ roads, weather: amber });
    expect(block(html).split(SUMMARY)).toHaveLength(2);
    expect(text(first(html, "#page-first .pagefirst__sources")!)).toContain("Deutscher Wetterdienst");
    const link = all(first(html, "#page-first .pagefirst__sources")!, "a").map((a) => a.attrs["href"]);
    expect(link).toEqual(["#pcard-warnings-sources"]);
    expect(html).toContain('id="pcard-warnings-sources"');
    // the weather could not be read; the roads could not be read, so the sentence is the error; a road reason comes first
    const jam = read("listRoadConditions", { lamp: "amber", lampReasons: [{ reason: "jam", lamp: "amber", count: 1 }], situations: [] });
    for (const reads of [{ roads, weather: null }, { roads: null, weather: amber }, { roads: jam, weather: amber }]) expect(block(page(reads))).not.toContain(SUMMARY);
    expect(block(page({ roads, weather: null }))).not.toContain("Wetterdienst");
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
  it.each(["de", "en", "tr"] as const)("the sources of the page, %s: the summary line, in German too", async (lang) => {
    const cache = createApiCache({ baseUrl: api.url, fetchImpl: fetch, env: {}, rules: SITE_CACHE_RULES });
    const a = await resolveMotorwayPage(lang, "a7", undefined, new URLSearchParams(), { cache, catalogue: cache });
    const html = a.state === "current" ? a.html : "";
    expect(all(first(html, "#mwk-weather")!, "li[id]").length).toBeGreaterThan(0);
    const foot = text(first(html, "#mw-sources")!);
    expect(foot).toContain(SUMMARY);
    expect(html).not.toMatch(SOURCE);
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
    const own = text(first(html, ".mwa__map .motorway__mapsrc")!);
    expect(own).toContain(SUMMARY);
    expect(own).not.toMatch(SOURCE);
  });
});

describe("the condition the warnings come with", () => {
  /** SYNTHETIC: the note as an answer carries it, in German for every language. */
  const NOTE = "© GeoBasis-DE / BKG 2021 (Daten modifiziert)";
  const FAMILIES = ["dwd_warnings", "dwd_warnings_en"];
  type Meta = { attribution?: { family: string }[]; notes?: { condition: string[]; purpose: string[] }; notesByFamily?: Record<string, unknown> };
  /** Puts the note into every `meta` that credits the warnings, a bundled card's own as well. */
  const note = (v: unknown): void => {
    if (typeof v !== "object" || v === null) return;
    const m = (v as { meta?: Meta }).meta;
    const owed = (Array.isArray(m?.attribution) ? m.attribution : []).map((a) => a.family).filter((f) => FAMILIES.includes(f));
    if (m !== undefined && owed.length > 0) {
      m.notes = { condition: [...(m.notes?.condition ?? []), NOTE], purpose: m.notes?.purpose ?? [] };
      m.notesByFamily = { ...m.notesByFamily, ...Object.fromEntries(owed.map((f) => [f, { condition: [NOTE], purpose: [] }])) };
    }
    Object.values(v).forEach(note);
  };
  /** The stand-in's answers with the note. */
  const noted = async (url: string, init: unknown): Promise<Response> => {
    const r = await fetch(url, init as RequestInit);
    const body: unknown = await r.json();
    note(body);
    return new Response(JSON.stringify(body), { status: r.status, headers: { "content-type": "application/json" } });
  };
  it("no credit of the warnings stands without it, on every page with lists", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    const api = await startApiStandIn({ city: { mode: "answer", clock: NOW.getTime() } });
    try {
      const credited: Record<string, number> = {};
      for (const [page, render] of Object.entries(PAGES_OF_LISTS)) {
        const html = await render(createApiCache({ baseUrl: api.url, fetchImpl: noted as never, env: {}, rules: SITE_CACHE_RULES }));
        const lines = all(html, "p.credit").map(text).filter((x) => x.includes(SUMMARY));
        credited[page] = lines.length;
        expect(lines.filter((x) => !x.includes(NOTE)), page).toEqual([]);
      }
      expect(credited["a motorway"]).toBeGreaterThanOrEqual(2);
      expect(credited["a city"]).toBeGreaterThanOrEqual(1);
      expect(credited["a Land"]).toBeGreaterThanOrEqual(1);
    } finally {
      vi.useRealTimers();
      await api.close();
    }
  }, 60_000);
  it("the motorway's sources keep the notes the conditions' answer names no family for", async () => {
    const LOOSE = "SYNTHETIC: a note of no family";
    const ELSEWHERE = "SYNTHETIC: a note of a family that has no line here";
    const api = await startApiStandIn({ city: { mode: "answer" } });
    const unsplit = async (url: string, init: unknown): Promise<Response> => {
      const r = await noted(url, init);
      const body = (await r.json()) as { meta: Meta };
      if (new URL(url).pathname.endsWith("/conditions")) Object.assign(body.meta, { notes: { condition: [LOOSE, NOTE, ELSEWHERE], purpose: [] }, notesByFamily: {} });
      else body.meta.notesByFamily = { ...body.meta.notesByFamily, no_line_here: { condition: [ELSEWHERE], purpose: [] } };
      return new Response(JSON.stringify(body), { status: r.status, headers: r.headers });
    };
    try {
      const html = await PAGES_OF_LISTS["a motorway"]!(createApiCache({ baseUrl: api.url, fetchImpl: unsplit as never, env: {}, rules: SITE_CACHE_RULES }));
      const foot = first(html, "#mw-sources")!;
      expect(text(foot)).toContain(NOTE);
      expect(text(foot).split(LOOSE)).toHaveLength(2);
      expect(text(foot).split(ELSEWHERE)).toHaveLength(2);
      // the note another answer names by its source stands with that source, not a second time among the loose ones
      expect(all(foot, "p.credit").map(text).filter((x) => x.includes(LOOSE) && x.includes(NOTE))).toEqual([]);
    } finally {
      await api.close();
    }
  });
  it.each(["de", "tr"] as const)("the marks on the motorway's map carry it, %s", (lang) => {
    const w = read("getWeatherRisk");
    const textOf = (h: string): string => text(first(h, "p.credit")!);
    const html = marksCreditHtml(lang, "marks", { ...w, meta: { ...w.meta, notesByFamily: Object.fromEntries(FAMILIES.map((f) => [f, { condition: [NOTE], purpose: [] }])) } });
    expect(textOf(html)).toContain(SUMMARY);
    expect(textOf(html)).toContain(NOTE);
    expect(textOf(marksCreditHtml(lang, "marks", w))).not.toContain(NOTE);
  });
  it("the example answer about a Land's warnings carries it", () => {
    const recorded = JSON.parse(readFileSync(new URL("./fixtures/site-examples-mcp.json", import.meta.url), "utf8")) as { examples: { weatherLand: { result: { structuredContent: Record<string, unknown>; _meta: Record<string, unknown> } } } };
    const { structuredContent: s, _meta: m } = recorded.examples.weatherLand.result;
    expect(projectSiteExample("weatherLand", s, m)?.notes).toBeUndefined();
    for (const p of [projectSiteExample("weatherLand", { ...s, conditionNote: NOTE }, m), projectSiteExample("weatherLand", s, { ...m, conditionNote: NOTE })]) {
      expect(p?.notes).toEqual([{ text: NOTE, lang: "de" }]);
      expect(answerCreditsHtml("tr", { key: "weatherLand", tool: "check_weather_warnings", askedAt: NOW.toISOString(), projection: p! })).toContain(NOTE);
    }
  });
});

describe("every other line", () => {
  it("any answer that credits the warnings, by the one line renderer: both families one line", () => {
    const r = read("listStateWeatherWarnings");
    const ctx = contextOf("de", r);
    expect(creditsOf(ctx).split(SUMMARY)).toHaveLength(2);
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
