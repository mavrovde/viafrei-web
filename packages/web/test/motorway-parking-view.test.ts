/** What the parking card along a motorway lists and what each block owes, before it is printed (`features/motorway/parking*.ts`). SYNTHETIC rows. */
import { describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import type { BlockRead } from "../src/blocks/common.js";
import { parkingCard, parkingSitesOf } from "../src/features/motorway/parking.js";
import { hasSpace, readingOf } from "../src/features/motorway/parking-rows.js";

const NOW = new Date("2026-12-26T09:00:00Z");
type Row = Record<string, unknown>;
const credit = (family: string, licence: string, shareAlike: boolean): Row => ({ family, publisher: `Amt ${family}`, text: `Zeile ${family}`, licence, licenceUrl: "", shareAlike, domain: "parking" });
const CREDITS = [credit("operator", "dl-de/by-2-0", false), credit("park_nrw_pr", "CC BY-SA 4.0", true), credit("park_trucklounge_static", "ODbL 1.0", true), credit("park_trucklounge_dyn", "ODbL 1.0", true), credit("z_town", "Open Database License", true), credit("b_town", "Eigene Lizenz", true), credit("a_town", "CC BY-SA 3.0", true)];
const read = (data: unknown): BlockRead => ({ data, meta: { attribution: CREDITS, freshness: [], notesByFamily: {}, notes: { condition: [], purpose: [] }, warnings: [], generatedAt: NOW.toISOString() }, heldMs: 0, stale: false }) as unknown as BlockRead;
const site = (id: string, sourceFamily = "operator", o: Row = {}): Row => ({ id, sourceFamily, kind: "lot", name: `Platz ${id}`, ...o });

describe("a reading", () => {
  it("is none when it states neither a state nor its free spaces", () => {
    expect([null, {}, { total: 20 }, { state: "free" }].map(readingOf)).toEqual([null, null, null, null]);
    expect(readingOf({ state: "full" })).toEqual({ state: "full", free: null, taken: null, at: null });
  });
  it("counts the share taken only of a stated total", () => {
    expect([{ free: 5, total: 20 }, { free: 5 }, { free: 5, total: 0 }].map((o) => readingOf(o)?.taken)).toEqual([75, null, null]);
  });
  it("says a space is free only where the site is open and one is", () => {
    expect([{ free: 1 }, { free: 0 }, { free: 3, state: "closed" }, { free: 3, state: "full" }, {}].map((o) => hasSpace(readingOf(o)))).toEqual([true, false, false, false, false]);
  });
});

describe("the sites", () => {
  it("stand in their groups, each with its place in the answer", () => {
    const v = parkingSitesOf(read([site("a"), site("b", "park_nrw_pr"), site("c", "operator", { kind: "rest_area" }), site("d", "operator", { name: "Autohof X" })]), null);
    expect(v?.sites.map((s) => [s.x["id"], s.index])).toEqual([["d", 3], ["c", 2], ["a", 0]]);
  });
  it("of a share-alike database stand apart: the two with words of their own first, then each family by its id, with what its licence owes", () => {
    const v = parkingSitesOf(read([site("1", "z_town"), site("2", "park_nrw_pr"), site("3", "park_trucklounge_dyn"), site("4", "b_town"), site("5", "park_trucklounge_static"), site("6", "a_town"), site("7")]), null);
    expect(v?.dbs.map((d) => [d.id, d.owes, d.rows.length])).toEqual([["trucklounge", "odbl", 2], ["nrw_pr", "by-sa", 1], ["a_town", "by-sa", 1], ["b_town", "line", 1], ["z_town", "odbl", 1]]);
    expect(v?.sites.map((s) => s.x["id"])).toEqual(["7"]);
  });
  it("are unread when the answer holds no list", () => {
    expect(parkingSitesOf(read({}), null)).toBeNull();
  });
});

describe("the card", () => {
  const card = (rows: readonly Row[], carParks: BlockRead | null = null): string => parkingCard("de", "A1", read(rows), carParks, [], NOW);
  it("never carries a reading of the park-and-ride database, and credits that family alone in its block", () => {
    const html = card([site("a"), site("b", "park_nrw_pr", { occupancy: { free: 77, total: 99, state: "free" } })]);
    const block = text(first(html, ".pcard__sa--nrw_pr") ?? { text: "" });
    expect(block).not.toContain("77");
    expect([block.includes("Zeile park_nrw_pr"), block.includes("Zeile operator")]).toEqual([true, false]);
  });
  it("counts the rows of every block", () => {
    const osm = read({ carParks: [{ name: "P1" }, { name: "P2" }] });
    expect(all(card([site("a"), site("b", "z_town")], osm), "li")).toHaveLength(4);
  });
});
