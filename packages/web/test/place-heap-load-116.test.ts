/**
 * viafrei-web#116 AC4: the load test's run, short (the full one runs bundled under the production heap flags:
 * `scripts/place-heap-load-run.mjs`, `npm run web:heap-load`). Every store is filled and the place pages render
 * through the site cache.
 */
import { afterAll, describe, expect, it } from "vitest";
import { lettersOf, LIVE_MAX_FRACTION, numberOf, runPlaceHeapLoad } from "../scripts/place-heap-load.js";
import { clearMotorwayFragments } from "../src/lib/motorway.js";
import { clearStationFragments } from "../src/lib/station.js";

afterAll(() => {
  clearMotorwayFragments();
  clearStationFragments();
});

describe("AC4: the place heap load test", () => {
  it("a slug of letters only, and back", () => {
    for (const i of [0, 1, 25, 26, 99_999, 123_456]) {
      expect(lettersOf(i)).toMatch(/^[a-z]+$/u);
      expect(numberOf(lettersOf(i))).toBe(i);
    }
  });

  it("fills every store, renders every page, restores the platform's fetch and reports the heap against its bound", async () => {
    const before = globalThis.fetch;
    const r = await runPlaceHeapLoad(30);
    expect(globalThis.fetch).toBe(before);
    expect(r).toMatchObject({ pages: 30, rendered: 30, ok: true });
    expect(r.liveMaxMiB).toBeCloseTo(r.oldSpaceMiB * LIVE_MAX_FRACTION, 0);
    expect(r.peakHeapUsedMiB).toBeGreaterThan(0);
    // the search and sitemap lists are held whole; the fragment caches are filled to their budgets
    expect(r.stores.search.entries).toBe(4);
    expect(r.stores.sitemap.entries).toBe(6);
    expect(r.stores.motorway.MiB).toBeGreaterThan(r.stores.motorway.budgetMiB - 0.2);
    expect(r.stores.station.entries).toBeGreaterThan(0);
    expect(r.stores.api.entries).toBeGreaterThan(30);
    // the place keys: 12 000 slugs and as many picks walked, within their budget (all of them under this process's ceiling)
    expect(r.stores.place.entries).toBe(24_000);
    expect(r.stores.place.MiB).toBeLessThanOrEqual(r.stores.place.budgetMiB);
  }, 60_000);
});
