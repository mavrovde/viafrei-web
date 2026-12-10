/**
 * 2.4.6 P0 (prod 2026-10-28: Frankfurt and Hamburg Hbf answered 503 after 2 s, cold): a station page is never a 503
 * because a part of it is slow — one national rule, for every station:
 *  - the static part past the deadline (or a 5xx, a refused connection): the last copy this shell was sent for the
 *    address; else, when the held station list names the slug, its loading frame named from the list (`noindex`), with
 *    the live part and the cards as they came; else (no list held, a slug the list does not name) the 503 as before —
 *    the shell cannot vouch for a slug the digest has not named;
 *  - an answer that is not the page (another shape, a 4xx) is never dressed as loading;
 *  - the list rides as a third column of `/internal/station/list`, and an old two-column list still parses.
 * The page's script that fills a loading part in place is proven in a real browser (`e2e/station-246.e2e.ts`).
 */
import { describe, expect, it } from "vitest";
import { all, text } from "@viafrei/design/testing";
import { stationPageLoading } from "../src/lib/station-live.js";
import { stationHeadOf } from "../src/lib/station-head.js";
import { REFRESH_JS } from "../src/lib/card-refresh.js";
import { t } from "../src/i18n/index.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { askAgain, RETRY_WAITS_MS } from "../src/lib/fragment-retry.js";





describe("a slow static part is never a 503 for a station the shell can vouch for", () => {





  it("the loading frame in every language: the name, the error sentence shown (no script), the loading one held for the script", () => {
    for (const lang of LIVE_LANGS) {
      const html = stationPageLoading(lang, "Köln <Hbf>");
      expect(stationHeadOf(html).name, lang).toBe("Köln <Hbf>");
      const ps = all(html, "p.stpage__note");
      expect(ps.map((p) => [text(p), p.attrs.hidden !== undefined]), lang).toEqual([[t(lang, "tile.errorNote"), false], [t(lang, "tile.loading"), true]]);
    }
  });

});

describe("the page's script fills a loading part from the page itself", () => {
  it("asks the page's own address, a station page's three parts only, three tries, then the error sentence", () => {
    expect(REFRESH_JS).toContain('var PARTS = ["station", "station-live", "place-cards"];');
    // #1224: the one ask-again of a part that did not answer, shared with the place island and the filler
    expect(REFRESH_JS).toContain(`var FILL_WAITS = ${JSON.stringify(RETRY_WAITS_MS)};`);
    expect(REFRESH_JS).toContain(`var askAgain = ${askAgain.toString()};`);
    expect(REFRESH_JS).toContain("askAgain(window, askPage, function (left) { return left !== 0; }, FILL_WAITS, true)");
    expect(REFRESH_JS).toContain("fetch(location.pathname + location.search,");
    // 2.4.6 review: marked, so the edge's access log (`$vf_visit`) does not count a re-ask as a page view (the case below)
    expect(REFRESH_JS).toContain('headers: { accept: "text/html", "x-vf-fill": "1" }');
    // #1188: and the around block of every object page (`AroundBlock`'s `#vf-around`)
    expect(REFRESH_JS).toContain('if (!document.getElementById("station") && !document.getElementById("vf-around")) return [];');
    // a live part already in place is kept when the static part arrives around it
    expect(REFRESH_JS).toContain('if (inner) inner.replaceWith(held);');
    // the newly placed cards are scheduled for their refreshes, and the cards' own scripts hear of them
    expect(REFRESH_JS).toContain('document.dispatchEvent(new CustomEvent("vf:swapped"))');
  });
  // cross-repo(viafrei-infra): the edge's access log is viafrei-infra's configuration
  it.skip("the edge's access log does not count a request marked x-vf-fill as a page view (2.4.6 review)", () => {});
});
