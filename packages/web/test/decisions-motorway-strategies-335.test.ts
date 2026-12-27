/** The road operators' switched detours: which are in force, under whose name, in which words, and which source is called not current. */
import { describe, expect, it } from "vitest";
import { conditionStrategies, nearbyStrategies, strategiesHtml, strategiesOf, strategyCredits, strategyFamilies } from "../src/blocks/motorway-strategies.js";
import type { Lang } from "../src/site/pages.js";
import { answer, credit, each, hours, NOON, words } from "./fixtures/motorway-decisions.js";

type Row = Readonly<Record<string, unknown>>;
const row = (o: Row = {}): Row => ({ road: "A7", sourceFamily: "routing_bab", kind: "detour", via: "A45", words: "Über die A45", until: hours(3), ...o });
const old = (sourceFamily: string, h: number | null): Row => ({ sourceFamily, lastChecked: h === null ? null : hours(h) });
const FAMILIES = ["routing_bab", "routing_bayern", "routing_dvl_ni", credit("stadt", "Stadt X: Umleitungen")];
const R = answer({}, FAMILIES, { meta: { freshness: [{ family: "routing_bab", dataAsOf: hours(-1) }] } });
const card = (rows: readonly Row[], notCurrent: readonly Row[] = [], o: { readonly lang?: Lang; readonly road?: boolean } = {}): string => strategiesHtml(o.lang ?? "de", strategiesOf(rows, notCurrent, NOON), R, NOON, o.road ?? false);
const lines = (rows: readonly Row[], o: { readonly lang?: Lang; readonly road?: boolean } = {}): string[] => each(card(rows, [], o), "li");
const OURS = "Empfehlung der Autobahn GmbH, keine Routenempfehlung von ViaFrei.";

describe("the strategies in force", () => {
  const roads = (rows: readonly Row[], notCurrent: readonly Row[] = []): string[] => strategiesOf(rows, notCurrent, NOON).rows.map((x) => x.road);
  it("not one past its end, of a source that is not current, or without a road or a source", () => {
    const rows = [row({ road: "A1", until: hours(-1) }), row({ road: "A2", until: hours(0) }), row({ road: "A3", until: hours(0.1) }), row({ road: "A4", until: null }), row({ road: "A5", sourceFamily: "stadt" }), row({ road: " " }), row({ road: "A6", sourceFamily: null })];
    expect(roads(rows)).toEqual(["A3", "A4", "A5"]);
    expect(roads(rows, [old("stadt", null)])).toEqual(["A3", "A4"]);
    expect(roads(rows, [old("stadt", -1), old("routing_bab", -1)])).toEqual([]);
  });

  it("a source that is not current is named with its latest check; one never read is not", () => {
    const of = (rows: readonly Row[], notCurrent: readonly Row[], all?: boolean) => strategiesOf(rows, notCurrent, NOON, ...(all === undefined ? [] : [all])).old.map((x) => `${x.family} ${String((x.checked.getTime() - NOON.getTime()) / 3_600_000)}`);
    const stale = [old("z", -1), old("routing_dvl_ni", -2), old("routing_dvl_ni", -4), old("routing_dvl_ni", null), old("a", -3), old("routing_bab", null)];
    expect(of([], stale)).toEqual(["routing_dvl_ni -2", "a -3", "z -1"]);
    // a list that names other sources too: only those known for strategies, by name or by a row of theirs
    expect(of([row({ sourceFamily: "a" })], stale, false)).toEqual(["routing_dvl_ni -2", "a -3"]);
    // the others by their id's code units, on every machine the same
    expect(of([], ["m", "z", "a", "ä", "Z", "k"].map((f) => old(f, -1)))).toEqual(["Z -1", "a -1", "k -1", "m -1", "z -1", "ä -1"]);
    // a check of no named source is nobody's
    const nobody = { sourceFamily: null, lastChecked: hours(-1) };
    expect([of([], [nobody]), of([row({ sourceFamily: null })], [nobody], false)]).toEqual([[], []]);
  });

  it("are read from the motorway's conditions and from the motorways near a place", () => {
    const guidance = [row({ road: "A8" })];
    const status = conditionStrategies({ roadStatus: { guidance, guidanceNotCurrent: [old("z", -1)] } }, NOON);
    expect([status.rows.map((x) => x.road), status.old.map((x) => x.family)]).toEqual([["A8"], ["z"]]);
    for (const none of [null, {}, { roadStatus: null }]) expect(conditionStrategies(none, NOON)).toEqual({ rows: [], old: [] });
    const near = nearbyStrategies([{ plans: { strategies: guidance, sourcesNotRead: [old("z", -1), old("routing_bab", null)] } }, { plans: null }, { plans: { strategies: [row({ road: "A9", sourceFamily: "stadt" })] } }], NOON);
    expect([near.rows.map((x) => x.road), near.old]).toEqual([["A9"], []]);
  });
});

describe("one strategy in words", () => {
  it.each<[string, Row, string]>([
    ["until when, over which roads, in the publisher's words", {}, `geschaltet bis 15:00 · empfohlen über A45 · „ Über die A45 “. ${OURS}`],
    ["with no end stated", { until: null, via: null }, `geschaltet · „ Über die A45 “. ${OURS}`],
    ["where it stands", { from: "Ost", to: "West", via: null, words: null }, `geschaltet bis 15:00 · bei Ost – West. ${OURS}`],
    ["one end alone", { from: null, to: "West", via: null, words: null }, `geschaltet bis 15:00 · bei West. ${OURS}`],
    ["a detour's title is not said", { title: "Titel", via: null }, `geschaltet bis 15:00 · „ Über die A45 “. ${OURS}`],
    ["other guidance says its title and its comment", { kind: "guidance", title: "Titel", via: null }, `geschaltet bis 15:00 · „ Titel “ · „ Über die A45 “. ${OURS}`],
    ["the same words once", { kind: "guidance", title: "Über die A45", via: null }, `geschaltet bis 15:00 · „ Über die A45 “. ${OURS}`],
  ])("%s", (_, o, said) => expect(lines([row(o)])).toEqual([said]));

  it("names its road where the list is of several", () => expect(lines([row({ via: null, words: null })], { road: true })).toEqual([`A7 · geschaltet bis 15:00. ${OURS}`]));

  /** The quotes of the line, and whether the card says that the wording is on the German page. */
  const other = (lang: Lang, o: Row): string => {
    const html = card([row({ via: null, ...o })], [], { lang });
    const quotes = [...html.matchAll(/<span lang="(\w+)">([^<]*)<\/span>/gu)].map((m) => `${m[1]!}:${m[2]!}`).join(" ");
    return `${quotes} ${each(html, "p").some((x) => /German page|немецкой странице|deutschen Seite/u.test(x)) ? "german only" : ""}`.trim();
  };
  const GUIDE = { kind: "guidance", title: "Titel", titleEnglish: "Title", words: "Wort", wordsEnglish: "Word" };
  it.each<[Lang, string, Row, string]>([
    ["en", "a detour has no English of its own", { wordsEnglish: "Word" }, "german only"],
    ["en", "a detour without words", { words: null }, ""],
    ["en", "guidance in the publisher's own English", GUIDE, "en:Title en:Word"],
    ["en", "one of its texts without it", { ...GUIDE, wordsEnglish: null }, "en:Title german only"],
    ["en", "the English of a text that has no German", { ...GUIDE, words: null }, "en:Title en:Word"],
    ["ru", "neither German nor English", GUIDE, "german only"],
    ["ru", "nothing to say", { ...GUIDE, title: null, words: null }, ""],
    ["de", "the German page has them all", GUIDE, "de:Titel de:Wort"],
  ])("on a page in %s: %s", (lang, _, o, said) => expect(other(lang, o)).toBe(said));
  it("one line that leaves its wording out is enough for the note", () => expect(words(card([row({ words: null }), row()], [], { lang: "en" }))).toContain("on the German page"));
  it("quotes as the page's language does", () => expect([words(card([row()])), words(card([row(GUIDE)], [], { lang: "en" }))].map((x) => /[„“]/u.exec(x)?.[0])).toEqual(["„", "“"]));
});

describe("whose recommendation it is", () => {
  const heads = (rows: readonly Row[]): string[] => each(card(rows), "strong").filter((x) => !x.startsWith("geschaltet"));
  it("a group for each publisher, the known ones first, one the answer does not credit not at all", () => {
    expect(heads([row({ sourceFamily: "stadt" }), row({ sourceFamily: "fremd" }), row({ sourceFamily: "routing_dvl_ni" }), row({ sourceFamily: "routing_bayern" }), row()])).toEqual([
      "Umleitungsempfehlungen der Autobahn GmbH (strategisches Routing)",
      "Umleitungsempfehlungen der Autobahn GmbH (strategisches Routing)",
      "Umleitungsempfehlungen der Niedersächsischen Landesbehörde für Straßenbau und Verkehr (strategisches Routing)",
      "Umleitungsempfehlungen von Umleitungen (strategisches Routing)",
    ]);
    expect(lines([row({ sourceFamily: "stadt" })])[0]).toContain("Empfehlung von Umleitungen, keine");
  });
  it("called detours only when every one of the group is", () => {
    expect(heads([row(), row({ kind: "guidance" })])).toEqual(["Verkehrslenkung der Autobahn GmbH (strategisches Routing)"]);
    expect(heads([row({ kind: "guidance" }), row({ sourceFamily: "routing_dvl_ni" })])[1]).toMatch(/^Umleitungsempfehlungen/u);
  });
  it("with the source's own time, and none where the answer does not say it", () => {
    expect(each(card([row()]), "p")[0]).toMatch(/aktuell · Stand 11:00$/u);
    expect(each(card([row({ sourceFamily: "stadt" })]), "p")).toEqual(["Umleitungsempfehlungen von Umleitungen (strategisches Routing)"]);
    expect(card([row({ sourceFamily: "stadt" })])).toContain("</strong></p>");
  });
  it("a source that is not current is named with its publisher, one nobody credits is not", () => {
    expect(each(card([], [old("routing_dvl_ni", -2), old("stadt", -1), old("fremd", -1)]), "p")).toEqual([
      "Nicht aktuell: Verkehrsstrategien Niedersachsen (Niedersächsische Landesbehörde für Straßenbau und Verkehr), Stand 10:00. Empfehlungen dieser Quelle werden hier nicht genannt.",
      "Nicht aktuell: Umleitungen, Stand 11:00. Empfehlungen dieser Quelle werden hier nicht genannt.",
    ]);
    expect(card([])).toBe("");
  });
});

describe("the credits of the strategies", () => {
  const of = (...families: readonly string[]) => strategiesOf(families.map((sourceFamily) => row({ sourceFamily })), [], NOON);
  it("those listed, and the register of places beside the one located by it", () => {
    expect([...strategyFamilies(of("routing_bab"))]).toEqual(["routing_bab", "bast_lcl"]);
    expect([...strategyFamilies(of("routing_bayern", "stadt"))]).toEqual(["routing_bayern", "stadt"]);
  });
  it("the register's line from the answer when it carries one, else the site's own, and either once", () => {
    const own = answer({}, [credit("routing_bab", "Zeile BAB"), credit("bast_lcl", "Zeile LCL")]);
    expect(words(strategyCredits("de", own, of("routing_bab")))).toMatch(/Zeile LCL/u);
    expect(words(strategyCredits("de", own, of("routing_bab")))).not.toContain("Bundesanstalt");
    expect(words(strategyCredits("de", R, of("routing_bab")))).toContain("Bundesanstalt");
    expect(words(strategyCredits("de", R, of("routing_bayern")))).not.toContain("Bundesanstalt");
    expect(strategyCredits("de", R, of())).toBe("");
  });
});
