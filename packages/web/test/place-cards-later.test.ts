/**
 * Owner 2026-12-21: an object page's around cards are read in the browser for everyone but a verified search engine or
 * AI assistant (`lib/place-cards-later.ts`). The document carries the cards' frames and asks no card read; the fragment
 * `GET /fragment/place-cards` is person-gated (a crawler, a HEAD, a prefetch gets the one sentence and the API is asked
 * nothing) and answers the cards as the page rendered them, private, no-store and never indexed.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { Script } from "node:vm";
import { createApiCache } from "../src/api/cache.js";
import { withAgentClass } from "../src/lib/agent-class.js";
import { areaError } from "../src/lib/object-area.js";
import { cardsLater, cardsLaterArea, cardsLaterAskOf, cardsLaterQuery, PLACE_CARDS_LATER_PATH, placeCardsLaterRoute, placeCardsLaterScript, type CardsLaterAsk } from "../src/lib/place-cards-later.js";
import { PLACE_CARD_ORDER } from "../src/blocks/place-cards.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { t } from "../src/i18n/index.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { GET, ALL } from "../src/pages/fragment/place-cards.js";
import { API_BASE, createApiMock } from "./api-mock.js";

const PERSON = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", "sec-fetch-site": "same-origin", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" };
const BOT = { ...PERSON, "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" };
const ASK: CardsLaterAsk = { lang: "de", kind: "charging", at: "50.94130,6.95810", label: "TankE GmbH, Ludwigstr. 6, Köln", own: "tanke-koeln-ludwigstr-6-qwertzuiop" };
const url = (q: string) => `http://site.test${PLACE_CARDS_LATER_PATH}?${q}`;
const apiOf = () => {
  const m = createApiMock();
  return { m, cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }) };
};
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("who gets the cards in the document", () => {
  it("a verified search engine or AI assistant (the search lane) keeps them; anyone else, unverified claims included, gets the frames", () => {
    vi.stubEnv("WEB_PLACE_CARDS_LATER", "1");
    expect(withAgentClass("search", () => cardsLater())).toBe(false);
    expect(withAgentClass(null, () => cardsLater())).toBe(true);
    expect(withAgentClass("crawler", () => cardsLater())).toBe(true);
    expect(withAgentClass("seo", () => cardsLater())).toBe(true);
    // the rollback: every document reads its cards, as before
    vi.stubEnv("WEB_PLACE_CARDS_LATER", "0");
    expect(withAgentClass(null, () => cardsLater())).toBe(false);
  });
});

describe("the ask's address", () => {
  it("round-trips, and refuses anything malformed", () => {
    expect(cardsLaterAskOf(new URL(url(cardsLaterQuery(ASK))))).toEqual(ASK);
    const station: CardsLaterAsk = { lang: "en", kind: "station", at: "50.9430,6.9589", label: "Köln Hbf", own: "koeln-hbf", ev: "ev_plug=ccs" };
    expect(cardsLaterAskOf(new URL(url(cardsLaterQuery(station))))).toEqual(station);
    const bad = (p: Partial<Record<string, string>>) => cardsLaterAskOf(new URL(url(new URLSearchParams({ ...{ lang: "de", kind: "fuel", at: "50.9,6.9", label: "X" }, ...p } as Record<string, string>).toString())));
    expect(bad({})).not.toBeNull();
    expect(bad({ lang: "xx" })).toBeNull();
    expect(bad({ kind: "place" })).toBeNull();
    expect(bad({ at: "slug:koeln" })).toBeNull();
    expect(bad({ label: " " })).toBeNull();
    expect(bad({ label: "x".repeat(201) })).toBeNull();
    expect(bad({ kind: "charging", own: "../x" })).toBeNull();
    // an own slug is only a charging site's or a station's
    expect(bad({ own: "koeln-hbf" })).toBeNull();
    // the point is read to the pages' five places: a longer coordinate is rounded, a shorter one kept
    expect(cardsLaterAskOf(new URL(url(cardsLaterQuery({ ...ASK, at: "50.941301,6.958099" }))))?.at).toBe("50.94130,6.95810");
    expect(cardsLaterAskOf(new URL(url(cardsLaterQuery({ ...ASK, at: "50.9413,6.9581" }))))?.at).toBe("50.9413,6.9581");
  });
});

describe("the frames", () => {
  it("the no-script sentence in every language: its own words, never the error sentence", () => {
    for (const lang of LIVE_LANGS) {
      const s = BLOCKS_COPY[lang].place.laterNoScript;
      // the languages written in Cyrillic or Greek never print the Latin word (the language-purity rule, #449): they say
      // "scripts" as the fuel card's no-script sentence does (`tile.fuel.noScript`)
      expect(s, lang).toMatch(["ru", "uk", "bg", "sr", "el"].includes(lang) ? /скрипт|σενάρι/u : /JavaScript/u);
      expect(s, lang).not.toBe(t(lang, "tile.errorNote"));
    }
  });
  it("every card's head and chip, the place link, no data and no read; the no-script sentence, the loading and error ones hidden", async () => {
    const area = await cardsLaterArea(ASK, { label: "Köln", slug: "koeln" });
    if (area.kind !== "ok") throw new Error(area.kind);
    const h = area.html;
    expect(h.startsWith('<section class="place place--later" id="place-cards"')).toBe(true);
    expect(h).toContain(`data-vf-cards="${cardsLaterQuery(ASK).replaceAll("&", "&amp;")}"`);
    for (const id of PLACE_CARD_ORDER.filter((x) => x !== "neighbours")) expect(h).toContain(`id="pcard-${id}"`);
    expect(h).not.toContain('id="pcard-neighbours"');
    expect(h).toContain('href="/de/place/koeln"');
    // without script the frames say that the cards need it, never that a source failed: nothing was asked yet
    expect(h).toContain(`pcard__laterjs">${BLOCKS_COPY.de.place.laterNoScript}</p>`);
    expect(h).toContain('pcard__laterloading" hidden');
    expect(h).toContain('pcard__latererror" hidden');
    expect(h.match(/class="pcard__note pcard__laterjs"/gu)?.length).toBe(PLACE_CARD_ORDER.length - 1);
    // no data: no freshness sign, no credit line, no fuel slot asked before the cards
    expect(h).not.toMatch(/class="fresh |credit|pcard__fuelslot|pcard__ask/u);
  });

  it("the script asks the fragment once the block is in view, takes only the cards' section, and hides the cards the topic choice hid", () => {
    const s = placeCardsLaterScript();
    expect(s).toContain(JSON.stringify(PLACE_CARDS_LATER_PATH));
    expect(s).toContain("IntersectionObserver");
    expect(s).toContain("prerendering");
    expect(s).toContain("vf:swapped");
    expect(s).toContain("vf:loaded");
    expect(s).toContain("article.pcard[hidden]");
    expect(() => new Script(s)).not.toThrow();
  });
});

describe("GET /fragment/place-cards", () => {
  it("a person's view: the cards in one bundled read, private, no-store, never indexed", async () => {
    const { m, cache } = apiOf();
    const res = await placeCardsLaterRoute(new Request(url(cardsLaterQuery(ASK)), { headers: PERSON }), cache, { timeoutMs: 5000 });
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow, noarchive, nosnippet");
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body.startsWith('<section class="place" id="place-cards"')).toBe(true);
    expect(body).not.toContain("data-vf-cards");
    expect(m.calls.filter((c) => c.operationId === "listPlaceCards")).toHaveLength(1);
  });

  it("a crawler, a HEAD, a prefetch, a navigation: the one sentence and no read at all", async () => {
    for (const [method, headers] of [
      ["GET", BOT],
      ["HEAD", PERSON],
      ["GET", { ...PERSON, "sec-purpose": "prefetch" }],
      ["GET", { ...PERSON, "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" }],
      // a request the edge classed (any agent class, as the fuel fragment refuses it)
      ["GET", { ...PERSON, "x-vf-agent-class": "crawler" }],
      ["GET", { ...PERSON, "x-vf-agent-class": "search" }],
    ] as const) {
      const { m, cache } = apiOf();
      const res = await placeCardsLaterRoute(new Request(url(cardsLaterQuery(ASK)), { method, headers }), cache, { timeoutMs: 5000 });
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow, noarchive, nosnippet");
      if (method === "GET") expect(await res.text()).toBe(areaError("de"));
      expect(m.calls).toHaveLength(0);
    }
  });

  it("a malformed ask is a 404 and reads nothing; the route file answers GET and 405 otherwise", async () => {
    const { m, cache } = apiOf();
    expect((await placeCardsLaterRoute(new Request(url("lang=de&kind=fuel"), { headers: PERSON }), cache, { timeoutMs: 5000 })).status).toBe(404);
    expect(m.calls).toHaveLength(0);
    vi.stubEnv("VIAFREI_API_URL", API_BASE);
    vi.stubGlobal("fetch", () => Promise.resolve(new Response(null, { status: 503 })));
    const r = await (GET as unknown as (c: unknown) => Promise<Response>)({ request: new Request(url(cardsLaterQuery(ASK)), { headers: BOT }) });
    expect(r.status).toBe(200);
    const all = (ALL as unknown as (c: unknown) => Response)({ request: new Request(url(""), { method: "PUT" }) });
    expect(all.status).toBe(405);
    expect(all.headers.get("allow")).toBe("GET");
  });

  it("no card answered: a 503, empty, which the page's script asks again", async () => {
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: () => Promise.resolve(new Response(null, { status: 503 })), env: {} });
    const res = await placeCardsLaterRoute(new Request(url(cardsLaterQuery({ lang: "de", kind: "fuel", at: ASK.at, label: ASK.label })), { headers: PERSON }), cache, { timeoutMs: 500 });
    expect(res.status).toBe(503);
    expect(await res.text()).toBe("");
  });
});
