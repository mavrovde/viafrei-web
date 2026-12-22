/**
 * Owner 2026-12-22 (a full page within one second) against the REAL built shell and the API stand-in, with the
 * production switch on (`WEB_PLACE_PAGE_CARDS_LATER` 1; the suites' shells hold the verified crawler's document, 0:
 * `e2e/server.ts`): a place page's document asks the API for the place's own read alone and carries the cards'
 * placeholder for everyone but a verified search engine or AI assistant (`lib/place-page.ts` `placeCardsInBrowser`);
 * a person's browser gets the cards from the page's filler (`/fragment/place`), a reader without script the sentence
 * an object page's card frames say; a verified crawler's document carries the cards whole, as before.
 */
import type { ChildProcess } from "node:child_process";
import { chromium, type Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { startApiStandIn } from "./api-stand-in.js";
import { PERSON_UA, VERIFIED_CRAWLER } from "./cards-later.js";
import { startShell } from "./server.js";

const PORT = 9031;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const PATH = "/de/place/koeln";
const BOT = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
const NAVIGATE = { "user-agent": PERSON_UA, "accept-language": "de", "sec-fetch-mode": "navigate", "sec-fetch-dest": "document", "sec-fetch-site": "none" };

let browser: Browser;
let shell: ChildProcess;
let api: Awaited<ReturnType<typeof startApiStandIn>>;

beforeAll(async () => {
  api = await startApiStandIn();
  shell = await startShell(PORT, { VIAFREI_API_URL: api.url, WEB_PLACE_PAGE_CARDS_LATER: "1" });
  browser = await chromium.launch();
}, 120_000);
afterAll(async () => {
  await browser?.close();
  shell?.kill();
  await api?.close();
});

/** The API reads one request of the page made: the stand-in's hits since `from`, by path. */
const readsSince = (from: number): string[] => api.hits.slice(from).map((h) => h.split("?")[0] ?? h);
const get = async (headers: Record<string, string>): Promise<{ readonly status: number; readonly body: string; readonly headers: Headers; readonly reads: string[] }> => {
  const from = api.hits.length;
  const res = await fetch(`${BASE}${PATH}`, { headers, redirect: "manual" });
  const body = await res.text();
  return { status: res.status, body, headers: res.headers, reads: readsSince(from) };
};

describe("a place page's cards are read in the browser for everyone but a verified crawler", () => {
  it("a person's document: the place's own read alone, the placeholder its filler fetches, the frames' no-script sentence, never kept", async () => {
    const r = await get(NAVIGATE);
    expect(r.status).toBe(200);
    expect(r.body).toMatch(/<h1 id="place-name" translate="no">Köln<\/h1>/u);
    expect(r.reads).toContain("/v1/places/koeln/overview");
    // no card's read: not the bundle, not a single card's
    for (const card of ["/v1/place-cards", "/v1/driving-rules", "/v1/charging-options", "/v1/road-conditions", "/v1/stop-boards"]) expect(r.reads, card).not.toContain(card);
    expect(r.body).toContain('data-vf-fill="/fragment/place"');
    expect(all(r.body, "article.pcard")).toEqual([]);
    const note = first(r.body, "div.place-fill noscript p.place-fill__note");
    expect(text(note!)).toBe(BLOCKS_COPY.de.place.laterNoScript);
    // loading the page again would bring the same placeholder: no link says it would bring the cards
    expect(first(r.body, "div.place-fill noscript a")).toBeNull();
    expect(r.headers.get("cache-control")).toBe("no-store");
  });

  it("a crawler that only names itself gets the placeholder too, and no card is read for it", async () => {
    const r = await get({ "user-agent": BOT, "x-vf-agent-class": "crawler" });
    expect(r.status).toBe(200);
    expect(r.body).toContain('data-vf-fill="/fragment/place"');
    expect(r.reads).not.toContain("/v1/place-cards");
  });

  it("a verified crawler's document carries the cards whole, read as before", async () => {
    const r = await get({ "user-agent": BOT, ...VERIFIED_CRAWLER });
    expect(r.status).toBe(200);
    expect(r.reads).toContain("/v1/place-cards");
    expect(r.body).toContain('id="place-cards"');
    expect(r.body.split('<article class="pcard').length - 1).toBeGreaterThanOrEqual(8);
    expect(r.body).not.toContain('data-vf-fill="/fragment/place"');
  });

  it("a person's browser: the filler brings the cards, the placeholder is gone, the fuel card's own slot stands", async () => {
    const ctx = await browser.newContext({ userAgent: PERSON_UA, locale: "de-DE", viewport: { width: 390, height: 844 } });
    try {
      const page = await ctx.newPage();
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      const from = api.hits.length;
      // another place than the crawler's above: its cards are held by no earlier read of this shell
      await page.goto(`${BASE}/de/place/berlin`, { waitUntil: "domcontentloaded" });
      await page.waitForSelector("section#place-cards article.pcard", { timeout: 15_000 });
      expect(await page.locator("div.place-fill--loading").count()).toBe(0);
      expect(await page.locator("section#place-cards article.pcard").count()).toBeGreaterThanOrEqual(8);
      expect(await page.locator("#pcard-fuel .pcard__fuelslot").count()).toBe(1);
      // the cards were read once, for the filler's request, never for the document
      expect(readsSince(from).filter((p) => p === "/v1/place-cards")).toHaveLength(1);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  });

  it("a reader without script sees the sentence, and no card", async () => {
    const ctx = await browser.newContext({ userAgent: PERSON_UA, locale: "de-DE", javaScriptEnabled: false });
    try {
      const page = await ctx.newPage();
      await page.goto(`${BASE}${PATH}`, { waitUntil: "load" });
      expect(await page.locator("div.place-fill p.place-fill__note", { hasText: BLOCKS_COPY.de.place.laterNoScript }).isVisible()).toBe(true);
      expect(await page.locator("article.pcard").count()).toBe(0);
    } finally {
      await ctx.close();
    }
  });
});
