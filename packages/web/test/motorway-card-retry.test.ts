/**
 * Owner 2026-12-16 (prod 0.12.14, the A44 page: "Die Parkplätze sind gerade nicht lesbar" while the site's limiter was
 * full): a motorway card whose read failed with no copy held keeps its error sentence for a crawler and a client without
 * script, and the browser asks `/fragment/motorway-card` again, bounded: two asks, through the same API cache and so the
 * same limiter, with the card's height reserved. This holds the markup, the route and the address; the script is run in
 * `motorway-card-retry-script.test.ts`.
 */
import { readFileSync } from "node:fs";
import { all, text as nodeText } from "@viafrei/design/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApiCache, createApiLimiter } from "../src/api/cache.js";
import { fetchMotorwayPageFromApi } from "../src/blocks/motorway-page.js";
import { chargingCard, parkingCard } from "../src/blocks/motorway-layers.js";
import { cardErrorHtml, cardHtml } from "../src/blocks/motorway-card.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { t } from "../src/i18n/index.js";
import { FRAGMENT_DISALLOW } from "../src/site/discovery.js";
import {
  CARD_RETRY_HEADERS,
  CARD_RETRY_KINDS,
  CARD_RETRY_ON,
  CARD_RETRY_ROUTE,
  CARD_RETRY_WAITS_MS,
  cardRetryAskOf,
  cardRetryRoute,
  cardSectionOf,
  carriesCardRetry,
  cardRetryWaitsOf,
  motorwayRetryHref,
} from "../src/lib/motorway-retry.js";
import { API_BASE, createApiMock, problem, snapshotOf, type ApiMock } from "./api-mock.js";

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
const NOW = new Date((snapshotOf<{ meta: { generatedAt: string } }>("getMotorwayConditions")?.meta.generatedAt) ?? "2026-12-16T12:00:00Z");
const RETRY = { href: "/fragment/motorway-card?lang=de&road=A3&card=parking", waitsMs: CARD_RETRY_WAITS_MS };
const refused = () => problem(503, "upstream_unavailable");
/** The A3 with two SYNTHETIC junctions (as `motorway-page-13.test.ts`): a road with a course, so its live cards are placed; in the register's order, so an exit page has its Ampel read. */
const motorways = (): unknown => {
  const s = snapshotOf<{ data: Record<string, unknown>[]; meta: unknown }>("listMotorways");
  if (s === undefined) throw new Error("no recorded listMotorways");
  const exits = [
    { id: "lcl:118", number: "118", name: "AS Pocking", kind: "junction", state: "09", lat: 48.40123, lon: 13.30456, order: 1 },
    { id: "lcl:115", number: "115", name: "AS Passau-Nord", kind: "junction", state: "09", lat: 48.6, lon: 13.4, order: 2 },
  ];
  return { ...s, data: [{ ...s.data[0], road: "A3", name: "A3", exits }] };
};

/** A road page's fragment with the API answering as recorded, each operation in `fail` refused. */
const cacheOf = (fail: readonly string[] = [], limiter = createApiLimiter(16)) => {
  const respond = { listMotorways: () => ({ status: 200, body: motorways() }), ...Object.fromEntries(fail.map((op) => [op, refused])) };
  const m = createApiMock({ respond });
  mocks.push(m);
  return { m, cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {}, limiter }) };
};
const roadPage = async (fail: readonly string[] = [], o: Parameters<typeof fetchMotorwayPageFromApi>[3] = {}): Promise<string> => {
  const { cache } = cacheOf(fail);
  const r = await fetchMotorwayPageFromApi("de", "A3", cache, o, () => NOW);
  if (r.kind !== "page") throw new Error(`no page: ${r.kind}`);
  return r.html;
};

describe("the card's address", () => {
  it("is the fragment's, for A-roads and exit segments only", () => {
    expect(CARD_RETRY_ROUTE).toBe("/fragment/motorway-card");
    expect(CARD_RETRY_KINDS).toEqual(["parking", "charging"]);
    expect(CARD_RETRY_WAITS_MS).toEqual([1500, 3750]);
    expect(CARD_RETRY_ON).toBe(1);
    expect(motorwayRetryHref("de", "A44", null, "parking")).toBe("/fragment/motorway-card?lang=de&road=A44&card=parking");
    expect(motorwayRetryHref("en", "A3", "exit-115-passau-nord", "charging")).toBe("/fragment/motorway-card?lang=en&road=A3&card=charging&exit=exit-115-passau-nord");
    for (const road of ["A0", "B1", "A1000", "a3", "A3 "]) expect(motorwayRetryHref("de", road, null, "parking"), road).toBeNull();
    expect(motorwayRetryHref("de", "A3", "ausfahrt-1", "parking")).toBeNull();
  });

  it("reads an ask back, and refuses one it did not write", () => {
    const of = (q: string) => cardRetryAskOf(new URLSearchParams(q));
    expect(of("lang=de&road=A44&card=parking")).toEqual({ lang: "de", road: "A44", exit: null, card: "parking" });
    expect(of("lang=tr&road=A3&card=charging&exit=exit-115-passau-nord")).toEqual({ lang: "tr", road: "A3", exit: "exit-115-passau-nord", card: "charging" });
    for (const q of ["road=A44&card=parking", "lang=xx&road=A44&card=parking", "lang=de&road=B1&card=parking", "lang=de&road=A44&card=fuel", "lang=de&road=A44", "lang=de&road=A44&card=parking&exit=../x"]) expect(of(q), q).toBeNull();
    // what the page writes, it reads back
    for (const card of CARD_RETRY_KINDS) {
      const href = motorwayRetryHref("ru", "A7", "exit-1-a", card)!;
      expect(of(href.split("?")[1]!)).toEqual({ lang: "ru", road: "A7", exit: "exit-1-a", card });
    }
  });

  it("cuts a card's section out whole, its nested sections counted", () => {
    const html = `<p>x</p><section class="pcard mwk" id="mwk-parking" a="1"><h3>P</h3><section id="in"><p>1</p></section><p>2</p></section><section class="pcard mwk" id="mwk-charging"></section>`;
    expect(cardSectionOf(html, "mwk-parking")).toBe(`<section class="pcard mwk" id="mwk-parking" a="1"><h3>P</h3><section id="in"><p>1</p></section><p>2</p></section>`);
    expect(cardSectionOf(html, "mwk-charging")).toBe(`<section class="pcard mwk" id="mwk-charging"></section>`);
    expect(cardSectionOf(html, "mwk-fuel")).toBeNull();
    expect(cardSectionOf(`<section id="mwk-parking"><p>`, "mwk-parking")).toBeNull();
  });
});

/** The card's error lines in order (siblings of one parent), each with its text and whether it is hidden. */
function errorLines(html: string): readonly { readonly text: string; readonly hidden: boolean }[] {
  const ps = all(html, "section.mwk p.motorway__error");
  expect(new Set(ps.map((e) => e.parent)).size).toBe(1);
  const sibs = ps[0]?.parent?.children.filter((n) => "tag" in n) ?? [];
  const at = sibs.indexOf(ps[0]!);
  expect(sibs.slice(at, at + ps.length)).toEqual(ps);
  return ps.map((e) => ({ text: nodeText(e), hidden: "hidden" in e.attrs }));
}

describe("the card's markup", () => {
  const c = BLOCKS_COPY.de.mw;
  it("a failed read with a retry: the error as before, the loading sentence hidden beside it, the address and the reserved height", () => {
    const html = parkingCard("de", "A3", null, null, [], NOW, null, RETRY);
    expect(errorLines(html)).toEqual([{ text: c.parking.error, hidden: false }, { text: t("de", "tile.loading"), hidden: true }]);
    expect(html).toMatch(/^<section class="pcard mwk mwk--retry" id="mwk-parking" aria-labelledby="mwk-parking-t" data-retry="\/fragment\/motorway-card\?lang=de&amp;road=A3&amp;card=parking" data-retry-waits="1500,3750">/u);
    expect(carriesCardRetry(html)).toBe(true);
    const ch = chargingCard("de", null, NOW, null, undefined, { ...RETRY, href: "/fragment/motorway-card?lang=de&road=A3&card=charging" });
    expect(errorLines(ch)).toEqual([{ text: c.charging.error, hidden: false }, { text: t("de", "tile.loading"), hidden: true }]);
    expect(ch).toContain(`id="mwk-charging" aria-labelledby="mwk-charging-t" data-retry="/fragment/motorway-card?lang=de&amp;road=A3&amp;card=charging"`);
  });

  it("without a retry, or for a read that answered malformed, the card is as before", () => {
    expect(parkingCard("de", "A3", null, null, [], NOW)).toBe(cardHtml("de", "parking", c.cards.kind.parking, null, "", `<p class="motorway__error">${c.parking.error}</p>`));
    expect(chargingCard("de", null, NOW)).toBe(cardHtml("de", "charging", c.cards.kind.charging, null, "", `<p class="motorway__error">${c.charging.error}</p>`));
    const bad = { data: "x", meta: { generatedAt: NOW.toISOString(), notesByFamily: {} }, heldMs: 0, stale: false } as never;
    expect(carriesCardRetry(parkingCard("de", "A3", bad, null, [], NOW, null, RETRY))).toBe(false);
    expect(carriesCardRetry(chargingCard("de", bad, NOW, null, undefined, RETRY))).toBe(false);
    expect(cardErrorHtml("en", "a<b", undefined)).toBe(`<p class="motorway__error">a&lt;b</p>`);
    expect(carriesCardRetry(`<section class="pcard mwk" id="mwk-parking">`)).toBe(false);
  });
});

describe("the road page", () => {
  it("offers the retry on each live card whose read failed, never on one that answered", async () => {
    const ok = await roadPage();
    expect(carriesCardRetry(ok)).toBe(false);
    const failed = await roadPage(["listMotorwayParking", "listMotorwayCharging"]);
    expect(carriesCardRetry(failed)).toBe(true);
    expect(cardSectionOf(failed, "mwk-parking")).toContain(`data-retry="/fragment/motorway-card?lang=de&amp;road=A3&amp;card=parking"`);
    expect(cardSectionOf(failed, "mwk-charging")).toContain(`data-retry="/fragment/motorway-card?lang=de&amp;road=A3&amp;card=charging"`);
    // only the failed card: the others are as before
    const one = await roadPage(["listMotorwayParking"]);
    expect(cardSectionOf(one, "mwk-parking")).toContain("data-retry=");
    expect(cardSectionOf(one, "mwk-charging")).not.toContain("data-retry=");
  });

  it("an exit page's card names its exit; a layer choice or a card opened by its pager is never asked again", async () => {
    const both = ["listMotorwayParking", "listMotorwayCharging"];
    const exit = await roadPage(both, { segment: "exit-115-passau-nord", verdict: "listed" });
    expect(cardSectionOf(exit, "mwk-parking")).toContain(`data-retry="/fragment/motorway-card?lang=de&amp;road=A3&amp;card=parking&amp;exit=exit-115-passau-nord"`);
    // the pager's first rows (no card opened) keep it
    expect(carriesCardRetry(await roadPage(both, { paging: { open: null } }))).toBe(true);
    const layered = await roadPage(both, { layers: new Set(["parking", "charging"]) });
    expect(cardSectionOf(layered, "mwk-parking")).not.toBeNull();
    expect(carriesCardRetry(layered)).toBe(false);
    const opened = await roadPage(both, { paging: { open: { kind: "parking", pages: 2 } } });
    expect(carriesCardRetry(opened)).toBe(false);
  });
});

describe("the fragment route", () => {
  // the retry script's own fetch, as a browser sends it: same-origin, a fetch's destination and mode
  const PERSON = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", "sec-fetch-site": "same-origin", "sec-fetch-dest": "empty", "sec-fetch-mode": "cors" };
  const ask = (q: string, h: Record<string, string> = PERSON, method = "GET") => new Request(`https://viafrei.test${CARD_RETRY_ROUTE}?${q}`, { method, headers: h });
  const run = async (q: string, fail: readonly string[] = []) => {
    const { m, cache } = cacheOf(fail);
    const r = await cardRetryRoute(ask(q), { cache, timeoutMs: 1000, now: () => NOW });
    return { m, r, body: await r.text() };
  };

  it("answers the card's section once its read answers, never kept, never indexed", async () => {
    const { r, body } = await run("lang=de&road=A3&card=parking");
    expect(r.status).toBe(200);
    expect(Object.fromEntries(r.headers)).toMatchObject({ "content-type": CARD_RETRY_HEADERS["Content-Type"], "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" });
    expect(body).toMatch(/^<section class="pcard mwk[^"]*" id="mwk-parking"/u);
    expect(body).not.toContain("data-retry=");
    expect(body.endsWith("</section>")).toBe(true);
    expect((await run("lang=de&road=A3&card=charging")).body).toMatch(/^<section class="pcard mwk[^"]*" id="mwk-charging"/u);
  });

  it("502 while the card's read still fails, at once", async () => {
    const { r, body } = await run("lang=de&road=A3&card=parking", ["listMotorwayParking"]);
    expect(r.status).toBe(502);
    expect(body).toBe("");
    expect(r.headers.get("cache-control")).toBe("no-store");
    // the other card answers
    expect((await run("lang=de&road=A3&card=charging", ["listMotorwayParking"])).r.status).toBe(200);
  });

  it("502 when the page's own reads fail; 404 for a road the API does not know; 400 for a malformed ask, before any read", async () => {
    expect((await run("lang=de&road=A3&card=parking", ["getMotorwayConditions"])).r.status).toBe(502);
    for (const q of ["lang=de&road=A3&card=fuel", "lang=de&road=A3&card=parking&exit=x".padEnd(5000, "y"), `lang=de&road=A${"1".repeat(400)}&card=parking`, "card=parking"]) {
      const bad = await run(q);
      expect(bad.r.status, q.slice(0, 40)).toBe(400);
      expect(bad.m.calls, q.slice(0, 40)).toEqual([]);
    }
    const { m, cache } = cacheOf();
    expect((await cardRetryRoute(ask("lang=de&road=A3&card=parking&exit=exit-999-nowhere"), { cache, timeoutMs: 1000, now: () => NOW })).status).toBe(404);
    expect(m.calls.length).toBeGreaterThan(0);
  });

  it("bounded on the server: an ask after the page asks the API only for the read that failed; the held reads are not asked again", async () => {
    const { m, cache } = cacheOf(["listMotorwayParking"]);
    const r = await fetchMotorwayPageFromApi("de", "A3", cache, {}, () => NOW);
    expect(r.kind).toBe("page");
    const before = m.calls.length;
    expect(before).toBeGreaterThan(2);
    const again = await cardRetryRoute(ask("lang=de&road=A3&card=parking"), { cache, timeoutMs: 1000, now: () => NOW });
    expect(again.status).toBe(502);
    // a failed read holds no copy, so it alone is asked again (once: no retry on the server)
    expect(m.calls.slice(before).map((c) => c.operationId)).toEqual(["listMotorwayParking"]);
    // an ask for the other card starts its own card's reads alone: the parking read, still failing, is not asked
    const n = m.calls.length;
    expect((await cardRetryRoute(ask("lang=de&road=A3&card=charging"), { cache, timeoutMs: 1000, now: () => NOW })).status).toBe(200);
    expect(m.calls.slice(n).map((c) => c.operationId)).toEqual([]);
  });

  it("an ask starts only the page's own reads and the asked card's reads, never another card's", async () => {
    const own = ["getMotorwayConditions", "listMotorways"];
    const reads = async (card: string, exit = ""): Promise<string[]> => {
      const { m, cache } = cacheOf();
      expect((await cardRetryRoute(ask(`lang=de&road=A3&card=${card}${exit}`), { cache, timeoutMs: 1000, now: () => NOW })).status).toBe(200);
      return m.calls.map((c) => c.operationId).sort();
    };
    expect(await reads("parking")).toEqual([...own, "listMotorwayCarParks", "listMotorwayParking"].sort());
    expect(await reads("charging")).toEqual([...own, "listMotorwayCharging"].sort());
    // an exit page's: its exit's own read too, and not its Ampel's (a second conditions read, the page's card)
    expect(await reads("parking", "&exit=exit-115-passau-nord")).toEqual([...own, "getMotorwayExit", "listMotorwayCarParks", "listMotorwayParking"].sort());
    // the whole page asks far more: the bound is the card's
    const { m, cache } = cacheOf();
    await fetchMotorwayPageFromApi("de", "A3", cache, {}, () => NOW);
    expect(new Set(m.calls.map((c) => c.operationId)).size).toBeGreaterThan(8);
  });

  it("only a person's script asks: any other request is answered 403 before any read", async () => {
    const cases: readonly [string, Record<string, string>, string?][] = [
      ["no headers", {}],
      ["a crawler", { ...PERSON, "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" }],
      ["a declared automation agent", { ...PERSON, "user-agent": "Mozilla/5.0 HeadlessChrome/131.0" }],
      ["a navigation, not a fetch", { ...PERSON, "sec-fetch-dest": "document", "sec-fetch-mode": "navigate" }],
      ["from another site", { ...PERSON, "sec-fetch-site": "cross-site" }],
      ["a prefetch", { ...PERSON, "sec-purpose": "prefetch" }],
      ["a user-agent class from the edge", { ...PERSON, "x-vf-agent-class": "bot" }],
      ["a HEAD", PERSON, "HEAD"],
    ];
    for (const [name, h, method] of cases) {
      const { m, cache } = cacheOf();
      const r = await cardRetryRoute(ask("lang=de&road=A3&card=parking", h, method), { cache, timeoutMs: 1000, now: () => NOW });
      expect(r.status, name).toBe(403);
      expect(m.calls, name).toEqual([]);
      expect(r.headers.get("cache-control"), name).toBe("no-store");
    }
    // and the person's own ask is read
    expect((await run("lang=de&road=A3&card=parking")).r.status).toBe(200);
  });

  it("lies under the robots.txt disallow of every fragment", () => {
    expect(CARD_RETRY_ROUTE.startsWith(FRAGMENT_DISALLOW)).toBe(true);
  });

  it("reads through the cache's limiter: a refused ask answers 502 without asking the API", async () => {
    const limiter = createApiLimiter(1);
    const { m, cache } = cacheOf([], limiter);
    const held = await limiter.acquire("first", 1000);
    const r = await cardRetryRoute(ask("lang=de&road=A3&card=parking"), { cache, timeoutMs: 30, now: () => NOW });
    expect(r.status).toBe(502);
    expect(m.calls).toEqual([]);
    held?.();
  });
});

describe("the reserved space", () => {
  it("a card asked again keeps a height of its own, so the read card swapped in does not move the page much", () => {
    const css = readFileSync(new URL("../src/styles/motorway-page.css", import.meta.url), "utf8");
    expect(css).toMatch(/\.mwk--retry\s*\{\s*min-height:\s*16rem;\s*\}/u);
  });
});

describe("the retry's settings (WEB_CARD_RETRY*), set on prod without a release", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("the waits: the first, then each the one before times the backoff, as many as the tries", () => {
    expect(cardRetryWaitsOf(1500, 2, 250)).toEqual([1500, 3750]);
    expect(cardRetryWaitsOf(1000, 3, 200)).toEqual([1000, 2000, 4000]);
    expect(cardRetryWaitsOf(800, 1, 500)).toEqual([800]);
    expect(cardRetryWaitsOf(1000, 2, 100)).toEqual([1000, 1000]);
  });

  it("read from the environment: the waits the page writes, and off: no card carries a retry", async () => {
    vi.stubEnv("WEB_CARD_RETRY_FIRST_WAIT_MS", "1000");
    vi.stubEnv("WEB_CARD_RETRY_TRIES", "3");
    vi.stubEnv("WEB_CARD_RETRY_BACKOFF_PERCENT", "200");
    vi.resetModules();
    expect((await import("../src/lib/motorway-retry-href.js")).CARD_RETRY_WAITS_MS).toEqual([1000, 2000, 4000]);
    vi.stubEnv("WEB_CARD_RETRY", "0");
    vi.resetModules();
    const off = await import("../src/lib/motorway-retry-href.js");
    expect(off.CARD_RETRY_ON).toBe(0);
    expect(off.motorwayRetryHref("de", "A44", null, "parking")).toBeNull();
    // the page then writes the card as before
    const page = await import("../src/blocks/motorway-page.js");
    const retry = await import("../src/lib/motorway-retry.js");
    const { cache } = cacheOf(["listMotorwayParking", "listMotorwayCharging"]);
    const r = await page.fetchMotorwayPageFromApi("de", "A3", cache, {}, () => NOW);
    if (r.kind !== "page") throw new Error(r.kind);
    expect(retry.cardSectionOf(r.html, "mwk-parking")).not.toBeNull();
    expect(retry.carriesCardRetry(r.html)).toBe(false);
  });

  it("the switch passed: off gives no address", () => {
    expect(motorwayRetryHref("de", "A44", null, "parking", false)).toBeNull();
    expect(motorwayRetryHref("de", "A44", null, "parking", true)).not.toBeNull();
  });

  it("the fragment's own deadline", async () => {
    vi.stubEnv("WEB_CARD_RETRY_TIMEOUT_MS", "900");
    vi.resetModules();
    expect((await import("../src/lib/settings.js")).SETTINGS.cardRetryTimeoutMs).toBe(900);
  });
});
