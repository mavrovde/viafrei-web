/**
 * Old weather data on every page that shows the DWD's warnings (the API's `meta.freshness` calls the family stale, or
 * the site's copy is past its life): the page says that the data is old and since when. It never says "warning, 0",
 * never "no warning", and no lamp is green on it. A source out of sight is not worded as a traffic warning.
 */
import { describe, expect, it } from "vitest";
import { all, first, parse, text as textOf, type El } from "@viafrei/design/testing";
import { berlinWhen, type BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { aroundAmpelHtml } from "../src/features/motorway/around-ampel.js";
import { layoutCardsHtml } from "../src/blocks/motorway-card.js";
import { ampelHtml } from "../src/features/motorway/ampel.js";
import { weatherCard as motorwayWeather } from "../src/features/motorway/weather.js";
import { renderPlaceCards } from "../src/features/place/set.js";
import { firstReason } from "../src/blocks/place-cards.js";
import type { PlaceCardReads } from "../src/features/place/reads.js";
import { weatherCard as stateWeather } from "../src/features/state/warnings.js";
import { weatherAsk } from "../src/lib/place-asks.js";
import { LIVE_LANGS as LANGS, type Lang } from "../src/site/pages.js";
import { snapshotOf } from "./api-mock.js";

function one(html: string | El, selector: string): El {
  const e = first(html, selector);
  if (e === null) throw new Error(`no ${selector}`);
  return e;
}
const text = (x: string | El): string => textOf(typeof x === "string" ? parse(x).root : x);
const NOW = new Date("2026-12-22T08:35:00Z");
const SINCE = "2026-12-22T05:35:00.000Z";
type Fresh = { family: string; dataAsOf: string | null; stale: boolean };
type Body = { data: Record<string, unknown>; meta: BlockRead["meta"] };
const WARNING = { headline: "FROST", event: "FROST", level: 1, inForce: true, validity: { from: SINCE, until: "2026-12-22T20:00:00Z" }, sourceFamily: "dwd_warnings" };

const fresh = (family: string, stale: boolean, dataAsOf: string | null = stale ? SINCE : NOW.toISOString()): Fresh => ({ family, dataAsOf, stale });
const OLD = [fresh("dwd_warnings", true), fresh("dwd_road_forecast", false)];
const CURRENT = [fresh("dwd_warnings", false), fresh("dwd_road_forecast", false)];
function read(op: string, data: Record<string, unknown>, freshness: readonly Fresh[], stale = false): BlockRead {
  const s = structuredClone(snapshotOf<Body>(op));
  if (s === undefined) throw new Error(`no recorded ${op}`);
  return { data: { ...s.data, ...data }, meta: { ...s.meta, notesByFamily: {}, generatedAt: NOW.toISOString(), freshness }, heldMs: 0, stale };
}
const weather = (lamp: string, warnings: readonly unknown[], freshness: readonly Fresh[], stale = false): BlockRead => read("getWeatherRisk", { lamp, warnings, roadForecast: [] }, freshness, stale);
const greenRoads = (): BlockRead => read("listRoadConditions", { lamp: "green", lampReasons: [], situations: [] }, []);
const none: PlaceCardReads = { roads: null, weather: null, parking: null, lorry: null, charging: null, nearby: null, stops: null, speed: null };
/** The cards of a place page, or of a station's area (a point: `slug` null). */
const cards = (lang: Lang, w: BlockRead, slug: string | null = "koeln"): string => renderPlaceCards(lang, { ...none, roads: greenRoads(), weather: w }, { label: "Köln", slug, now: NOW });
const stand = (lang: Lang): string => fill(BLOCKS_COPY[lang].mw.page.stand, { t: berlinWhen(lang, new Date(SINCE), NOW) });
const oldReason = (lang: Lang): string => `${BLOCKS_COPY[lang].mw.cards.kind.weather}: ${BLOCKS_COPY[lang].mw.panels.state.stale} · ${stand(lang)}`;
const oldText = (lang: Lang): string => BLOCKS_COPY[lang].state.weatherStale;
const oldLine = (lang: Lang): string => fill(BLOCKS_COPY[lang].sources.old, { t: berlinWhen(lang, new Date(SINCE), NOW) });
const reasons = (html: string, id: string): string[] => all(one(html, id), ".ampel__reason").map((x) => text(x));

describe.each(LANGS)("old weather data, %s", (lang) => {
  const c = BLOCKS_COPY[lang];

  it("place and station cards: the lamp's reason and the card say the data is old and since when, not that there is a warning", () => {
    for (const slug of ["koeln", null]) {
      const html = cards(lang, weather("amber", [], OLD), slug);
      expect(one(html, "#place-ampel").attrs["class"]).toContain("ampel--yellow");
      expect(reasons(html, "#place-ampel")).toEqual([oldReason(lang)]);
      const card = one(html, "#pcard-warnings");
      expect(text(card)).toContain(oldText(lang));
      expect(text(card)).toContain(oldLine(lang));
      expect(text(card)).not.toContain(c.place.warnings.clear);
      expect(one(card, ".fresh").attrs["class"]).toContain("fresh--stale");
      expect(first(html, ".place__clear")).toBeNull();
    }
    expect(firstReason(lang, greenRoads(), weather("amber", [], OLD), NOW)?.text).toBe(oldReason(lang));
  });

  it("place cards: never green on old warnings, whatever the answer's lamp says, nor on a kept copy past its life", () => {
    for (const w of [weather("green", [], OLD), weather("green", [], OLD.map((f) => ({ ...f, stale: false })), true)]) {
      const html = cards(lang, w);
      expect(one(html, "#place-ampel").attrs["class"]).toContain("ampel--yellow");
      expect(reasons(html, "#place-ampel")).toEqual([oldReason(lang)]);
      expect(first(html, ".place__clear")).toBeNull();
    }
  });

  it("place cards: an old answer with a warning keeps the warning and says it is old", () => {
    const html = cards(lang, weather("amber", [WARNING], OLD));
    expect(reasons(html, "#place-ampel")).toEqual([`${c.mw.ampel.why.warning} · ${c.place.warnings.countOne}`, oldReason(lang)]);
    expect(all(one(html, "#pcard-warnings"), ".pcard__list li")).toHaveLength(1);
  });

  it("place cards: current warnings are as before, and an amber lamp from the road forecast names the forecast", () => {
    const quiet = cards(lang, weather("green", [], CURRENT));
    expect(one(quiet, "#place-ampel").attrs["class"]).toContain("ampel--green");
    expect(text(one(quiet, ".place__clear"))).toContain(c.place.warnings.clear);
    expect(reasons(cards(lang, weather("amber", [WARNING], CURRENT)), "#place-ampel")).toEqual([`${c.mw.ampel.why.warning} · ${c.place.warnings.countOne}`]);
    const road = cards(lang, weather("amber", [], [fresh("dwd_warnings", false), fresh("dwd_road_forecast", true)]));
    expect(reasons(road, "#place-ampel")).toEqual([`${c.mw.cards.kind.roadweather}: ${c.mw.panels.state.stale} · ${stand(lang)}`]);
    expect(reasons(cards(lang, weather("amber", [], CURRENT)), "#place-ampel")).toEqual([`${c.mw.cards.kind.weather}: ${c.mw.ampel.sight.word}`]);
  });

  it("the motorway's weather card: no 'none', no quiet row, the old sentence", () => {
    const w = (freshness: readonly Fresh[]): string => motorwayWeather(lang, { ...weather("amber", [], freshness), data: { road: "A3", warnings: [] } }, NOW);
    expect(text(w(OLD))).toContain(oldText(lang));
    expect(text(w(OLD))).toContain(oldLine(lang));
    expect(text(w(OLD))).not.toContain(c.mw.weather.none);
    expect(one(w(OLD), ".fresh").attrs["class"]).toContain("fresh--stale");
    expect(layoutCardsHtml(lang, [w(OLD)], null, NOW)).toMatchObject({ grid: ["weather"], quiet: [] });
    expect(text(w(CURRENT))).toContain(c.mw.weather.none);
    expect(layoutCardsHtml(lang, [w(CURRENT)], null, NOW)).toMatchObject({ grid: [], quiet: ["weather"] });
  });

  it("the motorway's Ampel: old warnings are named with their last good check, another source is 'limited sight'", () => {
    const r = read("getMotorwayConditions", {}, []);
    const ampel = (sight: readonly unknown[]): string[] => {
      const d = { lamp: "amber", lampReasons: [{ reason: "limited_sight", lamp: "amber", count: sight.length }], situations: [], roadWide: null, roadStatus: null, sight, sourceStamps: [{ family: "dwd_warnings", lastCheckedAt: SINCE, possiblyStale: true }] };
      return reasons(ampelHtml(lang, "A3", d as unknown as Parameters<typeof ampelHtml>[2], r, NOW), "#motorway-ampel");
    };
    expect(ampel([{ group: "weather", state: "stale" }, { group: "roads", state: "fresh" }])).toEqual([oldReason(lang)]);
    expect(ampel([{ group: "weather", state: "stale" }, { group: "roads", state: "stale" }])).toEqual([oldReason(lang), c.mw.ampel.sight.word]);
    expect(ampel([{ group: "weather", state: "missing" }])).toEqual([`${c.mw.cards.kind.weather}: ${c.mw.ampel.sight.word}`]);
    expect(ampel([{ group: "roads", state: "stale" }])).toEqual([c.mw.ampel.sight.word]);
  });

  it("the position's and the place's roads: a source out of sight is not a warning", () => {
    const reason = { reason: "limited_sight", lamp: "amber" as const, count: 2 };
    const around = { road: "A3", lamp: { lamp: "amber", reasons: [reason] }, items: [], onRoad: true, radiusKm: 25 } as unknown as Parameters<typeof aroundAmpelHtml>[1];
    expect(reasons(aroundAmpelHtml(lang, around, null, NOW, NOW, NOW, false), "#motorway-ampel-around")).toEqual([c.mw.ampel.sight.word]);
    expect(firstReason(lang, read("listRoadConditions", { lamp: "amber", lampReasons: [reason] }, []), null, NOW)?.text).toBe(c.mw.ampel.sight.word);
  });

  it("the Land's weather card: old with none listed is unknown, old with rows keeps them under the sentence", () => {
    const w = (events: readonly unknown[], freshness: readonly Fresh[], stale = false): string => stateWeather(lang, "05", read("listStateWeatherWarnings", { events }, freshness, stale), NOW);
    const row = { event: "FROST", level: 1, cells: 4, notices: 1, until: null };
    expect(text(one(w([], OLD), ".statepage__failed"))).toBe(oldText(lang));
    expect(text(w([], OLD))).toContain(oldLine(lang));
    expect(first(w([], OLD), ".statepage__none")).toBeNull();
    expect(text(one(w([row], OLD), ".statepage__failed"))).toBe(oldText(lang));
    expect(all(w([row], OLD), ".statepage__warn")).toHaveLength(1);
    expect(all(w([row], CURRENT, true), ".statepage__warn")).toHaveLength(0);
    expect(first(w([], CURRENT), ".statepage__failed")).toBeNull();
    expect(first(w([], CURRENT), ".statepage__none")).not.toBeNull();
  });
});

describe("old weather data with no known instant", () => {
  const w = weather("amber", [], [fresh("dwd_warnings", true, null), fresh("dwd_road_forecast", false)]);
  it("says it is old without a time, and never signs the card live by another source", () => {
    const html = cards("de", w);
    expect(reasons(html, "#place-ampel")).toEqual([`${BLOCKS_COPY.de.mw.cards.kind.weather}: ${BLOCKS_COPY.de.mw.panels.state.stale}`]);
    expect(text(one(html, "#pcard-warnings"))).toContain(BLOCKS_COPY.de.state.weatherStale);
    expect(first(one(html, "#pcard-warnings"), ".fresh--live")).toBeNull();
  });
  it("a time that is no date is left out of the reason, the card and the forecast: the page renders", () => {
    const c = BLOCKS_COPY.de;
    const bad = "2026-13-45T99:00:00Z";
    // the road forecast's reason under current warnings
    const forecast = cards("de", weather("amber", [], [fresh("dwd_warnings", false), fresh("dwd_road_forecast", true, bad)]));
    expect(reasons(forecast, "#place-ampel")).toEqual([`${c.mw.cards.kind.roadweather}: ${c.mw.panels.state.stale}`]);
    expect(reasons(cards("de", weather("amber", [], [fresh("dwd_warnings", true, bad)])), "#place-ampel")).toEqual([`${c.mw.cards.kind.weather}: ${c.mw.panels.state.stale}`]);
    // the motorway's last check
    const d = { lamp: "amber", lampReasons: [{ reason: "limited_sight", lamp: "amber", count: 1 }], situations: [], roadWide: null, roadStatus: null, sight: [{ group: "weather", state: "stale" }], sourceStamps: [{ family: "dwd_warnings", lastCheckedAt: bad }] };
    const ampel = ampelHtml("de", "A3", d as unknown as Parameters<typeof ampelHtml>[2], read("getMotorwayConditions", {}, []), NOW);
    expect(reasons(ampel, "#motorway-ampel")).toEqual([`${c.mw.cards.kind.weather}: ${c.mw.panels.state.stale}`]);
    // a warning's own end
    const endless = { ...WARNING, validity: { from: SINCE, until: bad } };
    expect(text(one(cards("de", weather("amber", [endless], CURRENT)), "#pcard-warnings"))).toContain(c.place.warnings.open);
    expect(text(motorwayWeather("de", read("getMotorwayConditions", { warnings: [{ warning: endless, stretch: null }] }, CURRENT), NOW))).toContain("FROST");
  });
  it("the assistant's example says no 'none in force' of old warnings", () => {
    expect(weatherAsk(w)).toBeNull();
    expect(weatherAsk(weather("green", [], CURRENT))?.projection.variant).toBe("none");
  });
});
