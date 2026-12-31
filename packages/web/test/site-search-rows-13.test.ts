/**
 * The site search's readers of the API's lists, row by row (`src/features/search`, viafrei-web#13): a row that
 * does not hold is left out, never a broken hit; and the query's own limits (`query.ts`). Every row here
 * is SYNTHETIC.
 */
import { describe, expect, it } from "vitest";
import type { BlockRead } from "../src/blocks/common.js";
import { junctionHits, junctionIndex } from "../src/features/search/junctions.js";
import { motorwayHits } from "../src/features/search/motorways.js";
import { addressHits, kreisOf, placeHits, poiHits } from "../src/features/search/places.js";
import { matchScoreOfKey, parseSearchQuery, roadRefKey, type SearchQuery } from "../src/features/search/query.js";
import { roadHits } from "../src/features/search/roads.js";
import { stationHits, stationIndex } from "../src/features/search/stations.js";
import { readWithin } from "../src/lib/failed-reads.js";
import { searchApiCache } from "../src/features/search/store.js";

const read = (data: unknown): BlockRead => ({ data, meta: { generatedAt: "2026-03-30T08:00:00Z", asOf: null, attribution: [], notesByFamily: {} }, heldMs: 0, stale: false }) as unknown as BlockRead;
const q = (raw: string): SearchQuery => {
  const x = parseSearchQuery(raw);
  if (x === null) throw new Error(`no query: ${raw}`);
  return x;
};

describe("the query's limits", () => {
  it("a text under two or over sixty characters, or one that folds to nothing, is no query", () => {
    expect(parseSearchQuery(" K ")).toBeNull();
    expect(parseSearchQuery("x".repeat(61))).toBeNull();
    expect(parseSearchQuery("x".repeat(60))).not.toBeNull();
    expect(parseSearchQuery("--")).toBeNull();
  });

  it("an empty key matches nothing; a road reference that is only separators is none", () => {
    expect(matchScoreOfKey("koeln", ["", "koeln"])).toBe(3);
    expect(matchScoreOfKey("koeln", [""])).toBe(0);
    expect(roadRefKey(" .-_ ")).toBeNull();
    expect(roadRefKey("b 055 a")).toBe("B55A");
    expect(roadRefKey("Lindenstraße")).toBe("LINDENSTRASSE");
  });
});

describe("the hits of each list", () => {
  it("a point of interest that is a car park says first who may park there", () => {
    const [hit, plain] = poiHits("de", read([{ name: "Kaufland", id: 7, place: "Alsdorf", whoMayPark: ["customers"], forVehicles: null, ruleStatedBy: ["access"] }, { name: "Kaufland", id: 8, place: null, whoMayPark: null, forVehicles: null, ruleStatedBy: null }]), q("Kaufland"));
    expect([hit?.where, plain?.where]).toEqual([["nur für Kunden", "Alsdorf"], []]);
  });
  it("motorways: rows without a road are left out", () => {
    const hits = motorwayHits("de", read([null, { road: "" }, { road: 9 }, { road: "A9", sourceFamily: "x" }]), q("A9"));
    expect(hits.map((h) => h.name)).toEqual(["A9"]);
  });

  it("junctions: a motorway without a road, an exit without a name or a point, are left out", () => {
    const idx = junctionIndex([null, { road: null, exits: [{ name: "X", lat: 1, lon: 1 }] }, { road: "A9", exits: [null, { name: "AS Lerchenfeld", lat: 48.1 }, { name: "", lat: 1, lon: 1 }, { name: "AS Allershausen", number: "68", kind: "exit", lat: 48.4, lon: 11.6 }] }]);
    expect(idx.map((j) => [j.road, j.name])).toEqual([["A9", "Allershausen"]]);
  });

  it("a motorway and a place's name: the junctions named first; none named, the motorway's junctions nearest the place first; no place, none", () => {
    const idx = junctionIndex([{ road: "A9", exits: [{ name: "AS Nord", number: "1", kind: "exit", lat: 48.0, lon: 11.0 }, { name: "AS Süd", number: "2", kind: "exit", lat: 49.0, lon: 11.0 }] }]);
    const query = q("A9 Freising");
    expect(junctionHits("de", idx, read(null), query, null)).toEqual([]);
    expect(junctionHits("de", idx, read(null), query, { lat: 48.9, lon: 11.0 }).map((h) => h.name)).toEqual(["Süd", "Nord"]);
    expect(junctionHits("de", idx, read(null), query, { lat: 48.1, lon: 11.0 }).map((h) => h.name)).toEqual(["Nord", "Süd"]);
    expect(junctionHits("de", idx, read(null), q("A9 Nord"), { lat: 48.9, lon: 11.0 }).map((h) => h.name)).toEqual(["Nord"]);
  });

  it("roads: an id that is no road page's is left out", () => {
    expect(roadHits("de", ["not a road", "b55", "nw/l185"], "B55").map((h) => h.name)).toEqual(["B 55"]);
  });

  it("stations: the town beside the name, none for a station without a town or in a town of its own name", () => {
    const index = stationIndex({ items: [
      { slug: "beispielstadt-hbf", name: "Beispielstadt Hbf", town: "Beispielstadt", category: 1 },
      { slug: "beispielstadt-nord", name: "Beispielstadt Nord", category: 3 },
      { slug: "beispielstadt", name: "Beispielstadt", town: "Beispielstadt", category: 4 },
    ] });
    const hits = stationHits("en", index, read({}), q("Beispielstadt"));
    expect(Object.fromEntries(hits.map((h) => [h.name, h.where]))).toEqual({ "Beispielstadt Hbf": ["Beispielstadt"], "Beispielstadt Nord": [], Beispielstadt: [] });
  });

  it("stations: an answer without items, rows without a slug or a name, or with a slug that is no station page's, are left out", () => {
    expect(stationIndex(null)).toEqual([]);
    // the released CatalogueEntry: `name` and `sourceFamily` null (every kind but a station): no row, never a nameless one
    expect(stationIndex({ items: [{ slug: "koeln-hbf", name: null, sourceFamily: null }] })).toEqual([]);
    expect(stationIndex({ items: [{ slug: "koeln-hbf", name: "Köln Hbf", sourceFamily: null }] }).map((s) => [s.slug, s.family])).toEqual([["koeln-hbf", null]]);
    expect(stationIndex({ items: [null, { slug: "koeln-hbf" }, { name: "Köln Hbf" }, { slug: "../x", name: "X" }, { slug: "koeln-hbf", name: "Köln Hbf", town: "Köln", category: 1 }] }).map((s) => s.slug)).toEqual(["koeln-hbf"]);
  });

  it("places: only municipalities with a name, a slug and an eight-digit AGS; the Kreis said as the digest said it", () => {
    const rows = [null, { kind: "district", name: "X", slug: "x", ags: "05315000" }, { kind: "municipality", name: "Köln", slug: "koeln", ags: "0531" }, { kind: "municipality", name: "Köln", slug: "koeln", ags: "05315000", kreis: "kreisfreie Stadt Köln" }];
    const hits = placeHits("de", read(rows), q("Köln"));
    expect(hits.map((h) => [h.name, h.where])).toEqual([["Köln", ["Nordrhein-Westfalen"]]]);
    expect(kreisOf(null, "Köln")).toBeNull();
    expect(kreisOf("Kreis Euskirchen", "Mechernich")).toBe("Euskirchen");
    expect(kreisOf("Euskirchen", "Euskirchen")).toBeNull();
  });

  it("points of interest: a row without a numeric id is left out, one without a name is not", () => {
    const hits = poiHits("de", read([null, { name: "Dom", id: "abc" }, { name: "", id: 1 }, { name: "Dom", id: 0 }, { name: "Dom", id: 7, place: "Köln" }, { name: "Dom", id: "8" }]), q("Dom"));
    expect(hits.map((h) => [h.href, h.where])).toEqual([["/de?at=poi:1", []], ["/de?at=poi:7", ["Köln"]], ["/de?at=poi:8", []]]);
  });

  it("addresses: a row without a street or a real postcode is left out; the home at the postcode, never the point", () => {
    const list = [null, { street: "Domkloster", postcode: "5066" }, { street: "Domkloster", postcode: "00000" }, { postcode: "50667" }, { street: "Domkloster", number: "4", postcode: "50667", place: "Köln" }, { street: "Domkloster", postcode: "50668" }];
    const hits = addressHits("de", read({ addresses: list }), q("Domkloster 4"));
    expect(hits.map((h) => [h.name, h.href, h.where])).toEqual([["Domkloster 4, Köln", "/de?at=plz:50667", ["50667 Köln"]], ["Domkloster", "/de?at=plz:50668", ["50668"]]]);
    expect(addressHits("de", read([]), q("Domkloster 4"))).toEqual([]);
  });
});

describe("the search's own timing and cache", () => {
  it("readWithin: a promise that settles in time is its value; a late or a failed one is null", async () => {
    expect(await readWithin("a read", Promise.resolve(4), 1_000)).toBe(4);
    expect(await readWithin("a read", new Promise(() => undefined), 10)).toBeNull();
    expect(await readWithin("a read", Promise.reject(new Error("x")), 1_000)).toBeNull();
  });

  it("one cache per API origin: the same origin the same cache, another origin a new one", () => {
    const a = searchApiCache("http://api.one");
    expect(searchApiCache("http://api.one")).toBe(a);
    expect(searchApiCache("http://api.two")).not.toBe(a);
  });
});
