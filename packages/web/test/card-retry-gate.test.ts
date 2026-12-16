/**
 * Security review of #213: the motorway card asked again (`/fragment/motorway-card`) reads the page's reads again, so it
 * sits behind the same overload gate as the page (`overload/challenge.ts` `GATED_FRAGMENTS`): its asks count against
 * the client's share, and past it the answer is a plain 503 `no-store` with no body (no interim page; a script reads it).
 */
import { describe, expect, it } from "vitest";
import { GATED_FRAGMENTS, overloadGate, RETRY_AFTER_S, type OverloadDeps } from "../src/overload/challenge.js";
import { createCrawlerVerifier, type RangeFetch, type Resolver } from "../src/overload/crawler-verify.js";
import { createPassBook } from "../src/overload/pass.js";
import { createClientTrip, TRIP_LIMIT, type ClientTrip } from "../src/overload/trip.js";
import { clientIp } from "../src/location/client-ip.js";
import { CARD_RETRY_ROUTE } from "../src/lib/motorway-retry.js";

const BROWSER = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";
const A = { "user-agent": BROWSER, "x-forwarded-for": "198.51.100.23" };
const B = { "user-agent": BROWSER, "x-forwarded-for": "198.51.100.77" };
const CARD = `${CARD_RETRY_ROUTE}?lang=de&road=A3&card=parking`;
const PAGE = "/de/autobahn/a3";

const nf = (): Error => Object.assign(new Error("not found"), { code: "ENOTFOUND" });
const nobody: Resolver = { reverse: () => Promise.reject(nf()), lookup: () => Promise.reject(nf()) };
const noRanges: RangeFetch = () => Promise.reject(new Error("no network in a test"));

function deps(saturated = true, trip: ClientTrip = createClientTrip()): OverloadDeps {
  return {
    pressure: { saturated: () => Promise.resolve(saturated) },
    passes: createPassBook(),
    crawlers: createCrawlerVerifier({ resolver: nobody, fetchRanges: noRanges }),
    clientIp,
    trip,
  };
}
const gate = (d: OverloadDeps, path: string, h: Record<string, string>, method = "GET"): Promise<Response | null> => {
  const u = new URL(`http://shell${path}`);
  return overloadGate(new Request(u, { method, headers: h }), u, "n", d);
};
const status = async (d: OverloadDeps, path: string, h: Record<string, string>, method?: string): Promise<number> => (await gate(d, path, h, method))?.status ?? 200;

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
    expect(await status(d, PAGE, A), "the page after the share was spent by asks").toBe(503);
    // another client is not touched
    expect(await status(d, CARD, B)).toBe(200);
  });

  it("past the share: a plain 503, no-store, noindex, Retry-After, no body and no interim page", async () => {
    const d = deps();
    for (let i = 0; i < TRIP_LIMIT; i++) await gate(d, PAGE, A);
    for (const method of ["GET", "HEAD"]) {
      const r = await gate(d, CARD, A, method);
      expect(r?.status, method).toBe(503);
      expect(Object.fromEntries(r?.headers ?? []), method).toEqual({ "cache-control": "no-store", "x-robots-tag": "noindex", "retry-after": String(RETRY_AFTER_S) });
      expect(await r?.text(), method).toBe("");
    }
    // the page itself still gets its interim page
    expect((await gate(d, PAGE, A))?.headers.get("content-type")).toContain("text/html");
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
