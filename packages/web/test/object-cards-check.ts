/**
 * The two checks every object page's tests run on its around block (owner 2026-12-21): with WEB_PLACE_CARDS_LATER on,
 * a document that is not a verified crawler's carries the cards' frames and asks no card read; with WEB_TOWN_CARDS on,
 * a verified crawler's document asks the town's cards with its Gemeinde's place-page bundle and every point card at
 * the object's own point.
 */
import { expect } from "vitest";
import { all } from "@viafrei/design/testing";
import type { MockCall } from "./api-mock.js";

/** The point cards' operations (`readObjectCardsBundle`'s `readPointCards`). */
export const POINT_OPS = ["getDrivingRules", "listChargingOptions", "listNearby", "listParkingBays", "listParkingOptions", "listRoadConditions", "listStopBoards"] as const;

/** The frames, no card read: no bundle, none of the reads only the cards ask, the fragment's address on the section. */
export function expectFrames(calls: readonly MockCall[], html: string, own: readonly string[] = []): void {
  expect(calls.filter((c) => c.operationId === "listPlaceCards")).toEqual([]);
  // the reads only the cards ask (the page's own reads stay: a station's nearby and roads, `own`)
  expect(calls.filter((c) => ["listRoadConditions", "getDrivingRules", "listParkingBays", "listSpeedCameras", "getWeatherRisk"].includes(c.operationId) && !own.includes(c.operationId)).map((c) => c.operationId)).toEqual([]);
  expect(all(html, "section.place--later").map((s) => s.attrs["id"])).toEqual(["place-cards"]);
  expect(html).toContain("data-vf-cards=");
}

/** The town rule: one bundle with the Gemeinde's slug after its overview (the point apart: town-cards.test.ts), and each point card at `at`. */
export function expectTownCards(calls: readonly MockCall[], at: string, slug: string): void {
  const bundles = calls.filter((c) => c.operationId === "listPlaceCards");
  expect(bundles).toHaveLength(1);
  expect(bundles[0]!.url.searchParams.get("place")).toBe(slug);
  expect(calls.filter((c) => c.operationId === "getPlaceOverview").map((c) => c.url.pathname)).toEqual([`/v1/places/${slug}/overview`]);
  for (const op of POINT_OPS) {
    const own = calls.filter((c) => c.operationId === op && c.url.searchParams.get("at") === at);
    expect(own.length, op).toBeGreaterThanOrEqual(1);
  }
}
