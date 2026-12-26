/** What the parking card lists and says in each of its blocks (`features/place/parking*.ts`). SYNTHETIC rows. */
import { describe, expect, it } from "vitest";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { parkingOf } from "../src/features/place/parking.js";
import { bayAddress, bayState, countsText } from "../src/features/place/parking-bays.js";
import { compassWord, mappedShown, OSM_PARKING_SHOWN } from "../src/features/place/parking-osm.js";
import { closingWords, streetWords } from "../src/features/place/parking-street.js";
import { isListed, isSameMapped } from "../src/lib/parking-names.js";

const NOW = new Date("2026-12-25T09:00:00Z");
type Row = Record<string, unknown>;
/** A site so many metres north of the point. */
const site = (name: string | null, m: number, o: Row = {}): Row => ({ name, distanceM: m, sourceFamily: "town_list", location: { lat: 50.9 + m / 111_195, lon: 6.9 }, ...o });
const ride = (name: string, m: number): Row => site(name, m, { sourceFamily: "park_nrw_pr" });
const read = (data: unknown, osmCarParks?: readonly Row[]): BlockRead => ({ data, meta: { attribution: [], ...(osmCarParks === undefined ? {} : { around: { osmCarParks } }) }, heldMs: 0, stale: false }) as unknown as BlockRead;
const names = (rows: readonly Row[] | undefined): unknown[] => (rows ?? []).map((x) => x["name"]);

describe("the lists", () => {
  it("the nearest sites apart from the share-alike rows, which lie in the same ring", () => {
    const p = parkingOf(read([site("A", 100), ride("R1", 4_000), site("B", 200), ride("R2", 9_000), site("C", 300), site("D", 400)]), null);
    expect(names(p.sites?.rows)).toEqual(["A", "B", "C"]);
    expect(names(p.ride)).toEqual(["R1"]);
  });
  it("the share-alike rows alone lie in the ring of the nearest of them, at most three", () => {
    const p = parkingOf(read([ride("R4", 9_000), ride("R1", 6_000), ride("R2", 7_000), ride("R3", 8_000), ride("R5", 20_000)]), null);
    expect(p.sites).toBeNull();
    expect(names(p.ride)).toEqual(["R1", "R2", "R3"]);
  });
  it("a share-alike row that is a site of the main list is not listed again", () => {
    expect(names(parkingOf(read([site("A", 100), ride("Anders", 150), ride("Fern", 900)]), null).ride)).toEqual(["Fern"]);
  });
  it("nothing beyond the first ring where OpenStreetMap maps a car park inside it", () => {
    const rows = [site("Fern", 9_000), ride("R", 9_500)];
    expect(names(parkingOf(read(rows, [site("Karte", 100)]), null).sites?.rows)).toEqual([]);
    expect(names(parkingOf(read(rows, [site("Karte", 6_000)]), null).sites?.rows)).toEqual(["Fern"]);
  });
  it("OpenStreetMap's car parks come from the parking read, else from the nearby one", () => {
    const nearby = read({ osmParking: [site("Nebenan", 100)] });
    expect(names(parkingOf(read([], [site("Karte", 100)]), nearby).mapped?.rows)).toEqual(["Karte"]);
    expect(parkingOf(read([]), nearby).mapped).toMatchObject({ from: nearby });
    expect(parkingOf(read([]), read({})).mapped).toBeNull();
  });
});

describe("one car park told twice", () => {
  const at = (name: string | null, m: number) => ({ name, at: { lat: 50.9 + m / 111_195, lon: 6.9 } });
  it("is a listed site right beside it, or a little further under the same name", () => {
    expect(isListed(at("Dom", 70), [at("Markt", 0)])).toBe(true);
    expect(isListed(at("Marktgarage", 190), [at("Parkhaus Markt", 0)])).toBe(true);
    expect(isListed(at("Dom", 190), [at("Markt", 0)])).toBe(false);
    expect(isListed(at("Dom", 210), [at("Dom", 0)])).toBe(false);
    expect(isListed({ name: "Dom", at: null }, [at("Dom", 0)])).toBe(false);
  });
  it("two of OpenStreetMap's own only under one name", () => {
    expect(isSameMapped(at("Markt", 0), at("Marktgarage", 140))).toBe(true);
    expect(isSameMapped(at("Dom", 0), at("Dom", 160))).toBe(false);
    expect(isSameMapped(at("Dom", 0), at("Markt", 10))).toBe(false);
  });
  it("so OpenStreetMap's list shows each once, at most its number, none beyond the first ring", () => {
    const words = ["Markt", "Rathaus", "Theater", "Museum", "Messe", "Hafen"];
    const rows = [site("Listed", 0), site("Markt", 500), site("Marktgarage", 600), ...words.slice(1).map((w, i) => site(w, 1_000 + i * 300)), site("Zoo", 5_001)];
    expect(mappedShown(rows, [site("Rheinufer", 10)]).map((x) => x.name)).toEqual(words.slice(0, OSM_PARKING_SHOWN));
    expect(mappedShown([site("Zoo", 5_001)], [])).toEqual([]);
  });
  it("lies in the eighth of the compass it is seen in", () => {
    const here = { lat: 50.9, lon: 6.9 };
    const words = BLOCKS_COPY.de.place.compass;
    expect(compassWord("de", here, { lat: 51, lon: 6.9 })).toBe(words[0]);
    expect(compassWord("de", here, { lat: 50.9, lon: 7 })).toBe(words[2]);
    expect(compassWord("de", here, { lat: 50.8, lon: 6.74 })).toBe(words[5]);
    expect([compassWord("de", here, here), compassWord("de", null, here), compassWord("de", here, null)]).toEqual(["", "", ""]);
  });
});

describe("the bays for badge holders", () => {
  const w = BLOCKS_COPY.de.place.bays;
  it("a sensor's reading with its time, an old one said to be old, none said to be none", () => {
    const bay = (state: string | null, messageAt: string | null) => bayState("de", { sensor: true, state, messageAt }, NOW);
    expect(bay("free", "2026-12-25T08:30:00Z")).toEqual({ by: "sensor", text: w.free.replace("{t}", "09:30"), current: true });
    expect(bay("occupied", null)).toMatchObject({ text: w.occupied.replace("{t}", "?"), current: true });
    expect(bay(null, "2026-12-25T08:30:00Z")).toEqual({ by: "sensor", text: w.stale.replace("{t}", "09:30"), current: false });
    expect(bay(null, null)).toEqual({ by: "sensor", text: w.none, current: false });
  });
  it("a site without a sensor by its spaces and hours, whatever state an answer gives it", () => {
    expect(bayState("de", { state: "free" }, NOW)).toEqual({ by: "sign", spaces: 1, hours: null });
    expect(bayState("de", { sensor: false, spaces: 3, reservedWhen: "Mo-Fr" }, NOW)).toEqual({ by: "sign", spaces: 3, hours: { original: "Mo-Fr", translation: null } });
  });
  it("an address has its number once", () => {
    expect(bayAddress({ street: "Domstr.", houseNumber: "3", postcode: "50667", city: "Köln" })).toBe("Domstr. 3, 50667 Köln");
    expect(bayAddress({ street: "Domstr. 3", houseNumber: "3", city: "Köln" })).toBe("Domstr. 3, Köln");
    expect(bayAddress({})).toBe("");
  });
  it("the counts name only the kinds of bays the radius holds, then who may park there", () => {
    expect(countsText("de", {})).toBe(w.permitOnly);
    expect(countsText("de", { staticSites: 2, staticSpaces: 5 })).toMatch(/^\D.*2.*5/u);
    const both = countsText("de", { sensors: 4, free: 1, occupied: 3, staticSites: 2, staticSpaces: 5 });
    expect(both.endsWith(` ${w.permit}`)).toBe(true);
    expect(both.startsWith(countsText("de", { sensors: 4, free: 1, occupied: 3 }).slice(0, -w.permit.length))).toBe(true);
  });
});

describe("the city's street parking", () => {
  const c = BLOCKS_COPY.de.place.rc;
  it("closes with how many bays the radius holds where that is known, and never says that one is free", () => {
    expect(closingWords("de", "street_parking", 1500)).toContain("1.500");
    expect(closingWords("de", "street_parking", null)).not.toMatch(/\d/u);
    expect(closingWords("de", "coach_parking", 5)).toBe(`${c.coach.onSite.charAt(0).toUpperCase()}${c.coach.onSite.slice(1)}.`);
  });
  it("ends each street with its number of bays", () => {
    expect(streetWords("de", { facts: {}, partsInside: 12 }).at(-1)).toContain("12");
  });
});
