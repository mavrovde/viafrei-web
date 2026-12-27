/**
 * #1081 on a road: the charging card's filter bar offers the plug boxes the road's sites hold, as prod 0.11.7's bar
 * did. The road's answer (`listMotorwayCharging`) names each site's plugs (`sites[].plugs`), not each point's.
 */
import { describe, expect, it } from "vitest";
import { chargingCard } from "../src/features/motorway/charging.js";
import { NO_CHARGING_FILTER } from "../src/blocks/charging-filter-bar.js";
import type { BlockRead } from "../src/blocks/common.js";
import type { NowMeta } from "../src/shared/answer-meta.js";

const NOW = new Date("2026-12-10T12:00:00Z");
const meta: NowMeta = { requestId: "r", generatedAt: NOW.toISOString(), language: "de", asOf: NOW.toISOString(), attribution: [], notes: { condition: [], purpose: [] }, warnings: [], notesByFamily: {} };
const site = (id: string, plugs: readonly string[]): Record<string, unknown> => ({ siteId: id, sourceFamily: "bnetza", name: id, operator: "Op", points: 2, maxPowerKw: 150, plugs, status: null, address: {}, location: { lat: 50, lon: 8 } });
const read = (sites: readonly unknown[]): BlockRead => ({ data: { road: "A3", sites }, meta, heldMs: 0, stale: false });
const plugBoxes = (html: string): string[] => [...html.matchAll(/name="ev_plug" value="([a-z0-9]+)"( checked)?/gu)].map((m) => `${m[1] ?? ""}${m[2] === undefined ? "" : "*"}`);

describe("the road's charging bar: the plugs of its sites", () => {
  it("offers a box for each plug a site of the road names, in the bar's order, none for a plug no site names", () => {
    const r = read([site("s1", ["type2"]), site("s2", ["ccs2", "type2"])]);
    expect(plugBoxes(chargingCard("de", r, NOW, null, { filter: NO_CHARGING_FILTER, circle: null }))).toEqual(["ccs2", "type2"]);
  });

  it("under a plug choice the boxes come from the road's unfiltered read, the chosen one ticked", () => {
    const circle = read([site("s1", ["chademo"]), site("s2", ["ccs2"])]);
    const filter = { ...NO_CHARGING_FILTER, plugs: ["ccs2" as const] };
    expect(plugBoxes(chargingCard("de", read([site("s2", ["ccs2"])]), NOW, null, { filter, circle }))).toEqual(["ccs2*", "chademo"]);
  });

  it("a road whose sites name no plug offers no plug box", () => {
    expect(plugBoxes(chargingCard("de", read([site("s1", [])]), NOW, null, { filter: NO_CHARGING_FILTER, circle: null }))).toEqual([]);
  });
});
