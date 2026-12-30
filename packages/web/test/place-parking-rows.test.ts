/** What a row says of a parking site (`features/place/parking-rows.ts`). SYNTHETIC rows. */
import { describe, expect, it } from "vitest";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { isWithheld, parkingRow, reportLine, siteKind, siteLine } from "../src/features/place/parking-rows.js";

const p = BLOCKS_COPY.de.place.parking;
const site = (occupancy: unknown, o: Record<string, unknown> = {}): Record<string, unknown> => ({ kind: "garage", name: "Dom", distanceM: 300, occupancy, ...o });
const said = (occupancy: unknown, o: Record<string, unknown> = {}) => siteLine("de", "parking", site(occupancy, o));

describe("a site's spaces and how full it is", () => {
  it("full and closed in a word, else the free spaces with the share taken", () => {
    const spaces = p.spaces.replace("{n}", "200");
    const free = p.free.replace("{n}", "50");
    expect(said({ state: "full", free: 0, total: 200 })).toEqual({ spaces, state: p.full });
    expect(said({ state: "closed", free: 9, total: 200 })).toEqual({ spaces, state: p.closed });
    expect(said({ state: "free", free: 50, total: 200 })).toEqual({ spaces, state: `${free}, ${p.pct.replace("{p}", "75")}` });
    expect(said({ free: 50, total: 0 }).state).toBe(free);
    expect(said({ free: 50, total: null })).toEqual({ spaces: null, state: free });
  });
  it("nothing where the operator states nothing, or its terms withhold it", () => {
    const nothing = { spaces: null, state: null };
    expect(said(null)).toEqual(nothing);
    expect(said({ free: 50, total: 200 }, { termsRequired: true })).toEqual(nothing);
    expect(said({ state: "free", free: null, total: 200 }).state).toBeNull();
    expect([isWithheld({ termsRequired: true }), isWithheld({ termsRequired: false }), isWithheld({})]).toEqual([true, false, false]);
  });
  it("lorry spaces are named as such, and a kind without a word is the general one", () => {
    expect(siteLine("de", "lorry", site({ total: 40 })).spaces).toBe(p.truck.replace("{n}", "40"));
    expect(siteKind("de", { kind: "garage" })).toBe(p.kind.car_park);
    expect(siteKind("de", { kind: "field" })).toBe(p.kind.other);
  });
});

describe("a lorry park's report", () => {
  const report = (occupancy: Record<string, unknown>, capacityTruck: number | null = 1200) => reportLine("de", { capacityTruck }, occupancy);
  it("is the status in a word and the percentage, beside the fixed number of spaces", () => {
    expect(report({ state: "filling", percent: 85 })).toEqual({ spaces: p.capStatic.replace("{n}", "1.200"), state: `${p.stFilling}, ${p.pctShare.replace("{p}", "85\u00A0%")}` });
    expect(report({ state: "free", percent: 0 }).state).toContain("0\u00A0%");
  });
  it("never says a nought for what it does not state", () => {
    expect(report({ state: "unknown", percent: null }, null)).toEqual({ spaces: null, state: null });
    expect(report({ state: "full", percent: -1 }, 0)).toEqual({ spaces: null, state: p.full });
  });
});

describe("a row", () => {
  it("prints only what is known, and what stands under it inside the row", () => {
    expect(parkingRow("de", "parking", {}, new Date("2026-12-30T12:00:00Z"), "<i>mehr</i>")).toBe(`<li>${p.kind.other}<i>mehr</i></li>`);
  });
});
