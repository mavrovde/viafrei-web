/** The lorry block of a place's road card: what each publisher lists, what it leaves out, the networks near, and where each source is credited. */
import { all, text } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import { placeLorry } from "../src/blocks/place-lorry.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";
import { answer, credit, each, words } from "./fixtures/motorway-decisions.js";

type Row = Readonly<Record<string, unknown>>;
const odbl = (family: string, name: string) => ({ ...credit(family, `Daten: ${name}, ODbL`), licence: "ODbL 1.0" });
const SOURCES = [odbl("sevas", "Mobidrom"), odbl("ivm", "Rhein"), credit("he", "Netz: Hessen Mobil, CC BY 4.0"), credit("he2", "Schilder: Hessen Mobil, CC BY 4.0"), credit("hh", "Netz: Hamburg, dl-de"), credit("bast_long", "Netz: BASt, dl-de")];
const limit = (o: Row = {}): Row => ({ kind: "max_height", value: 3.8, unit: "m", street: "Weg 1", distanceM: 400, ...o });
const network = (o: Row = {}): Row => ({ network: "x", covered: true, groups: [{ count: 1, unnamed: 0 }], restrictions: [limit()], creditedFamilies: ["he"], coveredFamilies: ["he"], odblDatabases: [], priority: [], readDates: [], ...o });
const block = (networks: readonly unknown[], more: Row = {}, lang: Lang = "de") => placeLorry(lang, answer({ lorry: { networks, ...more } }, SOURCES as never));
const items = (o: Row): string => each(block([network({ restrictions: [limit(o)] })]).html, "ul")[0]!;

describe("a restriction's line", () => {
  const LINE = "Durchfahrtshöhe 3,8 m";
  it.each<[string, Row, string]>([
    ["what, where and how far", {}, `${LINE} — Weg 1, 400 m`],
    ["with its town", { municipality: "Kassel" }, `${LINE} — Weg 1, Kassel, 400 m`],
    ["with its direction, in the city's words", { direction: "Mitte" }, `${LINE} — Weg 1, Richtung „ Mitte “, 400 m`],
    ["the direction alone", { street: null, direction: "Mitte" }, `${LINE} — Richtung „ Mitte “, 400 m`],
    ["no place at all", { street: " " }, `${LINE}, 400 m`],
    ["no way stated", { distanceM: null }, `${LINE} — Weg 1`],
    ["its point on the map", { location: { lat: 51.3, lon: 9.5 } }, `${LINE} — Weg 1, 400 m · Karte`],
  ])("%s", (_, o, said) => expect(items(o).endsWith(`: ${said}`), items(o)).toBe(true));
  it("nothing after the way without a point", () => expect(items({})).not.toContain("Karte"));
});

describe("a publisher's list", () => {
  const KM = "Lkw-Beschränkungen im Umkreis von 5 km";
  const NOT_CLEAR = "Das ist keine Freigabe: es gilt die Beschilderung vor Ort.";
  const said = (o: Row): string => words(block([network(o)]).html);
  it.each<[string, Row, string]>([
    ["by the name its network is known under", { network: "ivm" }, `${KM} (ivm Frankfurt RheinMain):`],
    ["else by those its sources give, each once", { coveredFamilies: ["he", "he2", "gone", "hh"] }, `${KM} (Hessen Mobil, Hamburg):`],
    ["else by the network's own", { coveredFamilies: ["gone"] }, `${KM} (x):`],
    ["a database held apart says so", { odblDatabases: ["D"] }, `${KM} (Hessen Mobil, gesondert geführte Datenbank unter ODbL 1.0):`],
  ])("named %s", (_, o, head) => expect(said(o)).toContain(head));

  const one = (o: Row): string => each(block([network(o)]).html, "p", 'class="pcard__note"')[0] ?? "";
  it.each<[string, Row, string]>([
    ["all listed", {}, NOT_CLEAR],
    ["more than are listed, of all groups", { groups: [{ count: 2, unnamed: 0 }, { count: 3 }] }, `Weitere Einträge im Umkreis: 4. ${NOT_CLEAR}`],
    ["some of them without a street", { groups: [{ count: 2, unnamed: 1 }, { count: 3, unnamed: 1 }] }, `Weitere Einträge im Umkreis: 4, davon ohne Straßenangabe: 2. ${NOT_CLEAR}`],
    ["none listed: all without a street", { groups: [{ count: 2, unnamed: 2 }], restrictions: [] }, `Einträge im Umkreis, alle ohne Straßenangabe: 2. ${NOT_CLEAR}`],
  ])("what it leaves out: %s", (_, o, tail) => expect(one(o)).toBe(tail));
  it("no empty list where none is listed", () => {
    expect(all(block([network({ groups: [{ count: 2 }], restrictions: [] })]).html, "ul").filter((ul) => all(ul, "li").length === 0)).toEqual([]);
    expect(items({})).toContain("3,8 m");
  });
  it("one that covers the place and lists nothing says that this is no all-clear", () => {
    const { html } = block([network({ groups: [], restrictions: [], network: "hb" })]);
    expect(words(html)).toContain("im Umkreis von 5 km keine Lkw-Beschränkung verzeichnet (VMZ Bremen) — das ist keine Freigabe");
    expect(html).not.toContain("Weitere");
  });
  it("one that does not cover the place is left out", () => {
    expect(words(block([network({ covered: false, network: "ivm" }), network()]).html)).not.toContain("ivm");
  });
  const BAN = "Lkw-Verbote stehen hier als Information";
  it.each<[string, readonly Row[], boolean]>([
    ["a ban that states neither sign nor weight, wherever it stands", [limit(), limit({ kind: "hgv_ban", value: null })], true],
    ["a ban with its sign", [limit({ kind: "hgv_ban", value: null, sign: "253" })], false],
    ["a ban with its weight", [limit({ kind: "hgv_ban", value: 7.5, unit: "t" })], false],
    ["another limit without either", [limit({ value: null })], false],
  ])("the word on what a ban binds: %s", (_, restrictions, is) => expect(said({ restrictions, groups: [{ count: restrictions.length }] }).includes(BAN)).toBe(is));
});

describe("the networks near", () => {
  const section = (nearestM: number | null, o: Row = {}): Row => ({ nearestM, streets: [], category: null, sourceFamily: "he", ...o });
  const near = (...networks: readonly Row[]): string[] => each(block(networks).html, "li").filter((x) => /Vorrang|Schwertransport/u.test(x));
  it("the nearest section of each kind; the streets where SEVAS names them, each once, the nearest first", () => {
    const sevas = network({ network: "sevas", priority: [section(900, { streets: ["B-Weg", "A-Weg"] }), section(300, { streets: ["A-Weg"] }), section(400)] });
    const other = network({ priority: [section(800, { streets: ["C-Weg"] }), section(500), section(200, { category: "heavy_transport" }), section(100, { category: "heavy_transport" })] });
    expect(near(sevas, other)).toEqual(["Lkw-Vorrangrouten im Umkreis: A-Weg, B-Weg (nächster Abschnitt 300 m)", "Lkw-Vorrangnetz: nächster Abschnitt 400 m", "Großraum- und Schwertransport-Netz: nächster Abschnitt 100 m"]);
  });
  it("a heavy-transport road of SEVAS is no priority road, whatever streets it names", () => {
    expect(near(network({ network: "sevas", priority: [section(300, { category: "heavy_transport", streets: ["A-Weg"] })] }))).toEqual(["Großraum- und Schwertransport-Netz: nächster Abschnitt 300 m"]);
  });
  it("none near, and none whose way is not stated", () => expect([near(network()), near(network({ priority: [section(null)] }))]).toEqual([[], []]));
  it("the word on what a heavy-transport network permits, only beside one", () => {
    const note = (category: string | null): boolean => words(block([network({ priority: [section(300, { category })] })]).html).includes("VEMAGS");
    expect([note("heavy_transport"), note(null)]).toEqual([true, false]);
  });

  const road = (o: Row = {}): Row => ({ road: "A 7", nearestM: 1_200, sourceFamily: "he", ...o });
  const long = (roads: readonly Row[], lang: Lang = "de") => block([], { longLorryRoads: roads, longCreditedFamilies: ["bast_long"] }, lang);
  it.each<[string, readonly Row[], string]>([
    ["each road with its way", [road(), road({ road: "A 2", nearestM: 300 })], "Lang-Lkw-Positivnetz in der Nähe: A 7 1,2 km, A 2 300 m"],
    ["Hamburg's with its year", [road({ sourceFamily: "lorry_hh_langlkw" })], "Lang-Lkw-Positivnetz in der Nähe: A 7 (Hamburg, Stand 2015) 1,2 km"],
    ["no way stated", [road({ nearestM: null })], "Lang-Lkw-Positivnetz in der Nähe: A 7"],
  ])("the roads for long lorries: %s", (_, roads, said) => expect(each(long(roads).html, "li")).toEqual([said]));
  it("the ordinance binds; the BASt's own notice stands beside its rows alone", () => {
    const NOTICE = "keinen Anspruch auf Vollständigkeit";
    const of = (...f: readonly (string | null)[]): string => words(long(f.map((sourceFamily) => road({ sourceFamily }))).html);
    expect(of("he")).toContain("Verbindlich ist die Anlage");
    expect([of("he").includes(NOTICE), of(null).includes(NOTICE), of("he", "lorry_bast_long").includes(NOTICE)]).toEqual([false, false, true]);
    expect(words(block([network()]).html)).not.toContain("Verbindlich ist die Anlage");
  });
  it("the ordinance's short name stays a name where the page may be translated", () => {
    const kept = (lang: Lang): string[] => all(long([road()], lang).html, 'span[translate="no"]').map(text).filter((x) => x === "LKWÜberlStVAusnV");
    expect([kept("en"), kept("de")]).toEqual([["LKWÜberlStVAusnV"], []]);
  });
  const bremen = (readDates: readonly unknown[], lang: Lang = "de", name = "hb"): string => words(block([network(), network({ network: name, readDates })], {}, lang).html);
  const READ = [{ readAt: "2026-12-01T23:30:00Z" }];
  it("Bremen's condition with the day its files were read, only beside Bremen's block", () => {
    expect(bremen(READ)).toContain("Höhen und Gewichte der VMZ Bremen stehen hier so, wie sie veröffentlicht sind (gelesen am 2. Dezember 2026). Verbindlich ist");
    expect(bremen(READ, "de", "x")).not.toContain("Höhen und Gewichte der VMZ Bremen");
  });
  it.each<[Lang, string]>([
    ["de", "wie sie veröffentlicht sind. Verbindlich ist allein die Beschilderung vor Ort"],
    ["en", " as published. Only"],
    ["fr", " publiés. "],
    ["tr", " gösterilir. Yalnızca"],
  ])("without a day that can be read the condition stands all the same, without its bracket: %s", (lang, said) => {
    for (const none of [[], [{ readAt: "bald" }], [{}]]) expect(bremen(none, lang)).toContain(said);
  });
  it("in every language: the condition whole, no mark and no bracket left of the day", () => {
    for (const lang of LIVE_LANGS) {
      const note = (readDates: readonly unknown[]): string => all(block([network({ network: "hb", readDates })], {}, lang).html, `.credit__note[lang="${lang}"]`).map(text).join("");
      const [dated, bare] = [note(READ), note([])];
      expect(bare, lang).toContain("VMZ Bremen");
      expect(bare, lang).not.toMatch(/[{}]|\(\s*\)| [.,]| {2}/u);
      expect(dated.replace(/ \([^()]*2026[^()]*\)/u, ""), lang).toBe(bare);
      expect(dated.length, lang).toBeGreaterThan(bare.length);
    }
  });
});

describe("whose data it is", () => {
  const SEVAS = network({ network: "sevas", creditedFamilies: ["sevas", "he"], odblDatabases: ["SEVAS"] });
  const IVM = network({ network: "ivm", creditedFamilies: ["ivm"], odblDatabases: ["IVM"] });
  it("a database's own line inside its block, every other in the card's foot, none in both", () => {
    const x = block([network({ creditedFamilies: ["hh", "gone", "sevas"], priority: [{ nearestM: 5, sourceFamily: "he2" }, { nearestM: 6, sourceFamily: "sevas" }, { nearestM: 7, sourceFamily: null }] })], { longLorryRoads: [{ road: "A 7", nearestM: 1 }], longCreditedFamilies: ["bast_long"] });
    expect([[...x.inBlock], [...x.foot].sort()]).toEqual([["sevas"], ["bast_long", "gone", "he2", "hh"]]);
    expect(each(x.html, "footer").map((t) => t.slice(0, 15))).toEqual(["Daten: Mobidrom"]);
    expect(words(x.inBlockCredits)).toContain("Mobidrom");
    expect(all(block([network()]).html, "footer")).toEqual([]);
  });
  it("the long roads' sources only where such a road is near", () => expect(block([network()], { longLorryRoads: [], longCreditedFamilies: ["bast_long"] }).foot).toEqual(["he"]));

  const OFFER = /Eine vollständige, maschinenlesbare Kopie/gu;
  const offers = (...networks: readonly Row[]): { readonly n: number; readonly inside: boolean } => {
    const { html } = block(networks);
    return { n: html.match(OFFER)?.length ?? 0, inside: /tile__licence">[^<]*(?:<a[^<]*<\/a>)?[^<]*<\/p><\/li>/u.test(html) };
  };
  it.each<[string, readonly Row[], { readonly n: number; readonly inside: boolean }]>([
    ["one database: in its block", [network(), SEVAS], { n: 1, inside: true }],
    ["two: once under them", [SEVAS, IVM], { n: 1, inside: false }],
    ["two blocks of the same one: once under them", [SEVAS, { ...IVM, odblDatabases: ["SEVAS"] }], { n: 1, inside: false }],
    ["one block of two beside a block of one", [{ ...SEVAS, odblDatabases: ["SEVAS", "IVM"] }, IVM], { n: 1, inside: false }],
    ["none", [network()], { n: 0, inside: false }],
    ["a database that lists nothing here is offered too", [{ ...SEVAS, groups: [], restrictions: [] }], { n: 1, inside: true }],
  ])("the offer of a copy: %s", (_, networks, is) => expect(offers(...networks)).toEqual(is));
});

it("nothing where no network covers the place, or the answer has no such part", () => {
  const none = { html: "", inBlock: new Set(), inBlockCredits: "", foot: [], asked: [] };
  expect([block([]), block([network({ covered: false })]), placeLorry("de", answer({})), placeLorry("de", answer(null))]).toEqual([none, none, none, none]);
});
it("no word under the list where nothing asks for one", () => {
  expect(all(block([network({ groups: [], restrictions: [] })]).html, ".pcard__note")).toEqual([]);
});
