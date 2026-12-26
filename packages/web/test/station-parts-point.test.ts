/**
 * A station page's further reads without the station's point: the board and the lifts are asked, every read at the
 * point (nearby, location, stations, stops, roads, parking, charging) is not, and each stands as null.
 */
import { describe, expect, it } from "vitest";
import { createApiCache } from "../src/api/cache.js";
import { readStationParts } from "../src/features/station/read.js";
import { API_BASE, createApiMock } from "./api-mock.js";

describe("a station's reads without its point", () => {
  it("asks nothing at a point and leaves each such read null", async () => {
    const m = createApiMock({});
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} });
    const r = await readStationParts(cache, "de", "koeln-hbf", { at: null });
    expect([r.nearby, r.location, r.stations, r.stops, r.roads, r.parking, r.charging]).toEqual([null, null, null, null, null, null, null]);
    const paths = m.calls.map((c) => c.url.pathname);
    expect(paths.some((p) => /\/v1\/(nearby|parking-options|charging-options|stop-boards|road-conditions)$/u.test(p))).toBe(false);
    expect(paths.filter((p) => p.endsWith("/departures"))).toHaveLength(2);
    m.assertClean();
  });
});
