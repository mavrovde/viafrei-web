/** The city's measured traffic and its counts, and the parts the city blocks share: what a row says, what is said of an empty answer, whose credit stands and how old a list is. Every row is SYNTHETIC. */
import { describe, expect, it } from "vitest";
import { cityTrafficHtml } from "../src/blocks/city-traffic.js";
import { ageHtml, blockHtml, capital, credits, dayOf, joined, lineHtml, listDates, quoteHtml, radiusText, rowsHtml, statedDay, whereHtml, wordOf } from "../src/blocks/context-block.js";
import type { BlockRead } from "../src/blocks/common.js";
import type { Lang } from "../src/site/pages.js";
import { answer, each, hours, NOON, words } from "./fixtures/motorway-decisions.js";

type Row = Readonly<Record<string, unknown>>;
const state = (o: Row = {}): Row => ({ sourceFamily: "alpha", measuredUtc: hours(-1), listsAll: true, counts: [{ level: "heavy", count: 2 }], segments: [], ...o });
const seg = (o: Row = {}): Row => ({ level: "heavy", street: "Weg", ...o });
const site = (o: Row = {}): Row => ({ sourceFamilies: ["alpha"], name: "Zählstelle", vehicles: 100, countedFrom: hours(-1), countedTo: hours(-0.75), ...o });
const data = (o: Row = {}): Row => ({ radiusM: 1_500, states: [], counts: [], ...o });
const show = (d: unknown, families: readonly string[] = ["alpha"], lang: Lang = "de", o: Partial<BlockRead> = {}): string => cityTrafficHtml(lang, { ...answer(d, families), ...o }, NOON);
/** Each part of the card: its heads, notes and rows, in the order they stand. */
const parts = (html: string): string[] => [...html.matchAll(/<(p|li)\b[^>]*>([\s\S]*?)<\/\1>/gu)].map((m) => words(m[2]!)).filter((x) => !/^(?:Amt |Daten: )/u.test(x));

describe("the measured streets", () => {
  const HEAD = "Gemessene Verkehrslage im Umkreis von 1,5 km";
  it("how many in each state, the nearest that do not flow, and when they were measured", () => {
    const counts = [{ level: "heavy", count: 2 }, { level: "free", count: 1_500 }, { level: "new", count: 3 }, { level: "free", count: "3" }];
    expect(parts(show(data({ states: [state({ counts, segments: [seg()] })] })))).toEqual([HEAD, "Abschnitte: 2 × dichter Verkehr · 1.500 × fließender Verkehr", "Weg · dichter Verkehr", "Stand 11:00"]);
  });
  it("a source that lists only what does not flow says so, and none are counted", () => {
    expect(parts(show(data({ states: [state({ listsAll: "true", counts: [] })] })))).toEqual([HEAD, expect.stringMatching(/^Frei fließende Abschnitte veröffentlicht die Quelle nicht/u) as string, "Stand 11:00"]);
  });
  it("one that lists all and holds none measures them and has no value now", () => {
    expect(parts(show(data({ states: [state({ counts: [] })] })))).toEqual(["Verkehrslage in der Nähe", "Eine Quelle misst die Straßen hier, meldet aber gerade zu keinem Abschnitt einen Wert.", "Stand 11:00"]);
  });
  it("a list of no known state is no list", () => expect(each(show(data({ states: [state({ segments: [seg({ level: "new" })] })] })), "ul")).toEqual([]));
  it("a source of which nothing is shown is not credited", () => {
    const html = show(data({ states: [state(), state({ sourceFamily: "beta", measuredUtc: null })] }), ["alpha", "beta"]);
    expect(["alpha", "beta"].filter((f) => html.includes(`Amt ${f},`))).toEqual(["alpha"]);
  });
  it("without a time it is not shown, nor without its source's line; each source has a block of its own", () => {
    expect(show(data({ states: [state({ measuredUtc: null })] }))).toBe("");
    expect(show(data({ states: [state({ sourceFamily: "beta" })] }))).toBe("");
    const two = show(data({ states: [state({ sourceFamily: "beta" }), state({ measuredUtc: "x" }), state(), state()] }));
    expect([...two.matchAll(/<p[^>]* id="([^"]*)"/gu)].map((m) => m[1])).toEqual(["pcard-city-traffic-2", "pcard-city-traffic-3"]);
    expect(two).toContain("Amt alpha,");
    expect([...show(data({ states: [state()] })).matchAll(/ id="([^"]*)"/gu)].map((m) => m[1])).toEqual(["pcard-city-traffic"]);
  });
  const line = (o: Row, lang: Lang = "de"): string => words(each(show(data({ states: [state({ segments: [seg(o)] })] }), ["alpha"], lang), "li")[0] ?? "");
  it.each<[string, Row, string]>([
    ["the publisher's own word before the level's", { word: "Staugefahr" }, "Weg · Staugefahr"],
    ["one we do not hold: the level's", { word: "neu" }, "Weg · dichter Verkehr"],
    ["not measured", { level: "unknown", word: "Staugefahr" }, "Weg · ohne Messung"],
    ["no state at all: no row", { level: "new" }, ""],
    ["how fast and since when", { speed: 12, since: hours(-3) }, "Weg · dichter Verkehr · 12 km/h · seit 09:00"],
    ["without a name: its class", { street: null, streetClass: "Gasse", streetClassCode: "motorway" }, "Gasse · dichter Verkehr"],
    ["by its code", { street: null, streetClassCode: "motorway" }, "Autobahn · dichter Verkehr"],
    ["neither", { street: null }, "dichter Verkehr"],
    ["how far and where", { distanceM: 400, location: { lat: 50.9, lon: 6.9 } }, "Weg · dichter Verkehr · 400 m · Karte"],
  ])("%s", (_, o, text) => expect(line(o)).toBe(text));
  it("the publisher's German class stands on the German page alone", () => expect(line({ street: null, streetClass: "Gasse", streetClassCode: "motorway" }, "en")).not.toMatch(/Gasse/u));
});

describe("the counts", () => {
  const rows = (...counts: readonly Row[]): string[] => each(show(data({ counts })), "li");
  const count = (o: Row): string => rows(site(o))[0]!;
  const WHEN = "(11:00–11:15)";
  it.each<[string, Row, string]>([
    ["what was counted, in how many minutes and when", {}, `Zählstelle 100 Fahrzeuge in 15 Minuten ${WHEN}`],
    ["the heavy ones among them", { heavyVehicles: 1 }, `Zählstelle 100 Fahrzeuge in 15 Minuten, davon 1 schweres ${WHEN}`],
    ["one minute", { countedTo: hours(-59 / 60) }, "Zählstelle 100 Fahrzeuge in 1 Minute (11:00–11:01)"],
    ["less than one is none", { countedTo: hours(-1) }, "Zählstelle 100 Fahrzeuge (11:00–11:00)"],
    ["an interval without its end is none", { countedTo: null }, "Zählstelle 100 Fahrzeuge"],
    ["nor one without its beginning", { countedFrom: null }, "Zählstelle 100 Fahrzeuge"],
    ["nothing counted", { vehicles: null }, `Zählstelle Keine aktuelle Zählung ${WHEN}`],
    ["one direction counted: no sum", { vehicles: null, directions: [{}, { vehicles: 5, direction: "Mitte" }] }, `Zählstelle Keine Summe des Querschnitts (nicht jede Richtung gezählt) ${WHEN} Je Richtung: Mitte 5`],
    ["every direction, and still no sum", { vehicles: null, directions: [{ vehicles: 5, direction: "Mitte" }] }, `Zählstelle Keine Summe des Querschnitts (nicht jede Richtung gezählt) ${WHEN} Je Richtung: Mitte 5`],
    ["no direction either", { vehicles: null, directions: [{ direction: "Mitte" }] }, `Zählstelle Keine aktuelle Zählung ${WHEN}`],
    ["each direction, beside its usual count", { directions: [{ vehicles: 1_000, direction: "Mitte", directionCode: "north", usualVehicles: 900 }, { vehicles: 5, directionCode: "south" }, { vehicles: 6 }, { direction: "Ost" }] }, `Zählstelle 100 Fahrzeuge in 15 Minuten ${WHEN} Je Richtung: Mitte 1.000 (üblicherweise 900), → Süd 5`],
    ["its street, when its name does not say it", { street: "Weg" }, `Zählstelle · Weg 100 Fahrzeuge in 15 Minuten ${WHEN}`],
    ["said once", { name: "Weg 5", street: "Weg" }, `Weg 5 100 Fahrzeuge in 15 Minuten ${WHEN}`],
    ["the street alone", { name: null, street: "Weg" }, `Weg 100 Fahrzeuge in 15 Minuten ${WHEN}`],
  ])("%s", (_, o, text) => expect(count(o)).toBe(text));
  it("the publisher's German direction stands on the German page alone", () => {
    const html = show(data({ counts: [site({ directions: [{ vehicles: 5, direction: "Mitte", directionCode: "north" }] })] }), ["alpha"], "en");
    expect(words(html)).toMatch(/→ North 5/iu);
    expect(html).not.toContain("Mitte");
  });

  const usual = (o: Row): string => count(o).slice(`Zählstelle 100 Fahrzeuge in 15 Minuten ${WHEN} `.length);
  const U = { vehicles: 200 };
  it.each<[string, Row, string]>([
    ["as a share", { usual: U, percentOfUsual: 50 }, "50 % des Üblichen (200)"],
    ["with the month of a profile", { usual: { ...U, month: "2025-06" }, percentOfUsual: 50 }, "50 % des Üblichen (200, 06/2025)"],
    ["alone, with the day, the hour and the month it is of", { usual: { ...U, dayKind: "workday", fromTime: "11:00", toTime: "12:00", month: "2025-06" } }, "Üblicherweise 200 (Werktag, 11:00–12:00, 06/2025)"],
    ["alone, of nothing stated", { usual: U }, "Üblicherweise 200"],
    ["half an hour stated is none, nor a month that is none", { usual: { ...U, fromTime: "11:00", month: "2025-13" } }, "Üblicherweise 200"],
    ["nor the other half", { usual: { ...U, toTime: "11:00" } }, "Üblicherweise 200"],
    ["no number: nothing", { usual: {}, percentOfUsual: 50 }, ""],
    ["too few days", { usualMissing: "too_little_history" }, "Zu wenige Vergleichstage für einen üblichen Wert"],
    ["too old", { usualMissing: "too_old" }, "Der letzte übliche Wert ist zu alt für einen Vergleich"],
    ["not this hour", { usualMissing: "no_value_for_hour" }, "Kein Wert für diese Stunde"],
    ["a reason we do not know", { usualMissing: "new" }, ""],
  ])("beside the usual: %s", (_, o, text) => expect(usual(o)).toBe(text));
  it("nothing is a share of the usual when nothing was counted", () => expect(count({ vehicles: null, usual: U, percentOfUsual: 50 })).toBe(`Zählstelle Keine aktuelle Zählung ${WHEN} Üblicherweise 200`));

  const notes = (d: Row): string[] => each(show(data(d)), "p", "pcard__note").filter((x) => !x.startsWith("Amt"));
  const MEDIAN = "Üblich ist der Median derselben Uhrzeit an früheren Tagen gleicher Art.";
  const CAVEAT = "Eine Zählung ist eine Menge je Viertelstunde, keine Aussage über Stau oder freie Fahrt.";
  it("what the list does not show, what is usual, and what a quarter of an hour says", () => {
    const minute = site({ countedTo: hours(-59 / 60) });
    expect(parts(show(data({ counts: [site()] })))[0]).toBe("Gezählter Verkehr in der Nähe");
    expect(notes({ counts: [minute, site()], countsTotal: 5 })).toEqual(["weitere Querschnitte im Umkreis: 3", CAVEAT]);
    for (const countsTotal of [1, "9", undefined]) expect(notes({ counts: [minute], countsTotal })).toEqual([]);
    expect(notes({ counts: [minute, { ...minute, usual: { ...U, basis: "recorded_counts" } }] })).toEqual([MEDIAN]);
    for (const usual of [{ ...U, basis: "profile" }, { basis: "recorded_counts" }, null]) expect(notes({ counts: [{ ...minute, usual }] })).toEqual([]);
    expect(notes({ counts: [site({ countedFrom: null })] })).toEqual([]);
  });
  it("only a site whose every source is credited", () => {
    expect(rows(site({ sourceFamilies: ["alpha", "beta"] }), site({ sourceFamilies: [] }), site({ sourceFamilies: "alpha" }))).toEqual([]);
    const html = show(data({ counts: [site({ sourceFamilies: ["alpha", "beta"] })] }), ["alpha", "beta", "gamma"]);
    expect(["alpha", "beta", "gamma"].filter((f) => html.includes(`Amt ${f},`))).toEqual(["alpha", "beta"]);
  });
});

describe("an answer that holds nothing", () => {
  const NONE = ["Verkehrslage in der Nähe", "Im Umkreis von 1,5 km liegt uns keine aktuelle Messung des Stadtverkehrs vor. Über den Verkehr selbst sagt das nichts."];
  it("none measures here, or a source is left out of it", () => {
    expect(parts(show(data()))).toEqual(NONE);
    const partial = { meta: { ...answer(null).meta, warnings: [{ code: "partial" }] as never } };
    expect(parts(show(data(), [], "de", partial))).toEqual([NONE[0], "Nicht jede Quelle ist hier enthalten: Einträge können fehlen."]);
  });
  it("one that holds a state or a count says neither", () => {
    expect([show(data({ states: [state({ sourceFamily: "beta" })] })), show(data({ counts: [site({ sourceFamilies: ["beta"] })] }))]).toEqual(["", ""]);
  });
  it("a failed read says that it failed; one never asked says nothing", () => {
    expect(cityTrafficHtml("de", undefined, NOON)).toBe("");
    const failed = ["Verkehrslage in der Nähe", "Gerade nicht lesbar — wir zeigen hier nichts, statt etwas Falsches."];
    expect([parts(cityTrafficHtml("de", null, NOON)), parts(show("x")), parts(show({ states: [] }))]).toEqual([failed, failed, failed]);
  });
});

describe("the parts the city's blocks share", () => {
  it("a word for a code, never one of the language's own names", () => {
    expect([wordOf({ a: "x" }, "a"), wordOf({ a: "x" }, "b"), wordOf({ a: "x" }, null), wordOf({}, "toString"), wordOf({ a: 5 }, "a")]).toEqual(["x", null, null, null, null]);
    expect([credits(answer(null, ["a"]), "a"), credits(answer(null, ["a"]), "b"), joined(["a", "", "b"])]).toEqual([true, false, "a · b"]);
  });
  it("a German quote is marked as German beyond the German page", () => {
    expect(words(quoteHtml("de", "Grund", "Schulweg"))).toBe("Grund: „Schulweg“");
    const en = (label: string): string => quoteHtml("en", label, "Schulweg");
    expect(each(en("Reason"), "q", 'lang="de"')).toEqual(["Schulweg"]);
    expect(words(en("Reason"))).toMatch(/^Reason, .+: Schulweg$/u);
    expect(words(en(""))).toMatch(/^[^,]+, .+: Schulweg$/u);
  });
  it("how far, and where on the map, as far as it is known", () => {
    const at = (o: Row): string => words(whereHtml("de", o));
    expect([at({}), at({ distanceM: 400 }), at({ location: { lat: 50.9, lon: 6.9 } }), at({ location: { lat: 50.9 } }), at({ location: 5 })]).toEqual(["", "· 400 m", "· Karte", "", ""]);
  });
  it("a line begins with a capital; an empty one is none", () => {
    expect([capital("de", "über"), capital("tr", "ilk"), lineHtml("de", ""), words(lineHtml("de", "eine Zeile"))]).toEqual(["Über", "İlk", "", "Eine Zeile"]);
  });
  it("a circle in metres below one kilometre", () => expect([500, 999, 1_000, 1_500].map((m) => radiusText("de", m))).toEqual(["500 m", "999 m", "1 km", "1,5 km"]));
  it("a day only when it is one", () => expect(["2026-12-24", "2026-13-24", "24.12.2026", "2026-12-24T10:00:00Z", 5].map((v) => dayOf("de", v))).toEqual(["24. Dezember 2026", null, null, null, null]));
  it("an age by the oldest instant; none stated: none said", () => expect([words(ageHtml("de", [hours(-1), "x", hours(-2), null], NOON)), ageHtml("de", ["x"], NOON)]).toEqual(["Stand 10:00", ""]));
  it("no rows: no list; nothing to show: no block and no credit", () => {
    expect(rowsHtml("de", [], "x")).toBe("");
    const r = answer(null, ["a", "b"]);
    const of = (body: string, read = r, after?: string): string => blockHtml("de", read, NOON, body, new Set(["a"]), after);
    expect(of("")).toBe("");
    expect(words(of("<p>x</p>"))).toBe("x Daten: Amt a Quellen und Lizenzen Amt a, CC BY 4.0");
    expect(words(of("<p>x</p>", { ...r, stale: true }, "<p>y</p>"))).toMatch(/^x Stand 12:00, möglicherweise veraltet Daten: Amt a .*CC BY 4\.0 y$/u);
  });
  it("two sources of one publisher that say the same line are credited once", () => {
    const line = answer(null, ["a", "b"]).meta.attribution.map((a) => ({ ...a, text: "Stadt, CC BY 4.0" }));
    const r = answer(null, line);
    expect(blockHtml("de", r, NOON, "<p>x</p>", new Set(["a", "b"])).split("Stadt, CC BY 4.0")).toHaveLength(2);
  });
});

describe("how old a published list is", () => {
  const read = (day: string, o: Row = {}): Row => ({ lastReadAt: `${day}T10:00:00Z`, ...o });
  const of = (day: string): Row => ({ facts: { data_of: day } });
  it("the publisher's day: the first that dates something and is no later than our read", () => {
    const days = (x: Row): string | null => statedDay(x);
    expect(days(read("2026-12-20", { providerUpdatedAt: "2026-12-19T10:00:00Z", ...of("2026-12-01") }))).toBe("2026-12-19");
    expect(days(read("2026-12-20", { providerUpdatedAt: "2026-12-20T10:00:00Z" }))).toBe("2026-12-20");
    expect(days(read("2026-12-20", { providerUpdatedAt: "2026-12-21T10:00:00Z", ...of("2026-12-01") }))).toBe("2026-12-01");
    expect(days({ publishedSeenAt: "2026-12-20T10:00:00Z", providerUpdatedAt: "2026-12-21T10:00:00Z" })).toBeNull();
    expect(days({ providerUpdatedAt: "2026-12-21T10:00:00Z" })).toBe("2026-12-21");
    for (const v of ["0001-01-01", "9999-12-31", "2026-13-01", 5]) expect(days({ facts: { data_of: v } })).toBeNull();
    for (const v of ["0000-12-31T10:00:00Z", "0001-01-01T00:00:00Z", "9999-12-31T00:00:00Z", "x"]) expect(days({ providerUpdatedAt: v })).toBeNull();
    expect([days({ facts: 5 }), days({})]).toEqual([null, null]);
  });
  const dates = (...rows: readonly Row[]) => {
    const d = listDates("de", rows);
    return [...rows.map((x) => words(d.row(x))), words(d.line)];
  };
  it("said once below for all, else behind each; and the day of our oldest read", () => {
    expect(dates(read("2026-12-20", of("2026-12-01")), read("2026-12-19", of("2026-12-01")), read("2026-12-21", of("2026-12-01")))).toEqual(["", "", "", "Stand laut Herausgeber: 1. Dezember 2026 · Liste gelesen am 19. Dezember 2026"]);
    expect(dates(read("2026-12-20", of("2026-12-01")), read("2026-12-20", of("2026-12-02")), read("2026-12-20"))).toEqual(["· Stand laut Herausgeber: 1. Dezember 2026", "· Stand laut Herausgeber: 2. Dezember 2026", "", "Liste gelesen am 20. Dezember 2026"]);
    expect(dates(read("2026-12-20"))).toEqual(["", "Liste gelesen am 20. Dezember 2026"]);
    expect(listDates("de", [{}]).line).toBe("");
    expect(listDates("de", []).line).toBe("");
  });
});
