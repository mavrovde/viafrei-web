/**
 * M25 on the road's map: the line under each DWD warning in force between the junctions its stretch names, rebuilt from
 * the page's own `listMotorwayWeatherWarnings` read as prod 0.11.7's digest drew it (`warnedRuns`, never a warn cell).
 */
import { describe, expect, it } from "vitest";
import type { BlockRead } from "../src/blocks/common.js";
import { warnedPath } from "../src/features/motorway/map-geometry.js";
import { frameOf } from "../src/features/map/projection.js";

const NOW = "2026-12-01T18:00:00Z";
const read = (data: unknown): BlockRead => ({ data, meta: { generatedAt: NOW, asOf: NOW } as BlockRead["meta"], heldMs: 0, stale: false });
// a road running north in two runs (the chain breaks once): five points, then three
const LATS = [[48.0, 48.2, 48.4, 48.6, 48.8], [49.2, 49.4, 49.6]];
const CHAINS = LATS.map((run) => run.map((lat) => frameOf(lat, 10)));
const junction = (lat: number) => ({ id: `j${String(lat)}`, number: "1", name: "AS X", kind: "junction", state: "09", lat, lon: 10.01 });
const warning = (inForce: boolean, stretch: { from: number; to: number } | null, location: number | null = null) => ({
  warning: { id: "dwd:1", headline: "Glätte", level: 2, inForce },
  stretch: stretch === null ? null : { from: junction(stretch.from), to: junction(stretch.to) },
  location: location === null ? null : { lat: location, lon: 10 },
});
const runs = (d: string): number[] => d.split("M").filter((x) => x !== "").map((x) => (x.endsWith("h0") ? 1 : x.split("L").length));

describe("the DWD warnings' mark on the map's line (M25)", () => {
  it("marks the line's points between the stretch's two junctions, as one run", () => {
    expect(runs(warnedPath(CHAINS, read({ warnings: [warning(true, { from: 48.2, to: 48.6 })] })))).toEqual([3]);
  });

  it("keeps the chain's break: a stretch across it is two runs, nothing bridges the gap", () => {
    expect(runs(warnedPath(CHAINS, read({ warnings: [warning(true, { from: 48.6, to: 49.4 })] })))).toEqual([2, 2]);
  });

  it("a stretch at one junction is a dot; a warning with no stretch is marked at its own point", () => {
    expect(runs(warnedPath(CHAINS, read({ warnings: [warning(true, { from: 48.4, to: 48.4 })] })))).toEqual([1]);
    expect(runs(warnedPath(CHAINS, read({ warnings: [warning(true, null, 49.6)] })))).toEqual([1]);
  });

  it("draws nothing for a warning not yet in force, nothing placeable, or an answer without its list", () => {
    expect(warnedPath(CHAINS, read({ warnings: [warning(false, { from: 48.2, to: 48.6 })] }))).toBe("");
    expect(warnedPath(CHAINS, read({ warnings: [warning(true, null)] }))).toBe("");
    expect(warnedPath(CHAINS, read({}))).toBe("");
    expect(warnedPath(CHAINS, null)).toBe("");
  });
});
