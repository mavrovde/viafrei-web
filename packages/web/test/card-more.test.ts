/**
 * #1061: the public card fragment route `/fragment/more` — a malformed request is 400, a bad `from` is the start, a
 * 409 (the summary version moved) passes through so the pager restarts, a body that is not a card list is 502, and
 * every answer is noindex; the pager script is the minified one and keeps its hooks.
 */
import { describe, expect, it } from "vitest";
import { CARD_MORE_HEADERS, cardMoreRoute, cardPagerScript, carriesPager, motorwayMoreAskOf, placeOpenOf } from "../src/lib/card-more.js";
import { createApiCache } from "../src/api/cache.js";
import { API_BASE, createApiMock } from "./api-mock.js";
import { INLINE_SCRIPTS } from "../src/lib/inline-scripts.js";
import { SETTINGS } from "../src/lib/settings.js";

const q = (s: string): URLSearchParams => new URLSearchParams(s);
const api = () => ({ cache: createApiCache({ baseUrl: API_BASE, fetchImpl: createApiMock({ fields: "all" }).fetch, env: {} }), timeoutMs: 1000 });

describe("the card fragment route (#1061; rows #14 and #21 on viafrei-api)", () => {
  it("a place card's page, or a motorway step without its list's length, is no request (400, no-store, noindex)", async () => {
    for (const bad of ["road=A7&card=roadworks&lang=de&from=13", "place=koeln&card=neighbours&lang=de&from=13", "place=koeln&card=fuel&lang=de", "card=roads&lang=de"]) {
      const r = await cardMoreRoute(new Request(`https://viafrei.de/fragment/more?${bad}`), api());
      expect([r.status, r.headers.get("cache-control"), r.headers.get("x-robots-tag")], bad).toEqual([400, "no-store", "noindex, nofollow"]);
    }
    expect(CARD_MORE_HEADERS["Cache-Control"]).toBe("no-store");
  });

  it("a place page's no-script ?<card>=N is the digest's open=<card>:<N>; ?roads=1, a value or a card it does not know are nothing", () => {
    expect(placeOpenOf(q("roads=2"))).toBe("roads:2");
    expect(placeOpenOf(q("neighbours=12"))).toBe("neighbours:12");
    for (const x of ["roads=1", "roads=x", "roads=100", "roadworks=2", "fuel=2", ""]) expect(placeOpenOf(q(x)), x).toBeNull();
  });

  it("the pager script: the minified text, called with its reload wait (WEB_PAGER_RELOAD_MS); a page carries it only with a pager fold", () => {
    expect(cardPagerScript()).toBe(`(${INLINE_SCRIPTS.pager})({"reload":${String(SETTINGS.pagerReloadMs)}});`);
    for (const x of ["data-more", "toggle", "vf-pager-live", "aria-live", "focus", "location.reload"]) expect(INLINE_SCRIPTS.pager, x).toContain(x);
    expect(carriesPager('<details class="pcard__more pager" data-more="/x">')).toBe(true);
    expect(carriesPager('<details class="pcard__more">')).toBe(false);
  });

  it("#1061 a motorway step: the card, the road, the exit, the list's length and a row one past a whole page; anything else is no request", () => {
    expect(motorwayMoreAskOf(q("card=parking&lang=de&road=A7&n=53&from=13"))).toEqual({ lang: "de", road: "A7", exit: null, kind: "parking", n: 53, from: 13 });
    expect(motorwayMoreAskOf(q("card=roadworks&lang=en&road=A3&exit=exit-115-passau-nord&n=30&from=25"))).toMatchObject({ exit: "exit-115-passau-nord", from: 25 });
    for (const bad of [
      "card=parking&lang=de&road=A7&n=53&from=1",
      "card=parking&lang=de&road=A7&n=53&from=14",
      "card=parking&lang=de&road=A7&n=12&from=13",
      "card=parking&lang=de&road=A7&from=13",
      "card=parking&lang=xx&road=A7&n=53&from=13",
      "card=parking&lang=de&road=a7&n=53&from=13",
      "card=parking&lang=de&road=A7&exit=junk&n=53&from=13",
      "card=neighbours&lang=de&road=A7&n=53&from=13",
    ])
      expect(motorwayMoreAskOf(q(bad)), bad).toBeNull();
  });

  it("#1061 a motorway step for a list whose length changed is a 409 (the script reloads); a card the page holds no list of a 404; both no-store, noindex", async () => {
    const changed = await cardMoreRoute(new Request("https://viafrei.de/fragment/more?card=crossings&lang=de&road=A3&n=9999&from=13"), api());
    expect([changed.status, changed.headers.get("cache-control"), changed.headers.get("x-robots-tag")]).toEqual([409, "no-store", "noindex, nofollow"]);
    const none = await cardMoreRoute(new Request("https://viafrei.de/fragment/more?card=fuel&lang=de&road=A3&n=20&from=13"), api());
    expect([none.status, none.headers.get("cache-control")]).toEqual([404, "no-store"]);
  });

  it("web 0.12.11: a motorway step reads the whole list (the API's largest page), never the road page's one read of 0.12.8's size", async () => {
    const m = createApiMock({ fields: "all" });
    await cardMoreRoute(new Request("https://viafrei.de/fragment/more?card=jams&lang=uk&road=A3&n=9999&from=13"), { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), timeoutMs: 1000 });
    const asked = m.calls.filter((c) => c.operationId === "getMotorwayConditions").map((c) => [c.url.searchParams.get("limit"), c.url.searchParams.get("lang")]);
    expect(asked[0]).toEqual(["100", "uk"]);
  });
});
