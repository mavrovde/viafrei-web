/**
 * The fragment routes' wiring to viafrei-api (viafrei-web#13): each route reads its env and, behind its
 * `WEB_API_SOURCES` group (the example fuel cards behind `VIAFREI_API_URL` alone), asks the API through the site's
 * shared cache; off, it asks the digest as before. The blocks themselves are tested in their own files; here only who
 * is asked, through a stubbed fetch (the API's answers from the recorded mock, the digest refused).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as exampleFuelGet, ALL as exampleFuelAll } from "../src/pages/fragment/example-fuel.js";
import { GET as placeFuelGet } from "../src/pages/fragment/place-fuel.js";
import { POST as placePost } from "../src/pages/fragment/place.js";
import { GET as motorwayFuelGet } from "../src/pages/fragment/motorway-fuel.js";
import { GET as fuelStationGet } from "../src/pages/fragment/fuel-station.js";
import { REFRESH_PATH } from "../src/lib/fuel-refresh.js";
import { POST as searchPost } from "../src/pages/fragment/search.js";
import { POST as suggestPost } from "../src/pages/fragment/suggest.js";
import { EXAMPLE_FUEL_PATH } from "../src/blocks/example-fuel.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { clearHomeKept } from "../src/lib/home-kept.js";
import { API_BASE, createApiMock, type ApiMock } from "./api-mock.js";

const PERSON = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", "sec-fetch-site": "same-origin", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" };
type Route = (ctx: never) => Response | Promise<Response>;
const run = async (route: Route, req: Request): Promise<Response> => route({ request: req, locals: { mapPlatform: "web" }, params: {} } as never);

let digestAsked: string[] = [];
const stub = (env: Readonly<Record<string, string>>): ApiMock => {
  const m = createApiMock();
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  vi.stubGlobal("fetch", (u: string, init: { headers: Record<string, string>; signal: AbortSignal }) => {
    if (String(u).startsWith(API_BASE)) return m.fetch(u, init);
    digestAsked.push(String(u));
    return Promise.resolve(new Response(null, { status: 503 }));
  });
  return m;
};
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  digestAsked = [];
  clearHomeKept();
});
const ops = (m: ApiMock): string[] => [...new Set(m.calls.map((c) => c.operationId))];
const post = (path: string, body: unknown) => new Request(`http://site.test${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

describe("GET /fragment/example-fuel", () => {
  const ask = (lang = "de") => new Request(`http://site.test${EXAMPLE_FUEL_PATH}?ex=goerlitz&lang=${lang}`, { headers: PERSON });

  it("with the API's origin set, a person's view is answered from listFuelOptions", async () => {
    const m = stub({ VIAFREI_API_URL: API_BASE });
    const res = await run(exampleFuelGet as Route, ask());
    expect(res.status).toBe(200);
    expect(ops(m)).toEqual(["listFuelOptions"]);
    m.assertClean();
  });

  it("without it, nothing is asked: the card's failure sentence", async () => {
    const m = stub({ VIAFREI_API_URL: "" });
    const body = await (await run(exampleFuelGet as Route, ask())).text();
    expect(m.calls).toEqual([]);
    expect(digestAsked).toEqual([]);
    expect(body).toContain(BLOCKS_COPY.de.fuel.error);
  });

  it("any other method is a 405 that names GET", async () => {
    const res = await run(exampleFuelAll as Route, new Request(`http://site.test${EXAMPLE_FUEL_PATH}`, { method: "PUT" }));
    expect(res.status).toBe(405);
    expect(res.headers.get("allow")).toBe("GET");
  });
});

describe("GET /fragment/place-fuel", () => {
  it("behind WEB_API_SOURCES=fuel the place card asks the API, not the digest", async () => {
    const m = stub({ VIAFREI_API_URL: API_BASE, WEB_API_SOURCES: "fuel" });
    const res = await run(placeFuelGet as Route, new Request("http://site.test/fragment/place-fuel?place=koeln&lang=de", { headers: PERSON }));
    expect(res.status).toBe(200);
    expect(ops(m)).toContain("listFuelOptions");
    expect(digestAsked).toEqual([]);
    m.assertClean();
  });
});

describe("POST /fragment/search and /fragment/suggest", () => {
  for (const [name, route, path] of [["search", searchPost, "/fragment/search"], ["suggest", suggestPost, "/fragment/suggest"]] as const) {
    it(`${name}: behind WEB_API_SOURCES=search the API is asked for the kinds it answers`, async () => {
      const m = stub({ VIAFREI_API_URL: API_BASE, WEB_API_SOURCES: "search" });
      const res = await run(route as Route, post(path, { q: "A9", lang: "de" }));
      expect(res.status).toBe(200);
      expect(m.calls.length).toBeGreaterThan(0);
      m.assertClean();
    });

    it(`${name}: off, only the digest is asked`, async () => {
      const m = stub({});
      await run(route as Route, post(path, { q: "A9", lang: "de" }));
      expect(m.calls).toEqual([]);
      expect(digestAsked.length).toBeGreaterThan(0);
    });
  }
});

describe("the four fuel routes hand viafrei-api's origin and the site key to the refresh (refreshTarget(env.apiUrl))", () => {
  const KEY = "test-site-key-0123456789";
  const ASK = "pt:50.9375,6.9603";
  const DIGEST = "http://digest.test:8791";
  /** The digest answers each fuel fragment as one asking for a refresh (`Fuel-Ask`); the API records the refresh it is asked. */
  const wire = (): { refreshes: { url: string; authorization: string | null }[] } => {
    const refreshes: { url: string; authorization: string | null }[] = [];
    vi.stubEnv("DIGEST_URL", DIGEST);
    vi.stubEnv("VIAFREI_API_URL", API_BASE);
    vi.stubEnv("VIAFREI_API_KEY", KEY);
    vi.stubEnv("WEB_API_SOURCES", "");
    const html = (body: string, extra: Record<string, string> = {}) => Promise.resolve(new Response(body, { status: 200, headers: { "content-type": "text/html; charset=utf-8", ...extra } }));
    vi.stubGlobal("fetch", (u: string, init: RequestInit = {}) => {
      const url = String(u);
      if (url === `${API_BASE}${REFRESH_PATH}`) {
        refreshes.push({ url, authorization: new Headers(init.headers).get("authorization") });
        return Promise.resolve(new Response(JSON.stringify({ data: { state: "refreshed", settledAt: "2026-12-02T12:00:00.000Z", queue: null }, meta: {}, links: {} }), { status: 201, headers: { "content-type": "application/json" } }));
      }
      if (!url.startsWith(DIGEST)) return Promise.reject(new Error(`unexpected fetch ${url}`));
      const path = new URL(url).pathname;
      if (path === "/internal/place/key") return html('<p class="place-key">ags:05315000</p>');
      if (path === "/internal/place/fuel") return html('<div class="place-fuel">p</div>');
      if (path === "/internal/place/cards") return html('<section class="place" id="place-cards"><p>c</p></section>', { "place-key": "ags:05315000", "place-label": "Köln", "place-point": "0" });
      if (path === "/internal/motorway/A1/fuel") return html('<div class="motorway-fuel">m</div>', { "fuel-ask": ASK });
      if (path.startsWith("/internal/fuel/")) return html('<div class="fuel-station">s</div>', { "fuel-ask": ASK });
      return Promise.reject(new Error(`unexpected digest path ${path}`));
    });
    return { refreshes };
  };
  const cases: readonly (readonly [string, Route, () => Request])[] = [
    ["POST /fragment/place", placePost as Route, () => new Request("http://site.test/fragment/place", { method: "POST", headers: { ...PERSON, "content-type": "application/json" }, body: JSON.stringify({ at: "ags:05315000", lang: "de", how: "manual" }) })],
    ["GET /fragment/place-fuel", placeFuelGet as Route, () => new Request("http://site.test/fragment/place-fuel?place=koeln&lang=de", { headers: PERSON })],
    ["GET /fragment/motorway-fuel", motorwayFuelGet as Route, () => new Request("http://site.test/fragment/motorway-fuel?road=A1&lang=de", { headers: PERSON })],
    ["GET /fragment/fuel-station", fuelStationGet as Route, () => new Request("http://site.test/fragment/fuel-station?station=beispiel-beispielstadt-beispielweg-abcdefghij&lang=de", { headers: PERSON })],
  ];
  for (const [name, route, req] of cases) {
    it(`${name}: a person's view asks viafrei-api's refresh at VIAFREI_API_URL with the site key`, async () => {
      const w = wire();
      const res = await run(route, req());
      expect(res.status).toBe(200);
      expect(w.refreshes).toEqual([{ url: `${API_BASE}${REFRESH_PATH}`, authorization: `Bearer ${KEY}` }]);
    });
  }
});
