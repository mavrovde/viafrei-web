/** The road page's first block: which reports it lists and how it says their place and time, its sentence, its chips and its sources. */
import { describe, expect, it } from "vitest";
import { junctionOfName, motorwayFirstHtml, stretchOf, whenOfRow, type RoadJunction } from "../src/blocks/motorway-first.js";
import { creditsIn, withoutCredits } from "../src/lib/sources-line.js";
import { shortSource } from "@viafrei/design";
import type { PlacedReport } from "../src/features/motorway/junctions.js";
import { answer, credit, each, hours, links, NOON, report, words } from "./fixtures/motorway-decisions.js";

const j = (id: string, number: string | null, name: string): RoadJunction => ({ id, number, name, kind: "junction", state: null, lat: 50, lon: 7 });

describe("the junction a report's position names", () => {
  const ROAD = [j("ost", "3", "AS Ost"), j("west3", "3", "West"), j("west5", "5", "AS West "), j("west", null, "West"), j("blank", null, " ")];
  it.each([
    ["West", "5", "west5"],
    ["AK West", "5", "west5"],
    ["west ", "3", "west3"],
    ["West", "9", "west3"],
    ["West", null, "west3"],
    ["West", undefined, "west3"],
    ["West", "", "west3"],
    ["Süd", "5", undefined],
    ["", null, undefined],
    [" ", null, undefined],
    [null, "5", undefined],
    [undefined, "5", undefined],
  ])("%j with the number %j is at %s", (name, no, id) => {
    expect(junctionOfName(ROAD, name, no)?.id).toBe(id);
  });
  it("none while the road's junctions are not read", () => expect(junctionOfName(null, "West", "5")).toBeNull());
});

type First = Parameters<typeof motorwayFirstHtml>[1];
const NONE = { closures: 0, jams: 0, warnings: 0, roadworks: 0 };
const first = (o: Partial<First> = {}): string => motorwayFirstHtml("de", { road: "A7", lamp: "green", cond: answer({}, ["autobahn"]), counts: NONE, known: { gap: false }, placed: [], junctions: null, list: null, map: false, lead: "", ...o }, NOON);
const items = (...placed: PlacedReport[]): string[] => each(first({ placed }), "li", "topitems__row");
const at = (from: string | null, to: string | null = null) => ({ position: { junctionFrom: from, junctionTo: to } });

describe("where a report is", () => {
  it("a name's own blanks are no part of it", () => expect(stretchOf({ junctionFrom: " AS  Nord ", junctionTo: " " })).toBe("Nord"));
  it.each<[string, Readonly<Record<string, unknown>>, string]>([
    ["between two junctions, their marks and blanks left out", at("AS Nord ", " AS Süd"), "Nord – Süd"],
    ["at one junction", at("AS Nord", "AS Nord "), "Nord"],
    ["at no junction, in a town", { ...at(null), town: { name: "Fulda" } }, "Fulda"],
    ["at neither", { ...at(null), town: null }, "A7"],
    ["at neither, in a municipality", { ...at(null), town: null, nearMunicipality: { name: "Ellrich", slug: "ellrich", inside: true } }, "in Ellrich"],
    ["at neither, near one", { ...at(null), town: null, nearMunicipality: { name: "Ellrich", slug: "ellrich", inside: false } }, "bei Ellrich"],
  ])("%s", (_, o, where) => {
    const html = first({ placed: [report("jams", o)] });
    expect(links(html).filter((x) => x.endsWith("#mwk-jams"))).toEqual([`${where} -> #mwk-jams`]);
    // the place leads to the report's card alone: no link within the link
    expect(html).not.toContain("/place/");
  });
});

describe("since or until when a report holds", () => {
  const phase = (from: string | null, until: string | null, state = "in_force") => ({ wordsPhase: { from, until, state } });
  const span = (from: number, until: number | null) => ({ validity: { from: hours(from), until: until === null ? null : hours(until) } });
  it.each<[string, PlacedReport["card"], Readonly<Record<string, unknown>>, string]>([
    ["a jam that runs says since when alone", "jams", span(-2, 3), "seit 10:00"],
    ["a jam that starts this minute", "jams", span(0, null), "seit 12:00"],
    ["a jam not begun says from when", "jams", span(1, 3), "ab 13:00"],
    ["works with an end say both", "roadworks", span(-2, 3), "seit 10:00 bis 15:00"],
    ["a closure as well", "closures", span(-2, 3), "seit 10:00 bis 15:00"],
    ["works without an end say none", "roadworks", span(-2, null), ""],
    ["a warning says its end alone", "warnings", span(-2, 3), "bis 15:00"],
    ["works that begin later say from when", "roadworks", span(1, 3), "ab 13:00"],
    ["works whose end is no later than their start", "roadworks", span(-1, -1), "bis 11:00"],
    ["a full closure still to come says from when", "closures", { ...span(1, 3), blocked: true }, "ab 13:00"],
    ["a full closure that starts this minute has begun", "closures", { ...span(0, 3), blocked: true }, "seit 12:00 bis 15:00"],
    ["a phase that begins later says so without a closure", "roadworks", { ...span(-5, 9), ...phase(hours(1), hours(3), "not_begun") }, "ab 13:00"],
    ["a phase says its own time, not the works'", "roadworks", { ...span(-5, 9), ...phase(hours(-1), hours(3)) }, "seit 11:00 bis 15:00"],
    ["a phase without a start says its end alone", "roadworks", { ...span(-5, 9), ...phase(null, hours(3)) }, "bis 15:00"],
    ["a jam whose phase states no start says none", "jams", { ...span(-5, 9), ...phase(null, hours(3)) }, ""],
    ["a phase whose end is reached says no end", "roadworks", { ...span(-5, 9), ...phase(hours(-3), hours(-1)) }, ""],
  ])("%s", (_, card, s, said) => {
    const when = whenOfRow("de", card, report(card, s).s, NOON);
    expect(words(when === null ? "" : typeof when === "string" ? when : when.join(" "))).toBe(said);
  });
});

describe("the first block's reports", () => {
  it.each([
    [at("AS Ost", "AS West"), "Ost – West"],
    [at("AS Ost ", " "), "Ost"],
    [at("AS Ost", "AS  Ost"), "Ost"],
    [at(null, "AS West "), "West"],
    [at(null, null), "A7"],
    [{}, "A7"],
  ])("%j stands at %s", (s, where) => expect(items(report("closures", s))).toEqual([`Sperrung ${where}`]));

  it.each([
    [null, ""],
    ["Hamburg Richtung Kassel", " · Kassel"],
    ["beide Richtungen", " · beide Richtungen"],
  ])("the direction %j is said as '%s'", (directionText, said) => expect(items(report("closures", { directionText }))).toEqual([`Sperrung A7${said}`]));

  it("the gravest cards come first, each row linked to its card, at most five of one card", () => {
    const placed = [report("roadworks"), report("warnings"), report("jams", { validity: { from: hours(1), until: null } }), report("closures")];
    expect(items(...placed)).toEqual(["Sperrung A7", "Stau A7 · ab 13:00", "Störung A7", "Baustelle A7"]);
    expect(links(first({ placed })).filter((x) => x.includes("#mwk-")).map((x) => x.split("#")[1])).toEqual(["mwk-closures", "mwk-jams", "mwk-warnings", "mwk-roadworks"]);
    expect(items(...Array.from({ length: 7 }, () => report("closures")), report("jams"))).toHaveLength(5);
  });

  it("a report keeps one identity across visits by its card, place and direction, a jam its delay with it", () => {
    const marks = (p: PlacedReport): string => /<li [^>]*?( data-vf-key.*?)>/u.exec(first({ placed: [p] }))?.[1] ?? "";
    expect(marks(report("jams", { ...at("Ost", "West"), directionText: "A → B", delayMin: 12 }))).toBe(' data-vf-key="jam|Ost - West|A → B" data-vf-len="12"');
    expect(marks(report("jams", at("", "West")))).toBe(' data-vf-key="jam|West|"');
    expect(marks(report("jams", at(null, "West")))).toBe(' data-vf-key="jam|West|"');
    expect(marks(report("jams"))).toBe(' data-vf-key="jam||"');
    expect(marks(report("roadworks", { delayMin: 12 }))).toBe(' data-vf-key="roadworks||"');
  });

  it("an exit page's two directions stand in the place of the reports; none given, the reports", () => {
    const placed = [report("closures")];
    expect(words(first({ placed, ways: "<p>WEGE</p>" }))).toContain("WEGE");
    expect(first({ placed, ways: "<p>WEGE</p>" })).not.toContain("topitems");
    expect(first({ placed, ways: "" })).toContain("topitems");
  });
});

describe("the first block's sentence and lamp", () => {
  const known = { counts: "1 Stau", reason: "Sturm", gap: true, others: "2 Baustellen", idle: "Nichts in Kraft" };
  const all = { known };
  it.each<[string, Partial<First>, string]>([
    ["what is counted", all, "Grün 1 Stau · Stand 12:00"],
    ["nothing counted: the lamp's reason", { known: { ...known, counts: null } }, "Grün Sturm · Stand 12:00"],
    ["no reason: that a source did not answer, never 'nothing reported'", { known: { ...known, counts: null, reason: null } }, "Grün Nicht jede Quelle hat gerade geantwortet: Sperrungen und andere Meldungen können hier fehlen. · Stand 12:00"],
    ["every source there: what the page lists besides", { known: { gap: false, others: known.others, idle: known.idle } }, "Grün 2 Baustellen · Stand 12:00"],
    ["nothing besides: that nothing is in force", { known: { gap: false, idle: known.idle } }, "Grün Nichts in Kraft · Stand 12:00"],
    ["nothing at all", {}, "Grün Derzeit nichts gemeldet · Stand 12:00"],
    ["an old answer: unknown, whatever it counted", { ...all, lamp: "red", cond: answer({}, [], { stale: true }) }, "Unbekannt Stand veraltet, aktuelle Lage unbekannt · Stand 12:00"],
    ["never read: unknown, with no time", { ...all, unread: true }, "Grün Lage derzeit unbekannt"],
  ])("%s", (_, o, said) => expect(words(withoutCredits(first(o)))).toBe(said));
});

describe("the first block's chips", () => {
  const counts = { closures: 1, jams: 2, warnings: 3, roadworks: 4 };
  const chips = (o: Partial<First>): string[] => links(withoutCredits(first(o)));
  it("one for each section that holds something, the map and the route where the page has them", () => {
    expect(chips({ counts, map: true, junctions: [j("a", "1", "Ost")] })).toEqual(["Sperrungen 1 -> #mwk-closures", "Staus 2 -> #mwk-jams", "Baustellen 4 -> #mwk-roadworks", "Karte -> #mw-map-h", "Strecke 1 -> #mw-route"]);
    expect(chips({})).toEqual([]);
  });
  it("an old answer counts nothing and lists no report", () => {
    const html = first({ counts, map: true, placed: [report("closures")], cond: answer({}, ["autobahn"], { stale: true }) });
    expect(links(withoutCredits(html))).toEqual(["Karte -> #mw-map-h"]);
  });
});

describe("the publishers the first block credits", () => {
  const WARN = credit("dwd_warnings", "Deutscher Wetterdienst, Warnungen");
  const cond = answer({}, ["autobahn", "stadt", "land", WARN]);
  const list = answer([], ["bast_lcl", "bkg"]);
  const named = (o: Partial<First>): string[] => each(creditsIn(first({ cond, ...o })), "p", "credit").map((x) => shortSource(x.split(" · ")[0]!));
  const junctions = [j("a", "1", "Ost")];
  it.each<[string, Partial<First>, string[]]>([
    ["the live sweep's alone, with nothing listed", {}, ["Amt autobahn"]],
    ["those of the reports listed beside it", { placed: [report("jams", { sourceFamily: "stadt", alsoFrom: ["land"] })] }, ["Amt autobahn", "Amt stadt", "Amt land"]],
    ["the weather's, when it alone is the lamp's reason", { known: { gap: false, reason: "Sturm" } }, ["Amt autobahn", "Deutscher Wetterdienst"]],
    ["not the weather's, when the line counts reports", { known: { gap: false, reason: "Sturm", counts: "1 Stau" } }, ["Amt autobahn"]],
    ["those of what it says besides", { credits: ['<p class="credit" lang="de">Polizei Musterland</p>'] }, ["Amt autobahn", "Polizei Musterland"]],
    ["the junctions' register, when the route is counted", { junctions, list }, ["Amt autobahn", "Amt bast_lcl"]],
    ["not the register's, for a road without junctions", { junctions: [], list }, ["Amt autobahn"]],
    ["not the register's, when the list was not read", { junctions }, ["Amt autobahn"]],
    ["none for an old answer, which states nothing", { cond: answer({}, ["autobahn"], { stale: true }), junctions, list }, []],
  ])("%s", (_, o, names) => expect(named(o)).toEqual(names));
});
