/**
 * An exit page's part of the motorway's lists (viafrei-web#358; `features/motorway/near-exit.ts`): the rows within the
 * reach, the nearest first; never an empty list where the road has rows; a row that says no place stays. And on the
 * rendered pages: two neighbouring exits do not list the whole road each.
 */
import { describe, expect, it } from "vitest";
import type { BlockRead } from "../src/blocks/common.js";
import { EXIT_REACH_M, nearExitReads, nearRows } from "../src/features/motorway/near-exit.js";
import type { MotorwayReads } from "../src/features/motorway/page-parts.js";
import type { Junction } from "../src/features/motorway/route.js";

/** A road due north, an exit every tenth of a degree (11.1 km). */
const JUNCTIONS: readonly Junction[] = Array.from({ length: 10 }, (_, i) => ({ id: `j${String(i)}`, number: String(i), name: `Ort ${String(i)}`, kind: "junction", state: null, lat: 50 + i / 10, lon: 9, order: i }));
const EXIT = JUNCTIONS[4] as Junction;
const at = (lat: number, name = String(lat)) => ({ name, location: { lat, lon: 9 } });
const names = (rows: readonly unknown[]): readonly unknown[] => rows.map((r) => (r as { name?: unknown }).name);
const near = (rows: unknown, reachM = 25_000): readonly unknown[] => names(nearRows(rows, EXIT, JUNCTIONS, reachM));

describe("the rows near an exit", () => {
  it("are those within the reach, the nearest first; the edge counts", () => {
    expect(near([at(50), at(50.6), at(50.41), at(50.3)])).toEqual(["50.41", "50.3", "50.6"]);
    // 0.1 degrees of latitude: 11,119.5 m
    expect([near([at(50.5), at(50.41)], 11_120), near([at(50.5), at(50.41)], 11_119)]).toEqual([["50.41", "50.5"], ["50.41"]]);
  });
  it("are the nearest one alone where none is within the reach, and none where the road has none", () => {
    expect(near([at(52), at(51), at(53)])).toEqual(["51"]);
    expect([near([]), near(null)]).toEqual([[], []]);
  });
  it("a row that says no place stays, after the others", () => {
    expect(near([{ name: "nowhere" }, at(50.4), "HE", at(52)])).toEqual(["50.4", "nowhere", undefined]);
  });
  it("a row between junctions lies at the nearer one; a stretch the exit lies in is at the exit", () => {
    const way = (name: string, from: string, to: string | null) => ({ name, fromJunction: { id: from }, toJunction: to === null ? null : { id: to } });
    expect(near([way("5-9", "j5", "j9"), way("0-1", "j0", "j1"), way("8-2", "j8", "j2"), way("3", "j3", null)])).toEqual(["8-2", "5-9", "3"]);
    expect(near([{ name: "x", junctionFrom: { id: "j6" }, junctionTo: { id: "j7" } }, { name: "at", junction: { id: "j4" } }, { name: "town", exit: { id: "j5" } }, { name: "other road", junction: { id: "k1" } }])).toEqual(["at", "town", "x", "other road"]);
  });
});

describe("the reads of an exit page", () => {
  const read = (data: unknown): BlockRead => ({ data, stale: false }) as unknown as BlockRead;
  const FAR = at(50.95);
  const NEAR = at(50.42);
  const reads = {
    cond: read({ situations: [FAR, NEAR] }),
    list: read([]),
    places: read([FAR, NEAR]),
    roadWeather: read({ runAt: "x", stations: [FAR, NEAR] }),
    speed: read({ a: [FAR, NEAR], aTotal: 5, b: [NEAR] }),
    along: read({ messages: { items: [FAR, NEAR], lands: ["HE"] }, detours: { outcome: "timeout" }, lorryNetwork: { blocks: [{ publisher: "P", items: [FAR, NEAR], kinds: [{ kind: "x" }] }] }, bridges: { items: [FAR] } }),
  } as unknown as MotorwayReads;
  const cut = nearExitReads(reads, EXIT, JUNCTIONS);

  it("the towns, the messages, the detours, the lorry networks, the road weather and the speed checks are cut; a total loses the rows cut", () => {
    expect(cut.places?.data).toEqual([NEAR]);
    expect(cut.roadWeather?.data).toEqual({ runAt: "x", stations: [NEAR] });
    expect(cut.speed?.data).toEqual({ a: [NEAR], aTotal: 4, b: [NEAR] });
    expect(cut.along?.data).toEqual({ messages: { items: [NEAR], lands: ["HE"] }, detours: { outcome: "timeout" }, lorryNetwork: { blocks: [{ publisher: "P", items: [NEAR], kinds: [{ kind: "x" }] }] }, bridges: { items: [FAR] } });
  });
  it("what is reported on the road and a read that failed are as they were", () => {
    expect(cut.cond).toBe(reads.cond);
    expect(nearExitReads({ ...reads, places: null, along: read(null) }, EXIT, JUNCTIONS)).toMatchObject({ places: null, along: { data: null } });
  });
  it("the reach is the setting's 25 km", () => {
    expect(EXIT_REACH_M).toBe(25_000);
  });
});
