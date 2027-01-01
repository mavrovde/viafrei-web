/** Which road rows a place's cards list, and what they count (`features/place/road-rows.ts`, `roads.ts`). SYNTHETIC rows. */
import { describe, expect, it } from "vitest";
import type { BlockRead } from "../src/blocks/common.js";
import type { Situation } from "../src/features/situation/situation.js";
import { isAutobahnCardRow, isShut, listedRoadSituations, roadAnchorsOf, roadRowsOf } from "../src/features/place/road-rows.js";
import { roadCounts } from "../src/features/place/roads.js";
import { PLACE_LIMITS } from "../src/features/place/rules.js";

const NOW = new Date("2026-12-25T09:00:00Z");
const AT = { lat: 50.9, lon: 6.9 };
type Own = Partial<Omit<Situation, "validity">> & { readonly validity?: unknown };
let n = 0;
/** A message on its own road, so that no two are one site; `km`: how far north of the place it is. */
const row = (km: number | null, o: Own = {}): Situation =>
  ({ id: `s${String(++n)}`, eventKey: null, kind: "disruption", blocked: false, road: `B ${String(n)}`, headline: `Meldung ${String(n)}`, description: null, direction: "unknown", directionText: null, sourceFamily: "land_messages", location: km === null ? null : { lat: AT.lat + km / 111.2, lon: AT.lon }, validity: { from: "2026-12-24T00:00:00Z", until: null }, ...o }) as unknown as Situation;
const read = (situations: unknown): BlockRead => ({ data: { situations }, meta: { attribution: [], notesByFamily: {}, warnings: [], generatedAt: NOW.toISOString() }, heldMs: 0, stale: false }) as unknown as BlockRead;
const over = { validity: { from: "2026-12-20T00:00:00Z", until: "2026-12-21T00:00:00Z" } };

describe("the rows the roads card lists", () => {
  it("are the nearest three inside the ring of the nearest, one without a point never", () => {
    const rows = [row(4), row(2), row(null), row(1), row(3), row(12)];
    expect(listedRoadSituations(rows, AT, NOW)).toEqual([rows[3], rows[1], rows[4]]);
    expect(listedRoadSituations([row(null)], AT, NOW)).toEqual([]);
    expect(listedRoadSituations([row(60)], AT, NOW)).toEqual([]);
  });
  it("keep the answer's order where the place's point is not known, a row without a point too", () => {
    const rows = [row(4), row(null), row(1), row(2)];
    expect(listedRoadSituations(rows, null, NOW)).toEqual(rows.slice(0, 3));
  });
  it("then the nearest closure, accident or jam, and the nearest message on a street, where none of the first is one", () => {
    const onMotorway = (km: number, o: Own = {}): Situation => row(km, { road: "A 1", headline: `A 1, Meldung ${String(km)}`, ...o });
    const first = [onMotorway(1), onMotorway(1.5), onMotorway(2)];
    const [far, jam, street, unnamed] = [onMotorway(2.5, { kind: "closure" }), onMotorway(2.2, { kind: "jam" }), row(4, { road: "B 9" }), row(4.5, { road: null, headline: "Hauptstraße" })];
    expect(listedRoadSituations([...first, far, jam, street, unnamed], AT, NOW)).toEqual([...first, jam, street]);
    expect(listedRoadSituations([...first, unnamed], AT, NOW)).toEqual([...first, unnamed]);
    expect(listedRoadSituations([...first, row(4, { road: null, headline: "BAB 7 bei Musterstadt" })], AT, NOW)).toEqual(first);
  });
});

describe("the split of the answer", () => {
  it("gives the operator's rows on a motorway to the motorways card, each row its anchor in the whole answer", () => {
    const own = row(1, { road: "A3", sourceFamily: "autobahn" });
    const other = row(2, { road: "A3" });
    const split = roadRowsOf(read([own, other, "?"]), NOW, AT);
    expect(split?.motorways).toEqual([{ s: own, anchor: "pr-0" }]);
    expect(split?.roads).toEqual([{ s: other, anchor: "pr-1" }]);
    expect(isAutobahnCardRow(row(1, { road: "B3", sourceFamily: "autobahn" }))).toBe(false);
    expect(roadRowsOf(null, NOW)).toBeNull();
    expect(roadRowsOf(read(null), NOW)).toBeNull();
  });
  it("counts no more rows than a card holds", () => {
    expect(roadRowsOf(read(Array.from({ length: PLACE_LIMITS.roads + 1 }, () => row(1))), NOW)?.roads).toHaveLength(PLACE_LIMITS.roads);
  });
  it("names a row by its event, a second row of one event by its place", () => {
    const [a, b, c] = roadAnchorsOf([row(1, { eventKey: "e1" }), row(1, { eventKey: "e1" }), row(1, { eventKey: "e2" })]);
    expect(b).toBe("pr-1");
    expect(new Set([a, b, c]).size).toBe(3);
  });
});

describe("the counts", () => {
  it("are of closures in force, jams with accidents, and roadworks", () => {
    const rows = [row(1, { kind: "closure" }), row(1, { kind: "closure", ...over }), row(1, { kind: "jam" }), row(1, { kind: "accident" }), row(1, { kind: "roadworks" }), row(1)];
    expect(roadCounts(rows, NOW)).toEqual({ closures: 1, jams: 2, roadworks: 1 });
  });
  it("a row that closes the road makes its card urgent while it is in force, whatever its kind", () => {
    expect(isShut(row(1, { kind: "closure" }), NOW)).toBe(true);
    expect(isShut(row(1, { kind: "roadworks", blocked: true }), NOW)).toBe(true);
    expect(isShut(row(1, { kind: "closure", ...over }), NOW)).toBe(false);
    expect(isShut(row(1, { kind: "roadworks" }), NOW)).toBe(false);
  });
});
