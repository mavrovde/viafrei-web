/**
 * Behavioural: the real `onRequest` hands the gate the router's resolved pattern (`context.routePattern`), so a spelling
 * of the card's address the router accepts (a trailing slash, a %-encoded letter, a doubled slash) is counted and
 * refused as the plain address is. The API is a stub (`fetch`) that says "saturated"; nothing leaves the test.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CARD_RETRY_ROUTE } from "../src/lib/motorway-retry.js";
import { TRIP_LIMIT } from "../src/overload/trip.js";

vi.mock("astro:middleware", () => ({ defineMiddleware: <T>(f: T): T => f }));

type Mw = (context: unknown, next: () => Promise<Response>) => Promise<Response>;
const BROWSER = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

beforeEach(() => {
  vi.stubGlobal("fetch", (url: string) => Promise.resolve(new Response(JSON.stringify(url.endsWith("/v1/pressure") ? { data: { state: "saturated" } } : { data: [] }), { status: 200, headers: { "content-type": "application/json" } })));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the middleware gates by the router's resolved pattern", () => {
  it("a card spelling the router accepts spends the client's share and is then refused, never rendered", async () => {
    const { onRequest } = (await import("../src/middleware.js")) as unknown as { onRequest: Mw };
    let n = 20;
    for (const spelling of ["/fragment/motorway-card/", "/fragment/motorway%2Dcard", "//fragment/motorway-card"]) {
      n += 1;
      const url = new URL(`http://127.0.0.1${spelling}?lang=de&road=A3&card=parking`);
      const headers = { "user-agent": BROWSER, "x-forwarded-for": `198.51.100.${String(n)}` };
      let rendered = 0;
      const next = (): Promise<Response> => ((rendered += 1), Promise.resolve(new Response("<section></section>", { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } })));
      const ask = (): Promise<Response> => onRequest({ request: new Request(url, { headers }), url, locals: {}, routePattern: CARD_RETRY_ROUTE }, next);
      for (let i = 0; i < TRIP_LIMIT; i++) expect((await ask()).status, `${spelling} ask ${String(i + 1)}`).toBe(200);
      const r = await ask();
      expect(r.status, spelling).toBe(503);
      expect(await r.text(), spelling).toBe("");
      expect(rendered, spelling).toBe(TRIP_LIMIT);
    }
  });
});
