/**
 * Map links on every card (owner 2026-12-18: "Not only parkings. Everywhere, check all cards."): each row the API gives
 * a point carries its OpenStreetMap link and the map-app slot (`<!--vf-map:…-->`, `blocks/map-app.ts`), as the main
 * app's rows did; a priced fuel station's carries an address search only (the data steward's 2026-10-13 ruling (a′)),
 * never its point. Each card is rendered from a fixture row WITH a point and must hold the slot; the API's recorded
 * answers drive the place cards.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createApiCache } from "../src/api/cache.js";
import type { BlockRead } from "../src/blocks/common.js";
import { bordersCard, bridgesCard, camerasCard, detoursCard, lorryCard, messagesCard } from "../src/blocks/motorway-along.js";
import { nearbyHtml, parkingCard, placeChargerHtml, placeNearHtml, speedCard } from "../src/blocks/motorway-layers.js";
import { roadWeatherCard } from "../src/blocks/motorway-page.js";
import { NEEDS, parkingRow, readPlaceCards, renderPlaceCards } from "../src/blocks/place-cards.js";
import { readPlaceFuel, renderPlaceFuel } from "../src/blocks/place-fuel.js";
import { placeLorry } from "../src/blocks/place-lorry.js";
import { STATION_NEIGHBOURS, STATION_NEIGHBOURS_READ, connectionsCard, nearbyCard, type StationHeader } from "../src/blocks/station-page.js";
import { asGermanyNow, type NowReport } from "../src/home/germany-now.js";
import { renderTile } from "../src/home/tiles-render.js";
import { roadLorry } from "../e2e/api-world-place.js";
import { attributionOf } from "../e2e/api-world-station.js";
import { API_BASE, createApiMock, exampleOf, snapshotOf, type ApiMock } from "./api-mock.js";

const NOW = new Date("2026-12-18T10:00:00Z");
const AT = { lat: 50.94132, lon: 6.95795 };
const SLOT = "<!--vf-map:de:p:50.94132,6.95795-->";
const OSM = "https://www.openstreetmap.org/?mlat=50.94132&amp;mlon=6.95795";
const META = { generatedAt: NOW.toISOString(), language: "de", requestId: "r", attribution: [], notes: { condition: [], purpose: [] }, notesByFamily: {} } as unknown as BlockRead["meta"];
const read = (data: unknown): BlockRead => ({ data, meta: META, heldMs: 0, stale: false });
const linked = (html: string): void => {
  expect(html).toContain(SLOT);
  expect(html).toContain(OSM);
};
const J = { id: "j1", name: "Köln-Nord", number: "1", state: "NW" };

describe("the motorway page's cards link each row's point", () => {
  it("messages", () => linked(messagesCard("de", "A1", read({ messages: { outcome: "ok", items: [{ kind: "jam", junction: J, location: AT, sourceFamily: "x" }], policeSight: [] } }), NOW)));
  it("bridges", () => linked(bridgesCard("de", read({ bridges: { outcome: "ok", items: [{ name: "Rheinbrücke", state: "closed", location: AT }] } }), NOW)));
  it("detours", () => linked(detoursCard("de", read({ detours: { outcome: "ok", standing: [], items: [{ name: "U1", distanceM: 300, location: AT }] } }), NOW)));
  it("borders", () => linked(bordersCard("de", read({ borders: { outcome: "ok", items: [{ name: "Aachen-Lichtenbusch", distanceM: 300, location: AT }] } }), NOW)));
  it("lorry networks", () =>
    linked(lorryCard("de", read({ lorryNetwork: { outcome: "ok", blocks: [{ publisher: "Köln", restrictions: 1, kinds: [], items: [{ kind: "height", value: 3.8, unit: "m", junctionFrom: J, location: AT }] }] } }), new Map([["j1", 0]]), NOW)));
  it("cameras", () => linked(camerasCard("de", read({ webcams: { outcome: "ok", items: [{ label: "Kamera 1", junction: J, location: AT }] } }), NOW)));
  it("parking", () => linked(parkingCard("de", "A1", read([{ name: "Rastplatz", kind: "rest_area", location: AT, sourceFamily: "x" }]), null, [], NOW)));
  it("speed cameras", () => linked(speedCard("de", read({ official: [{ kind: "fixed", street: "Ring", location: AT }], osm: [] }), NOW)));
  it("road weather", () => linked(roadWeatherCard("de", read({ stations: [{ name: "Messstelle", location: AT, segmentType: 1, junction: null, hours: [{ validAt: NOW.toISOString(), runAt: NOW.toISOString(), surfaceTempC: 1, airTempC: 2, roadCondition: null }] }] }), NOW)));
  it("what OpenStreetMap names near a site, and the charger near it", () => {
    expect(nearbyHtml("de", [{ kind: "toilet", name: "WC Rastanlage", distanceM: 120, location: AT }])).toContain("openstreetmap.org/?mlat=50.94132");
    expect(placeNearHtml("de", [{ kind: "toilet", name: "WC Rastanlage", distanceM: 120, location: AT }])).toContain("openstreetmap.org/?mlat=50.94132");
    expect(placeChargerHtml("de", { distanceM: 110, location: AT })).toContain("openstreetmap.org/?mlat=50.94132");
  });
});

describe("the place page's rows link their point", () => {
  it("a parking row", () => linked(parkingRow("de", "parking", { kind: "car_park", name: "Dom", distanceM: 200, location: AT })));
  it("a lorry restriction", () => {
    const r: BlockRead = { data: { situations: [], lorry: roadLorry("50.9413,6.9583") }, meta: { ...META, attribution: attributionOf({ sources: ["lorry_sevas_nrw"] }) } as BlockRead["meta"], heldMs: 0, stale: false };
    expect(placeLorry("de", r).html).toContain("<!--vf-map:de:p:50.94360,6.95660-->");
  });
  const mocks: ApiMock[] = [];
  afterEach(() => {
    for (const m of mocks.splice(0)) m.assertClean();
  });
  it("a fuel station: an address search, never the priced station's point; an OpenStreetMap row its point", async () => {
    const answer = snapshotOf<{ data: Record<string, unknown>[] }>("listFuelOptions")!;
    for (const x of answer.data) x["address"] = { street: "Ring", number: "1", postcode: "50667", place: "Köln" };
    const m = createApiMock({ respond: { listFuelOptions: () => ({ status: 200, body: answer }) } });
    mocks.push(m);
    const f = await readPlaceFuel(createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), "de", "50.94132,6.95795");
    const html = renderPlaceFuel("de", f!, null, NOW);
    expect(html).toContain("<!--vf-map:de:q:");
    expect(html).toContain("openstreetmap.org/search?query=Ring");
    // the one point slot is the OpenStreetMap row's (no price), never a priced station's
    expect(html.match(/<!--vf-map:de:p:[^>]*-->/gu)).toEqual(["<!--vf-map:de:p:50.91237,6.95542-->"]);
  });

  it("every card of the recorded answers whose rows carry a point holds the slot", async () => {
    const m = createApiMock({ fields: ["StopBoard.slug"] });
    mocks.push(m);
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} });
    const reads = await readPlaceCards(cache, "de", "50.94132,6.95795", { placeId: "koeln" });
    const html = renderPlaceCards("de", reads, { label: "Köln", slug: "koeln", now: NOW });
    const cards = html.split(/(?=<article[^>]* id="pcard-)/u).slice(1);
    const of = (id: string): string => cards.find((c) => c.includes(`id="pcard-${id}"`)) ?? "";
    for (const id of ["parking", "roads", "motorways", "speed", "neighbours", "stations", ...NEEDS]) {
      const c = of(id);
      if (c.includes("<li")) expect(c, id).toContain("<!--vf-map:de:p:");
    }
  });
});

describe("the station page's rows link their point", () => {
  const h = { slug: "koeln-hbf", name: "Köln Hbf" } as unknown as StationHeader;
  it("the motorways and stations near it", () => {
    const html = connectionsCard("de", h, null, read({ junctions: [{ road: "A1", name: "Köln-Nord", distanceM: 2000, location: AT }] }), read([{ slug: "koeln-messe-deutz", name: "Köln Messe/Deutz", distanceM: 900, location: AT }]));
    expect(html.split(SLOT)).toHaveLength(3);
  });
  // 2026-12-21: Köln Hbf's nearby read (one more than shown) held only its own records and stops with no page, and the
  // card named no station; the read now asks STATION_NEIGHBOURS_READ, and the card keeps the nearest with a page
  it("the stations near it survive a read led by the station's own records and stops with no page", () => {
    expect(STATION_NEIGHBOURS_READ).toBeGreaterThan(STATION_NEIGHBOURS + 1);
    const crowd = [
      { slug: "koeln-hbf", name: "Köln Hbf", distanceM: 0, location: AT },
      ...Array.from({ length: STATION_NEIGHBOURS + 2 }, (_, i) => ({ slug: null, name: `Haltestelle ${String.fromCharCode(65 + i)}`, distanceM: 100 + i, location: AT })),
      { slug: "koeln-messe-deutz", name: "Köln Messe/Deutz", distanceM: 900, location: AT },
    ];
    const html = connectionsCard("de", h, null, null, read(crowd));
    expect(html).toContain('href="/de/station/koeln-messe-deutz"');
    expect(html).not.toContain('href="/de/station/koeln-hbf"');
  });
  it("the stops nearby", () => {
    const html = nearbyCard("de", h, read({ stops: [{ name: "Dom/Hbf", distanceM: 200, location: AT, departures: [], lines: [] }] }), null, null, NOW, AT);
    expect(html).toContain(SLOT);
  });
});

describe("the home's reports link their point", () => {
  it("a report with a location; none without", () => {
    const now = asGermanyNow(exampleOf("getGermanyNow", "example"))!;
    const tiles = now.data.tiles!;
    const items: readonly NowReport[] = tiles.reports?.figures?.items ?? [];
    expect(items.length).toBeGreaterThan(0);
    const at = (location: NowReport["location"]) => ({ ...tiles, reports: { ...tiles.reports, figures: { items: items.map((x) => ({ ...x, location })) } } }) as typeof tiles;
    const c = { lang: "de" as const, meta: now.meta, heldS: 0 };
    linked(renderTile("reports", at(AT), c)?.html ?? "");
    expect(renderTile("reports", at(null), c)?.html ?? "").not.toContain("<!--vf-map:");
  });
});
