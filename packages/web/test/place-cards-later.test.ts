/**
 * Owner 2026-12-21: an object page's around cards are read in the browser for everyone but a verified search engine or
 * AI assistant (`lib/place-cards-later.ts`). The document carries the cards' frames and asks no card read; the fragment
 * `GET /fragment/place-cards` is person-gated (a crawler, a HEAD, a prefetch gets the one sentence and the API is asked
 * nothing) and answers the cards as the page rendered them, private, no-store and never indexed.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { Script } from "node:vm";
import { createApiCache, createApiLimiter } from "../src/api/cache.js";
import { API_MAX_TIMEOUT_MS, type ApiFetch } from "../src/api/client.js";
import { cardsCut, PLACE_CARDS_DEADLINE, PLACE_CARDS_PATH } from "../src/api/place-cards.js";
import { SETTINGS } from "../src/lib/settings.js";
import { withAgentClass } from "../src/lib/agent-class.js";
import { asksWithoutFetchMetadata } from "../src/lib/fuel-refresh.js";
import { areaError } from "../src/lib/object-area.js";
import { cardsLater, cardsLaterArea, cardsLaterAskOf, cardsLaterQuery, cardsLaterSigned, cardsLaterSignedQuery, PLACE_CARDS_LATER_PATH, placeCardsLaterRoute, placeCardsLaterScript, type CardsLaterAsk } from "../src/lib/place-cards-later.js";
import { FRAGMENT_TOKEN_LIFETIME_S, FRAGMENT_TOKEN_SKEW_S, type FragmentKeys } from "../src/lib/fragment-token.js";
import { setLogSink } from "../src/lib/log.js";
import { PLACE_CARD_ORDER, readPlaceCardsBundle } from "../src/blocks/place-cards.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { t } from "../src/i18n/index.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { GET, ALL } from "../src/pages/fragment/place-cards.js";
import { API_BASE, createApiMock } from "./api-mock.js";

const PERSON = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", "sec-fetch-site": "same-origin", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" };
/** A crawler that is no search engine and no assistant (those: `approved-agents-fragments.test.ts`). */
const BOT = { ...PERSON, "user-agent": "Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)" };
const ASK: CardsLaterAsk = { lang: "de", kind: "charging", at: "50.94130,6.95810", label: "TankE GmbH, Ludwigstr. 6, Köln", own: "tanke-koeln-ludwigstr-6-qwertzuiop" };
const url = (q: string) => `http://site.test${PLACE_CARDS_LATER_PATH}?${q}`;
// viafrei-web#287: the keys a test signs and checks with, named in each call; the process's environment holds none
const KEY_HEX = "0f".repeat(32);
const KEYS: FragmentKeys = { current: Buffer.from(KEY_HEX, "hex") };
const SIGNING = { keys: KEYS };
const signed = (a: CardsLaterAsk, nowMs?: number) => cardsLaterSignedQuery(a, { keys: KEYS, ...(nowMs === undefined ? {} : { nowMs }) });
const ROUTE = { timeoutMs: 5000, signing: SIGNING };
const apiOf = () => {
  const m = createApiMock({ offered: ["listPlaceCards.time_budget_ms"] });
  return { m, cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }) };
};
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("who gets the cards in the document", () => {
  it("a verified search engine or AI assistant (the search lane) keeps them; anyone else, unverified claims included, gets the frames", () => {
    vi.stubEnv("WEB_PLACE_CARDS_LATER", "1");
    vi.stubEnv("WEB_FRAGMENT_KEY", KEY_HEX);
    expect(withAgentClass("search", () => cardsLater())).toBe(false);
    expect(withAgentClass(null, () => cardsLater())).toBe(true);
    expect(withAgentClass("crawler", () => cardsLater())).toBe(true);
    expect(withAgentClass("seo", () => cardsLater())).toBe(true);
    // the rollback: every document reads its cards, as before
    vi.stubEnv("WEB_PLACE_CARDS_LATER", "0");
    expect(withAgentClass(null, () => cardsLater())).toBe(false);
  });
  it("without a signing key no document leaves its cards to the browser: no frame could be answered", () => {
    vi.stubEnv("WEB_PLACE_CARDS_LATER", "1");
    vi.stubEnv("WEB_FRAGMENT_KEY", "");
    expect(withAgentClass(null, () => cardsLater())).toBe(false);
    expect(() => cardsLaterSignedQuery(ASK)).toThrow(/no key/u);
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
    const nowMs = Date.UTC(2026, 11, 22, 9, 0, 0);
    const area = await cardsLaterArea(ASK, { label: "Köln", slug: "koeln" }, { keys: KEYS, nowMs });
    if (area.kind !== "ok") throw new Error(area.kind);
    const h = area.html;
    expect(h.startsWith('<section class="place place--later" id="place-cards"')).toBe(true);
    // the frames' query is the ask, an expiry a lifetime ahead and the signature (viafrei-web#287)
    expect(h).toContain(`data-vf-cards="${signed(ASK, nowMs).replaceAll("&", "&amp;")}"`);
    expect(signed(ASK, nowMs)).toMatch(new RegExp(`^${cardsLaterQuery(ASK).replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")}&x=${String(nowMs / 1000 + FRAGMENT_TOKEN_LIFETIME_S)}&s=[A-Za-z0-9_-]{43}$`, "u"));
    // every character of it is one the page's script takes
    expect(signed(ASK, nowMs)).toMatch(/^[A-Za-z0-9=&_.%+*-]+$/u);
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
    const res = await placeCardsLaterRoute(new Request(url(signed(ASK)), { headers: PERSON }), cache, ROUTE);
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
      // signed or not: what is no person's view gets the sentence, as before the signature (viafrei-web#287)
      for (const q of [signed(ASK), cardsLaterQuery(ASK)]) {
        const res = await placeCardsLaterRoute(new Request(url(q), { method, headers }), cache, ROUTE);
        expect(res.status).toBe(200);
        if (method === "GET") expect(await res.text()).toBe(areaError("de"));
      }
      const res = await placeCardsLaterRoute(new Request(url(signed(ASK)), { method, headers }), cache, ROUTE);
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow, noarchive, nosnippet");
      if (method === "GET") expect(await res.text()).toBe(areaError("de"));
      expect(m.calls).toHaveLength(0);
    }
  });

  it("a browser that sends no Sec-Fetch-* header at all (Safari before 16.4): the cards with the page's signed query, the sentence without it", async () => {
    const OLD_SAFARI = { "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 15_8 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Mobile/15E148 Safari/604.1" };
    expect(asksWithoutFetchMetadata({ method: "GET", headers: new Headers(OLD_SAFARI) })).toBe(true);
    const { m, cache } = apiOf();
    const res = await placeCardsLaterRoute(new Request(url(signed(ASK)), { headers: OLD_SAFARI }), cache, ROUTE);
    expect(res.status).toBe(200);
    expect(await res.text()).toMatch(/^<section class="place" id="place-cards"/u);
    expect(m.calls.length).toBeGreaterThan(0);
    // no signature, a changed one or an expired one: the sentence, no read, no 403 and no line (any plain client's shape)
    const lines: string[] = [];
    const restore = setLogSink((l) => void lines.push(l));
    const expired = signed(ASK, Date.now() - (FRAGMENT_TOKEN_LIFETIME_S + FRAGMENT_TOKEN_SKEW_S + 60) * 1000);
    for (const q of [cardsLaterQuery(ASK), signed(ASK).replace("50.94130", "50.94131"), expired]) {
      const { m: m2, cache: c2 } = apiOf();
      const r = await placeCardsLaterRoute(new Request(url(q), { headers: OLD_SAFARI }), c2, ROUTE);
      expect([r.status, await r.text()], q).toEqual([200, areaError("de")]);
      expect(m2.calls, q).toHaveLength(0);
    }
    // a header that is present but wrong still refuses, signed or not; so do automation, a crawler, a prefetch, a class, a HEAD
    for (const [method, headers] of [
      ["GET", { ...OLD_SAFARI, "sec-fetch-site": "cross-site" }],
      ["GET", { ...OLD_SAFARI, "sec-fetch-mode": "navigate" }],
      ["GET", { ...OLD_SAFARI, "sec-fetch-dest": "document" }],
      ["GET", { ...OLD_SAFARI, "sec-fetch-user": "?1" }],
      ["GET", { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/131.0 Safari/537.36" }],
      ["GET", { "user-agent": "curl/8.7.1" }],
      ["GET", { "user-agent": BOT["user-agent"] }],
      ["GET", {}],
      ["GET", { ...OLD_SAFARI, purpose: "prefetch" }],
      ["GET", { ...OLD_SAFARI, "x-vf-agent-class": "crawler" }],
      ["GET", { ...OLD_SAFARI, "x-vf-agent-class": "search" }],
      ["HEAD", OLD_SAFARI],
    ] as const) {
      const { m: m3, cache: c3 } = apiOf();
      const r = await placeCardsLaterRoute(new Request(url(signed(ASK)), { method, headers }), c3, ROUTE);
      expect(r.status, JSON.stringify(headers)).toBe(200);
      if (method === "GET") expect(await r.text(), JSON.stringify(headers)).toBe(areaError("de"));
      expect(m3.calls, JSON.stringify(headers)).toHaveLength(0);
    }
    restore();
    expect(lines).toEqual([]);
  });

  it("a malformed ask is a 404 and reads nothing; the route file answers GET and 405 otherwise", async () => {
    const { m, cache } = apiOf();
    expect((await placeCardsLaterRoute(new Request(url("lang=de&kind=fuel"), { headers: PERSON }), cache, ROUTE)).status).toBe(404);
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
    const res = await placeCardsLaterRoute(new Request(url(signed({ lang: "de", kind: "fuel", at: ASK.at, label: ASK.label })), { headers: PERSON }), cache, { timeoutMs: 500, signing: SIGNING });
    expect(res.status).toBe(503);
    expect(await res.text()).toBe("");
  });
});

/**
 * The cards are ONE API call, and the API ends it at its deadline with the cards that are ready. The site's own clock had
 * begun earlier (the point's Gemeinde, the wait for the permits), so it gave the call up just before that answer and
 * every ready card was thrown away. One deadline now holds the whole request and the call tells the API what is left of
 * it. SYNTHETIC timing over the contract mock, on held timers: an API that keeps the deadline it is told.
 */
describe("one deadline over the whole request", () => {
  /** The answer's way back, inside the time kept for it. */
  const WAY_BACK_MS = 40;
  type Slow = { readonly locationMs?: number; readonly late?: (card: string) => boolean; readonly permitsOutMs?: number };
  /** The mock API: the location after `locationMs`; the bundle at the deadline it is told when a card is late (that card cut), else at once. */
  const slowApi = (o: Slow): { readonly fetch: ApiFetch; readonly told: number[]; readonly asked: string[] } => {
    const m = createApiMock({ offered: ["listPlaceCards.time_budget_ms"] });
    const told: number[] = [];
    const asked: string[] = [];
    const after = (ms: number, signal: AbortSignal): Promise<void> =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, ms);
        signal.addEventListener("abort", () => {
          clearTimeout(timer);
          reject(new Error("aborted"));
        });
      });
    const fetch: ApiFetch = async (raw, init) => {
      const u = new URL(raw);
      const deadline = Number(u.searchParams.get(PLACE_CARDS_DEADLINE.param) ?? API_MAX_TIMEOUT_MS);
      if (u.searchParams.has(PLACE_CARDS_DEADLINE.param)) told.push(deadline);
      asked.push(u.pathname + u.search);
      if (u.pathname === "/v1/location") await after(o.locationMs ?? 0, init.signal);
      const res = await m.fetch(raw, init);
      if (u.pathname !== PLACE_CARDS_PATH) return res;
      const body = (await res.json()) as { data: Record<string, unknown> };
      const late = o.late ?? (() => false);
      const cut = { status: 503, answer: { type: "https://api.test/problems/deadline-exhausted", status: 503, title: "Deadline" } };
      const data = Object.fromEntries(Object.entries(body.data).map(([k, v]) => [k, late(k) ? cut : v]));
      await after((Object.keys(body.data).some(late) ? deadline : 0) + WAY_BACK_MS, init.signal);
      return new Response(JSON.stringify({ ...body, data }), { status: 200, headers: { "content-type": "application/json", "cache-control": Object.keys(body.data).some(late) ? "no-store" : "public, max-age=30" } });
    };
    return { fetch, told, asked };
  };
  /** The fragment's answer and how long it took, every permit of the site out for the first `permitsOutMs`. */
  const answerOf = async (o: Slow) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date", "performance"], now: new Date("2026-12-22T21:00:00Z") });
    try {
      const api = slowApi(o);
      const limiter = createApiLimiter(8);
      const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: api.fetch, env: {}, limiter });
      const release = o.permitsOutMs === undefined ? null : await limiter.acquire("card", 1000, 8);
      if (release !== null) setTimeout(release, o.permitsOutMs);
      const t0 = Date.now();
      let tookMs = Number.POSITIVE_INFINITY;
      const res = placeCardsLaterRoute(new Request(url(signed(ASK, Date.now())), { headers: PERSON }), cache, { timeoutMs: API_MAX_TIMEOUT_MS, signing: SIGNING }).then((r) => {
        tookMs = Date.now() - t0;
        return r;
      });
      await vi.advanceTimersByTimeAsync(10_000);
      const r = await res;
      return { status: r.status, html: await r.text(), tookMs, told: api.told, asked: api.asked };
    } finally {
      vi.useRealTimers();
    }
  };
  const cardOf = (html: string, id: string): string => new RegExp(`<article class="pcard[^"]*" id="pcard-${id}"[^]*?</article>`, "u").exec(html)?.[0] ?? "";
  const ERROR = BLOCKS_COPY.de.place.error;
  const charging = (k: string): boolean => k === "charging";

  it.each([
    ["a late card", { late: charging }],
    ["a late card after a slow permit", { late: charging, permitsOutMs: 900 }],
    ["a late card after a slow location read", { late: charging, locationMs: 60_000 }],
    ["a late card after both", { late: charging, locationMs: 60_000, permitsOutMs: 1500 }],
  ] as const)("%s: the ready cards inside two seconds, the late one its own error line, in one call told its time", async (_, o) => {
    const r = await answerOf(o);
    expect(r.status).toBe(200);
    expect(r.tookMs).toBeLessThan(API_MAX_TIMEOUT_MS);
    expect(r.told).toHaveLength(1);
    expect(r.told[0]).toBeGreaterThanOrEqual(PLACE_CARDS_DEADLINE.minMs);
    expect(cardOf(r.html, "parking")).not.toBe("");
    expect(cardOf(r.html, "parking")).not.toContain(ERROR);
    expect(cardOf(r.html, "charging")).toContain(ERROR);
  });

  it("a slow location read: every card without the Gemeinde, and the call is told what is left", async () => {
    const r = await answerOf({ locationMs: 60_000 });
    expect(r.status).toBe(200);
    expect(r.tookMs).toBeLessThan(API_MAX_TIMEOUT_MS);
    expect(cardOf(r.html, "charging")).not.toContain(ERROR);
    expect(r.asked.filter((x) => x.startsWith(PLACE_CARDS_PATH)).map((x) => new URLSearchParams(x.split("?")[1]).get("place"))).toEqual([null]);
    expect(r.told[0]).toBeLessThanOrEqual(API_MAX_TIMEOUT_MS - SETTINGS.placeCardsLaterPlaceMs - SETTINGS.placeCardsLaterReturnMs);
  });

  it("the time told is no part of the cache's key: two requests at different times share one answer", async () => {
    const api = slowApi({});
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: api.fetch, env: {} });
    for (const timeoutMs of [2000, 1500]) expect((await placeCardsLaterRoute(new Request(url(signed(ASK)), { headers: PERSON }), cache, { timeoutMs, signing: SIGNING })).status).toBe(200);
    expect(api.told).toHaveLength(1);
  });

  it("a bundle cut to one caller's time is that caller's alone: the next one, and a crawler's document, ask the API again", async () => {
    let late = true;
    const api = slowApi({ late: (k) => late && charging(k) });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date", "performance"], now: new Date("2026-12-22T21:00:00Z") });
    try {
      const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: api.fetch, env: {} });
      const read = async (timeoutMs: number): Promise<string> => {
        const res = placeCardsLaterRoute(new Request(url(signed(ASK, Date.now())), { headers: PERSON }), cache, { timeoutMs, signing: SIGNING });
        await vi.advanceTimersByTimeAsync(timeoutMs);
        return (await res).text();
      };
      const bundles = (): number => api.asked.filter((x) => x.startsWith(PLACE_CARDS_PATH)).length;
      expect(cardOf(await read(400), "charging")).toContain(ERROR);
      late = false;
      expect(cardOf(await read(API_MAX_TIMEOUT_MS), "charging")).not.toContain(ERROR);
      expect(bundles()).toBe(2);
      // the whole answer is kept, for a reader that tells no deadline too
      const whole = await readPlaceCardsBundle(cache, "de", ASK.at);
      expect(whole.charging).not.toBeNull();
      expect(bundles()).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("two readers at once: one with more time left asks again when the call it shared was cut, a reader that tells none never shares it", async () => {
    const api = slowApi({ late: charging });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date", "performance"], now: new Date("2026-12-22T21:00:00Z") });
    try {
      const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: api.fetch, env: {}, limiter: createApiLimiter(16) });
      const tell = { ...PLACE_CARDS_DEADLINE, returnMs: 100, cut: cardsCut };
      const short = readPlaceCardsBundle(cache, "de", ASK.at, { timeoutMs: 400, tell });
      const long = readPlaceCardsBundle(cache, "de", ASK.at, { timeoutMs: 1800, tell });
      const plain = readPlaceCardsBundle(cache, "de", ASK.at, { timeoutMs: 1800 });
      await vi.advanceTimersByTimeAsync(5000);
      await Promise.all([short, long, plain]);
      expect(api.asked).toHaveLength(3);
      expect(api.told).toHaveLength(2);
      expect(api.told[1]).toBeGreaterThan(api.told[0]!);
    } finally {
      vi.useRealTimers();
    }
  });

  it("the permits out too long: no call is started that could not finish, and the empty 503 comes inside two seconds", async () => {
    const r = await answerOf({ permitsOutMs: 1800 });
    expect([r.status, r.html, r.told]).toEqual([503, "", []]);
    expect(r.tookMs).toBeLessThan(API_MAX_TIMEOUT_MS);
  });

  it("no card ready at the deadline: still the empty 503, which the script asks again and the log counts", async () => {
    const r = await answerOf({ late: () => true });
    expect([r.status, r.html]).toEqual([503, ""]);
    expect(r.tookMs).toBeLessThan(API_MAX_TIMEOUT_MS);
  });
});

/**
 * Prod 2026-12-23: the fragment's bundle queued behind every card read of the crawled pages and ended without a card.
 * Its reads are its own now, for a bounded number of requests at once (`WEB_PLACE_CARDS_LATER_FIRST_MAX`).
 */
describe("the fragment's reads among the pages' reads", () => {
  const MAX = 12;
  /** A site with every permit out and `queued` card reads of other pages waiting; one permit comes back every 100 ms, a started card holds its own 600 ms. */
  const busy = async (queued: number) => {
    const limiter = createApiLimiter(MAX);
    const lanes: string[] = [];
    const cache = createApiCache({
      baseUrl: API_BASE, fetchImpl: createApiMock({ offered: ["listPlaceCards.time_budget_ms"] }).fetch, env: {},
      limiter: { ...limiter, acquire: (lane, ...rest) => { lanes.push(lane); return limiter.acquire(lane, ...rest); } },
    });
    for (let i = 0; i < MAX; i++) {
      const release = await limiter.acquire("card", 1000);
      setTimeout(() => release?.(), 100 * (i + 1));
    }
    let started = 0;
    const others = Array.from({ length: queued }, async () => {
      const release = await limiter.acquire("card", 8000);
      if (release === null) return;
      started++;
      setTimeout(release, 600);
    });
    const ask = (at = ASK.at): Promise<number> =>
      placeCardsLaterRoute(new Request(url(signed({ ...ASK, at }, Date.now())), { headers: PERSON }), cache, { timeoutMs: API_MAX_TIMEOUT_MS, signing: SIGNING }).then((r) => r.status);
    return { ask, lanes, others, started: () => started };
  };
  const onHeldTimers = async (f: () => Promise<void>): Promise<void> => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date", "performance"], now: new Date("2026-12-23T05:00:00Z") });
    try {
      await f();
    } finally {
      vi.useRealTimers();
    }
  };

  it("thirty card reads of other pages queued before it: the cards come inside two seconds, and every other read still starts", async () => {
    await onHeldTimers(async () => {
      const site = await busy(30);
      const status = site.ask();
      await vi.advanceTimersByTimeAsync(API_MAX_TIMEOUT_MS);
      expect(await status).toBe(200);
      await vi.advanceTimersByTimeAsync(8000);
      await Promise.all(site.others);
      expect(site.started()).toBe(30);
    });
  });

  it("bounded: a request more than the setting allows at once asks as a page's card does, and the place is free again after an answer", async () => {
    await onHeldTimers(async () => {
      const site = await busy(0);
      const n = SETTINGS.placeCardsLaterFirstMax;
      const asks = Array.from({ length: n + 2 }, (_, i) => site.ask(`50.94${String(130 + i)},6.95810`));
      await vi.advanceTimersByTimeAsync(5000);
      expect(await Promise.all(asks)).toEqual(asks.map(() => 200));
      const count = (lane: string): number => site.lanes.filter((l) => l === lane).length;
      expect([count("first"), count("card")]).toEqual([2 * n, 4]);
      const next = site.ask("50.95130,6.95810");
      await vi.advanceTimersByTimeAsync(API_MAX_TIMEOUT_MS);
      expect(await next).toBe(200);
      expect(count("first")).toBe(2 * n + 2);
    });
  });
});

describe("viafrei-web#287: the fragment answers only for a query a page issued", () => {
  const lines: string[] = [];
  let restore: (() => void) | undefined;
  afterEach(() => {
    restore?.();
    restore = undefined;
    lines.length = 0;
  });
  const refused = async (q: string, signing: { readonly keys?: FragmentKeys | undefined; readonly nowMs?: number } = SIGNING) => {
    restore?.();
    restore = setLogSink((l) => lines.push(l));
    lines.length = 0;
    const { m, cache } = apiOf();
    const res = await placeCardsLaterRoute(new Request(url(q), { headers: PERSON }), cache, { timeoutMs: 5000, signing });
    return { res, reads: m.calls.length, lines: [...lines] };
  };
  const changed = (q: string, k: string, v: string | null) => {
    const p = new URLSearchParams(q);
    if (v === null) p.delete(k);
    else p.set(k, v);
    return p.toString();
  };
  const STATION: CardsLaterAsk = { lang: "en", kind: "station", at: "50.9430,6.9589", label: "Köln Hbf", own: "koeln-hbf", ev: "ev_plug=ccs" };

  it("a changed point, label, language, kind, own object or charging filter is a 403, private, no-store, and reads nothing", async () => {
    const q = signed(STATION);
    expect(cardsLaterSigned(new URL(url(q)), SIGNING)).toBe("ok");
    for (const [k, v] of [
      ["at", "52.5200,13.4050"],
      ["at", "50.94300,6.95890"],
      ["label", "Berlin Hbf"],
      ["label", "Köln Hbf "],
      ["lang", "de"],
      ["own", "berlin-hbf"],
      ["own", null],
      ["ev", "ev_plug=type2"],
      ["ev", null],
    ] as const) {
      const r = await refused(changed(q, k, v));
      expect(r.res.status, `${k} ${String(v)}`).toBe(403);
      expect(await r.res.text()).toBe("");
      expect(r.res.headers.get("cache-control")).toBe("private, no-store");
      expect(r.res.headers.get("x-robots-tag")).toBe("noindex, nofollow, noarchive, nosnippet");
      expect(r.reads, `${k} ${String(v)}`).toBe(0);
    }
    // another kind of page at the same point and label
    const fuel = signed({ lang: "de", kind: "fuel", at: ASK.at, label: ASK.label });
    const exit = await refused(changed(fuel, "kind", "exit"));
    expect([exit.res.status, exit.reads]).toEqual([403, 0]);
  });

  it("a free point no page signed is refused: unsigned, half signed, a made-up or a borrowed signature", async () => {
    const free: CardsLaterAsk = { lang: "de", kind: "fuel", at: "48.13710,11.57540", label: "X" };
    const other = new URLSearchParams(signed(ASK));
    for (const q of [
      cardsLaterQuery(free),
      `${cardsLaterQuery(free)}&x=${other.get("x")!}`,
      `${cardsLaterQuery(free)}&s=${other.get("s")!}`,
      `${cardsLaterQuery(free)}&x=${other.get("x")!}&s=${"A".repeat(43)}`,
      `${cardsLaterQuery(free)}&x=${other.get("x")!}&s=${other.get("s")!}`,
      `${cardsLaterQuery(free)}&x=99999999999999&s=${other.get("s")!}`,
      `${cardsLaterQuery(free)}&x=${other.get("x")!}&s=short`,
    ]) {
      const r = await refused(q);
      expect(r.res.status, q).toBe(403);
      expect(r.reads, q).toBe(0);
    }
  });

  it("the expiry: accepted for the lifetime and the clock skew, refused after; a later expiry needs its own signature", async () => {
    const t0 = Date.UTC(2026, 11, 22, 9, 0, 0);
    const q = signed(ASK, t0);
    const at = (s: number) => cardsLaterSigned(new URL(url(q)), { keys: KEYS, nowMs: t0 + s * 1000 });
    expect(at(0)).toBe("ok");
    expect(at(FRAGMENT_TOKEN_LIFETIME_S)).toBe("ok");
    expect(at(FRAGMENT_TOKEN_LIFETIME_S + FRAGMENT_TOKEN_SKEW_S)).toBe("ok");
    expect(at(FRAGMENT_TOKEN_LIFETIME_S + FRAGMENT_TOKEN_SKEW_S + 1)).toBe("expired");
    // a page rendered by a replica whose clock runs ahead, within the skew
    expect(at(-FRAGMENT_TOKEN_SKEW_S)).toBe("ok");
    expect(at(-FRAGMENT_TOKEN_SKEW_S - 1)).toBe("expired");
    const late = await refused(q, { keys: KEYS, nowMs: t0 + (FRAGMENT_TOKEN_LIFETIME_S + FRAGMENT_TOKEN_SKEW_S + 1) * 1000 });
    expect([late.res.status, late.reads]).toEqual([403, 0]);
    const moved = await refused(changed(q, "x", String(t0 / 1000 + 10 * FRAGMENT_TOKEN_LIFETIME_S)), { keys: KEYS, nowMs: t0 });
    expect([moved.res.status, moved.reads]).toEqual([403, 0]);
  });

  it("another key refuses; after a rotation the previous key's pages are answered, and new pages sign with the current key", async () => {
    const next: FragmentKeys = { current: Buffer.from("a1".repeat(32), "hex") };
    const q = signed(ASK);
    expect((await refused(q, { keys: next })).res.status).toBe(403);
    const rotated: FragmentKeys = { current: next.current, previous: KEYS.current };
    const { m, cache } = apiOf();
    const old = await placeCardsLaterRoute(new Request(url(q), { headers: PERSON }), cache, { timeoutMs: 5000, signing: { keys: rotated } });
    expect(old.status).toBe(200);
    expect(m.calls.filter((c) => c.operationId === "listPlaceCards")).toHaveLength(1);
    const fresh = cardsLaterSignedQuery(ASK, { keys: rotated });
    expect(cardsLaterSigned(new URL(url(fresh)), { keys: next })).toBe("ok");
    expect(cardsLaterSigned(new URL(url(fresh)), SIGNING)).toBe("signature");
  });

  it("no key: every query is refused and nothing is read, a signed one too", async () => {
    for (const q of [signed(ASK), cardsLaterQuery(ASK)]) {
      const r = await refused(q, { keys: undefined });
      expect([r.res.status, r.reads]).toEqual([403, 0]);
    }
    // the process's own environment holds no key in this suite: the route file refuses a person's signed query
    vi.stubEnv("WEB_FRAGMENT_KEY", "");
    vi.stubEnv("VIAFREI_API_URL", API_BASE);
    const asked: string[] = [];
    vi.stubGlobal("fetch", (u: unknown) => {
      asked.push(String(u));
      return Promise.resolve(new Response(null, { status: 503 }));
    });
    const r = await (GET as unknown as (c: unknown) => Promise<Response>)({ request: new Request(url(signed(ASK)), { headers: PERSON }) });
    expect(r.status).toBe(403);
    expect(asked).toEqual([]);
    // and with the key in the environment the same query is read
    vi.stubEnv("WEB_FRAGMENT_KEY", KEY_HEX);
    const ok = await (GET as unknown as (c: unknown) => Promise<Response>)({ request: new Request(url(signed(ASK)), { headers: PERSON }) });
    expect(ok.status).toBe(503);
    expect(asked.length).toBeGreaterThan(0);
  });

  it("a refusal writes one line with its reason, and neither the query, the signature nor a key", async () => {
    const q = signed(ASK);
    const sig = new URLSearchParams(q).get("s")!;
    for (const [query, signing, reason] of [
      [changed(q, "at", "52.5200,13.4050"), SIGNING, "signature"],
      [cardsLaterQuery(ASK), SIGNING, "unsigned"],
      [changed(q, "s", "short"), SIGNING, "malformed"],
      [q, { keys: KEYS, nowMs: Date.now() + (FRAGMENT_TOKEN_LIFETIME_S + FRAGMENT_TOKEN_SKEW_S + 5) * 1000 }, "expired"],
      [q, { keys: undefined }, "no_key"],
    ] as const) {
      const r = await refused(query, signing);
      expect(r.res.status).toBe(403);
      expect(r.lines, reason).toHaveLength(1);
      const line = JSON.parse(r.lines[0]!) as { level: number; kind: string; key: string; status: number; msg: string };
      expect([line.level, line.kind, line.key, line.status]).toEqual([40, "fragment_refused", PLACE_CARDS_LATER_PATH, 403]);
      expect(line.msg.endsWith(`: ${reason}`), line.msg).toBe(true);
      for (const secret of [sig, KEY_HEX, "52.5200", "label=", ASK.label]) expect(r.lines[0]!).not.toContain(secret);
    }
    // an answered query writes none
    restore?.();
    restore = setLogSink((l) => lines.push(l));
    lines.length = 0;
    const { cache } = apiOf();
    expect((await placeCardsLaterRoute(new Request(url(q), { headers: PERSON }), cache, ROUTE)).status).toBe(200);
    expect(lines).toEqual([]);
  });
});
