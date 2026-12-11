/**
 * web 0.11.7: `/v1/stations` (the stations near a station page's point: the station register's names, points, modes
 * and slugs, nothing live) is kept for `WEB_STATIONS_NEAR_FRESH_MS`, not the default rule's 30 s, so a station page
 * viewed again (another language, a crawler's next visit) does not ask it again within that time.
 */
import { describe, expect, it } from "vitest";
import { createApiCache, SITE_CACHE_RULES } from "../src/api/cache.js";
import { SETTINGS } from "../src/lib/settings.js";
import type { ApiFetch } from "../src/api/client.js";

const META = { generatedAt: "2026-12-09T18:00:00Z", attribution: [{ family: "a", text: "A" }], freshness: [] };

describe("/v1/stations: register data, kept like the point's description", () => {
  it(`asked once for WEB_STATIONS_NEAR_FRESH_MS (${String(SETTINGS.stationsNearFreshMs)} ms), then again`, async () => {
    let clock = Date.parse("2026-12-09T18:00:00Z");
    let calls = 0;
    const fetchImpl: ApiFetch = () => {
      calls++;
      return Promise.resolve(new Response(JSON.stringify({ data: [], meta: META }), { status: 200, headers: { "content-type": "application/json" } }));
    };
    const cache = createApiCache({ baseUrl: "http://api.test", fetchImpl, env: {}, rules: SITE_CACHE_RULES, now: () => clock });
    const q = { at: "50.94300,6.95900", radius_m: 25_000, limit: 6, railway: true } as const;
    expect((await cache.get("/v1/stations", q, { apiLang: "en" })).state).toBe("fresh");
    clock += 60_000;
    expect((await cache.get("/v1/stations", q, { apiLang: "en" })).state).toBe("fresh");
    expect(calls).toBe(1);
    clock += SETTINGS.stationsNearFreshMs;
    await cache.get("/v1/stations", q, { apiLang: "en" });
    expect(calls).toBe(2);
  });
});
