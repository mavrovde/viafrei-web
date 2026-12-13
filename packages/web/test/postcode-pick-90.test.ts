/**
 * viafrei-web#90: the address a listed postcode links to (`/<lang>?at=plz:<code>`) resolves on today's pages. The
 * home's scope takes it as a place key (`placeScopeOf`, `isAddressableKey`); the cards' route resolves it through the
 * API (`place-pick-103.test.ts`).
 */
import { describe, expect, it } from "vitest";
import { placeScopeOf } from "../src/lib/place-scope.js";

describe("viafrei-web#90: ?at=plz:<code> resolves", () => {
  it("the home's scope takes the search's postcode link as its place", () => {
    const href = new URL("/en?at=plz:10115", "https://site.test");
    expect(placeScopeOf(href.searchParams)).toEqual({ kind: "at", at: "plz:10115" });
  });
  // the cards' route for a postcode key (its point, its cards, 404 for an unknown code) is the API's since
  // viafrei-web#103: `place-pick-103.test.ts` AC 1 and AC 3
});
