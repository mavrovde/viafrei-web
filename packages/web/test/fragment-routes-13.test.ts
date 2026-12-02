/**
 * The fragment routes' wiring to viafrei-api (viafrei-web#13): each route reads its env and, behind its
 * `WEB_API_SOURCES` group (the example fuel cards behind `VIAFREI_API_URL` alone), asks the API through the site's
 * shared cache; off, it asks the digest as before. The blocks themselves are tested in their own files; here only who
 * is asked, through a stubbed fetch (the API's answers from the recorded mock, the digest refused).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as exampleFuelGet, ALL as exampleFuelAll } from "../src/pages/fragment/example-fuel.js";
import { GET as placeFuelGet } from "../src/pages/fragment/place-fuel.js";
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
