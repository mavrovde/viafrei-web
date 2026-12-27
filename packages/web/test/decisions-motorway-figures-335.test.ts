/** The figures a motorway page derives: a jam's detail, the measured traffic, the way without a fast charger, a lorry limit in words. */
import { describe, expect, it } from "vitest";
import { hatchedHtml } from "../src/blocks/hatched-marks.js";
import { lorryKindOf, lorryOfferHtml, lorryWhatHtml } from "../src/blocks/lorry-words.js";
import { CHARGING_SITES_MAX, chargingGapHtml, longestGapOf } from "../src/blocks/motorway-charging-gap.js";
import type { RoadJunction } from "../src/blocks/motorway-first.js";
import { jamHtml, jamsOf } from "../src/blocks/motorway-jam.js";
import { measuredFamilies, measuredHtml, measuredOf } from "../src/blocks/motorway-measured.js";
import { each, hours, links, NOON, words } from "./fixtures/motorway-decisions.js";

type Row = Readonly<Record<string, unknown>>;

describe("a jam's detail", () => {
  const TREND = { direction: "growing", earlier: 1_650, earlierAt: hours(-0.5), metric: "length" };
  const USUAL = { verdict: "usual", weekday: 7, hour: 23, jamWeeks: 3, weeks: 8 };
  const LONG = { dayKind: "weekday", fromHours: 1, toHours: 2, cases: 9, weeks: 8 };
  const said = (jam: Row | undefined): string => words(jamHtml("de", jam as Record<string, unknown> | undefined, NOON));
  it.each<[string, Row | undefined, string]>([
    ["it grows, by its length", { trend: TREND }, "wächst (vor 30 Min.: ca. 1,7 km)"],
    ["it shrinks, by the time it costs", { trend: { ...TREND, direction: "shrinking", metric: "delay", earlier: 630 } }, "geht zurück (vor 30 Min.: +11 min)"],
    ["it stays; what was measured this minute was a minute ago", { trend: { ...TREND, direction: "stable", earlierAt: hours(0) } }, "unverändert (vor 1 Min.: ca. 1,7 km)"],
    ["a trend, a measure or a time nobody knows is not said", { trend: { ...TREND, direction: "x" }, usual: { ...USUAL, verdict: "x" }, howLong: { ...LONG, dayKind: "x" } }, ""],
    ["another measure", { trend: { ...TREND, metric: "x" } }, ""],
    ["no earlier figure", { trend: { ...TREND, earlier: null } }, ""],
    ["no earlier time", { trend: { ...TREND, earlierAt: null } }, ""],
    ["usual, up to midnight", { usual: USUAL }, "für Sonntag 23–00 Uhr üblich (Stau in 3 von 8 Wochen)"],
    ["unusual, on a Monday morning", { usual: { ...USUAL, verdict: "unusual", weekday: 1, hour: 7 } }, "für Montag 07–08 Uhr ungewöhnlich (Stau in 3 von 8 Wochen)"],
    ["no weekday", { usual: { ...USUAL, weekday: null } }, ""],
    ["a weekday that is none", { usual: { ...USUAL, weekday: 8 } }, ""],
    ["no hour", { usual: { ...USUAL, hour: null } }, ""],
    ["no weeks with a jam", { usual: { ...USUAL, jamWeeks: null } }, ""],
    ["no weeks", { usual: { ...USUAL, weeks: null } }, ""],
    ["how long, on workdays", { howLong: LONG }, "Staus an dieser Stelle lösten sich werktags meist innerhalb von 1–2 Std. auf (9 Fälle in 8 Wochen)"],
    ["one figure, at the weekend", { howLong: { ...LONG, dayKind: "weekend", fromHours: 2 } }, "Staus an dieser Stelle lösten sich am Wochenende meist innerhalb von 2 Std. auf (9 Fälle in 8 Wochen)"],
    ...["fromHours", "toHours", "cases", "weeks"].map((k): [string, Row, string] => [`how long without ${k}`, { howLong: { ...LONG, [k]: null } }, ""]),
    ["all of it on one line", { trend: { ...TREND, metric: "delay", earlier: 60 }, usual: USUAL }, "wächst (vor 30 Min.: +1 min) · für Sonntag 23–00 Uhr üblich (Stau in 3 von 8 Wochen)"],
    ["none of it", {}, ""],
    ["no jam", undefined, ""],
  ])("%s", (_, jam, text) => expect(said(jam)).toBe(text));
  it("no line at all where nothing is known", () => expect(jamHtml("de", {}, NOON)).toBe(""));

  it("is found by the operator's ids of the report, each of them", () => {
    const jam = { trend: 1 };
    const events = [{ jam, siteIds: ["a", 5, "b"] }, { jam: null, siteIds: ["c"] }, { jam }, "x", null];
    expect([...jamsOf({ motorway: { events } })]).toEqual([["autobahn:a", jam], ["autobahn:b", jam]]);
    for (const none of [null, {}, { motorway: null }, { motorway: {} }]) expect(jamsOf(none).size).toBe(0);
  });
});

describe("the measured traffic", () => {
  const ALL = { measuredAt: hours(-1), sites: 9, standstill: 1, slow: 2, heavy: 0, free: 6, laneSites: 0, slowNear: ["Ost", " ", 4, "West"] };
  const of = (o: Row = {}) => measuredOf({ motorway: { measured: { ...ALL, ...o } } });
  const said = (o: Row = {}): string => words(measuredHtml("de", of(o), NOON));
  it.each<[string, Row, string]>([
    ["the levels with a site, and where it is slow", {}, "Verkehrslage an 9 Messstellen (NRW, Stand 11:00): 1 Stillstand, 2 zähfließend, 6 frei; Stillstand oder zähfließend bei Ost, West."],
    ["the free ones even when there are none", { standstill: 0, slow: 0, heavy: 9, free: 0, slowNear: [] }, "Verkehrslage an 9 Messstellen (NRW, Stand 11:00): 9 dicht, 0 frei."],
    ["one site, read by its lanes", { sites: 1, standstill: 0, slow: 0, free: 1, laneSites: 1, slowNear: null }, "Verkehrslage an 1 Messstelle (NRW, Stand 11:00): 1 frei; davon 1 ohne aktuellen Querschnittswert, nach dem langsamsten Fahrstreifen gezählt."],
    ["how it was read not said", { laneSites: null, slowNear: [] }, "Verkehrslage an 9 Messstellen (NRW, Stand 11:00): 1 Stillstand, 2 zähfließend, 6 frei."],
    ["no reading without a site", { sites: 0 }, ""],
    ...["measuredAt", "sites", "standstill", "slow", "heavy", "free"].map((k): [string, Row, string] => [`none without ${k}`, { [k]: null }, ""]),
  ])("%s", (_, o, text) => expect(said(o)).toBe(text));
  it("none from an answer without one", () => {
    for (const data of [null, {}, { motorway: null }, { motorway: { measured: null } }]) expect(measuredOf(data)).toBeNull();
  });
  it("is credited to the sources that answered: the cross-sections', the lanes', or both", () => {
    const [CROSS, LANES] = [["los_nrw", "los_nrw_sites"], ["los_nrw_lanes", "los_nrw_lane_sites"]] as const;
    expect([measuredFamilies(of()), measuredFamilies(of({ laneSites: 9 })), measuredFamilies(of({ laneSites: 3 })), measuredFamilies(of({ laneSites: null })), measuredFamilies(null)]).toEqual([CROSS, LANES, [...CROSS, ...LANES], CROSS, []]);
  });
});

describe("the longest way without a fast charger", () => {
  const j = (name: string, km: number | null, number: string | null = null): RoadJunction => ({ id: `id-${name}`, number, name, kind: "junction", state: null, lat: 0, lon: 0, km });
  const ROAD = [j("A", 0), j("B", 10), j("C", 40), j("D", 60), j("E", 90)];
  const site = (kw: unknown, at: string | null): Row => ({ maxPowerKw: kw, junction: at === null ? null : { id: `id-${at}` } });
  const gap = (sites: readonly Row[], js: readonly RoadJunction[] = ROAD): string | null => {
    const g = longestGapOf(js, sites);
    return g === null || g === "none" ? g : `${g.from.name}-${g.to.name} ${String(g.km)}`;
  };
  it.each<[string, readonly Row[], readonly RoadJunction[] | undefined, string | null]>([
    ["between two chargers, in whatever order they are listed", [site(150, "D"), site(300, "B"), site(150, "B")], undefined, "B-D 50"],
    ["from the road's start", [site(150, "D")], undefined, "A-D 60"],
    ["to the road's end", [site(150, "B")], undefined, "B-E 80"],
    ["of two alike the first", [site(150, "B"), site(150, "C")], [j("A", 0), j("B", 30), j("C", 60)], "A-B 30"],
    ["a road counted from its end", [site(150, "B")], [j("A", 90), j("B", 80), j("C", 0)], "B-C 80"],
    ["just under fast is not fast", [site(149, "B"), site(150, "C")], undefined, "C-E 50"],
    ["none of a known power is fast", [site(149, "B"), site(null, "C")], undefined, "none"],
    ["no power known", [site(null, "B"), site(0, "B"), site("150", "B")], undefined, null],
    ["no site", [], undefined, null],
    ["no fast one at a junction", [site(150, null)], undefined, null],
    ["one at a junction, another at none", [site(150, null), site(150, "D")], undefined, "A-D 60"],
    ["one at a junction the road's list does not hold", [site(150, "X"), site(150, "D")], undefined, null],
    ["a stop without its kilometre: no other way is the longest", [site(150, "B"), site(150, "C")], [j("A", 0), j("B", null), j("C", 40), j("D", 90)], null],
    ["the first stop without its kilometre", [site(150, "B")], [j("A", null), j("B", 10), j("C", 40)], null],
    ["a road of no length", [site(150, "B")], [j("A", 5), j("B", 5)], null],
    ["two junctions are a road", [site(150, "A")], [j("A", 0), j("B", 5)], "A-B 5"],
    ["one is none", [site(149, "A")], [j("A", 0)], null],
    ["a full answer may lack a site", Array.from({ length: CHARGING_SITES_MAX }, () => site(150, "B")), undefined, null],
    ["one short of full does not", Array.from({ length: CHARGING_SITES_MAX - 1 }, () => site(150, "B")), undefined, "B-E 80"],
  ])("%s", (_, sites, js, said) => expect(gap(sites, js)).toBe(said));

  it("a junction without the list's id is found by its name and number together", () => {
    const js = [j("A", 0), j("M", 10, "1"), j("M", 50, "2"), j("N", 70, "2"), j("E", 90)];
    const at = (junction: Row): string | null => gap([{ maxPowerKw: 150, junction }], js);
    expect([at({ name: "M", number: "2" }), at({ name: "N", number: "2" }), at({ name: "E" }), at({ name: "M" })]).toEqual(["A-M 50", "A-N 70", "A-E 90", null]);
  });

  it("the card says it, with how many sites there are of each power", () => {
    const sites = [site(49, "B"), site(50, "B"), site(149, "B"), site(150, "D"), site(null, "B")];
    expect(each(chargingGapHtml("de", ROAD, sites), "p").slice(0, 2)).toEqual([
      "Längste Strecke ohne eine der hier gelisteten Ladestationen ab 150 kW (mit bekannter Leistung und Anschlussstelle): von AS A bis AS D, etwa 60 km (schematisch).",
      "Nach Leistung: unter 50 kW: 1 · 50 bis 149 kW: 2 · ab 150 kW: 1 · ohne Angabe: 1.",
    ]);
    expect(each(chargingGapHtml("de", ROAD, [site(50, "B")]), "p").slice(0, 2)).toEqual(["Keine der hier gelisteten Ladestationen mit bekannter Leistung erreicht 150 kW.", "Nach Leistung: 50 bis 149 kW: 1."]);
    expect(each(chargingGapHtml("de", ROAD, [site(150, null)]), "p")[0]).toBe("Nach Leistung: ab 150 kW: 1.");
    expect(chargingGapHtml("de", ROAD, [])).toBe("");
  });
});

describe("a lorry restriction in words", () => {
  it.each<[Row, string]>([
    [{ kind: "max_height", value: 3.8, unit: "m" }, "Durchfahrtshöhe 3,8 m"],
    [{ kind: "height", value: 3.8, unit: "m", sign: "265" }, "Durchfahrtshöhe 3,8 m"],
    [{ kind: "weight", value: null, unit: "t" }, "Gewichtsgrenze (Wert nicht angegeben, es gilt die Beschilderung vor Ort)"],
    [{ kind: "weight", value: 7.5 }, "Gewichtsgrenze (Wert nicht angegeben, es gilt die Beschilderung vor Ort)"],
    [{ kind: "ban", value: 7.5, unit: "t" }, "Lkw-Verbot über 7,5 t"],
    [{ kind: "ban", value: 7.5, unit: "t", sign: " 253-1 " }, "Lkw-Verbot über 7,5 t (Zeichen 253-1)"],
    [{ kind: "ban", value: 7.5, unit: "t", sign: "Lkw frei" }, "Lkw-Verbot über 7,5 t"],
    [{ kind: "ban" }, "Lkw-Verbot (Gewicht, Fahrzeugklasse und Zeiten nicht angegeben, es gilt die Beschilderung vor Ort)"],
    [{ kind: "ban", sign: "253" }, "Lkw-Verbot (Wert nicht angegeben, es gilt die Beschilderung vor Ort)"],
    [{ kind: "hazmat" }, "Gefahrgutverbot"],
    [{ kind: "neu", sign: "999", value: 3, unit: "m" }, "Verkehrszeichen 999"],
    [{ kind: " " }, "Verkehrszeichen"],
    [{}, "Verkehrszeichen"],
    [{ kind: "hazmat", additionalSigns: [" 22-6 h ", " ", 4, "frei"] }, "Gefahrgutverbot, Zusatzzeichen „ 22-6 h “, Zusatzzeichen „ frei “"],
  ])("%j: %s", (x, said) => expect(words(lorryWhatHtml("de", x as Record<string, unknown>))).toBe(said));
  it("a sign's text stands in its quotes without the spaces around it", () => expect(lorryWhatHtml("de", { kind: "hazmat", additionalSigns: [" 22-6 h "] })).toContain(">22-6 h</span>"));
  it("a kind by its own name, by the network's, else a sign; an object's own words are no kind", () => {
    expect(["max_width", "axle_load", "neu", "toString"].map(lorryKindOf)).toEqual(["max_width", "max_axle_load", "other", "other"]);
  });
  it("the offer names one database, or each of several, and leads to the imprint", () => {
    const db = (...dbs: readonly string[]): string => words(lorryOfferHtml("de", dbs));
    expect(db("X")).toMatch(/^Diese Lkw-Einträge stammen aus unserer aus „X“ abgeleiteten/u);
    expect(db("X", "Y")).toMatch(/^Die Einträge aus „X“ und „Y“ auf/u);
    expect(db("X", "Y", "Z")).toMatch(/^Die Einträge aus „X“, „Y“ und „Z“ auf/u);
    expect(lorryOfferHtml("de", [])).toBe("");
    expect(links(lorryOfferHtml("de", ["X"]))).toEqual(["Impressum -> /impressum"]);
  });
});

it("the hatch of a roadworks mark is a third of its width, on a small map as well", () => {
  const figures = (width: number): string[] => [...hatchedHtml("h", "M0 0", width).matchAll(/ (?:stroke-)?width="([\d.]+)"/gu)].map((m) => m[1]!);
  // the pattern, its ground, its line, the mark's stroke
  expect([figures(3), figures(0.01)]).toEqual([["1", "1", "0.5", "2.4"], ["0.003", "0.003", "0.002", "0.008"]]);
});
