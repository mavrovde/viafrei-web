/** What the cards of the along answer and an exit's two directions say, before they are printed (`features/motorway`). SYNTHETIC rows. */
import { describe, expect, it } from "vitest";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { exitWaysOf } from "../src/features/motorway/exit-ways.js";
import { lorryNetworksOf } from "../src/features/motorway/lorry.js";
import { coverageOf, messageLine } from "../src/features/motorway/messages.js";
import type { Lang } from "../src/site/pages.js";

const NOW = new Date("2026-12-26T09:00:00Z");
type Row = Record<string, unknown>;
const junction = (id: string): Row => ({ id, name: `AS ${id}`, number: "7", state: "05" });
const credit = (family: string, text: string): Row => ({ family, text, publisher: text, licence: "", licenceUrl: "", shareAlike: false });
const answer = { data: {}, meta: { attribution: [credit("police_a", "Polizei A"), credit("police_b", "Polizei B")] }, heldMs: 0, stale: false } as unknown as BlockRead;

describe("a message", () => {
  const line = (o: Row = {}, lang: Lang = "de") => messageLine(lang, answer, { sourceFamily: "police_a", kind: "jam", ...o }, NOW);
  it("states its delay in whole minutes, none below one", () => {
    expect([undefined, 59, 60, 400].map((s) => line({ delaySeconds: s }).delayMin)).toEqual([null, null, 1, 7]);
  });
  it("shows the publisher's words on the German page alone, each once and trimmed", () => {
    const words = { title: "Stau ", place: "bei X", detail: "Stau" };
    expect(line(words).words).toBe("Stau — bei X");
    expect(line(words, "en").words).toBeNull();
    expect(line({ title: " " }).words).toBeNull();
  });
  it("names its author, and who else told it once: neither the source again nor the junctions' register; a family without a line by its id", () => {
    const l = line({ authorFamily: "police_b", creditedFamilies: ["police_a", "police_b", "bast_lcl", "road_office", "road_office"] });
    expect([l.author, l.others]).toEqual(["Polizei B", ["road_office"]]);
    expect(line().author).toBe("Polizei A");
  });
  it("reads a kind without a word as another message", () => {
    expect(line({ kind: "meteor" }).kind).toBe(BLOCKS_COPY.de.mw.messages.kinds.other);
  });
  it("has no time where none is stated", () => {
    expect(line().time).toBe("");
    expect(line({ since: "2026-12-26T08:00:00Z" }).time).not.toBe("");
  });
});

it("the Länder read are those in sight; a key without a name is neither read nor missing", () => {
  const lands = BLOCKS_COPY.de.entries.lands as Readonly<Record<string, string>>;
  expect(coverageOf("de", [{ land: "05", sight: "fresh" }, { land: "06", sight: "old" }, { land: "99", sight: "fresh" }, { sight: "old" }])).toEqual({ held: [lands["05"]], missing: [lands["06"]] });
});

describe("the lorry networks", () => {
  const order = new Map([["a", 0], ["b", 1], ["c", 2]]);
  const block = (o: Row = {}): Row => ({ publisher: "Netz", creditedFamilies: ["net_a"], items: [], stretches: [], ...o });
  it("lists the rows of every network in the road's order, a stretch among the restrictions", () => {
    const v = lorryNetworksOf([block({ items: [{ junctionFrom: junction("c") }, { junctionFrom: junction("a") }], stretches: [{ junctionFrom: junction("b"), junctionTo: junction("c") }] }), block({ publisher: "Zwei", items: [{ junctionFrom: junction("a") }] })], order);
    expect(v.rows.map((r) => [r.publisher, r.from.id, r.to?.id ?? null, r.restriction === null])).toEqual([["Netz", "a", null, false], ["Zwei", "a", null, false], ["Netz", "b", "c", true], ["Netz", "c", null, false]]);
  });
  it("counts what the publisher could not place, and each row whose junction the route does not hold", () => {
    const v = lorryNetworksOf([block({ unplaced: 2, items: [{ junctionFrom: null }, { junctionFrom: junction("elsewhere") }], stretches: [{}] })], order);
    expect([v.unplaced, v.rows]).toEqual([5, []]);
  });
  it("names each ODbL database once, and the families of every network", () => {
    const v = lorryNetworksOf([block({ odblDatabases: ["SEVAS", "OpenStreetMap"] }), block({ odblDatabases: ["OpenStreetMap", 3], creditedFamilies: ["net_b"] })], order);
    expect([v.databases, [...v.families]]).toEqual([["SEVAS", "OpenStreetMap"], ["net_a", "net_b"]]);
  });
  it("reads a count that is not stated as none, and an unknown kind as another", () => {
    const [n] = lorryNetworksOf([block({ kinds: [{ kind: "unheard", count: 2 }, { kind: "height" }] })], order).networks;
    expect(n).toMatchObject({ restrictions: 0, prioritySegments: 0, itemsLeftOut: 0, kinds: [{ kind: "other", count: 2 }, { kind: "max_height", count: 0 }] });
  });
});

describe("an exit's directions", () => {
  const events = (n: number): Row[] => Array.from({ length: n }, (_, i) => ({ kind: "jam", title: `Stau ${String(i)}`, aheadM: i * 100, distanceM: i * 100 }));
  it("lists three events of each and counts the rest", () => {
    const v = exitWaysOf({ live: "fresh", aroundM: 10_000, nextWithinM: 50_000, ways: [{ direction: "pos", situations: events(5) }, { direction: "neg", situations: events(3) }] });
    expect(v?.ways.map((w) => [w.sense, w.events.length, w.more])).toEqual([["pos", 3, 2], ["neg", 3, 0]]);
    expect([v?.aroundM, v?.stopWithinM]).toEqual([10_000, 50_000]);
  });
  it("is unread when the answer says so or says nothing of it", () => {
    expect(["fresh", "stale", "unread", undefined].map((live) => exitWaysOf({ live, ways: [{}] })?.read)).toEqual([true, true, false, false]);
  });
  it("names the next stop by its kind, any other than a charger or a car park a service area; none ahead is none", () => {
    const stops = ["charging", "parking", "rest_area"].map((kind) => exitWaysOf({ ways: [{ next: { kind, name: " ", aheadM: 5 } }] })?.ways[0]?.stop);
    expect(stops.map((s) => [s?.kind, s?.name])).toEqual([["charging", null], ["parking", null], ["service", null]]);
    expect(exitWaysOf({ ways: [{ next: null }] })?.ways[0]?.stop).toBeNull();
  });
  it("is nothing without a direction", () => {
    expect([exitWaysOf(undefined), exitWaysOf([]), exitWaysOf({ ways: [] })]).toEqual([null, null, null]);
  });
});
