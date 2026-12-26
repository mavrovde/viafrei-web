/**
 * #939: the shell's half of a card refreshed in place.
 *  - `/fragment/card` re-reads viafrei-api for one card (row #13 of the move off the digest), answers an unchanged card
 *    (its hash) a 304 with no body, and every answer is `noindex` and revalidated (C1); a malformed request is a 400
 *    and reads nothing; the fuel card is never one (B2, #1065);
 *  - the script holds NO cadence of its own (A2: the cadences are `lib/card-hooks.ts`'s table, carried as `data-refresh`), and
 *    keeps the behaviours the issue names: hidden tab, back-off, failure line, expansion, aria-live, no focus move;
 *  - `card_refresh` (card, manual|auto, changed|unchanged) is in the consented event list (C4).
 */
import { describe, expect, it } from "vitest";
import { CARD_REFRESH_HEADERS, REFRESH_JS, cardEtagOf, cardRefreshRoute, cardRefreshScript, carriesRefresh, validatorOf } from "../src/lib/card-refresh.js";
import { articleOf, placeRefreshSeconds, STATION_REFRESH_SECONDS, withRefreshHooks } from "../src/lib/card-hooks.js";
import { slugCardsFromApi } from "../src/lib/place-api.js";
import { createApiCache } from "../src/api/cache.js";
import type { ApiFetch } from "../src/api/client.js";
import { API_BASE, createApiMock, problem } from "./api-mock.js";
import { INLINE_SCRIPTS } from "../src/lib/inline-scripts.js";
import { cardRefreshEvent } from "../src/analytics/listener.js";
import { SETTINGS } from "../src/lib/settings.js";

const NOW = new Date("2026-12-01T18:45:00Z");
/** viafrei-api over the mock; another status answers every read with that problem. */
function api(status = 200) {
  const m = createApiMock({ fields: "all" });
  const fetchImpl: ApiFetch = (url, init) => (status === 200 ? m.fetch(url, init) : Promise.resolve({ status, headers: { get: () => null }, json: () => Promise.resolve(problem(status, "x").body) }));
  return { m, o: { cache: createApiCache({ baseUrl: API_BASE, fetchImpl, env: {} }), timeoutMs: 2000, now: () => NOW } };
}
const req = (qs: string, h: Record<string, string> = {}): Request => new Request(`https://viafrei.de/fragment/card?${qs}`, { headers: h });

describe("#939, row #13: the card route re-reads viafrei-api", () => {
  it("a place's card: the article its page renders, with its hooks, its hash as the ETag, revalidated and never indexed", async () => {
    const { o } = api();
    const page = await slugCardsFromApi("de", "koeln", o);
    const r = await cardRefreshRoute(req("place=koeln&card=stations&lang=de"), o);
    expect(r.status).toBe(200);
    const body = await r.text();
    expect(body).toBe(page.kind === "place" ? articleOf(page.place.html, "pcard-stations") : null);
    expect(body).toMatch(/^<article class="pcard [^"]*" id="pcard-stations" aria-labelledby="pcard-stations-t" data-card="\/fragment\/card\?place=koeln&amp;card=stations&amp;lang=de" data-refresh="60" /u);
    expect(r.headers.get("etag")).toBe(cardEtagOf(body));
    expect(r.headers.get("cache-control")).toBe(CARD_REFRESH_HEADERS["Cache-Control"]);
    expect(r.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(r.headers.get("x-fragment-as-of")).toBe(NOW.toISOString());
  });

  it("B1: an unchanged card is a 304 with no body, a validator weakened by the edge too; another validator a full 200", async () => {
    const { o } = api();
    const etag = (await cardRefreshRoute(req("place=koeln&card=roads&lang=de"), o)).headers.get("etag") ?? "";
    for (const v of [etag, `W/${etag}`]) {
      const r = await cardRefreshRoute(req("place=koeln&card=roads&lang=de", { "if-none-match": v }), o);
      expect([r.status, r.headers.get("content-type"), await r.text()], v).toEqual([304, null, ""]);
    }
    expect((await cardRefreshRoute(req("place=koeln&card=roads&lang=de", { "if-none-match": `"cd-${"a".repeat(24)}"` }), o)).status).toBe(200);
    expect(validatorOf('"anything"')).toBeNull();
  });

  it("refuses a malformed request before any read: the fuel card, an unknown card, a bad place, language or pages", async () => {
    const { m, o } = api();
    for (const bad of ["place=koeln&card=fuel&lang=de", "place=koeln&card=zzz&lang=de", "place=Köln&card=stations&lang=de", "place=koeln&card=stations&lang=xx", "place=koeln&card=stations&lang=de&pages=0", "station=koeln-hbf&card=parking&lang=de", "station=koeln-hbf&area=1&card=board&lang=de", "station=koeln-hbf&card=board&lang=de&pages=2", "card=stations&lang=de"]) {
      const r = await cardRefreshRoute(req(bad), o);
      expect([r.status, r.headers.get("cache-control")], bad).toEqual([400, "no-store"]);
    }
    expect(m.calls).toEqual([]);
  });

  it("a station's live card keeps the board's choices; a card of its position is the area's", async () => {
    const { m, o } = api();
    const board = await cardRefreshRoute(req("station=koeln-hbf&card=board&lang=en&platform=2&access=1"), o);
    expect(board.status).toBe(200);
    expect(await board.text()).toMatch(/^<article [^>]*id="pcard-station-board"[^>]* data-card="\/fragment\/card\?station=koeln-hbf&amp;platform=2&amp;stepfree=1&amp;access=1&amp;card=board&amp;lang=en" data-refresh="60" /u);
    expect(m.calls.some((c) => c.operationId === "listStationDepartures" && c.url.searchParams.get("platform") === "2")).toBe(true);
    const area = await cardRefreshRoute(req("station=koeln-hbf&area=1&card=parking&lang=de"), o);
    expect(await area.text()).toMatch(/^<article [^>]*id="pcard-parking"[^>]* data-card="\/fragment\/card\?station=koeln-hbf&amp;area=1&amp;card=parking&amp;lang=de" data-refresh="300" /u);
  });

  it("a card the page no longer shows, an unknown place or station is a 404; a failed read a 502 — none kept", async () => {
    const { o } = api();
    for (const q of ["place=nirgendwo&card=stations&lang=de", "station=nirgendwo-hbf&card=board&lang=de"]) {
      const m = createApiMock({ fields: "all", respond: { getPlaceOverview: () => problem(404, "not_found"), getStationPage: () => problem(404, "not_found") } });
      const r = await cardRefreshRoute(req(q), { ...o, cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }) });
      expect([r.status, r.headers.get("cache-control")], q).toEqual([404, "no-store"]);
    }
    // a station that is gone (the API's 410) shows no card either
    const g = createApiMock({ fields: "all", respond: { getStationPage: () => problem(410, "gone") } });
    const gone = await cardRefreshRoute(req("station=koeln-hbf&card=board&lang=de"), { ...o, cache: createApiCache({ baseUrl: API_BASE, fetchImpl: g.fetch, env: {} }) });
    expect([gone.status, gone.headers.get("cache-control")]).toEqual([404, "no-store"]);
    const failed = await cardRefreshRoute(req("place=koeln&card=stations&lang=de"), api(503).o);
    expect([failed.status, failed.headers.get("cache-control")]).toEqual([502, "no-store"]);
  });

  it("the hooks: every card of the cadence table but the fuel card, its ↻ a real link to the page at the card", () => {
    const html = '<article class="pcard pcard--info" id="pcard-fuel" aria-labelledby="x"><header class="pcard__head"><h3>F</h3></header></article><article class="pcard pcard--info" id="pcard-lorry" aria-labelledby="y"><header class="pcard__head"><h3>L</h3></header><p>x</p></article>';
    const out = withRefreshHooks("de", html, { place: "koeln" });
    expect(out).toContain('<article class="pcard pcard--info" id="pcard-fuel"');
    expect(out).toContain('<article class="pcard pcard--info" id="pcard-lorry" aria-labelledby="y" data-card="/fragment/card?place=koeln&amp;card=lorry&amp;lang=de" data-updated="Karte aktualisiert" data-failed="Stand {t} – Aktualisierung fehlgeschlagen">');
    expect(out).toContain('<h3>L</h3><a class="pcard__refresh" href="/de/place/koeln#pcard-lorry" rel="nofollow" aria-label="Diese Karte aktualisieren" title="Diese Karte aktualisieren"><span aria-hidden="true">↻</span></a></header>');
    expect(withRefreshHooks("de", out, { place: "koeln" })).toBe(out);
  });

  it("the page carries the script only when its cards carry their fragment address, and it is the minified one", () => {
    expect(carriesRefresh('<article class="pcard" id="pcard-stations" data-card="/fragment/card?place=koeln&amp;card=stations&amp;lang=de">')).toBe(true);
    expect(carriesRefresh('<article class="pcard" id="pcard-stations">')).toBe(false);
    expect(cardRefreshScript()).toBe(`(${INLINE_SCRIPTS.refresh})(${JSON.stringify({ backoff: SETTINGS.cardRefreshBackoffSteps, sample: SETTINGS.cardRefreshEventSample })});`);
  });
});

describe("#939: the refresh script", () => {
  it("A2: holds no cadence of its own — no value of the cadence table is written in it", () => {
    const values = new Set([...Object.values(placeRefreshSeconds()), ...Object.values(STATION_REFRESH_SECONDS)].filter((x): x is number => x !== null));
    expect(values.size).toBeGreaterThan(0);
    for (const v of values) {
      expect(REFRESH_JS, String(v)).not.toMatch(new RegExp(`\\b${String(v)}\\b`));
      expect(INLINE_SCRIPTS.refresh, String(v)).not.toMatch(new RegExp(`\\b${String(v)}\\b`));
    }
    expect(REFRESH_JS).toContain('getAttribute("data-refresh")');
  });

  it("B3: pauses while the tab is hidden and refreshes once on return when due", () => {
    expect(REFRESH_JS).toContain("if (document.hidden) { s.waiting = true; return; }");
    expect(REFRESH_JS).toContain('"visibilitychange"');
    expect(REFRESH_JS).toContain("if (s.waiting || Date.now() >= s.due) refresh(a, \"auto\");");
  });

  it("B4: a failure keeps the card, says the Stand kept and backs off ×2 up to eight times the cadence", () => {
    const failed = REFRESH_JS.slice(REFRESH_JS.indexOf("}).catch(function () {"));
    expect(failed).toContain("s.fails = Math.min(s.fails + 1, C.backoff)");
    expect(SETTINGS.cardRefreshBackoffSteps).toBe(3);
    expect(failed).not.toContain("innerHTML");
    expect(REFRESH_JS).toContain("var wait = e * Math.pow(2, s.fails);");
    expect(REFRESH_JS).toContain('.replace("{t}", function () { return fmt ? fmt.format(s.asOf) : ""; })');
    expect(REFRESH_JS).toContain('timeZone: "Europe/Berlin"');
  });

  it("A3, A4, B6: asks the pages it shows, announces only a change, never moves focus, skips a card in use", () => {
    expect(REFRESH_JS).toContain('"&pages=" + n');
    expect(REFRESH_JS).toContain('if (r.status === 304) return { same: true };');
    expect(REFRESH_JS).toContain('if (changed) {\n      say(a.getAttribute("data-updated"));');
    expect(REFRESH_JS).toContain('"aria-live", "polite"');
    expect(REFRESH_JS).toContain("if (focused && own(a)) own(a).focus();");
    expect(REFRESH_JS).toContain("if (a.hidden || inside(a)) { plan(a); return; }");
    expect(REFRESH_JS).toContain('details.pager[data-state=loading]');
    expect(REFRESH_JS).toContain('"If-None-Match"');
  });
});

describe("#939 C4: the card_refresh event", () => {
  it("is built from the script's detail with closed values only", () => {
    expect(cardRefreshEvent({ card: "stations", how: "auto", result: "unchanged" }, "de")).toEqual({ name: "card_refresh", params: { lang: "de", card: "stations", how: "auto", result: "unchanged" } });
    for (const bad of [{ card: "Köln", how: "auto", result: "changed" }, { card: "stations", how: "timer", result: "changed" }, { card: "stations", how: "manual", result: "304" }, null]) {
      expect(cardRefreshEvent(bad, "de"), JSON.stringify(bad)).toBeNull();
    }
  });

  it("an automatic refresh is sampled by the script, one in ten (WEB_CARD_REFRESH_EVENT_SAMPLE)", () => {
    expect(REFRESH_JS).toContain('if (how === "auto" && Math.random() >= C.sample) return;');
    expect(SETTINGS.cardRefreshEventSample).toBe(0.1);
  });
});
