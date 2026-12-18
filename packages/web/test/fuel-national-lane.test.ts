/**
 * The home's national fuel read (`readFuelNational`, GET /v1/fuel/national) asks in the limiter's `first` lane. It is the
 * home's one read made on every view (never kept: the API answers it `private, no-store`), so in the card lane it
 * queued behind every other page's card reads and, with no copy to fall back on, the tile said its figures could not
 * be read (prod 2026-12-18: `limiter_in_flight` 16, `limiter_queued` 20 to 66 on the home's degraded lines).
 */
import { describe, expect, it, vi } from "vitest";
import { createApiCache, createApiLimiter, type ApiLimiter } from "../src/api/cache.js";
import { readFuelNational } from "../src/home/from-api.js";
import { API_BASE, createApiMock } from "./api-mock.js";

describe("the home's national fuel read asks in the limiter's first lane", () => {
  it("starts before card reads that queued earlier, when the one permit comes back", async () => {
    const m = createApiMock({ offered: ["getFuelNational"] });
    const real = createApiLimiter(1, { fairShare: false });
    // the order the permits are granted in, by lane: the fuel read's is the only `first` one here
    const granted: string[] = [];
    const limiter: ApiLimiter = { ...real, acquire: (lane, waitMs, permits, signal) => real.acquire(lane, waitMs, permits, signal).then((r) => (r === null ? r : (granted.push(lane), r))) };
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, limiter });
    // the one permit, held by another page's read
    const release = await real.acquire("card", 5_000);
    expect(release).not.toBeNull();
    // two card reads of other pages, queued first
    const cards = [1, 2].map(() => limiter.acquire("card", 5_000).then((r) => r?.()));
    const fuel = readFuelNational(cache, { timeoutMs: 5_000 });
    // every read waits for the one permit: the two card reads and the fuel read
    await vi.waitFor(() => expect(real.stats().queued).toBe(3));
    release!();
    const [national] = await Promise.all([fuel, ...cards]);
    expect(national?.grades.length ?? 0).toBeGreaterThan(0);
    // the fuel read took the permit first, though both card reads queued before it
    expect(granted).toEqual(["first", "card", "card"]);
    expect(m.calls.map((c) => c.operationId)).toEqual(["getFuelNational"]);
    m.assertClean();
  });

  it("is still never kept: a second view asks the API again", async () => {
    const m = createApiMock({ offered: ["getFuelNational"] });
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} });
    await readFuelNational(cache, { timeoutMs: 2_000 });
    await readFuelNational(cache, { timeoutMs: 2_000 });
    expect(m.calls.map((c) => c.operationId)).toEqual(["getFuelNational", "getFuelNational"]);
    m.assertClean();
  });
});
