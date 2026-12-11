/**
 * The city parking card's OpenStreetMap car parks come from the card's own read: `listParkingOptions` states them in
 * `meta.around.osmCarParks` for a car-park question (no `kind`). `listNearby` states its `osmParking` only when `parking`
 * is asked, and the place page asks it the junctions and the needs alone, so that list was never there to read. No read
 * is added for them, bundled or card by card.
 */
import { describe, expect, it } from "vitest";
import { all, text } from "@viafrei/design/testing";
import type { BlockRead } from "../src/blocks/common.js";
import { nearbyQuery, readPlaceCards, readPlaceCardsBundle, renderPlaceCards, type PlaceCardReads } from "../src/blocks/place-cards.js";
import { createApiCache } from "../src/api/cache.js";
import { API_BASE, createApiMock, PLACE_CARD_QUERIES, snapshotOf } from "./api-mock.js";

const NOW = new Date("2026-12-01T18:45:00Z");
type Env = { data: unknown; meta: BlockRead["meta"] };
const recorded = snapshotOf<Env>("listParkingOptions")!;
const read = (data: unknown, meta: BlockRead["meta"]): BlockRead => ({ data, meta: { ...meta, notesByFamily: {} }, heldMs: 0, stale: false });
const none: PlaceCardReads = { roads: null, weather: null, parking: null, lorry: null, charging: null, nearby: null, stops: null, speed: null };
const cardOf = (reads: Partial<PlaceCardReads>): string => {
  const html = renderPlaceCards("de", { ...none, ...reads }, { label: "Köln", slug: "koeln", now: NOW });
  const i = html.indexOf('id="pcard-parking"');
  return html.slice(html.lastIndexOf("<article", i), html.indexOf("</article>", i));
};
const osmNames = (card: string): string[] => all(card.slice(card.indexOf("pcard__osm")), "li").map((li) => text(li).split(" · ")[0] ?? "");
const recordedNames = (recorded.meta.around?.["osmCarParks"] as readonly { readonly name: string }[]).map((o) => o.name);

describe("the parking card's OpenStreetMap car parks: the card's own read", () => {
  it("the place page asks the car-park question that states them, and no nearby read for them (single and bundled)", async () => {
    const m = createApiMock({});
    await readPlaceCards(createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), "de", "50.9413,6.9583");
    const parking = m.calls.filter((c) => c.operationId === "listParkingOptions").map((c) => c.url.searchParams);
    expect(parking.filter((q) => q.get("kind") === null)).toHaveLength(1);
    expect(nearbyQuery("50.9413,6.9583").categories.split(",")).not.toContain("parking");
    // the bundle's parking card is the same question (the API's own card query)
    const [path, params] = PLACE_CARD_QUERIES["parking"]!("50.9413,6.9583", "", null);
    expect(path).toBe("/v1/parking-options");
    expect(params).not.toHaveProperty("kind");
    const b = createApiMock({});
    const reads = await readPlaceCardsBundle(createApiCache({ baseUrl: API_BASE, fetchImpl: b.fetch, env: {} }), "de", "50.9413,6.9583");
    expect(b.calls.map((c) => c.operationId).filter((x) => x !== "listSharingOptions" && x !== "listHydrogenOptions")).toEqual(["listPlaceCards"]);
    expect(osmNames(cardOf(reads))).toEqual(expect.arrayContaining(recordedNames.slice(0, 2)));
  });

  it("the card lists the answer's `meta.around.osmCarParks` under the ODbL credit, with no nearby read at all", () => {
    const card = cardOf({ parking: read([], recorded.meta) });
    expect(osmNames(card)).toEqual(recordedNames);
    expect(card).toContain("pcard__osm");
    expect(card.slice(card.indexOf("pcard__osm"))).toContain("OSM-Standortdaten: © OpenStreetMap-Mitwirkende, ODbL 1.0");
  });

  it("none listed (null: a lorry question or a key without OpenStreetMap; or empty): no block; a nearby list still serves", () => {
    for (const osm of [null, []]) expect(cardOf({ parking: read([], { ...recorded.meta, around: { ...recorded.meta.around, osmCarParks: osm } }) })).not.toContain("pcard__osm");
    const meta = { ...recorded.meta, around: { ...recorded.meta.around, osmCarParks: null } };
    const nearbyEnv = snapshotOf<Env>("listNearby")!;
    const nearby = read({ ...(nearbyEnv.data as object), osmParking: [{ id: "way/9", name: "Am Markt", distanceM: 300, location: { lat: 50.944, lon: 6.9583 } }] }, nearbyEnv.meta);
    expect(osmNames(cardOf({ parking: read([], meta), nearby }))).toEqual(["Am Markt"]);
  });
});
