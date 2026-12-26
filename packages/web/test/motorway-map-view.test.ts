/** What the road's map, the radius map and the block around a position say, before they are drawn (`features/motorway/map-view.ts`, `around-*.ts`). SYNTHETIC places. */
import { describe, expect, it } from "vitest";
import type { BlockRead } from "../src/blocks/common.js";
import type { Around } from "../src/features/motorway/around.js";
import { aroundLampOf } from "../src/features/motorway/around-ampel.js";
import { aroundFamiliesOf, listsFollowOf } from "../src/features/motorway/around-block.js";
import { aroundDrawingOf, runsOf } from "../src/features/motorway/around-map-view.js";
import type { PlacedReport } from "../src/features/motorway/junctions.js";
import type { RoadMapInput } from "../src/features/motorway/map-layers.js";
import { roadMapOf } from "../src/features/motorway/map-view.js";

type Row = Record<string, unknown>;
const read = (data: unknown, attribution: Row[] = []): BlockRead => ({ data, meta: { attribution, freshness: [] }, heldMs: 0, stale: false }) as unknown as BlockRead;
const lines = read({ type: "FeatureCollection", features: [{ properties: { road: "A7" }, geometry: { type: "MultiLineString", coordinates: [[[9.9, 53], [9.95, 53.2]], [[10, 53.4], [10, 53.6]]] } }] });
const report = (card: PlacedReport["card"], at: { lat: number; lon: number } | null, delayMin: number | null = null): PlacedReport => ({ card, anchor: `mw-${card}`, s: { location: at, delayMin } }) as unknown as PlacedReport;
const map = (o: Partial<Omit<RoadMapInput, "lines">> = {}) => roadMapOf("de", "A7", { lines, junctions: null, reports: [], cond: read({}), ...o });
const HERE = { lat: 53.2, lon: 9.95 };

describe("the road's map", () => {
  it("is none where the lines' answer draws nothing of the road", () => {
    expect(roadMapOf("de", "A8", { lines, junctions: null, reports: [], cond: read({}) })).toBeNull();
  });
  it("holds the road's runs", () => {
    expect(map()?.chains.map((c) => c.length)).toEqual([2, 2]);
  });
  it("marks the reports with a place, counts those without one, and leaves the warnings to the line", () => {
    const m = map({ reports: [report("jams", HERE, 5), report("closures", null), report("roadworks", HERE), report("warnings", HERE), report("warnings", null)] });
    expect([m?.reports.map((x) => x.kind), m?.unplaced]).toEqual([["jam", "roadworks"], 1]);
  });
  it("labels a jam's delay only where one is stated", () => {
    expect(map({ reports: [report("jams", HERE, 5), report("jams", { lat: 53.5, lon: 10 }), report("jams", { lat: 53, lon: 9.9 }, 0)] })?.delays).toHaveLength(1);
  });
  it("marks no site whose reading waits for its terms, and none of a share-alike database", () => {
    const site = (o: Row): Row => ({ location: HERE, sourceFamily: "own", ...o });
    const m = map({ parking: read([site({}), site({ termsRequired: true }), site({ sourceFamily: "sa" }), site({ location: null })], [{ family: "sa", shareAlike: true }]) });
    expect(m?.sites.parking.map((s) => s.anchor)).toEqual(["mw-pk0"]);
  });
  it("has nothing ahead or behind without a position", () => {
    expect([map()?.ahead, map()?.behind]).toEqual([[], []]);
  });
});

describe("the radius map", () => {
  const p = (x: number): { x: number; y: number } => ({ x, y: 0 });
  it("cuts the line where a point is out of reach; one point alone is no run", () => {
    expect(runsOf([p(0), p(1), p(9), p(2), p(9), p(3), p(4)], (q) => q.x < 5).map((run) => run.map((q) => q.x))).toEqual([[0, 1], [3, 4]]);
    expect(runsOf([], () => true)).toEqual([]);
  });
  const junction = { id: "a", number: "1", name: "AS Eins", ...HERE };
  const around = (o: Row = {}): Around => ({ road: "A7", at: HERE, anchor: HERE, nearest: HERE, onRoad: false, entry: { j: 0 }, junctions: [junction], items: [], line: [], frame: { x: -1e5, y: -1e5, w: 2e5, h: 2e5 }, ...o }) as unknown as Around;
  it("draws the way to the entry only for a position off the road", () => {
    expect([aroundDrawingOf("de", around()).way?.name.includes("Eins"), aroundDrawingOf("de", around({ onRoad: true })).way, aroundDrawingOf("de", around({ entry: null })).way]).toEqual([true, null, null]);
  });
  it("marks each item in the frame by its kind; a message and a bridge are listed alone", () => {
    const item = (kind: string): Row => ({ kind, ...HERE });
    const d = aroundDrawingOf("de", around({ items: [item("jam"), item("message"), item("closure"), item("jam"), item("bridge")] }));
    expect([...d.marks].map(([kind, ps]) => [kind, ps.length])).toEqual([["jam", 2], ["closure", 1]]);
    expect(aroundDrawingOf("de", around({ items: [item("jam")], frame: { x: 1e6, y: 1e6, w: 1, h: 1 } })).marks.size).toBe(0);
  });
});

describe("the block around a position", () => {
  type View = Parameters<typeof listsFollowOf>[1];
  const junctions = ["a", "b", "c"].map((id) => ({ id, name: `AS ${id}`, ...HERE }));
  const follow = (stretch: { lo: number; hi: number } | null, v: Partial<View>) => listsFollowOf({ junctions, stretch } as unknown as Around, { how: "browser", radius: { km: 25, fallback: false }, ...v });
  it("says which rows the lists below show", () => {
    const chosen = { lo: 0, hi: 1 };
    const whole = { lo: 0, hi: 2 };
    expect(follow(whole, {})).toEqual({ says: "inForceWhole" });
    expect(follow(whole, { chosen })).toEqual({ says: "inForceStretch", ...chosen });
    expect(follow(whole, { chosen, mainFollows: true, chosenInside: true })).toEqual({ says: "inForceStretchRadius", ...chosen });
    expect(follow(whole, { chosen, mainFollows: true })).toEqual({ says: "inForceRadius", ...whole });
    expect(follow({ lo: 1, hi: 1 }, { mainFollows: true })).toEqual({ says: "inForceRadiusOne", lo: 1 });
    expect(follow(null, { mainFollows: true })).toEqual({ says: "inForceRadiusNone" });
    expect(follow(null, { chosen, wholeShown: true })).toEqual({ says: "inForceRadiusNone" });
  });
  it("names no stretch whose junctions the answer does not hold", () => {
    expect(follow(null, { chosen: { lo: 0, hi: 9 } })).toEqual({ says: "inForceWhole" });
  });

  type Items = Parameters<typeof aroundFamiliesOf>[0];
  const item = (kind: string, o: Row = {}): Row => ({ kind, situation: null, jam: null, metres: 900, ...o });
  const families = (...items: Row[]): string[] => [...aroundFamiliesOf(items as unknown as Items, new Set(["drawn"]), ["warner"])];
  it("credits what the map draws, each report's publishers, and the warnings where one is listed or a jam lies in one", () => {
    expect(families(item("closure", { situation: { sourceFamily: "police", alsoFrom: ["land"] } }))).toEqual(["drawn", "police", "land"]);
    expect(families(item("dwd"))).toEqual(["drawn", "warner"]);
    expect(families(item("service"))).toEqual(["drawn", "bast_lcl"]);
    expect(families(item("camera"))).toEqual(["drawn", "autobahn"]);
    expect(families(item("jam", { situation: { sourceFamily: "police" }, jam: { weather: { source: "dwd" } } }))).toEqual(["drawn", "police", "warner"]);
  });

  it("lights the lamp with its reasons, each with its nearest item; a source out of sight counts no report", () => {
    const reasons = [{ reason: "jam", lamp: "amber", count: 2 }, { reason: "weather_warning", lamp: "amber", count: 0 }, { reason: "limited_sight", lamp: "amber", count: 1 }, { reason: "warning", lamp: "amber", count: 1 }];
    const a = { items: [item("roadworks"), item("jam", { metres: 300 }), item("jam")], lamp: { lamp: "amber", reasons } } as unknown as Around;
    const now = new Date("2026-12-26T09:00:00Z");
    const v = aroundLampOf("de", a, now, now);
    expect([v.lamp, v.reasons.map((x) => [x.count, x.nearest])]).toEqual(["amber", [[2, { at: 1, metres: 300 }], [null, null], [1, null]]]);
  });
});
