/** What the public transport card says of a stop (`features/place/stations.ts`, `station-links.ts`, `stop-survey.ts`). SYNTHETIC rows. */
import { describe, expect, it } from "vitest";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { stationLinks } from "../src/features/place/station-links.js";
import { stopLine, windowMinutes } from "../src/features/place/stations.js";
import { stopEquipment } from "../src/features/place/stop-survey.js";

type Row = Record<string, unknown>;
const DEPARTURE: Row = { plannedAt: "2026-12-25T09:10:00Z", line: "RB 1", mode: "rail", destination: "Musterstadt Hbf" };
const stop = (o: Row = {}): Row => ({ name: "Musterplatz", slug: "musterplatz", stopId: "de:1:1", distanceM: 240, location: { lat: 50.9, lon: 6.9 }, departures: [DEPARTURE], ...o });
const linkedAll = (): boolean => true;
const linkedNone = (): boolean => false;

describe("a stop", () => {
  it("links its station page only where the catalogue lets it, and is the page itself on its own", () => {
    expect(stopLine(stop(), linkedAll, null).page).toEqual({ slug: "musterplatz", isHere: false });
    expect(stopLine(stop(), linkedNone, null).page).toBeNull();
    expect(stopLine(stop(), linkedNone, "musterplatz").page).toEqual({ slug: "musterplatz", isHere: true });
    expect(stopLine(stop({ slug: "Not A Slug" }), linkedAll, "Not A Slug").page).toBeNull();
    expect(stopLine(stop({ slug: null }), linkedAll, null).page).toBeNull();
  });
  it("names the modes its departures carry, in the card's order, each once", () => {
    const departures = ["bus", "rail", "bus", "ferry"].map((mode) => ({ ...DEPARTURE, mode }));
    expect(stopLine(stop({ departures }), linkedAll, null).modes).toEqual(["rail", "bus"]);
  });
  it("asks its next departures by its place, its id and its last one listed, or not at all", () => {
    expect(stopLine(stop(), linkedAll, null).next).toEqual({ at: "50.900000,6.900000", stop: "de:1:1", after: DEPARTURE["plannedAt"] });
    for (const o of [{ departures: [] }, { location: null }, { stopId: null }]) expect(stopLine(stop(o), linkedAll, null).next).toBeNull();
  });
  it("the boards' window is the answer's, else an hour", () => {
    const window = (from: string | null, until: string | null): number => windowMinutes({ window: { from, until } });
    expect(window("2026-12-25T09:00:00Z", "2026-12-25T10:30:00Z")).toBe(90);
    expect(window("2026-12-25T09:00:00Z", "2026-12-25T09:00:00Z")).toBe(60);
    expect(window(null, "2026-12-25T09:00:00Z")).toBe(60);
    expect(windowMinutes({})).toBe(60);
  });
});

describe("the links to station pages", () => {
  const credit = { family: "osm_underground_stations", text: "OpenStreetMap" };
  const catalogue = (attribution: readonly Row[]): BlockRead => ({ data: { items: [{ slug: "matched", odblDatabases: ["OpenStreetMap"] }, { slug: "plain" }] }, meta: { attribution } }) as unknown as BlockRead;
  it("are none without a catalogue", () => {
    for (const none of [null, undefined]) {
      expect(stationLinks(none).isLinked("plain")).toBe(false);
      expect(stationLinks(none).owes("matched")).toBeNull();
    }
  });
  it("to a page the match alone decided need its credit, and owe it", () => {
    expect(["plain", "matched"].map(stationLinks(catalogue([])).isLinked)).toEqual([true, false]);
    const credited = stationLinks(catalogue([credit]));
    expect(["plain", "matched"].map(credited.isLinked)).toEqual([true, true]);
    expect(["plain", "matched", null].map(credited.owes)).toEqual([null, credit, null]);
  });
});

describe("a stop's equipment", () => {
  const s = BLOCKS_COPY.de.place.stations;
  const unit = (kind: string, state: string, position: string): Row => ({ id: position, kind, state, position, sourceFamily: "lifts" });
  const of = (survey: unknown, units: readonly Row[] = []) => stopEquipment("de", survey, { facilities: units }, [{ family: "town_survey", text: "Haltestellen: Stadt Musterstadt" }] as never);
  it("is none where nothing is counted and no unit is known", () => {
    expect(of(null)).toBeNull();
    expect(of({ source: "town_survey", lifts: 0 })).toBeNull();
    expect(stopEquipment("de", null, null, [])).toBeNull();
  });
  it("counts the units out of service for each kind, in the order of the kinds, and names them", () => {
    const e = of(null, [unit("elevator", "active", "Gleis 1"), unit("escalator", "inactive", "Halle"), unit("elevator", "inactive", "Gleis 2"), unit("elevator", "inactive", "Gleis 3"), unit("slide", "inactive", "Hof")]);
    expect(e).toMatchObject({ survey: null, down: [`${s.facility.elevator}: 2 ${s.outOfService}`, `${s.facility.escalator}: 1 ${s.outOfService}`, `${s.facility.other}: 1 ${s.outOfService}`], out: ["Halle", "Gleis 2", "Gleis 3", "Hof"] });
    expect(new Set(e?.families)).toEqual(new Set(["lifts"]));
  });
  it("a survey is named by its publisher, by its credit line, or as the national one with its checked state", () => {
    const by = (source: string, validated: boolean | null = null): string | undefined => of({ source, validated, lifts: 1 })?.survey?.split(":")[0];
    expect(by("vbb_haltestellenzugaenge")).toBe(s.survey.labelBy.replace("{by}", "VBB"));
    expect(by("town_survey")).toMatch(/Musterstadt|Haltestellen/u);
    expect(by("bfrk_spnv", true)).toBe(s.survey.labelChecked);
    expect(by("bfrk_spnv")).toBe(s.survey.label);
    expect(of({ source: "bfrk_spnv", lifts: 1 })?.families).toEqual(["bfrk_spnv"]);
  });
});
