/**
 * Owner 2026-12-21 (option A, with the review's rule): an object page asks the cards that are its town's by nature
 * exactly as its Gemeinde's place page does (the bundle at the Gemeinde's point, with its slug and name), so every
 * object of one town shares one API answer, and those cards wear the town's chip, linking its page; every card about
 * the point (roads, parking and bays, charging, nearby, stops, the zone) is read at the object's own point.
 */
import { describe, expect, it } from "vitest";
import { createApiCache } from "../src/api/cache.js";
import { placeCardsArea, readObjectCardsBundle, TOWN_CARD_IDS } from "../src/blocks/place-cards.js";
import { slugCardsFromApi } from "../src/lib/place-api.js";
import { API_BASE, createApiMock, type MockCall } from "./api-mock.js";

export const apiOf = () => {
  const m = createApiMock();
  return { m, cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }) };
};
/** Each call's operation and query, the language included, sorted: what the API's answer cache is keyed by. */
export const asked = (calls: readonly MockCall[], op?: string): string[] =>
  calls.filter((c) => op === undefined || c.operationId === op).map((c) => `${c.operationId} ${[...c.url.searchParams].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join("&")}`).sort();
/** The operations an object page reads at its own point, beside the town's bundle and overview. */
export const POINT_OPS = ["getDrivingRules", "listChargingOptions", "listNearby", "listParkingBays", "listParkingOptions", "listRoadConditions", "listStopBoards"];

// the overview places Köln's card point at 50.93333,6.95000; site A lies about 2 km from it, site B some 13 km away,
// outside the town's 5 km ring
const SITE_A = "50.94130,6.95810";
const SITE_B = "51.03000,7.05000";
const TOWN = { placeId: "koeln", town: "Köln", timeoutMs: 5000, townCards: true } as const;
const chipOf = (html: string, id: string): string => {
  const at = html.indexOf(`id="pcard-${id}"`);
  return at < 0 ? "" : (/<(?:a|span) class="pcard__at"[^>]*>.*?<\/(?:a|span)>/u.exec(html.slice(at))?.[0] ?? "");
};

describe("town cards are the Gemeinde page's read", () => {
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
    expect(townA[0]).toContain("at=50.93333,6.95000");
  });

  it("every card about the point is read at the object's point, one read each, the zone with the Gemeinde's entry", async () => {
    const a = apiOf();
    const reads = await readObjectCardsBundle(a.cache, "de", SITE_B, TOWN);
    const point = a.m.calls.filter((c) => c.operationId !== "listPlaceCards" && c.operationId !== "getPlaceOverview");
    expect(point.map((c) => c.operationId).sort()).toEqual(POINT_OPS);
    for (const c of point) expect(c.url.searchParams.get("at"), c.operationId).toBe(SITE_B);
    expect(point.find((c) => c.operationId === "getDrivingRules")!.url.searchParams.get("city")).toBe("Köln");
    expect(reads.at).toEqual({ lat: 51.03, lon: 7.05 });
    expect(reads.townRead).toEqual({ label: "Köln", slug: "koeln", at: { lat: 50.93333, lon: 6.95 }, ids: TOWN_CARD_IDS });
  });

  it("an object outside its town's 5 km ring: the point's cards wear its own chip, the town's cards the town's chip and link", async () => {
    const a = apiOf();
    const reads = await readObjectCardsBundle(a.cache, "de", SITE_B, TOWN);
    const area = await placeCardsArea(a.cache, "de", SITE_B, "Ladepark Ost", { reads, place: { label: "Köln", slug: "koeln" } });
    if (area.kind !== "ok") throw new Error(area.kind);
    for (const id of ["roads", "parking", "charging"]) expect(chipOf(area.html, id), id).toContain(">Ladepark Ost<");
    for (const id of ["warnings", "lorry", "speed"]) {
      const chip = chipOf(area.html, id);
      expect(chip, id).toContain('href="/de/place/koeln"');
      expect(chip, id).toContain(">Köln<");
    }
  });

  it("the rollback (townCards false) and an object without a Gemeinde ask the whole bundle at the object's point, as before", async () => {
    for (const o of [{ ...TOWN, townCards: false }, { timeoutMs: 5000, townCards: true }]) {
      const a = apiOf();
      const reads = await readObjectCardsBundle(a.cache, "de", SITE_A, o);
      expect(a.m.calls.map((c) => c.operationId)).toEqual(["listPlaceCards"]);
      expect(a.m.calls[0]!.url.searchParams.get("at")).toBe(SITE_A);
      expect(reads.townRead).toBeUndefined();
    }
  });
});
