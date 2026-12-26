/** What the warnings card says of a weather answer, before it is printed (`features/place/warnings.ts`, `road-forecast.ts`). SYNTHETIC answers. */
import { describe, expect, it } from "vitest";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { forecastSources, ROAD_WEATHER_HOURS, roadsAheadOf } from "../src/features/place/road-forecast.js";
import { warningsOf } from "../src/features/place/warnings.js";
import type { Lang } from "../src/site/pages.js";

const NOW = new Date("2026-12-25T09:00:30Z");
const HOUR = 3_600_000;
type Row = Record<string, unknown>;
const later = (hours: number): string => new Date(Date.parse("2026-12-25T09:00:00Z") + hours * HOUR).toISOString();
const line = (family: string, domain = "weather"): Row => ({ family, domain, text: family });
const read = (data: Row, meta: Row = {}, stale = false): BlockRead => ({ data: { warnings: [], roadForecast: [], ...data }, meta: { attribution: [line("dwd_warnings"), line("dwd_road_forecast")], notesByFamily: {}, notes: { condition: [], purpose: [] }, warnings: [], generatedAt: NOW.toISOString(), ...meta }, heldMs: 0, stale }) as unknown as BlockRead;
const FROST: Row = { headline: "Amtliche WARNUNG vor FROST", description: "Es tritt Frost auf.", event: "FROST", hazard: "frost", level: 1, validity: { until: later(8) }, sourceFamily: "dwd_warnings" };
const station = (name: string, hours: readonly Row[], o: Row = {}): Row => ({ name, distanceM: 4200, segmentType: 2, hours, ...o });
const hour = (h: number, o: Row = {}): Row => ({ validAt: later(h), runAt: later(-1), roadCondition: 1, surfaceTempC: -1.25, airTempC: null, ...o });
const said = (lang: Lang, r: BlockRead) => {
  const w = warningsOf(lang, r, NOW);
  if (typeof w === "string") throw new Error(w);
  return w;
};

describe("the warnings", () => {
  const c = BLOCKS_COPY.de.place.warnings;
  it("are not known without an answer, and quiet where none is in force and no road is forecast", () => {
    expect(warningsOf("de", null, NOW)).toBe("unread");
    expect(warningsOf("de", read({ warnings: null }), NOW)).toBe("unread");
    expect(warningsOf("de", read({}), NOW)).toBe("quiet");
  });
  it("old ones with none listed are said to be old, never none", () => {
    for (const old of [read({}, {}, true), read({}, { freshness: [{ family: "dwd_warnings", stale: true, dataAsOf: later(-9) }] })]) expect(said("de", old)).toMatchObject({ lead: BLOCKS_COPY.de.state.weatherStale, lines: [] });
  });
  it("in the DWD's own words on its own languages' pages, in the page's elsewhere with the German within reach", () => {
    const english = { headline: "Official WARNING of FROST", unaltered: true, sourceFamily: "dwd_english" };
    expect(said("de", read({ warnings: [FROST] })).lines).toEqual([{ headline: { text: FROST["headline"], own: true }, level: c.level[1], until: c.until.replace("{t}", "18:00"), german: [] }]);
    const en = said("en", read({ warnings: [{ ...FROST, english }] }));
    expect(en.lines[0]).toMatchObject({ headline: { text: english.headline, own: true }, german: [] });
    expect(en.sources).toContain(english);
    const altered = said("en", read({ warnings: [{ ...FROST, english: { ...english, unaltered: false } }] }));
    expect(altered.lines[0]).toMatchObject({ headline: { text: BLOCKS_COPY.en.hazards.frost, own: false }, german: [FROST["headline"], FROST["description"]] });
    expect(altered.sources).toHaveLength(1);
  });
  it("without a level, an end or a kind say only what is known", () => {
    expect(said("fr", read({ warnings: [{ level: 7 }] })).lines).toEqual([{ headline: null, level: "", until: BLOCKS_COPY.fr.place.warnings.open, german: [null, null] }]);
    expect(said("de", read({ warnings: [FROST, FROST] })).lead).toBe(c.count.replace("{n}", "2"));
  });
  it("are credited by their own line beside the forecast's, and not where none is shown", () => {
    const roadForecast = [station("Musterbrücke", [hour(1)])];
    const families = (r: BlockRead): unknown[] => said("de", r).sources.map((x) => x["sourceFamily"]);
    expect(families(read({ roadForecast }))).toEqual(["dwd_road_forecast"]);
    expect(families(read({ roadForecast, warnings: [FROST] }))).toEqual(["dwd_warnings", "dwd_road_forecast"]);
    expect(families(read({ roadForecast }, {}, true))).toEqual(["dwd_warnings", "dwd_road_forecast"]);
    expect(families(read({ warnings: [FROST] }))).toEqual(["dwd_warnings"]);
  });
});

describe("the road forecast", () => {
  const c = BLOCKS_COPY.de.mw.roadWeather;
  const of = (...roadForecast: readonly Row[]) => roadsAheadOf("de", read({ roadForecast }), NOW);
  it("is none without an hour to come, or of a run over a day old", () => {
    expect(of()).toBeNull();
    expect(of(station("A", []))).toBeNull();
    expect(of(station("A", [hour(-1), { validAt: "?" }]))).toBeNull();
    expect(of(station("A", [hour(1, { runAt: later(-25) })]))).toBeNull();
    expect(of(station("A", [hour(1, { runAt: later(-23) })]))?.old).toBe(true);
    expect(of(station("A", [hour(1, { runAt: later(-3) })]))?.old).toBe(false);
  });
  it("lists the nearest station's next hours in their order, no more than the card's", () => {
    const f = of(station("A", [hour(2, { airTempC: 3 }), hour(1, { roadCondition: 99, surfaceTempC: null }), ...Array.from({ length: 9 }, (_, i) => hour(i + 3))]));
    expect(f?.nearest.hours).toHaveLength(ROAD_WEATHER_HOURS);
    expect(f?.nearest.hours.slice(0, 2)).toEqual([
      { when: "11:00", says: `${c.tempNone}, ${c.clsNone}` },
      { when: "12:00", says: `${c.air.replace("{v}", "3,0")} · ${c.temp.replace("{v}", "−1,2")}, ${String(c.cls[1])}` },
    ]);
  });
  it("names the stations only where one has a slippery hour within the day", () => {
    expect(of(station("A", [hour(1), hour(25, { roadCondition: 3 })]))?.stations).toEqual([]);
    const f = of(station("A", [hour(1)]), station("B", [hour(1), hour(2, { roadCondition: 3 })], { segmentType: 1, distanceM: null }), station("C", [hour(1, { roadCondition: 6 })]));
    expect(f?.stations).toEqual([
      { name: "A", where: `${c.segment.bridge}, 4,2 km`, slip: null },
      { name: "B", where: c.segment.road, slip: c.slip.replace("{t}", "12:00").replace("{cls}", String(c.cls[3])).replace("{temp}", c.temp.replace("{v}", "−1,2")) },
    ]);
  });
  it("is credited to the sources its stations name, else to the first forecast, else to the weather lines that are no warning's", () => {
    const named = station("A", [], { sourceFamily: "land_forecast" });
    expect(forecastSources(read({ roadForecast: [named, station("B", [])] }))).toEqual([named]);
    expect(forecastSources(read({}))).toEqual([{ sourceFamily: "dwd_road_forecast" }]);
    const attribution = [line("dwd_warnings"), line("other_warnings"), line("other_forecast"), line("roads", "roads")];
    expect(forecastSources(read({ warnings: [{ sourceFamily: "other_warnings" }] }, { attribution }))).toEqual([{ sourceFamily: "other_forecast" }]);
  });
});
