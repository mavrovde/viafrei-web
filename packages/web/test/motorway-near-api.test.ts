/**
 * #18: the motorway index's "near your place" block from viafrei-api (`WEB_API_SOURCES=motorway`): `listMotorways` with
 * `at` on the API's cell grid and the radius, the place named by `describeLocation` or `getPlaceOverview`, every read
 * the visitor's own; an `ags:` key named by `getPlaceByAgs` (proposed: until the API offers it, no answer).
 */
import { afterEach, describe, expect, it } from "vitest";
import { createApiCache } from "../src/api/cache.js";
import { nearRowsOf, renderMotorwayNearFromApi } from "../src/blocks/motorway-near.js";
import { motorwayNearRoute } from "../src/lib/motorway-near.js";
import { API_BASE, createApiMock, exampleOf, type ApiMock, type MockReply } from "./api-mock.js";

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});

const motorways = (): MockReply => {
  const ex = exampleOf<{ data: Record<string, unknown>[]; meta: Record<string, unknown> }>("listMotorways");
  const row = ex.data[0] ?? {};
  ex.data = [
    { ...row, road: "A3", lamp: "red", distanceM: 1200 },
    { ...row, road: "A9", lamp: "green", distanceM: 14_000 },
  ];
  return { status: 200, body: ex };
};
const location = (gemeinde: Record<string, unknown> | null): (() => MockReply) => () => {
  const ex = exampleOf<{ data: Record<string, unknown>; meta: Record<string, unknown> }>("describeLocation");
  ex.data = { ...ex.data, gemeinde, mayLieOutsideGermany: false };
  return { status: 200, body: ex };
};
const GEMEINDE = { code: "09162000", name: "Musterstadt", inside: true, kreis: "kreisfreie Stadt Musterstadt", bezirk: null, slug: "musterstadt", sourceFamily: "bkg" };
const post = (at: string): Request => new Request("http://site.test/fragment/motorway-near", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ at, lang: "de" }) });
const setup = (respond: Record<string, () => MockReply>, offered: readonly string[] = []) => {
  const m = createApiMock({ respond, offered });
  mocks.push(m);
  return { m, api: { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), timeoutMs: 2_000 } };
};

describe("the near block from the API", () => {
  it("a position: snapped to the API's cell, named by its Gemeinde, the motorways nearest first with lamp and distance", async () => {
    const { m, api } = setup({ listMotorways: motorways, describeLocation: location(GEMEINDE) });
    const r = await motorwayNearRoute(post("pt:48.13712,11.57541"), api, true);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    const html = await r.text();
    expect(html.startsWith('<section class="motorway-near" id="motorway-near"')).toBe(true);
    expect(html).toContain('<span translate="no">Musterstadt</span>');
    expect(html.indexOf(">A3<")).toBeLessThan(html.indexOf(">A9<"));
    expect(html).toContain("mw-lamp--red");
    const asked = m.calls.filter((c) => c.operationId === "listMotorways").map((c) => Object.fromEntries(c.url.searchParams));
    expect(asked).toEqual([{ at: "48.135,11.5725", radius_m: "25000", lang: "de" }]);
  });

  it("a position in no German Gemeinde is a 404, no motorway read", async () => {
    const { m, api } = setup({ describeLocation: location(null) });
    expect((await motorwayNearRoute(post("pt:47.0,9.6"), api, true)).status).toBe(404);
    expect(m.calls.some((c) => c.operationId === "listMotorways")).toBe(false);
  });

  it("an ags: key: named by its Gemeinde (getPlaceByAgs) and asked as the ags: key; not offered yet: 502, never a 404", async () => {
    const { m, api } = setup({ listMotorways: motorways }, ["getPlaceByAgs"]);
    const r = await motorwayNearRoute(post("ags:09362000"), api, true);
    expect(r.status).toBe(200);
    expect(await r.text()).toContain('<span translate="no">Regensburg</span>');
    expect(m.calls.find((c) => c.operationId === "getPlaceByAgs")?.url.pathname).toBe("/v1/places/by-ags/09362000");
    const asked = m.calls.filter((c) => c.operationId === "listMotorways").map((c) => Object.fromEntries(c.url.searchParams));
    expect(asked).toEqual([{ at: "ags:09362000", radius_m: "25000", lang: "de" }]);
    const today = setup({});
    expect((await motorwayNearRoute(post("ags:09362000"), today.api, true)).status).toBe(502);
    expect(today.m.calls.map((c) => c.operationId)).toEqual(["getPlaceByAgs"]);
  });

  it("none within the radius is said, never an empty block; another shape is no answer", () => {
    expect(renderMotorwayNearFromApi("en", { place: "Musterstadt", radiusKm: 25, rows: [] })).toContain("No motorway within 25 km of");
    expect(nearRowsOf([{ road: "A3" }])).toBeNull();
  });
});
