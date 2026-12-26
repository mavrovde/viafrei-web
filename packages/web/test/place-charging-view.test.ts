/** Which charging sites the card lists and in which order, and what its filter makes of them (`features/place/charging.ts`, `rows.ts`). SYNTHETIC rows. */
import { describe, expect, it } from "vitest";
import type { BlockRead } from "../src/blocks/common.js";
import { NO_CHARGING_FILTER } from "../src/blocks/charging-filter-bar.js";
import { chargingOrder, filteredOf } from "../src/features/place/charging.js";
import { placeChargingFilter } from "../src/features/place/charging-read.js";
import { anchored, inRing, rowMarks, withinRing } from "../src/features/place/rows.js";
import { CHARGING_CARD_LIMIT } from "../src/features/place/rules.js";
import type { CardContext } from "../src/features/place/card.js";
import { exampleOf } from "./api-mock.js";

type Row = Record<string, unknown>;
const EXAMPLE = (exampleOf<{ data: Row[] }>("listChargingOptions").data[0] ?? {}) as Row;
const point = (state: string): Row => ({ ...((EXAMPLE["chargePoints"] as Row[])[0] ?? {}), availability: { state, observedAt: "2026-12-25T08:59:00Z", stale: false } });
const site = (slug: string, distanceM: number, o: Row = {}): Row => ({ ...EXAMPLE, id: slug, slug, distanceM, chargePoints: [point("available")], sourceEnded: null, ...o });
const read = (data: unknown, attribution: readonly Row[] = []): BlockRead => ({ data, meta: { attribution, notesByFamily: {}, notes: { condition: [], purpose: [] }, warnings: [], generatedAt: "2026-12-25T09:00:00Z" }, heldMs: 0, stale: false }) as unknown as BlockRead;
const slugs = (rows: readonly { readonly x: Readonly<Row> }[]): unknown[] => rows.map((r) => r.x["slug"]);

describe("the order of the sites", () => {
  it("is nearest first; an ended source yields to a current one near it, a dead site to every other", () => {
    const rows = [site("dead", 10, { chargePoints: [point("out_of_order")] }), site("far", 300), site("ended", 250, { sourceEnded: { lastBodyAt: null } }), site("near", 200)];
    expect(slugs(chargingOrder(rows))).toEqual(["near", "far", "ended", "dead"]);
  });
  it("leaves out what is no site", () => {
    expect(chargingOrder([{ name: "?" }])).toEqual([]);
  });
});

describe("the filter", () => {
  const free = { ...NO_CHARGING_FILTER, freeNow: true };
  const rows = [site("a", 100), site("b", 200)];
  it("is drawn from the card's own read while nothing is chosen, if that read held the whole circle", () => {
    expect(filteredOf(placeChargingFilter(NO_CHARGING_FILTER, read(rows), null), null)).toMatchObject({ whole: true, view: { sites: rows } });
    const full = Array.from({ length: CHARGING_CARD_LIMIT }, (_, i) => site(`s${String(i)}`, i));
    expect(filteredOf(placeChargingFilter(NO_CHARGING_FILTER, read(full), null), null)).toBeNull();
    expect(filteredOf(placeChargingFilter(NO_CHARGING_FILTER, null, null), null)).toBeNull();
    expect(filteredOf(placeChargingFilter(NO_CHARGING_FILTER, read({}), null), null)).toBeNull();
  });
  it("chosen, over a circle that was not read whole, is the API's narrowed read", () => {
    const circle = read(Array.from({ length: 100 }, (_, i) => site(`s${String(i)}`, i)));
    const narrowed = read(rows);
    expect(filteredOf(placeChargingFilter(free, null, { circle, narrowed }), null)).toMatchObject({ from: narrowed, whole: false });
    expect(filteredOf(placeChargingFilter(free, null, { circle: read(rows), narrowed }), null)?.whole).toBe(true);
    expect(filteredOf(placeChargingFilter(free, read(rows), { circle, narrowed: null }), null)).toBeNull();
  });
  it("never counts the site whose page it stands on", () => {
    expect(filteredOf(placeChargingFilter(NO_CHARGING_FILTER, read(rows), null), { slug: "a" })?.view.sites).toEqual([rows[1]]);
  });
});

describe("the rows of a listing card", () => {
  it("are those inside the ring of the nearest, nearest first, never one without a distance", () => {
    const rows = [{ distanceM: 6_000 }, { distanceM: 4_000 }, { distanceM: null }, { distanceM: 5_000 }];
    expect(withinRing(rows, 9)).toEqual({ ringM: 5_000, rows: [{ distanceM: 4_000 }, { distanceM: 5_000 }] });
    expect(withinRing(rows, 1)?.rows).toHaveLength(1);
    expect(withinRing(rows.slice(0, 1), 9)?.ringM).toBe(15_000);
    expect(withinRing([{ distanceM: 50_001 }], 9)).toBeNull();
    expect(inRing([], () => 1)).toBeNull();
  });
  it("stand under anchors which their marks link, whatever row is not drawn", () => {
    expect(anchored("parking", ["<li>A</li>", "<li>B</li>"])).toEqual(['<li id="parking-r0">A</li>', '<li id="parking-r1">B</li>']);
    const at = { location: { lat: 50.9, lon: 6.9 } };
    const r = read([], [{ family: "sharealike_list", shareAlike: true }, { family: "town_list", shareAlike: false }]);
    const row = (sourceFamily: string | null, o: Row = at): Row => ({ name: "P <1>", sourceFamily, ...o });
    const marks = rowMarks({ lang: "de" } as CardContext, "parking", "parking", r, [row("osm"), row("sharealike_list"), row("tuc_list"), row("lorry_sevas"), row(null), row("town_list", {}), row("town_list")]);
    expect(marks.map((m) => [m.anchor, m.family])).toEqual([["parking-r6", "town_list"]]);
    expect(marks[0]?.titleHtml).toContain("P &lt;1&gt;");
    expect(rowMarks({ lang: "de" } as CardContext, "parking", "parking", r, [{ ...at, sourceFamily: "town_list" }])[0]?.titleHtml).toBe(marks[0]?.word);
  });
});
