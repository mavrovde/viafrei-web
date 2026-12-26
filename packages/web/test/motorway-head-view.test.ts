/** What the traffic light, the head under "reported now", the towns and the speed checks of a motorway page say, before they are printed (`features/motorway`). SYNTHETIC rows. */
import { describe, expect, it } from "vitest";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { lampReasonsOf } from "../src/features/motorway/ampel.js";
import { townsAtExitsOf } from "../src/features/motorway/cities.js";
import { nextClosureOf, talliesOf } from "../src/features/motorway/live-head.js";
import { dataDatesOf, speedListsOf } from "../src/features/motorway/speed.js";

const NOW = new Date("2026-12-26T09:00:00Z");
type Row = Record<string, unknown>;
type Conditions = Parameters<typeof lampReasonsOf>[1];
type Situations = Parameters<typeof talliesOf>[0];
const why = BLOCKS_COPY.de.mw.ampel.why;
const read = (data: unknown, stale = false): BlockRead => ({ data, meta: { attribution: [], freshness: [] }, heldMs: 0, stale }) as unknown as BlockRead;

describe("the lamp's reasons", () => {
  const reason = (code: string, lamp: string, count = 1): Row => ({ reason: code, lamp, count });
  const of = (lampReasons: Row[], more: Row = {}, sight: Parameters<typeof lampReasonsOf>[2] = null) => lampReasonsOf("de", { lampReasons, sight: [], sourceStamps: [], situations: [], ...more } as unknown as Conditions, sight, NOW);
  it("stand in the answer's order, none that counts nothing, an unknown code as a warning", () => {
    expect(of([reason("road_closed", "red", 2), reason("jam", "amber", 0), reason("unheard", "amber")]).map((x) => [x.word, x.count, x.href])).toEqual([[why.closure, 2, "#mwk-closures"], [why.warning, 1, null]]);
  });
  it("say the motorway operator's sight after the red ones and before the others", () => {
    const all = of([reason("road_closed", "red"), reason("jam", "amber")], {}, { state: "missing" });
    expect(all.map((x) => x.word)).toEqual([why.closure, BLOCKS_COPY.de.mw.ampel.sight.autobahnMissing, why.jam]);
  });
  it("name the weather warnings' sight for itself, and the plain word only where another source is out of sight too", () => {
    const weather = { group: "weather", state: "missing" };
    const words = (sight: Row[]): unknown[] => of([reason("limited_sight", "amber")], { sight }).map((x) => [x.href, x.plain === true]);
    expect(words([weather, { group: "roads", state: "fresh" }])).toEqual([["#mwk-weather", true]]);
    expect(words([weather, { group: "roads", state: "stale" }])).toEqual([["#mwk-weather", true], [null, false]]);
    expect(words([{ group: "roads", state: "stale" }])).toEqual([[null, false]]);
  });
});

describe("the reports per direction", () => {
  const report = (kind: string, directionText: string | null, delayMin: number | null = null): Row => ({ kind, directionText, delayMin, blocked: kind === "closure", closureScope: null, autobahnList: null });
  it("are counted under the direction they name, a blank one under none; a warning is not counted", () => {
    const { all, byDirection } = talliesOf([report("jam", "Ulm", 5), report("roadworks", " Ulm "), report("jam", " ", 3), report("jam", "Ulm", -2), report("hazard", "Kiel")] as unknown as Situations);
    expect(all).toEqual({ closures: 0, jams: 3, roadworks: 1, delayMin: 8 });
    expect(byDirection.map((t) => [t.direction, t.jams, t.roadworks, t.delayMin])).toEqual([["Ulm", 2, 1, 5], [null, 1, 0, 3]]);
  });
});

describe("the next closure", () => {
  const planned = (from: string | null, o: Row = {}): Row => ({ status: "planned", term: "closure", title: null, subtitle: null, from, to: null, ...o });
  const next = (...items: Row[]) => nextClosureOf(items as unknown as Parameters<typeof nextClosureOf>[0], NOW)?.begins.toISOString();
  it("is the first that has not begun, the works and an entry without a start left out", () => {
    expect(next(planned("2027-01-05T00:00:00Z"), planned("2027-01-02T00:00:00Z"), planned("2026-12-01T00:00:00Z"), planned(null), planned("2026-12-27T00:00:00Z", { term: "roadworks" }))).toBe("2027-01-02T00:00:00.000Z");
    expect(next(planned("2026-12-01T00:00:00Z"))).toBeUndefined();
  });
});

describe("the towns", () => {
  it("stand with the small ones last, each in the road's order", () => {
    expect(townsAtExitsOf([{ name: "a", class: "small" }, { name: "b", class: "mid" }, { name: "c" }, { name: "d", class: "big" }]).map((t) => [t.name, t.size])).toEqual([["b", "mid"], ["c", null], ["d", "big"], ["a", null]]);
  });
  it("name an exit only with its distance, and a lamp only of the three", () => {
    const exit = { id: "x", name: "AS X" };
    const [a, b] = townsAtExitsOf([{ exit, exitM: 900, lamp: "red" }, { exit, lamp: "blue" }]);
    expect([a?.exit?.metres, a?.lamp, b?.exit, b?.lamp]).toEqual([900, "red", null, null]);
  });
});

describe("the speed checks", () => {
  const list = (n: number): Row[] => Array.from({ length: n }, () => ({ kind: "fixed" }));
  it("count what the answer holds beyond each list, the checks that are over among those given", () => {
    const v = speedListsOf(read({ official: [...list(2), { kind: "mobile_announced", firstDay: "2026-01-01", lastDay: "2026-01-01" }], officialTotal: 9, osm: list(1), osmTotal: 0 }), NOW);
    expect([v?.official.rows.length, v?.official.given, v?.official.more, v?.mapped.more]).toEqual([2, 3, 6, 0]);
  });
  it("are nothing in an old answer and in one without a location", () => {
    expect([speedListsOf(read({ official: list(1) }, true), NOW), speedListsOf(read({ official: [], osm: [] }), NOW), speedListsOf(null, NOW)]).toEqual([null, null, null]);
  });
  it("state each date once, the oldest first", () => {
    expect(dataDatesOf([{ dataAsOf: "2026-02-01" }, { dataAsOf: "2025-02-01" }, {}, { dataAsOf: "2026-02-01" }])).toEqual(["2025-02-01", "2026-02-01"]);
  });
});
