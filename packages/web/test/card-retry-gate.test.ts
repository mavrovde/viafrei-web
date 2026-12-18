/**
 * Security review of #213: the motorway card asked again (`/fragment/motorway-card`) reads the page's reads again, so it
 * sits behind the same overload gate as the page (`overload/challenge.ts` `GATED_FRAGMENTS`): its asks count against
 * the client's share, and past it the answer is a plain 429 `no-store` with no body (no interim page; a script reads it;
 * owner 2026-12-17: a 503 before), or the 503 for a request with no client address.
 */
import { describe, expect, it } from "vitest";
import { DB_PAGE, DB_ROUTE, GATED_FRAGMENTS, OVER_SHARE_RETRY_AFTER_S, overloadGate, RETRY_AFTER_S, type OverloadDeps } from "../src/overload/challenge.js";
import { createPassBook } from "../src/overload/pass.js";
import { createClientTrip, TRIP_LIMIT, type ClientTrip } from "../src/overload/trip.js";
import { clientIp } from "../src/location/client-ip.js";
import { CARD_RETRY_ROUTE } from "../src/lib/motorway-retry.js";

const BROWSER = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";
const A = { "user-agent": BROWSER, "x-forwarded-for": "198.51.100.23" };
const B = { "user-agent": BROWSER, "x-forwarded-for": "198.51.100.77" };
const CARD = `${CARD_RETRY_ROUTE}?lang=de&road=A3&card=parking`;
const PAGE = "/de/autobahn/a3";


function deps(saturated = true, trip: ClientTrip = createClientTrip()): OverloadDeps {
  return {
    pressure: { saturated: () => Promise.resolve(saturated) },
    passes: createPassBook(),
    clientIp,
    trip,
  };
}
const gate = (d: OverloadDeps, path: string, h: Record<string, string>, method = "GET", route?: string): Promise<Response | null> => {
  const u = new URL(`http://shell${path}`);
  return overloadGate(new Request(u, { method, headers: h }), u, "n", d, undefined, route);
};
const status = async (d: OverloadDeps, path: string, h: Record<string, string>, method?: string, route?: string): Promise<number> => (await gate(d, path, h, method, route))?.status ?? 200;

describe("the card asked again is behind the page's overload gate", () => {
  it("is the one gated fragment, by its path", () => {
    expect([...GATED_FRAGMENTS]).toEqual([CARD_RETRY_ROUTE]);
  });

  it("nothing runs without the overload: served, nothing counted", async () => {
    const d = deps(false);
    for (let i = 0; i < 3 * TRIP_LIMIT; i++) expect(await gate(d, CARD, A)).toBeNull();
    expect(d.trip.counters().clients).toBe(0);
  });

  it("each ask counts against the client's share, as a page does: past it, the page is refused too", async () => {
    const d = deps();
    for (let i = 0; i < TRIP_LIMIT; i++) expect(await status(d, CARD, A), `ask ${i + 1}`).toBe(200);
    expect(await status(d, PAGE, A), "the page after the share was spent by asks").toBe(429);
    // another client is not touched
    expect(await status(d, CARD, B)).toBe(200);
  });

  it("past the share: a plain 429, no-store, noindex, Retry-After, no body and no interim page (owner 2026-12-17)", async () => {
    const d = deps();
    for (let i = 0; i < TRIP_LIMIT; i++) await gate(d, PAGE, A);
    for (const method of ["GET", "HEAD"]) {
      const r = await gate(d, CARD, A, method);
      expect(r?.status, method).toBe(429);
      expect(Object.fromEntries(r?.headers ?? []), method).toEqual({ "cache-control": "no-store", "x-robots-tag": "noindex", "retry-after": String(OVER_SHARE_RETRY_AFTER_S) });
      expect(await r?.text(), method).toBe("");
    }
    // the page itself still gets its interim page
    expect((await gate(d, PAGE, A))?.headers.get("content-type")).toContain("text/html");
  });

  it("without a client address there is no share of its own: the plain 503 with its Retry-After, as before", async () => {
    const d = deps();
    const none = { "user-agent": BROWSER };
    for (let i = 0; i < TRIP_LIMIT; i++) await gate(d, PAGE, none);
    const r = await gate(d, CARD, none);
    expect(r?.status).toBe(503);
    expect(Object.fromEntries(r?.headers ?? [])).toEqual({ "cache-control": "no-store", "x-robots-tag": "noindex", "retry-after": String(RETRY_AFTER_S) });
    expect(RETRY_AFTER_S, "the two Retry-Afters are two settings").not.toBe(OVER_SHARE_RETRY_AFTER_S);
  });

  it("a verified search engine is never refused it; a fragment that reads no page's reads is not gated", async () => {
    const d = deps();
    for (let i = 0; i < 3 * TRIP_LIMIT; i++) expect(await status(d, CARD, { ...A, "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", "x-vf-agent-class": "search" })).toBe(200);
    for (let i = 0; i < TRIP_LIMIT; i++) await gate(d, PAGE, A);
    expect(await status(d, "/fragment/motorway-fuel?road=A3&lang=de", A)).toBe(200);
    expect(await status(d, `${CARD_RETRY_ROUTE}x`, A)).toBe(200);
    expect(await status(d, CARD, A, "POST")).toBe(200);
  });
});

/**
 * Review of the gate's push: the router serves the card (and every page) under spellings the address test misses: a
 * trailing slash, a %-encoded letter, a doubled slash, a `/./` (probed on the built server: each is answered by
 * the card's route). The gate also reads the router's resolved pattern, so each spelling counts and is refused exactly
 * as the plain address is.
 */
describe("every spelling the router accepts is gated as the page or fragment it renders", () => {
  const ROAD_ROUTE = "/[lang]/autobahn/[road]/[...rest]";
  const Q = "?lang=de&road=A3&card=parking";
  const cardSpellings = ["/fragment/motorway-card/", "/fragment/motorway%2Dcard", "/fragment/%6Dotorway-card", "//fragment/motorway-card", "/fragment//motorway-card", "/fragment/./motorway-card"];
  const pageSpellings = ["/en/autobahn/a3/", "/en/%61utobahn/a3", "//en/autobahn/a3", "/en//autobahn/a3"];

  it("the address test alone misses them; the route pattern names them", () => {
    // (a `/./` the URL parser itself resolves: the address test reads it as the plain address)
    for (const p of cardSpellings.filter((x) => !x.includes("/./"))) expect(GATED_FRAGMENTS.has(new URL(`http://shell${p}`).pathname), p).toBe(false);
    for (const p of pageSpellings.slice(1)) expect(DB_PAGE.test(new URL(`http://shell${p}`).pathname), p).toBe(false);
    for (const r of ["/[lang]/place/[slug]", "/[lang]/station/[slug]", "/[lang]/station/[slug]/stop/[stop]", ROAD_ROUTE, "/[lang]/road/[...rest]", "/[lang]/state/[slug]", "/[lang]/charging/[slug]", "/[lang]/fuel/[slug]"]) expect(DB_ROUTE.test(r), r).toBe(true);
    for (const r of ["/[lang]/station", "/[lang]/autobahn", "/[lang]/fuel", "/[lang]/news", "/[lang]/404", "/fragment/motorway-fuel", "/[lang]/states"]) expect(DB_ROUTE.test(r), r).toBe(false);
  });

  it("a card spelling counts against the share and is refused with the plain 429, as the plain address is", async () => {
    for (const p of cardSpellings) {
      const d = deps();
      for (let i = 0; i < TRIP_LIMIT; i++) expect(await status(d, `${p}${Q}`, A, "GET", CARD_RETRY_ROUTE), `${p} ask ${i + 1}`).toBe(200);
      const r = await gate(d, `${p}${Q}`, A, "GET", CARD_RETRY_ROUTE);
      expect(r?.status, p).toBe(429);
      expect(r?.headers.get("cache-control"), p).toBe("no-store");
      expect(r?.headers.get("content-type"), p).toBeNull();
      expect(await r?.text(), p).toBe("");
      // and the share it spent is the one the plain address spends
      expect(await status(d, CARD, A), p).toBe(429);
    }
  });

  it("a page spelling is refused the interim page in its language, its asks counted as the page's", async () => {
    for (const p of pageSpellings) {
      const d = deps();
      for (let i = 0; i < TRIP_LIMIT; i++) expect(await status(d, p, A, "GET", ROAD_ROUTE), `${p} ask ${i + 1}`).toBe(200);
      const r = await gate(d, p, A, "GET", ROAD_ROUTE);
      expect(r?.status, p).toBe(429);
      expect(r?.headers.get("content-type"), p).toContain("text/html");
      expect(await r?.text(), p).toContain(`lang="en"`);
      expect(await status(d, PAGE, A), p).toBe(429);
    }
  });

  it("a route that is no gated page or fragment is not gated, whatever its address", async () => {
    const d = deps();
    for (let i = 0; i < TRIP_LIMIT; i++) await gate(d, PAGE, A);
    expect(await status(d, "/fragment/motorway-fuel?road=A3&lang=de", A, "GET", "/fragment/motorway-fuel")).toBe(200);
    expect(await status(d, "/de/news", A, "GET", "/[lang]/news")).toBe(200);
  });
});
