/**
 * #1084, the shell's half: a station page asks the digest for the place cards of the station's position
 * (the station's around read, `fuelRows=0` as a city page asks its cards) in parallel with the station's page and
 * live part, under the same deadline; the answer is taken only in the place cards' shape; a station with no cards is no
 * block, and a slow, failed or malformed answer is the block's error state in the page's language — never a slow page,
 * never a missing station. One card refreshes in place through `/fragment/card?station=<slug>&area=1&card=<id>`.
 */
import { describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { areaError } from "../src/lib/object-area.js";
import { cardRefreshAsk } from "../src/lib/card-refresh.js";
import { readFileSync } from "node:fs";
import { t } from "../src/i18n/index.js";
import { LIVE_LANGS } from "../src/site/pages.js";



describe("#1084: the place cards of a station's position, in the shell", () => {






  it("the error state in every language: the cards' frame, the one sentence, no figure, no card", () => {
    for (const lang of LIVE_LANGS) {
      const html = areaError(lang);
      expect(first(html, "section#place-cards")!.attrs.class, lang).toBe("place is-error");
      expect(text(first(html, "p.place__none")!), lang).toBe(t(lang, "tile.errorNote"));
      expect(all(html, "article, .credit, a"), lang).toHaveLength(0);
    }
  });


});

describe("#1084: one place card of a station page refreshed in place, from viafrei-api (row #26)", () => {
  const q = (s: string): URLSearchParams => new URLSearchParams(s);

  it("is the station's area card; an expanded card's pages are taken", () => {
    expect(cardRefreshAsk(q("station=koeln-hbf&area=1&card=neighbours&lang=de"))).toEqual({ origin: { station: "koeln-hbf", area: true }, card: "neighbours", lang: "de", params: new URLSearchParams() });
    expect(cardRefreshAsk(q("station=koeln-hbf&area=1&card=stations&lang=bg&pages=3"))?.card).toBe("stations");
  });

  it("#1109: the station's full charging card keeps its filter on a refresh; no other card carries it", () => {
    expect(cardRefreshAsk(q("station=koeln-hbf&area=1&card=charging&lang=de&ev_op=ladenetz"))?.params.toString()).toBe("ev_op=ladenetz");
    expect(cardRefreshAsk(q("station=koeln-hbf&area=1&card=roads&lang=de&ev_op=ladenetz"))?.params.toString()).toBe("");
  });

  it("refuses the fuel card, an unknown card, a bad language or pages, a place beside the station, and any other area word", () => {
    for (const s of [
      "station=koeln-hbf&area=1&card=fuel&lang=de",
      "station=koeln-hbf&area=1&card=bogus&lang=de",
      "station=koeln-hbf&area=1&card=roads&lang=xx",
      "station=koeln-hbf&area=1&card=roads&lang=de&pages=0",
      "station=koeln-hbf&area=1&card=roads&lang=de&place=koeln",
      "station=Koeln-Hbf&area=1&card=roads&lang=de",
      "station=koeln-hbf&area=2&card=board&lang=de",
    ])
      expect(cardRefreshAsk(q(s)), s).toBeNull();
    // a live card of the station is its own ask, as before
    expect(cardRefreshAsk(q("station=koeln-hbf&card=board&lang=de"))?.origin).toEqual({ station: "koeln-hbf" });
  });
});

describe("2.5.2 review: a station's area card waits a tile's deadline, never the place page's", () => {
  it("/fragment/card reads the API under WEB_TILE_TIMEOUT_MS, not WEB_PLACE_TIMEOUT_MS", () => {
    const route = readFileSync(new URL("../src/pages/fragment/card.ts", import.meta.url), "utf8");
    expect(route).toContain("cardRefreshRoute(request, { cache: siteApiCache(env.apiUrl), towns: sitemapApiCache(env.apiUrl), timeoutMs: env.tileTimeoutMs })");
    expect(route).not.toMatch(/placeTimeoutMs/u);
  });
});

