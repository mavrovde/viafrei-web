/** The station index: which stations it lists and in what order, what a search finds, whose credit stands, and when the catalogue is read ahead. Every station is SYNTHETIC. */
import { afterEach, describe, expect, it } from "vitest";
import { clearStationWarm, indexStationsOf, renderStationIndex, searchIndex, warmStationIndex, type IndexQuery } from "../src/blocks/station-index.js";
import { STATION_SEARCH_MAX } from "../src/features/station/choice.js";
import { cacheOf, type Row } from "./fixtures/fuel-decisions.js";
import { answer, each, links, words } from "./fixtures/motorway-decisions.js";

const st = (name: string, o: Row = {}): Row => ({ slug: name.toLowerCase().replace(/[^a-z]+/gu, "-"), name, town: null, category: 5, municipalityCode: "05315000", land: "Nordrhein-Westfalen", sourceFamily: "alpha", ...o });
const page = (items: readonly unknown[], q: Partial<IndexQuery> = {}, families: readonly string[] = ["alpha"]): string => renderStationIndex("de", answer({ items }, families), { q: "", land: null, ...q }) ?? "none";
const names = (html: string): string[] => each(html, "li");

describe("the catalogue's stations", () => {
  it("one without its name or its page is none; what is not stated is left open", () => {
    const rows = indexStationsOf({ items: [null, st("A", { slug: "" }), { slug: "b" }, st("C", { municipalityCode: null, category: 2.5, town: "" }), st("D", { category: "2" }), st("E", { category: 2 })] });
    expect(rows?.map((x) => [x.name, x.category, x.landKey, x.town])).toEqual([["C", null, "", null], ["D", null, "05", null], ["E", 2, "05", null]]);
  });
  it("no catalogue is no page", () => {
    for (const v of [null, {}, { items: {} }]) expect(indexStationsOf(v)).toBeNull();
    expect(renderStationIndex("de", answer({}), { q: "", land: null })).toBeNull();
  });
});

describe("a search", () => {
  const found = (q: string, ...rows: readonly Row[]): string[] => searchIndex(indexStationsOf({ items: rows })!, q).map((x) => x.name);
  it("by the name or the town, an umlaut spelled out or left out", () => {
    const rows = [st("Köln Hbf"), st("Deutz", { town: "Köln" }), st("Bonn"), st("Groß Süd")];
    for (const q of ["köln", "koeln", "koln", " KÖLN! "]) expect([q, found(q, ...rows)]).toEqual([q, ["Deutz", "Köln Hbf"]]);
    expect([found("gross", ...rows), found("sued", ...rows), found("sud", ...rows), found("köln-hbf", ...rows)]).toEqual([["Groß Süd"], ["Groß Süd"], ["Groß Süd"], ["Köln Hbf"]]);
    // whichever way the catalogue spells it
    for (const q of ["Moenchen", "Mönchen"]) expect(found(q, st("Moenchen"), st("Mönchen"))).toEqual(["Moenchen", "Mönchen"]);
    expect(found("Mönchen", st("Monchen"))).toEqual(["Monchen"]);
  });
  it("the largest first, one of no category last, equals by name", () => {
    expect(found("ort", st("Ort D", { category: null }), st("Ort C", { category: 7 }), st("Ort B", { category: 1 }), st("Ort A", { category: 7 }))).toEqual(["Ort B", "Ort A", "Ort C", "Ort D"]);
    expect(found("ort", st("Ort A", { category: 7 }), st("Ort 0", { category: null }))).toEqual(["Ort A", "Ort 0"]);
  });
  it("says how many it found and lists so many of them at most; none is said", () => {
    const html = page(Array.from({ length: STATION_SEARCH_MAX + 1 }, (_, i) => st(`Ort ${String.fromCharCode(65 + i)}`)), { q: "ort" });
    expect(names(html)).toHaveLength(STATION_SEARCH_MAX);
    expect(each(html, "p").some((x) => x.includes(String(STATION_SEARCH_MAX + 1)) && x.includes("ort"))).toBe(true);
    const none = page([st("Bonn")], { q: "Köln", land: "05" });
    expect([names(none), each(none, "p", "stpage__note")]).toEqual([[], [expect.stringContaining("Köln") as string]]);
  });
});

describe("the lists", () => {
  it("one Land's: its stations by name, their number, its name", () => {
    const html = page([st("Beta"), st("Alpha"), st("Kiel", { municipalityCode: "01002000" })], { land: "05" });
    expect(names(html)).toEqual(["Alpha", "Beta"]);
    expect(each(html, "h2")).toEqual([expect.stringContaining("Nordrhein-Westfalen") as string]);
    expect(each(html, "p").some((x) => /^2 /u.test(x))).toBe(true);
    // a key we have no name for: as the catalogue names it, else a dash
    expect([each(page([st("X", { municipalityCode: "99", land: "Anderswo" })], { land: "99" }), "h2"), each(page([], { land: "99" }), "h2")]).toEqual([[expect.stringContaining("Anderswo") as string], [expect.stringContaining("–") as string]]);
  });
  it("all: each Land by its key, its large stations by size, and the way to all of them", () => {
    const html = page([st("Nah", { category: 3 }), st("Klein", { category: 4 }), st("Groß", { category: 1 }), st("Offen", { category: null }), st("Kiel", { municipalityCode: "01002000", category: 5 }), st("Fern", { municipalityCode: null, land: null, category: 2 }), st("Dorf", { municipalityCode: null, land: null, category: 6 })]);
    expect(each(html, "h3")).toEqual(["–", "Schleswig-Holstein", "Nordrhein-Westfalen"]);
    expect(names(html)).toEqual(["Dorf", "Fern", "Groß", "Nah"]);
    expect(html.split("<ul").length - 1).toBe(2);
    // a group no address takes a key of has no list of its own: it stands here whole
    expect(links(html).filter((x) => x.includes("?land=")).map((x) => x.split("?")[1])).toEqual(["land=01", "land=05"]);
    expect(links(html).filter((x) => x.includes("?land=05"))[0]).toContain("4 ");
  });
  it("a group without a key bears the Land its stations state when all state the same, else a dash", () => {
    const heads = (...lands: (string | null)[]): string[] => each(page(lands.map((land, i) => st(`Ort ${"abc"[i] ?? ""}`, { municipalityCode: null, land }))), "h3");
    expect([heads("Anderswo"), heads("Anderswo", "Anderswo"), heads("Anderswo", "Nirgends"), heads("Anderswo", "Anderswo", "Nirgends"), heads("Anderswo", null), heads(null, "Anderswo"), heads(null, null)]).toEqual([["Anderswo"], ["Anderswo"], ["–"], ["–"], ["–"], ["–"], ["–"]]);
  });
  it("every station is linked here or in the list of its Land, whatever key it states", () => {
    const rows = [null, "", "99000000", "00000000", "17", "05315000", "16051000"].map((municipalityCode, i) => st(`Ort ${"abcdefg"[i] ?? ""}`, { municipalityCode, category: 7 }));
    const html = page(rows);
    const lists = links(html).flatMap((x) => /land=(\d\d)/u.exec(x)?.[1] ?? []);
    expect(lists).toEqual(["05", "16"]);
    const linked = [html, ...lists.map((land) => page(rows, { land }))].flatMap(names);
    expect([...linked].sort()).toEqual(rows.map((r) => r["name"]).sort());
  });
  it("credits the sources by name, none without one", () => {
    expect([...page([st("A")], {}, ["beta", "alpha"]).matchAll(/Amt (\w+),/gu)].map((m) => m[1])).toEqual(["alpha", "beta"]);
    expect(each(page([st("A")], {}, []), "footer")).toEqual([]);
    expect(words(page([st("A")]))).toContain("Amt alpha,");
  });
});

describe("read ahead", () => {
  afterEach(clearStationWarm);
  it("once for each API, and again in a new process", () => {
    clearStationWarm();
    const { cache, asked } = cacheOf(() => "error");
    const reads = (url: string): number => {
      const before = asked.length;
      warmStationIndex(cache, url);
      return asked.length - before;
    };
    expect([reads("http://a.test"), reads("http://a.test"), reads("http://b.test")]).toEqual([1, 0, 1]);
    clearStationWarm();
    expect(reads("http://b.test")).toBe(1);
  });
});
