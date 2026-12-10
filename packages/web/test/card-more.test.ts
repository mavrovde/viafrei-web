/**
 * #1061: the public card fragment route `/fragment/more` — a malformed request is 400, a bad `from` is the start, a
 * 409 (the summary version moved) passes through so the pager restarts, a body that is not a card list is 502, and
 * every answer is noindex; the pager script is the minified one and keeps its hooks.
 */
import { describe, expect, it } from "vitest";
import { CARD_MORE_HEADERS, cardMoreRoute, cardPagerScript, carriesPager, placeOpenOf } from "../src/lib/card-more.js";
import { createApiCache } from "../src/api/cache.js";
import { API_BASE, createApiMock } from "./api-mock.js";
import { INLINE_SCRIPTS } from "../src/lib/inline-scripts.js";
import { motorwayChoice } from "../src/lib/motorway.js";

const q = (s: string): URLSearchParams => new URLSearchParams(s);
const api = () => ({ cache: createApiCache({ baseUrl: API_BASE, fetchImpl: createApiMock({ fields: "all" }).fetch, env: {} }), timeoutMs: 1000 });

describe("the card fragment route (#1061; rows #14 and #21 on viafrei-api)", () => {
  it("no API page carries a card's pager fold: a card's or a motorway's page is no request (400, no-store, noindex), nothing read", async () => {
    for (const bad of ["road=A7&card=roadworks&lang=de&from=13", "place=koeln&card=neighbours&lang=de&from=13", "place=koeln&card=fuel&lang=de", "card=roads&lang=de"]) {
      const r = await cardMoreRoute(new Request(`https://viafrei.de/fragment/more?${bad}`), api());
      expect([r.status, r.headers.get("cache-control"), r.headers.get("x-robots-tag")], bad).toEqual([400, "no-store", "noindex, nofollow"]);
    }
    expect(CARD_MORE_HEADERS["Cache-Control"]).toBe("no-store");
  });

  it("the no-script ?<card>=N reaches the digest as a choice; ?roadworks=1 and other values do not", () => {
    expect(motorwayChoice(q("roadworks=2"))).toContain("roadworks=2");
    expect(motorwayChoice(q("roadworks=1"))).not.toContain("roadworks");
    expect(motorwayChoice(q("roadworks=x"))).not.toContain("roadworks");
  });

  it("a place page's no-script ?<card>=N is the digest's open=<card>:<N>; ?roads=1, a value or a card it does not know are nothing", () => {
    expect(placeOpenOf(q("roads=2"))).toBe("roads:2");
    expect(placeOpenOf(q("neighbours=12"))).toBe("neighbours:12");
    for (const x of ["roads=1", "roads=x", "roads=100", "roadworks=2", "fuel=2", ""]) expect(placeOpenOf(q(x)), x).toBeNull();
  });

  it("the pager script: the minified text, called with nothing; a page carries it only with a pager fold", () => {
    expect(cardPagerScript()).toBe(`(${INLINE_SCRIPTS.pager})();`);
    for (const x of ["data-more", "toggle", "vf-pager-live", "aria-live", "focus", "location.reload"]) expect(INLINE_SCRIPTS.pager, x).toContain(x);
    expect(carriesPager('<details class="pcard__more pager" data-more="/x">')).toBe(true);
    expect(carriesPager('<details class="pcard__more">')).toBe(false);
  });
});
