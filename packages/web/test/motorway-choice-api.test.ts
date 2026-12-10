/**
 * #15: a motorway's stretch, direction and layer pages from viafrei-api (`WEB_API_SOURCES=motorway`): the address read in
 * the web against the API's junctions, the conditions asked for the stretch and carriageway, the canonical path (a 301
 * for another spelling, a 303 for the form), a layer choice leaving the other layers' cards out; the home's commute
 * card cut from the API's road page.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createApiCache } from "../src/api/cache.js";
import { commuteRoute } from "../src/lib/commute.js";
import { resolveMotorwayPage } from "../src/lib/motorway-page.js";
import { API_BASE, createApiMock, exampleOf, type ApiMock, type MockReply } from "./api-mock.js";

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
const EXITS = [
  { id: "58:1:1", number: "1", name: "AS Südstadt", kind: "junction", state: "09", lat: 48.0, lon: 11.0, km: 0, order: 1 },
  { id: "58:1:2", number: "2", name: "AS Mittelort", kind: "junction", state: "09", lat: 48.5, lon: 11.1, km: 55.2, order: 2 },
  { id: "58:1:3", number: "3", name: "AK Kreuzfeld", kind: "interchange", state: "09", lat: 49.0, lon: 11.2, km: 110.4, order: 3 },
  { id: "58:1:4", number: "4", name: "AS Nordheim", kind: "junction", state: "09", lat: 49.5, lon: 11.3, km: 166.0, order: 4 },
];
const list = (): MockReply => {
  const ex = exampleOf<{ data: Record<string, unknown>[]; meta: Record<string, unknown> }>("listMotorways");
  ex.data = [{ ...ex.data[0], road: "A3", name: "A3", exits: EXITS }];
  return { status: 200, body: ex };
};
const setup = () => {
  const m = createApiMock({ respond: { listMotorways: list } });
  mocks.push(m);
  const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} });
  return { m, cache, api: { cache, catalogue: cache, motorway: true, exit: false, timeoutMs: 2_000 } };
};
const DIGEST = { baseUrl: "http://digest.invalid", timeoutMs: 2_000 };
const condCalls = (m: ApiMock) => m.calls.filter((c) => c.operationId === "getMotorwayConditions").map((c) => Object.fromEntries(c.url.searchParams));

describe("the stretch, direction and layer pages from the API", () => {
  it("a canonical stretch with a direction: the conditions of that stretch and carriageway, a variant page at its own path", async () => {
    const { m, api } = setup();
    const a = await resolveMotorwayPage("de", "a3", "mittelort-to-kreuzfeld/towards-nordheim", DIGEST, new URLSearchParams(), api);
    expect(a).toMatchObject({ kind: "page", road: "A3", variant: true, path: "/de/autobahn/a3/mittelort-to-kreuzfeld/towards-nordheim" });
    expect(condCalls(m)).toEqual([{ from_exit: "58:1:2", to_exit: "58:1:3", direction: "north", lang: "de" }]);
  });

  it("another spelling is a 301 to the canonical path, the form a 303, a segment naming nothing the road's page; the layers kept", async () => {
    const { api } = setup();
    expect(await resolveMotorwayPage("de", "a3", "kreuzfeld-to-mittelort", DIGEST, new URLSearchParams("f=1&layer=parking"), api)).toEqual({ kind: "redirect", to: "/de/autobahn/a3/mittelort-to-kreuzfeld?f=1&layer=parking", status: 301 });
    expect(await resolveMotorwayPage("de", "a3", undefined, DIGEST, new URLSearchParams("from=mittelort&to=nordheim&dir=neg"), api)).toEqual({ kind: "redirect", to: "/de/autobahn/a3/mittelort-to-nordheim/towards-suedstadt", status: 303 });
    expect(await resolveMotorwayPage("de", "a3", "nowhere-to-elsewhere", DIGEST, new URLSearchParams(), api)).toEqual({ kind: "redirect", to: "/de/autobahn/a3", status: 301 });
  });

  it("a layer choice leaves the other layers' cards out; the whole road is asked unfiltered", async () => {
    const { m, api } = setup();
    const a = await resolveMotorwayPage("de", "a3", undefined, DIGEST, new URLSearchParams("f=1&layer=parking"), api);
    expect(a.kind).toBe("page");
    if (a.kind !== "page") return;
    expect(a.variant).toBe(true);
    expect(condCalls(m)).toEqual([{ lang: "de" }]);
    expect(a.html).not.toContain('id="mwk-weather"');
  });
});

describe("the commute card from the API's road page", () => {
  it("cuts the first block of the API's page; the road in the body, never kept", async () => {
    const { cache } = setup();
    const req = new Request("http://site.test/fragment/commute", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ road: "A3", lang: "de" }) });
    const r = await commuteRoute(req, DIGEST, cache);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    const html = await r.text();
    expect(html).toContain('id="commute-card"');
    expect(html).toContain('href="/de/autobahn/a3"');
  });
});
