/**
 * viafrei-web#90: the address a listed postcode links to (`/<lang>?at=plz:<code>`) resolves on today's pages. The
 * home's scope takes it as a place key (`placeScopeOf`, `isAddressableKey`); the cards' route (`POST /fragment/place`)
 * keeps the key for the cards and asks the digest for the point it stands for (`/internal/place/key?pick=plz:<code>`),
 * as #1088 resolves a postcode picked in the sheet. A postcode the digest does not know is a 404, never another place.
 *
 * FIXTURE: SYNTHETIC digest answers (the point fragment and a card frame).
 */
import { describe, expect, it } from "vitest";
import { placeRoute } from "../src/lib/fragment-route.js";
import { placeScopeOf } from "../src/lib/place-scope.js";
import { resetSlugKeys } from "../src/lib/place.js";
import type { FetchLike } from "../src/lib/tiles.js";

const HTML = { get: (n: string) => (n === "content-type" ? "text/html; charset=utf-8" : null) };
/** A digest that knows postcode 10115 at one point and renders a card frame for any key. */
const digest =
  (asked: string[]): FetchLike =>
  (url) => {
    asked.push(url);
    const pick = /\/internal\/place\/key\?pick=([^&]+)$/.exec(url);
    if (pick !== null) {
      const known = decodeURIComponent(pick[1]!) === "plz:10115";
      return Promise.resolve({ status: known ? 200 : 404, headers: HTML, text: () => Promise.resolve(known ? '<p class="place-key">pt:52.5323,13.3846</p>' : "") });
    }
    return Promise.resolve({
      status: 200,
      headers: { get: (n: string) => ({ "content-type": "text/html; charset=utf-8", "place-key": "plz:10115", "place-label": encodeURIComponent("10115 Berlin"), "place-point": "0" })[n] ?? null },
      text: () => Promise.resolve('<section class="place" id="place-cards"><h2>10115 Berlin</h2></section>'),
    });
  };
const post = (at: string): Request => new Request("http://shell/fragment/place", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ at, lang: "en" }) });

describe("viafrei-web#90: ?at=plz:<code> resolves", () => {
  it("the home's scope takes the search's postcode link as its place", () => {
    const href = new URL("/en?at=plz:10115", "https://site.test");
    expect(placeScopeOf(href.searchParams)).toEqual({ kind: "at", at: "plz:10115" });
  });

  it("the cards' route asks the digest for the postcode's point and renders the cards for the postcode key", async () => {
    resetSlugKeys();
    const asked: string[] = [];
    const res = await placeRoute(post("plz:10115"), { baseUrl: "http://digest", timeoutMs: 500, fetchImpl: digest(asked) });
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("10115 Berlin");
    expect(asked[0]).toBe("http://digest/internal/place/key?pick=plz%3A10115");
    expect(asked.slice(1).some((u) => u.includes("plz%3A10115"))).toBe(true);
  });

  it("a postcode the digest does not know is a 404", async () => {
    resetSlugKeys();
    const res = await placeRoute(post("plz:99998"), { baseUrl: "http://digest", timeoutMs: 500, fetchImpl: digest([]) });
    expect(res.status).toBe(404);
  });
});
