/** What the speed card shows of its two reads, before it is printed (`features/place/speed.ts`). SYNTHETIC rows. */
import { describe, expect, it } from "vitest";
import { all } from "@viafrei/design/testing";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { PLACE_LIMITS } from "../src/features/place/rules.js";
import { speedLines, speedRowsOf } from "../src/features/place/speed.js";

const NOW = new Date("2026-12-25T09:00:00Z");
const s = BLOCKS_COPY.de.place.speed;
type Row = Record<string, unknown>;
const row = (id: string, o: Row = {}): Row => ({ id, kind: "measuring_site", enforces: "speed", street: "Musterweg", limitKmh: 30, sourceFamily: "town_list", ...o });
const located = { location: { lat: 50.9, lon: 6.9 } };
const read = (data: unknown, more: Row = {}): BlockRead => ({ data, meta: { attribution: [], notesByFamily: {}, notes: { condition: [], purpose: [] }, warnings: [], generatedAt: NOW.toISOString() }, heldMs: 0, stale: false, ...more }) as unknown as BlockRead;
const lines = (rows: readonly Row[]) => speedLines("de", rows, () => null, NOW);

describe("the lines", () => {
  it("one for the rows by street that say the same, one for each site with a point", () => {
    expect(lines([row("a"), row("b")])).toHaveLength(1);
    expect(lines([row("a"), row("b", { limitKmh: 50 }), row("c", { street: "Nebenweg" }), row("d", { direction: "Deutz" }), row("e", { enforces: "red_light" }), row("f", { kind: "fixed" })])).toHaveLength(6);
    expect(lines([row("a", located), row("b", located)])).toHaveLength(2);
  });
  it("joins the days of a check announced for several, each once", () => {
    const day = (id: string, d: string): Row => row(id, { kind: "mobile_announced", firstDay: d, lastDay: d });
    const [one, ...others] = lines([day("a", "2026-12-28"), day("b", "2026-12-29"), day("c", "2026-12-28")]);
    expect(others).toEqual([]);
    expect(one?.days).toHaveLength(2);
  });
  it("says what is checked, both limits and the year of an old list, in this order", () => {
    const [one] = lines([row("a", { lorryLimitKmh: 20, dataAsOf: "2024-06-30" })]);
    expect(one?.kind).toBe(s.kinds.measuring_site);
    expect(one?.facts).toEqual([s.enforces.speed, "30 km/h", `${s.hgv} 20 km/h`, s.stale.replace("{year}", "2024")]);
    expect(lines([row("a", { dataAsOf: "2024-12-31" })])[0]?.facts.at(-1)).toBe(s.yearly.replace("{year}", "2024"));
  });
  it("leaves out what a row does not state, and a code without a word", () => {
    expect(lines([{ id: "a", kind: "other", enforces: "noise" }])[0]).toMatchObject({ kind: null, place: null, direction: null, facts: [], days: [] });
  });
});

describe("the rows", () => {
  const circle = (n: number, osm: number): BlockRead => read({ official: Array.from({ length: n }, (_, i) => row(`o${String(i)}`, located)), osm: Array.from({ length: osm }, (_, i) => row(`m${String(i)}`, located)) });
  const town = (total: number, next: string | null = null): BlockRead => read({ official: [row("t1"), row("t2", located), row("o0")], officialTotal: total }, { list: { at: "50.9,6.9", ags: "05315000", next } });

  it("are none where the answer does not hold both lists", () => {
    expect(speedRowsOf("de", null, undefined, NOW)).toBeNull();
    expect(speedRowsOf("de", read({ official: [] }), undefined, NOW)).toBeNull();
    expect(speedRowsOf("de", read({ osm: [] }), undefined, NOW)).toBeNull();
  });
  it("are the circle's up to the card's limit, the towns' own before OpenStreetMap's", () => {
    const shown = speedRowsOf("de", circle(PLACE_LIMITS.speed - 1, 5), undefined, NOW);
    expect([shown?.official.length, shown?.osm.length]).toEqual([PLACE_LIMITS.speed - 1, 1]);
    expect(shown).toMatchObject({ streets: false, beyond: 0, next: "" });
  });
  it("then the town's by street; those it holds elsewhere are counted, none twice", () => {
    const shown = speedRowsOf("de", circle(1, 0), town(3), NOW);
    expect(shown?.official.map((x) => x["id"])).toEqual(["o0", "t1"]);
    expect(shown).toMatchObject({ streets: true, beyond: 1, next: "" });
  });
  it("counts no entry of the list that its fold opens", () => {
    expect(speedRowsOf("de", circle(1, 0), town(13), NOW)?.beyond).toBe(11);
    const folded = speedRowsOf("de", circle(1, 0), town(13, "next-part"), NOW);
    expect(folded?.beyond).toBe(1);
    expect(all(folded?.next ?? "", "details")).toHaveLength(1);
  });
  it("leaves out an announced check that is over", () => {
    const over = read({ official: [row("a", { kind: "mobile_announced", firstDay: "2026-12-24", lastDay: "2026-12-24" })], osm: [] });
    expect(speedRowsOf("de", over, undefined, NOW)?.official).toEqual([]);
  });
});
