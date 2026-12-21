/**
 * Owner 2026-12-21 (option A): an object page asks its town-level cards exactly as its Gemeinde's place page does (the
 * bundle at the Gemeinde's point, with its slug and name), so every object of one town shares one API answer; only the
 * cards whose meaning is "near this object" are read at the object's own point (`readObjectCardsBundle`).
 */
import { describe, expect, it } from "vitest";
import { createApiCache } from "../src/api/cache.js";
import { OWN_POINT_CARDS, readObjectCardsBundle } from "../src/blocks/place-cards.js";
import { slugCardsFromApi } from "../src/lib/place-api.js";
import { API_BASE, createApiMock } from "./api-mock.js";

const apiOf = () => {
  const m = createApiMock();
  return { m, cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }) };
};
/** Each call's operation and query, the language included, sorted: what the API's answer cache is keyed by. */
const asked = (calls: readonly { readonly operationId: string; readonly url: URL }[], op?: string): string[] =>
  calls.filter((c) => op === undefined || c.operationId === op).map((c) => `${c.operationId} ${[...c.url.searchParams].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join("&")}`).sort();

// two charging sites of Köln, each at its own point, both in the Gemeinde koeln
const SITE_A = "50.94130,6.95810";
const SITE_B = "50.92720,6.93580";
const TOWN = { placeId: "koeln", town: "Köln", timeoutMs: 5000, townCards: true } as const;

describe("town-level cards are the Gemeinde page's read", () => {
  it("two objects of one town ask the identical bundle, and it is the town page's own", async () => {
    const a = apiOf();
    await readObjectCardsBundle(a.cache, "de", SITE_A, TOWN);
    const b = apiOf();
    await readObjectCardsBundle(b.cache, "de", SITE_B, TOWN);
    const page = apiOf();
    await slugCardsFromApi("de", "koeln", { cache: page.cache, cardsBundle: true });
    const townA = asked(a.m.calls, "listPlaceCards");
    expect(townA).toHaveLength(1);
    expect(asked(b.m.calls, "listPlaceCards")).toEqual(townA);
    expect(asked(page.m.calls, "listPlaceCards")).toEqual(townA);
    // the bundle is not asked at either object's point
    expect(townA[0]).not.toContain(`at=${SITE_A}`);
    expect(townA[0]).not.toContain(`at=${SITE_B}`);
  });

  it("the own cards are read at the object's point, one read each; a station's nearby and stops too", async () => {
    const a = apiOf();
    const reads = await readObjectCardsBundle(a.cache, "de", SITE_A, TOWN);
    const own = a.m.calls.filter((c) => c.operationId !== "listPlaceCards" && c.operationId !== "getPlaceOverview");
    expect(own.map((c) => c.operationId).sort()).toEqual(["listChargingOptions", "listParkingBays", "listParkingOptions"]);
    for (const c of own) expect(c.url.searchParams.get("at")).toBe(SITE_A);
    expect(reads.at).toEqual({ lat: 50.9413, lon: 6.9581 });
    const s = apiOf();
    await readObjectCardsBundle(s.cache, "de", SITE_A, { ...TOWN, own: OWN_POINT_CARDS.station });
    const ops = s.m.calls.filter((c) => c.operationId !== "listPlaceCards" && c.operationId !== "getPlaceOverview").map((c) => c.operationId).sort();
    expect(ops).toEqual(["listChargingOptions", "listNearby", "listParkingBays", "listParkingOptions", "listStopBoards"]);
  });

  it("the rollback (townCards false) and an object without a Gemeinde ask the whole bundle at the object's point, as before", async () => {
    for (const o of [{ ...TOWN, townCards: false }, { timeoutMs: 5000 }]) {
      const a = apiOf();
      await readObjectCardsBundle(a.cache, "de", SITE_A, o);
      expect(a.m.calls.map((c) => c.operationId)).toEqual(["listPlaceCards"]);
      expect(a.m.calls[0]!.url.searchParams.get("at")).toBe(SITE_A);
    }
  });
});
