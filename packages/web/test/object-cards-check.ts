/**
 * The check every object page's tests run on its around block (owner 2026-12-21): with WEB_PLACE_CARDS_LATER on, a
 * document that is not a verified crawler's carries the cards' frames and asks no card read.
 */
import { expect } from "vitest";
import { all } from "@viafrei/design/testing";
import type { MockCall } from "./api-mock.js";

/** The frames, no card read: no bundle, none of the reads only the cards ask, the fragment's address on the section. */
export function expectFrames(calls: readonly MockCall[], html: string, own: readonly string[] = []): void {
  expect(calls.filter((c) => c.operationId === "listPlaceCards")).toEqual([]);
  // the reads only the cards ask (the page's own reads stay: a station's nearby and roads, `own`)
  expect(calls.filter((c) => ["listRoadConditions", "getDrivingRules", "listParkingBays", "listSpeedCameras", "getWeatherRisk"].includes(c.operationId) && !own.includes(c.operationId)).map((c) => c.operationId)).toEqual([]);
  expect(all(html, "section.place--later").map((s) => s.attrs["id"])).toEqual(["place-cards"]);
  expect(html).toContain("data-vf-cards=");
}
