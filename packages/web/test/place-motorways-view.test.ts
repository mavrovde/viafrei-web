/** Which motorways the card lists and with which lamp (`features/place/motorways.ts`). SYNTHETIC answers. */
import { describe, expect, it } from "vitest";
import type { BlockRead } from "../src/blocks/common.js";
import { lampOfRoad, motorwayLines } from "../src/features/place/motorways.js";

type Row = Record<string, unknown>;
const junction = (name: string | null, distanceM: number | null, o: Row = {}): Row => ({ name, distanceM, number: "12", location: { lat: 50.9, lon: 6.9 }, ...o });
const read = (data: Row, stale = false): BlockRead => ({ data, meta: { attribution: [], generatedAt: "2026-12-25T09:00:00Z" }, heldMs: 0, stale }) as unknown as BlockRead;
const said = (data: Row): unknown[] => motorwayLines("de", data).map((l) => [l.road, l.junction, l.metres, l.exit]);

describe("the motorways near a place", () => {
  it("are those the answer states, nearest first, each junction linked to its page", () => {
    const motorways = [{ road: "A4", junction: junction("Köln-Klettenberg", 3000) }, { road: "A57", junction: junction("Köln-Ehrenfeld", 2000, { number: null }) }];
    expect(said({ motorways, junctions: [{ road: "A1", ...junction("Anderswo", 10) }] })).toEqual([
      ["A57", "Köln-Ehrenfeld", 2000, "/de/autobahn/a57/exit-koeln-ehrenfeld"],
      ["A4", "Köln-Klettenberg", 3000, "/de/autobahn/a4/exit-12-koeln-klettenberg"],
    ]);
  });
  it("else those of the junctions it lists, each motorway once at its nearest, named and not linked", () => {
    const junctions = [{ road: "A4", ...junction("Fern", 3000) }, { road: "A1", ...junction("Mitte", 2500) }, { road: "A4", ...junction("Nah", 2000) }, { road: "A4", ...junction("Mittel", 2400) }];
    const expected = [["A4", "Nah", 2000, null], ["A1", "Mitte", 2500, null]];
    expect(said({ junctions })).toEqual(expected);
    expect(said({ junctions, motorways: [] })).toEqual(expected);
  });
  it("leave out a row without a road's number or a distance; one whose junction has no name stays", () => {
    expect(said({ motorways: [{ road: "A1", junction: null }], junctions: [{ road: "B9", ...junction("X", 1) }, { road: null, ...junction("X", 1) }, { road: "A1", ...junction(null, 1) }, { road: "A1", ...junction("X", null) }, "?"] })).toEqual([["A1", null, 1, null]]);
  });
});

describe("the lamp of a motorway", () => {
  const of = (lamp: unknown): Row => ({ motorways: [{ road: "A4", motorway: { lamp } }] });
  it("is the road's own; grey where the answer states none, green never on old data", () => {
    expect(lampOfRoad(read(of("red")), "A4")).toBe("red");
    expect(lampOfRoad(read(of("green")), "A4")).toBe("green");
    expect(lampOfRoad(read(of("green"), true), "A4")).toBeNull();
    expect(lampOfRoad(read(of("blue")), "A4")).toBeNull();
    expect(lampOfRoad(read(of("red")), "A1")).toBeNull();
  });
  it("is none of an answer that carries no motorways", () => {
    expect(lampOfRoad(read({ junctions: [] }), "A4")).toBeUndefined();
  });
});
