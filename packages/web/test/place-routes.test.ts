/**
 * The shell's place routes (#564 § 5, § 7): the island's POST fragment (the key in the BODY, never the URL — the edge
 * logs the request line) and the place pages' resolution, over the API (its mock): unknown is the 404 — only the API's
 * own not-found — an API that did not answer is never a 404, and a typed name is the catalogue's redirect or choice.
 */
import { readFileSync } from "node:fs";
import { all, first, text } from "@viafrei/design/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApiCache, type ApiCache } from "../src/api/cache.js";
import { placeRoute, suggestRoute } from "../src/lib/fragment-route.js";
import { withAgentClass } from "../src/lib/agent-class.js";
import { inApiProblems, newApiProblems } from "../src/lib/api-problems.js";
import { pageLateOf, pageTimingOf } from "../src/lib/page-timing.js";
import { CRAWLER_PAGE_BUDGET_MS } from "../src/lib/page-budget.js";
import { PLACE_PAGE_BUDGET_MS, PLACE_PAGE_CARDS_MS, cachedPlaceIndex, clearHeldPlaceIndex, resolvePlacePage, withNear, type PlacePageAnswer } from "../src/lib/place-page.js";
import { CARDS_MIN_MS, placeFirstRender } from "../src/lib/place-first.js";
import { PLACE_NAME_CHOICES, placesByName } from "../src/site/places.js";
import { placesLangXml } from "../src/site/sitemaps.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { placeMeta } from "../src/site/meta.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { robotsTxt } from "../src/site/discovery.js";
import { DEFAULT_PLACE_TIMEOUT_MS, DEFAULT_TILE_TIMEOUT_MS } from "../src/lib/env.js";
import { API_BASE, RELEASE_A, createApiMock, type ApiMock, type MockReply } from "./api-mock.js";
import { catalogueOf, locationWith, type FakeGemeinde } from "./place-api-fake.js";

/** Every Gemeinde's page in the catalogue (Release A `min_population=0`): slug, name, key. */
const PLACES = [
  ["koeln", "Köln", "05315000"],
  ["muenchen", "München", "09162000"],
  ["frankfurt-am-main", "Frankfurt am Main", "06412000"],
  ["frankfurt-oder", "Frankfurt (Oder)", "12053000"],
  ["halle-saale", "Halle (Saale)", "15002000"],
  ["halle-westf", "Halle (Westf.)", "05754012"],
  ["alsdorf", "Alsdorf", "05334002"],
  ["neustadt-in-holstein", "Neustadt in Holstein", "01055032"],
  ["kehl", "Kehl", "08317057"],
] as const;
const problem = (status: number) => (): MockReply => ({ status, body: { type: "about:blank", title: "x", status } });
const hang = (signal: AbortSignal | undefined) =>
  new Promise<never>((_, reject) => signal?.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" }))));
type Behaviour = {
  /** the place overview (the page's cards): an HTTP status the API answers, `hang`, or answering after `ms` */
  readonly cards?: number | "hang" | { readonly ms: number };
  /** the bundle of the cards: an HTTP status the API answers, the overview answered */
  readonly bundle?: number;
  /** the catalogue: answered, or an HTTP status */
  readonly index?: number;
  /** the catalogue answering only after this many ms (a cold read of every Gemeinde) */
  readonly indexMs?: number;
  readonly gemeinde?: FakeGemeinde;
};
/** The API mock behind the place reads, with the overview and the catalogue behaving as `b` says. */
function mockApi(b: Behaviour = {}): { readonly mock: ApiMock; readonly cache: ApiCache } {
  const g = b.gemeinde === undefined ? { name: "Köln", slug: "koeln", code: "05315000", inside: true } : b.gemeinde;
  const mock = createApiMock({
    offered: RELEASE_A,
    fields: "all",
    respond: {
      describeLocation: () => ({ status: 200, body: locationWith(g) }),
      listCatalogue: b.index === undefined ? catalogueOf(PLACES) : problem(b.index),
      ...(typeof b.cards === "number" ? { getPlaceOverview: problem(b.cards) } : {}),
      ...(b.bundle === undefined ? {} : { listPlaceCards: problem(b.bundle) }),
    },
  });
  const fetchImpl: typeof mock.fetch = (url, init) => {
    const signal = (init as { signal?: AbortSignal } | undefined)?.signal;
    // a slug the catalogue does not hold: the API's own 404 for its overview
    const slug = /\/v1\/places\/([^/]+)\/overview/u.exec(new URL(String(url)).pathname)?.[1];
    if (slug !== undefined && !PLACES.some(([s]) => s === decodeURIComponent(slug))) return Promise.resolve(new Response(JSON.stringify({ type: "https://api.viafrei.de/problems/not-found", title: "Not Found", status: 404 }), { status: 404, headers: { "content-type": "application/problem+json" } }));
    if (b.indexMs !== undefined && String(url).includes("/v1/catalogue/")) {
      const late = b.indexMs;
      return new Promise((resolve) => setTimeout(() => resolve(mock.fetch(url, init)), late));
    }
    if (!String(url).includes("/overview") || b.cards === undefined || typeof b.cards === "number") return mock.fetch(url, init);
    if (b.cards === "hang") return hang(signal);
    const ms = b.cards.ms;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => resolve(mock.fetch(url, init)), ms);
      signal?.addEventListener("abort", () => {
        clearTimeout(t);
        reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
      });
    });
  };
  return { mock, cache: createApiCache({ baseUrl: API_BASE, fetchImpl, env: {} }) };
}
const api = (b: Behaviour = {}, timeoutMs = 500) => {
  const { cache } = mockApi(b);
  return { api: cache, index: cache, timeoutMs };
};
const post = (body: unknown, type = "application/json"): Request => new Request("http://shell/fragment/place", { method: "POST", headers: { "content-type": type, "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 15_8 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Mobile/15E148 Safari/604.1" }, body: typeof body === "string" ? body : JSON.stringify(body) });
const NO_REFRESH = { timeoutMs: 500 };
const route = (req: Request, b: Behaviour = {}) => {
  const m = mockApi(b);
  return { mock: m.mock, res: placeRoute(req, NO_REFRESH, { cache: m.cache, timeoutMs: 500 }) };
};

// the place index is held per process (`cachedPlaceIndex`): each test starts from a cold one
beforeEach(() => clearHeldPlaceIndex());

describe("POST /fragment/place", () => {
  it("answers a point's cards with the pill's headers; the point snapped to its Gemeinde names the page's slug", async () => {
    const { mock, res } = route(post({ at: "pt:50.94,6.96", lang: "en" }));
    const r = await res;
    expect(r.status).toBe(200);
    // the key asked goes back unchanged (0.11.7: the device's cell, never the five-decimal point the API is asked at)
    expect(r.headers.get("place-key")).toBe("pt:50.94,6.96");
    expect(decodeURIComponent(r.headers.get("place-label") ?? "")).toBe("Köln");
    // #1065 (steward C2): the fuel fragments' headers
    expect(r.headers.get("cache-control")).toBe("private, no-store");
    expect(r.headers.get("x-robots-tag")).toBe("noindex, nofollow, noarchive, nosnippet");
    expect(mock.calls[0]?.operationId).toBe("describeLocation");
    // #1143: the place page's slug rides beside its name, so the pill links to the place it names
    const snapped = await route(post({ at: "pt:50.94,6.96", lang: "en", snap: true })).res;
    expect([snapped.headers.get("place-key"), snapped.headers.get("place-slug")]).toEqual(["slug:koeln", "koeln"]);
  });

  // #1070: a position outside Germany — the island remembers nothing on either.
  it("a far position is answered with 'Ganz Deutschland' and place-outside: far, never a 404 (#1070)", async () => {
    for (const [lang, word] of [["de", "Ganz Deutschland"], ["en", "All of Germany"]] as const) {
      const res = await route(post({ at: "pt:48.855,2.355", lang, how: "browser" }), { gemeinde: null }).res;
      expect(res.status).toBe(200);
      expect(res.headers.get("place-outside")).toBe("far");
      expect(decodeURIComponent(res.headers.get("place-label") ?? "")).toBe(word);
      const html = await res.text();
      expect(html).toMatch(/^<section class="place" id="place-cards"/);
      expect(all(html, ".place__far")).toHaveLength(1);
      expect(html).not.toContain("48.855");
    }
    // the API's own not-found of a Gemeinde key is still "no such place"
    expect((await route(post({ at: "slug:koeln", lang: "de" }), { cards: 404 }).res).status).toBe(404);
  });
  it("a border position passes place-outside: border beside the nearest German place (#1070)", async () => {
    const res = await route(post({ at: "pt:48.58,7.7475", lang: "de", snap: true }), { gemeinde: { name: "Kehl", slug: "kehl", code: "08317057", inside: false } }).res;
    expect(res.status).toBe(200);
    expect(res.headers.get("place-outside")).toBe("border");
    expect(res.headers.get("place-key")).toBe("slug:kehl");
  });

  it("refuses a GET, a form post, an oversized body, a bad key or language — and asks the API nothing", async () => {
    const m = mockApi();
    const ask = (r: Request) => placeRoute(r, NO_REFRESH, { cache: m.cache, timeoutMs: 500 });
    expect((await ask(new Request("http://shell/fragment/place?at=ags:05315000"))).status).toBe(405);
    expect((await ask(post("at=ags:05315000&lang=de", "application/x-www-form-urlencoded"))).status).toBe(400);
    expect((await ask(post({ at: "ags:05315000", lang: "de", pad: "x".repeat(600) }))).status).toBe(400);
    expect((await ask(post({ at: "Köln", lang: "de" }))).status).toBe(404);
    expect((await ask(post({ at: "ags:05315000", lang: "ja" }))).status).toBe(400);
    expect(m.mock.calls).toEqual([]);
  });

  it("an AGS key is the Gemeinde's page through the catalogue; one the catalogue does not list is the 404; a catalogue that does not answer is no 404", async () => {
    const ok = await route(post({ at: "ags:05315000", lang: "de" })).res;
    expect([ok.status, ok.headers.get("place-key"), ok.headers.get("place-slug")]).toEqual([200, "slug:koeln", "koeln"]);
    expect((await route(post({ at: "ags:09999999", lang: "de" })).res).status).toBe(404);
    expect((await route(post({ at: "ags:05315000", lang: "de" }), { index: 503 }).res).status).toBe(503);
  });

  it("reads at most 512 BYTES of the body and no further (review N3)", async () => {
    const m = mockApi();
    const ask = (r: Request) => placeRoute(r, NO_REFRESH, { cache: m.cache, timeoutMs: 500 });
    // an endless upload with no content-length: refused after the cap, the rest never pulled
    let pulls = 0;
    let cancelled = false;
    const endless = new ReadableStream<Uint8Array>({
      pull(c) {
        pulls += 1;
        c.enqueue(new TextEncoder().encode(" ".repeat(100)));
      },
      cancel() {
        cancelled = true;
      },
    });
    const streamed = new Request("http://shell/fragment/place", { method: "POST", headers: { "content-type": "application/json" }, body: endless, duplex: "half" } as RequestInit);
    expect((await ask(streamed)).status).toBe(400);
    expect(pulls).toBeLessThanOrEqual(8);
    expect(cancelled).toBe(true);
    // bytes, not characters: with 240 umlauts the body is under 512 characters and over 512 bytes
    expect((await ask(post(`{"at":"ags:05315000","lang":"de","p":"${"ä".repeat(240)}"}`))).status).toBe(400);
    // a declared length above the cap is refused before any read
    const declared = new Request("http://shell/fragment/place", { method: "POST", headers: { "content-type": "application/json", "content-length": "513" }, body: JSON.stringify({ at: "ags:05315000", lang: "de" }) });
    expect((await ask(declared)).status).toBe(400);
    expect(m.mock.calls).toEqual([]);
    // and a body of exactly 512 bytes is read whole
    const base = JSON.stringify({ at: "pt:50.94,6.96", lang: "de", p: "" });
    const exact = JSON.stringify({ at: "pt:50.94,6.96", lang: "de", p: "x".repeat(512 - base.length) });
    expect(new TextEncoder().encode(exact).byteLength).toBe(512);
    expect((await ask(post(exact))).status).toBe(200);
  });

  it("the header search refuses a GET and fewer than 2 characters before any read", async () => {
    const never = { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: () => Promise.reject(new Error("asked")), env: {} }) };
    expect((await suggestRoute(new Request("http://shell/fragment/suggest"), never)).status).toBe(405);
    const short = await suggestRoute(new Request("http://shell/fragment/suggest", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ q: "K", lang: "de" }) }), never);
    expect(short.status).toBe(400);
  });
});

describe("the place pages", () => {
  it("render at their canonical address, the stored slug, in every language (#892)", async () => {
    expect(await resolvePlacePage("de", "koeln", api())).toMatchObject({ state: "current", slug: "koeln" });
    expect(await resolvePlacePage("en", "koeln", api())).toMatchObject({ state: "current", slug: "koeln", place: { at: "slug:koeln" } });
  });
  it("read the slug's overview by its slug, never an AGS from the address", async () => {
    const m = mockApi();
    await resolvePlacePage("de", "koeln", { api: m.cache, index: m.cache, timeoutMs: 500 });
    const overview = m.mock.calls.filter((c) => c.operationId === "getPlaceOverview");
    expect(overview.map((c) => c.url.pathname)).toEqual(["/v1/places/koeln/overview"]);
  });
  it("an address that is no slug at all (an AGS, a digit run) is no page", async () => {
    const m = mockApi();
    expect(await resolvePlacePage("de", "05315000-koeln", { api: m.cache, index: m.cache, timeoutMs: 500 })).toEqual({ state: "unknown", near: [] });
    expect(m.mock.calls.some((c) => c.operationId === "getPlaceOverview")).toBe(false);
  });
  it("an unknown place (the API's own 404) is missing; an API that did not answer is never missing", async () => {
    expect(await resolvePlacePage("de", "atlantis", api({ cards: 404 }))).toEqual({ state: "unknown", near: [] });
    // an overview that failed: the loading page, named from the catalogue
    expect(await resolvePlacePage("de", "koeln", api({ cards: 500 }))).toMatchObject({ state: "current", place: { label: "Köln" } });
    // neither the overview nor the catalogue: unavailable
    expect(await resolvePlacePage("de", "koeln", api({ cards: 500, index: 500 }))).toEqual({ state: "untold" });
    expect(await resolvePlacePage("de", "koeln", api({ cards: 503, index: 503 }))).toEqual({ state: "untold" });
  });
  it("are listed in their own sitemaps, one per language, the address only (no list gives a day a place page changed, viafrei-web#358; alternates in the page's head, 2.4.2), and robots.txt names each (#715)", () => {
    const locs = LIVE_LANGS.flatMap((l) => [...placesLangXml(l, ["koeln"]).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]));
    expect(locs).toEqual(LIVE_LANGS.map((l) => `https://viafrei.de/${l}/place/koeln`));
    expect(placesLangXml("en", ["koeln"])).not.toContain("hreflang");
    expect(robotsTxt()).toMatch(/^Sitemap: https:\/\/viafrei\.de\/sitemap-places\.xml$/m);
    for (const l of LIVE_LANGS) expect(robotsTxt().includes(`Sitemap: https://viafrei.de/sitemap-places-${l}.xml`), l).toBe(true);
  });
});

describe("a place page waits on a slow API inside its own two-second deadline, never past it (#709, #1166)", () => {
  it("a cold API inside the page's deadline is the page, not a 503", async () => {
    expect(await resolvePlacePage("de", "koeln", api({ cards: { ms: 150 } }, 400))).toMatchObject({ state: "current" });
    expect(await resolvePlacePage("de", "koeln", api({ cards: { ms: 150 } }, 400))).not.toMatchObject({ state: "unknown" });
  });
  it("#1166: no page waits on the API above the two-second ceiling — the default page deadline is the tiles' 2 s, and a place page's whole budget is 2 s", () => {
    expect(DEFAULT_PLACE_TIMEOUT_MS).toBe(2_000);
    expect(DEFAULT_PLACE_TIMEOUT_MS).toBeLessThanOrEqual(DEFAULT_TILE_TIMEOUT_MS);
    expect(PLACE_PAGE_BUDGET_MS).toBe(2_000);
    expect(PLACE_PAGE_CARDS_MS).toBeLessThan(PLACE_PAGE_BUDGET_MS);
  });
  it("both place pages and the island's place fragment use the place deadline; the home, tiles and suggestions keep the panel deadline", () => {
    const src = (p: string): string => readFileSync(new URL(`../src/${p}`, import.meta.url), "utf8");
    for (const p of ["pages/[lang]/place/[slug].astro", "pages/fragment/place.ts"]) {
      expect(src(p), p).toContain("timeoutMs: env.placeTimeoutMs");
      expect(src(p), p).not.toContain("env.tileTimeoutMs");
    }
    // the header's suggestions wait the search's own deadline (`HEADER_SUGGEST_TIMEOUT_MS`), not a tile's
    for (const p of ["layouts/Home.astro"]) expect(src(p), p).toContain("timeoutMs: env.tileTimeoutMs");
  });
  it("one card refreshed in place waits a tile's 2 s — a station's area card too, since its round was made fast (2.5.2, undoing the hotfix of 2026-10-30)", () => {
    const card = readFileSync(new URL("../src/pages/fragment/card.ts", import.meta.url), "utf8");
    expect(card).toContain("timeoutMs: env.tileTimeoutMs");
    expect(card).not.toContain("placeTimeoutMs");
  });
});

describe("a place page asked by its name alone (#739)", () => {
  // the overview of a slug the API does not have answers its 404: the typed name goes to the catalogue
  const o = (b: Behaviour = {}) => api(b);

  it("a stored slug is the page itself; a typed name (umlaut, capitals) is no address: the place it means is offered, in the asked language, never a redirect by a guess", async () => {
    expect(await resolvePlacePage("de", "koeln", o())).toMatchObject({ state: "current", slug: "koeln" });
    expect(await resolvePlacePage("de", "köln", o())).toEqual({ state: "unknown", near: [{ name: "Köln", path: "/de/place/koeln" }] });
    expect(await resolvePlacePage("en", "muenchen", o())).toMatchObject({ state: "current", slug: "muenchen" });
    expect(await resolvePlacePage("tr", "München", o())).toEqual({ state: "unknown", near: [{ name: "München", path: "/tr/place/muenchen" }] });
    // an exact name wins over the places it is a prefix of: "Frankfurt am Main" asked in full is one page
    expect(await resolvePlacePage("de", "Frankfurt am Main", o())).toEqual({ state: "unknown", near: [{ name: "Frankfurt am Main", path: "/de/place/frankfurt-am-main" }] });
    expect(await resolvePlacePage("de", "frankfurt-am-main", o())).toMatchObject({ state: "current" });
  });

  it("offers every place when several places carry the name — Frankfurt (Main and Oder), Halle", async () => {
    expect(await resolvePlacePage("de", "frankfurt", o())).toEqual({
      state: "unknown",
      near: [
        { name: "Frankfurt am Main", path: "/de/place/frankfurt-am-main" },
        { name: "Frankfurt (Oder)", path: "/de/place/frankfurt-oder" },
      ],
    });
    expect(await resolvePlacePage("en", "halle", o())).toEqual({
      state: "unknown",
      near: [
        { name: "Halle (Saale)", path: "/en/place/halle-saale" },
        { name: "Halle (Westf.)", path: "/en/place/halle-westf" },
      ],
    });
  });

  it("is missing for a name no page carries and a prefix that is not a whole word", async () => {
    expect(await resolvePlacePage("de", "atlantis", o())).toEqual({ state: "unknown", near: [] });
    // "frank" is not a word of "frankfurt-…": no match, never a guess
    expect(await resolvePlacePage("de", "frank", o())).toEqual({ state: "unknown", near: [] });
    // a short generic first word stands for no place (PLACE_NAME_PREFIX_MIN)
    expect(placesByName([{ slug: "bad-toelz" }, { slug: "bad-kissingen" }], "bad")).toEqual([]);
  });

  it("without the catalogue the API's own word still denies a slug, with no suggestions; nothing denies a typed name or an old key", async () => {
    for (const index of [500, 503] as const) {
      expect(await resolvePlacePage("de", "atlantis", o({ index }))).toEqual({ state: "unknown", near: [] });
      for (const name of ["köln", "05315000-koeln"]) expect(await resolvePlacePage("de", name, o({ index })), name).toEqual({ state: "untold" });
    }
  });

  it("a slug the API denies is not offered as itself, though the catalogue still lists it", async () => {
    const { index } = o();
    expect(await withNear("de", "koeln", index, 500)).toEqual({ state: "unknown", near: [] });
  });

  it("caps the choice at PLACE_NAME_CHOICES", () => {
    const many = Array.from({ length: PLACE_NAME_CHOICES + 5 }, (_, i) => ({ slug: `neustadt-${i}` }));
    expect(placesByName(many, "Neustadt")).toHaveLength(PLACE_NAME_CHOICES);
  });
});

describe("#1166: a place page answers inside two seconds — late cards are the page loading itself again once (owner 2026-12-22), never a 503 after 8 s", () => {
  /** The production deadline: what `readEnv()` hands the page (2 000 ms). */
  const prod = (b: Behaviour = {}) => api(b, DEFAULT_PLACE_TIMEOUT_MS);
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  /** Whether the answer is a person's page whose cards are the loading block. */
  const loading = (a: PlacePageAnswer | null): boolean => a?.state === "current" && first(a.place.html, "div.place-fill.place-fill--loading") !== null;
  /** The cards of a page that has them. */
  const cardsOf = (a: PlacePageAnswer | null): number => (a?.state === "current" ? all(a.place.html, "#place-cards article.pcard").length : 0);
  /** Resolve the page under fake time; `null` when it had not answered after `ms`. */
  const within = async (p: Promise<PlacePageAnswer>, ms: number): Promise<PlacePageAnswer | null> => {
    let out: PlacePageAnswer | null = null;
    void p.then((a) => (out = a));
    await vi.advanceTimersByTimeAsync(ms);
    return out;
  };

  it("cards later than the page's deadline: the page renders (200) with the cards loading, the catalogue's name and its own address", async () => {
    const a = await within(resolvePlacePage("de", "koeln", prod({ cards: "hang" })), PLACE_PAGE_CARDS_MS + 50);
    expect(a).not.toBeNull();
    expect(a).toMatchObject({ state: "current", slug: "koeln", place: { at: "slug:koeln", label: "Köln", point: false, slug: "koeln" } });
    const page = a as Extract<PlacePageAnswer, { state: "current" }>;
    // owner 2026-12-22: the late block the page's reload script reads (`lib/late-reload.ts`), never a placeholder the
    // filler fills: filled cards were not the page (no departures steps, topic bar, refresh, first block, icons)
    const late = first(page.place.html, "div#place-late.place-fill.place-fill--loading");
    expect(late).not.toBeNull();
    expect(all(page.place.html, "[data-vf-fill]")).toEqual([]);
    const notes = all(late!, "p.place-fill__note");
    expect(text(notes[0]!)).toBe("Die Karten für diesen Ort werden geladen …");
    // the link to load the page again: hidden while the script waits for its one reload, and for a reader without script
    expect(notes[1]!.attrs).toHaveProperty("hidden");
    expect(first(notes[1]!, "a")?.attrs["href"]).toBe("/de/place/koeln");
    expect(text(first(late!, "noscript p.place-fill__note a")!)).toBe("Seite neu laden, um die Karten zu sehen");
    expect(late!.attrs["data-vf-failtext"]).toBe("Dieser Ort ließ sich gerade nicht laden.");
  });

  it("in every language the placeholder speaks the page's language and links the page's own address", async () => {
    const a = await within(resolvePlacePage("en", "muenchen", prod({ cards: "hang" })), PLACE_PAGE_CARDS_MS + 50);
    const page = a as Extract<PlacePageAnswer, { state: "current" }>;
    expect(page.place.label).toBe("München");
    expect(page.place.html).toContain("The cards for this place are loading");
    const reload = first(page.place.html, "noscript p.place-fill__note a");
    expect(reload?.attrs["href"]).toBe("/en/place/muenchen");
    expect(text(reload!)).toBe("Reload the page to see the cards");
  });

  it("cards the API failed to give are the same loading page, at once", async () => {
    const a = await within(resolvePlacePage("de", "koeln", prod({ cards: 500 })), 20);
    expect(a).toMatchObject({ state: "current", place: { label: "Köln" } });
    expect(loading(a)).toBe(true);
  });

  /** A person's page inside a request's scope, as the middleware runs it: the answer and what its line will say. */
  const asRequest = async (b: Behaviour, ms: number, cls?: "search") => {
    const req = newApiProblems();
    const run = () => resolvePlacePage("de", "koeln", prod(b));
    const a = await within(inApiProblems(req, () => (cls === undefined ? run() : withAgentClass(cls, run))), ms);
    const html = a?.state === "current" ? a.place.html : "";
    return { late: first(html, "#place-late"), why: pageLateOf(req), html };
  };

  it("only cards still on their way are worth the page's one reload: the block the script reloads, marked late on the page's line", async () => {
    const r = await asRequest({ cards: "hang" }, PLACE_PAGE_CARDS_MS + 50);
    expect(r.late).not.toBeNull();
    // no cause on the block: the script reads that as cards that may be there next time
    expect(r.late!.attrs).not.toHaveProperty("data-vf-late");
    expect(r.late!.attrs["aria-busy"]).toBe("true");
    expect(r.why).toBe("late");
  });

  it.each([429, 503])("cards the API refused (%i) are not asked again by a reload: the message and the link at once, marked refused", async (status) => {
    const r = await asRequest({ cards: status }, 20);
    expect(r.late?.attrs["data-vf-late"]).toBe("refused");
    expect(r.late?.attrs["class"]).toBe("place-fill place-fill--loading is-error");
    const notes = all(r.late!, "p.place-fill__note");
    expect(text(notes[0]!)).toBe("Dieser Ort ließ sich gerade nicht laden.");
    expect(notes[1]!.attrs).not.toHaveProperty("hidden");
    expect(first(notes[1]!, "a")?.attrs["href"]).toBe("/de/place/koeln");
    expect(r.why).toBe("refused");
  });

  it("cards whose read failed (a 500) are not asked again by a reload either: the same message and link, marked failed", async () => {
    const r = await asRequest({ cards: 500 }, 20);
    expect(r.late?.attrs["data-vf-late"]).toBe("failed");
    expect(all(r.late!, "[hidden], noscript")).toEqual([]);
    expect(r.why).toBe("failed");
  });

  it("a bundle the API refused, the place itself read: a person's whole page, each card saying so; no page for a script", async () => {
    const page = (ua: string) => within(resolvePlacePage("de", "koeln", { ...prod({ bundle: 503 }), request: { method: "GET", headers: new Headers({ "user-agent": ua }) } }), 50);
    const person = await page("Mozilla/5.0");
    expect(loading(person)).toBe(false);
    expect((person as Extract<PlacePageAnswer, { state: "current" }>).place.html).toContain(BLOCKS_COPY.de.place.error);
    expect(await page("curl/8.7.1")).toEqual({ state: "untold" });
  });

  it("a page with its cards has no mark on its line; a verified crawler's late one, which is no page, has", async () => {
    const whole = await asRequest({}, 20);
    expect(whole.late).toBeNull();
    expect(whole.why).toBeUndefined();
    const crawler = await asRequest({ cards: 503 }, CRAWLER_PAGE_BUDGET_MS + 10, "search");
    expect(crawler.late).toBeNull();
    expect(crawler.html).toBe("");
    expect(crawler.why).toBe("refused");
  });

  it("the late block asks nothing of its own: the reload is the address again, its charging filter with it", async () => {
    const a = await within(resolvePlacePage("de", "koeln", { ...prod({ cards: "hang" }), ev: "ev_op=swm&ev_free=1" }), PLACE_PAGE_CARDS_MS + 50);
    const html = (a as Extract<PlacePageAnswer, { state: "current" }>).place.html;
    expect(first(html, "#place-late")).not.toBeNull();
    expect(all(html, "[data-vf-body]")).toEqual([]);
  });

  it("cards that take 1,300 ms (late at the 1,200 ms the page waited before 2026-12-22) are in the page: composed by the server, whole", async () => {
    expect(PLACE_PAGE_CARDS_MS).toBeGreaterThanOrEqual(1_500);
    const a = await within(resolvePlacePage("de", "koeln", prod({ cards: { ms: 1_300 } })), 1_400);
    expect(a).toMatchObject({ state: "current", slug: "koeln" });
    expect(loading(a)).toBe(false);
    expect(cardsOf(a)).toBeGreaterThan(0);
  });

  it("the longer wait holds no API permit longer: each permit is back at its answer's head, and no read waited for one", async () => {
    const req = newApiProblems();
    const a = await within(inApiProblems(req, () => resolvePlacePage("de", "koeln", prod({ cards: { ms: 1_300 } }))), 1_400);
    expect(cardsOf(a)).toBeGreaterThan(0);
    const timing = pageTimingOf(req);
    // the page line's own figures (`lib/page-timing.ts`): a permit covers the API's call alone, whatever the page waits
    expect(timing).toMatchObject({ heldOverMs: 0, heldOverMaxMs: 0, queueMs: 0, queueMaxMs: 0 });
    expect(timing.callMaxMs).toBeGreaterThanOrEqual(1_300);
    expect(timing.callMaxMs).toBeLessThan(PLACE_PAGE_CARDS_MS);
  });

  it("cards that answer after the page stopped waiting are kept: the page loaded again has them at once, with no second wait", async () => {
    const o = prod({ cards: { ms: 1_800 } });
    const late = await within(resolvePlacePage("de", "koeln", o), PLACE_PAGE_BUDGET_MS);
    expect(loading(late)).toBe(true);
    // the reload, after the reads' own two seconds have passed: answered from what they kept
    const again = await within(resolvePlacePage("de", "koeln", o), 20);
    expect(again).not.toBeNull();
    expect(loading(again)).toBe(false);
    expect(cardsOf(again)).toBeGreaterThan(0);
  });

  it("cards inside the deadline are the page as before: no placeholder, not deferred", async () => {
    const a = await within(resolvePlacePage("de", "koeln", prod()), 20);
    expect(a).toMatchObject({ state: "current", slug: "koeln" });
    expect(loading(a)).toBe(false);
    expect((a as Extract<PlacePageAnswer, { state: "current" }>).place.html).not.toContain("data-vf-fill");
  });

  it("an unknown slug (the API's own 404) is still the 404", async () => {
    expect(await within(resolvePlacePage("de", "atlantis", prod({ cards: 404 })), 20)).toEqual({ state: "unknown", near: [] });
  });

  it("a cold process never waits for the whole place index: late cards answer inside the reserve, and once the index arrives it names the next page at once", async () => {
    const o = prod({ cards: "hang", indexMs: 3_000 });
    const t0 = Date.now();
    let first: PlacePageAnswer | null = null;
    let tookMs = -1;
    void resolvePlacePage("de", "koeln", o).then((a) => {
      first = a;
      tookMs = Date.now() - t0;
    });
    await vi.advanceTimersByTimeAsync(PLACE_PAGE_BUDGET_MS + 10);
    // no overview, no index yet: the 503 inside the budget, never a wait for the 3 s read
    expect(first).toEqual({ state: "untold" });
    expect(tookMs).toBeGreaterThanOrEqual(0);
    expect(tookMs).toBeLessThanOrEqual(PLACE_PAGE_BUDGET_MS);
    // the read went on in the background; the process holds the index once it arrived
    await vi.advanceTimersByTimeAsync(3_000);
    expect((await cachedPlaceIndex(o.index, 1))?.some((e) => e.slug === "koeln")).toBe(true);
    const next = await within(resolvePlacePage("de", "koeln", o), PLACE_PAGE_CARDS_MS + 50);
    expect(next).toMatchObject({ state: "current", place: { label: "Köln" } });
  });

  it("a held index answers at once while its next read is still out", async () => {
    const o = prod({ indexMs: 1_000 });
    void cachedPlaceIndex(o.index);
    await vi.advanceTimersByTimeAsync(1_100);
    let held: unknown = null;
    void cachedPlaceIndex(o.index, 1).then((x) => (held = x));
    await vi.advanceTimersByTimeAsync(0);
    expect(Array.isArray(held) && held.length > 0).toBe(true);
  });

  it("late cards and no name to title the page with: a 503 inside the budget, never a page named by a guess", async () => {
    const a = await within(resolvePlacePage("de", "koeln", prod({ cards: "hang", index: 500 })), PLACE_PAGE_BUDGET_MS + 10);
    expect(a).toEqual({ state: "untold" });
  });

  it("#1310 A2: a verified crawler's cards may take as long as its budget; a person's two seconds give the loading page", async () => {
    // the API ends a call after two seconds: the first round finds nothing, the second one its answer
    const slow = prod({ cards: "hang" });
    const ready = prod();
    let rounds = 0;
    const get: ApiCache["get"] = (path, params, opt) => {
      if (path === "/v1/places/{placeId}/overview") rounds++;
      return (rounds > 1 ? ready.api : slow.api).get(path, params, opt);
    };
    const a = await within(withAgentClass("search", () => resolvePlacePage("de", "koeln", { ...slow, api: { ...slow.api, get } })), CRAWLER_PAGE_BUDGET_MS);
    expect(a).toMatchObject({ state: "current", slug: "koeln", place: { label: "Köln" } });
    expect(cardsOf(a)).toBeGreaterThan(0);
    const p = await within(resolvePlacePage("de", "koeln", prod({ cards: { ms: 3_000 } })), PLACE_PAGE_BUDGET_MS + 10);
    expect(loading(p)).toBe(true);
    expect(first((p as Extract<PlacePageAnswer, { state: "current" }>).place.html, "#place-late")).not.toBeNull();
  });

  // coordinator 2026-12-30: whole or none; a held copy is replayed over the 503 (`verifiedReplay`)
  it.each<[string, Record<string, string>, "search" | undefined, number]>([
    ["a verified crawler", {}, "search", CRAWLER_PAGE_BUDGET_MS],
    ["a script", { "user-agent": "curl/8.7.1" }, undefined, PLACE_PAGE_BUDGET_MS],
  ])("%s gets no page without its cards: untold once its budget is spent, at once when they failed; the whole page while they came in time", async (_, headers, cls, budget) => {
    const ask = (b: Behaviour) => resolvePlacePage("de", "koeln", { ...prod(b), request: { method: "GET", headers: new Headers(headers) } });
    const run = (b: Behaviour, ms: number) => within(cls === undefined ? ask(b) : withAgentClass(cls, () => ask(b)), ms);
    expect(await run({ cards: "hang" }, budget + 10)).toEqual({ state: "untold" });
    expect(await run({ cards: 500 }, 20)).toEqual({ state: "untold" });
    const whole = await run({ cards: { ms: 1_300 } }, budget);
    expect(loading(whole)).toBe(false);
    expect(cardsOf(whole)).toBeGreaterThan(0);
  });

  it("placeFirstRender: the cards' least wait (CARDS_MIN_MS) never goes past the page's budget", async () => {
    const head = { method: "HEAD", headers: { get: () => null } };
    let out: string | null = null;
    void placeFirstRender("slug:koeln", "de", { api: prod({ cards: "hang" }).api, timeoutMs: DEFAULT_PLACE_TIMEOUT_MS, how: "page", request: head, deadlineMs: 10, endsAt: Date.now() + 100 }).then((r) => (out = r.kind));
    await vi.advanceTimersByTimeAsync(100);
    expect(out).toBe("deferred");
    expect(CARDS_MIN_MS).toBeGreaterThan(100);
  });

  it("a request whose budget is partly spent (a legacy lookup before it) gives the page only what is left", async () => {
    const endsAt = Date.now() + 600;
    const a = await within(resolvePlacePage("de", "koeln", { ...prod({ cards: "hang" }), endsAt }), 600);
    expect(a).toMatchObject({ state: "current", place: { label: "Köln" } });
    expect(loading(a)).toBe(true);
  });

  it("the deferred page's meta description is the place's own, from the catalogue's name, in every language — never empty (#1141)", async () => {
    for (const lang of LIVE_LANGS) {
      const a = await within(resolvePlacePage(lang, "koeln", prod({ cards: "hang" })), PLACE_PAGE_CARDS_MS + 50);
      expect(loading(a), lang).toBe(true);
      const page = a as Extract<PlacePageAnswer, { state: "current" }>;
      // what PlacePage.astro puts in the head (pinned below as its source): the plain title, written before the cards
      const meta = placeMeta(page.place.label, lang);
      expect(meta.description, lang).toBe(placeMeta("Köln", lang).description);
      expect(meta.description, lang).toContain("Köln");
      expect(meta.description.length, lang).toBeGreaterThanOrEqual(60);
      expect(meta.description, lang).not.toMatch(/\{place\}|place\.pageDescription/);
      expect(meta.title, lang).toContain("Köln");
    }
    const layout = readFileSync(new URL("../src/layouts/PlacePage.astro", import.meta.url), "utf8");
    // the head's meta IS that one: nothing after it in the same object overrides its title or description
    expect(layout).toContain("const meta = placeMeta(label, lang);");
    expect(layout).toMatch(/dynamic=\{\{ \.\.\.meta, path: placePath\(lang, slug\), alternates, jsonLd: [^}]*\}\}/);
  });

  it("a fuel, charging or motorway page IS its fragment (head, 301, 404 come from it): a late read is answered at the page deadline, now 2 s — a 503 with Retry-After (`lib/page-answer.ts`)", () => {
    const src = (p: string): string => readFileSync(new URL(`../src/${p}`, import.meta.url), "utf8");
    for (const p of ["pages/[lang]/fuel/[slug].astro", "pages/[lang]/charging/[slug].astro", "pages/[lang]/autobahn/[road]/[...rest].astro", "pages/[lang]/autobahn.astro"]) {
      expect(src(p), p).toContain("timeoutMs: env.placeTimeoutMs");
    }
    // the legacy redirects and the motorway fragments are bounded by the same 2 s
    expect(src("middleware.ts")).toContain("timeoutMs: env.placeTimeoutMs");
    for (const p of ["pages/fragment/motorway-near.ts", "pages/fragment/motorway-fuel.ts"]) expect(src(p), p).toContain("timeoutMs: env.placeTimeoutMs");
  });

  it("the page loads the filler under the nonce and is never kept (a loading page is not a finished one)", () => {
    const layout = readFileSync(new URL("../src/layouts/PlacePage.astro", import.meta.url), "utf8");
    expect(layout).toContain('Astro.response.headers.set("Cache-Control", "no-store");');
    // SOURCE text (an Astro template), read as such: the filler's script element, inline under the nonce
    expect(layout).toMatch(/<script is:inline set:html=\{fillScript\(\)\} \/>/);
  });
});
