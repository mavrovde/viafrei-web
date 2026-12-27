/**
 * #1114 (2.5.8, plan §9.4): the place's and the station's Ampel (with its map) refresh in place through the shell's
 * card route, like a card — and, having no pages, never with `pages`. The Ampel stays a region (a card is an article,
 * and several readers count the articles), so the route's shape check and the script's selectors take a `.pcard[data-card]`
 * of either. Each case names the mutant it was proved red against.
 */
import { describe, expect, it } from "vitest";
import { REFRESH_SOURCE } from "./script-source.js";
import { cardRefreshAsk, cardRefreshRoute } from "../src/lib/card-refresh.js";
import { createApiCache } from "../src/api/cache.js";
import { API_BASE, createApiMock } from "./api-mock.js";

const q = (s: string): URLSearchParams => new URLSearchParams(s);
const api = () => ({ cache: createApiCache({ baseUrl: API_BASE, fetchImpl: createApiMock({ fields: "all" }).fetch, env: {} }), timeoutMs: 2000 });

describe("#1114: the Ampel's refresh through the shell", () => {
  // mutant M-R1: the Ampel left out of the cards a refresh may ask for
  it("a place's and a station's Ampel are cards a refresh may ask for", () => {
    expect(cardRefreshAsk(q("place=koeln&card=ampel&lang=de"))).toEqual({ origin: { place: "koeln" }, card: "ampel", lang: "de", params: new URLSearchParams() });
    expect(cardRefreshAsk(q("station=koeln-hbf&area=1&card=ampel&lang=en"))?.origin).toEqual({ station: "koeln-hbf", area: true });
  });
  it("never with pages, never as a station's live card", () => {
    expect(cardRefreshAsk(q("place=koeln&card=ampel&lang=de&pages=2"))).toBeNull();
    expect(cardRefreshAsk(q("station=koeln-hbf&area=1&card=ampel&lang=de&pages=2"))).toBeNull();
    expect(cardRefreshAsk(q("station=koeln-hbf&card=ampel&lang=de"))).toBeNull();
  });
  // mutant M-R6: the route's cut left at `<article` (every Ampel refresh a 502)
  it("the Ampel's region is cut whole from the page, with its hooks", async () => {
    const r = await cardRefreshRoute(new Request("https://viafrei.de/fragment/card?place=koeln&card=ampel&lang=de"), api());
    expect(r.status).toBe(200);
    const body = await r.text();
    expect(body).toMatch(/^<div role="region" class="pcard [^"]*" id="place-ampel" aria-labelledby="pampel-h" data-card="\/fragment\/card\?place=koeln&amp;card=ampel&amp;lang=de" data-refresh="120" /u);
    expect(body).toContain('<a class="pcard__refresh" href="/de/place/koeln#place-ampel"');
    expect(body.endsWith("</div>")).toBe(true);
    expect(body.match(/<div\b/gu)?.length).toBe(body.match(/<\/div>/gu)?.length);
  });
  // mutant M-R7: the script's selectors left at `article.pcard[data-card]` (the Ampel never planned nor clicked)
  it("the script plans, clicks and resumes every .pcard[data-card], not the articles alone", () => {
    expect(REFRESH_SOURCE).toContain('document.querySelectorAll<HTMLElement>(".pcard[data-card]")');
    expect(REFRESH_SOURCE.match(/of cards\(\)/gu)).toHaveLength(2);
    expect(REFRESH_SOURCE).toContain('hit(e, ".pcard__refresh")?.closest<HTMLElement>(".pcard[data-card]")');
  });
});
