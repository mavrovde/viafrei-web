/**
 * Row #8's gap on viafrei-api: a station page's charging filter (`ev_*`, #1081) is asked of the API as its
 * charging-options read keeps it (`min_kw`, `max_kw`, `connector`, `operator`, `only_available`), so a circle that one
 * read does not hold is still filtered over all its sites, not over the nearest the read returned.
 */
import { describe, expect, it } from "vitest";
import { chargingApiQueryOf, chargingFilterOf } from "../src/blocks/charging-filter-bar.js";
import { readStationParts } from "../src/features/station/read.js";
import { createApiCache } from "../src/api/cache.js";
import { API_BASE, createApiMock } from "./api-mock.js";

const f = (q: string) => chargingFilterOf(new URLSearchParams(q));

describe("ev_* as viafrei-api's charging-options query", () => {
  it("a run of bands is a power range; a single plug the connector; the operator's brand key; free now only_available", () => {
    expect(chargingApiQueryOf(f("ev_kw=hpc"))).toEqual({ min_kw: 150 });
    expect(chargingApiQueryOf(f("ev_kw=ac"))).toEqual({ max_kw: 22.2 });
    expect(chargingApiQueryOf(f("ev_kw=mid,fast"))).toEqual({ min_kw: 22.3, max_kw: 149.9 });
    expect(chargingApiQueryOf(f("ev_plug=ccs2&ev_op=enbw&ev_free=1"))).toEqual({ connector: "ccs2", operator: "enbw", only_available: true });
  });
  it("what the API cannot say stays the page's: bands apart, two plugs, an operator not stated", () => {
    expect(chargingApiQueryOf(f("ev_kw=ac,hpc"))).toEqual({});
    expect(chargingApiQueryOf(f("ev_plug=ccs2,type2"))).toEqual({});
    expect(chargingApiQueryOf(f("ev_op=-"))).toEqual({});
    expect(chargingApiQueryOf(f(""))).toEqual({});
  });
  it("the station page reads the circle once more, narrowed to the filter, and only with one", async () => {
    const m = createApiMock({ fields: "all" });
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} });
    const reads = await readStationParts(cache, "de", "koeln-hbf", { at: "50.943,6.959", ev: f("ev_kw=hpc&ev_plug=ccs2&ev_op=ionity") });
    const asked = m.calls.filter((c) => c.operationId === "listChargingOptions").map((c) => Object.fromEntries(c.url.searchParams));
    expect(asked).toHaveLength(2);
    expect(asked[1]).toMatchObject({ min_kw: "150", connector: "ccs2", operator: "ionity" });
    expect(reads.chargingFiltered).not.toBeUndefined();
    const m2 = createApiMock({ fields: "all" });
    await readStationParts(createApiCache({ baseUrl: API_BASE, fetchImpl: m2.fetch, env: {} }), "de", "koeln-hbf", { at: "50.943,6.959" });
    expect(m2.calls.filter((c) => c.operationId === "listChargingOptions")).toHaveLength(1);
  });
});
