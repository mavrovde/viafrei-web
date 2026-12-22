/**
 * The fuel card asks its prices on every path that puts place cards on a page (prod 2026-12-19, an Android tablet's
 * Firefox at 13:36 Berlin): against the REAL built shell and the API stand-in, at a tablet's 800 x 1280 with touch, in
 * Russian as the owner read it.
 *  - the home with no place of the server's own (the browser's GPC signal: no IP lookup) and a kept place: the location
 *    island puts the place's cards in (POST /fragment/place). The edge's log of that minute holds exactly this
 *    sequence and no place page: before the fix the home carried no fuel script, so the card kept its no-script sentence
 *    and nothing was asked;
 *  - the place page whose cards are streamed after its head (the late cards);
 *  - the place page whose cards missed the page's wait: it loads itself again once and is whole (`lib/late-reload.ts`).
 * On each, once the card is in view, the no-script sentence is gone, the prices were asked once and are in the card.
 */
import type { ChildProcess } from "node:child_process";
import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PLACE_FUEL_PATH } from "../src/lib/place-fuel.js";
import { startApiStandIn } from "./api-stand-in.js";
import { startShell } from "./server.js";
import { API, BEARER } from "../test/refresh-api.js";

const PORT = 9024;
const SLOW_PORT = 9025;
const THIRD_PARTY = /googletagmanager\.com|google-analytics\.com|clarity\.ms/u;
/** Firefox on an Android tablet: a person's browser (the fuel route's gate answers it with prices). */
const UA = "Mozilla/5.0 (Android 14; Tablet; rv:133.0) Gecko/133.0 Firefox/133.0";
const TABLET = { width: 800, height: 1280 } as const;
/** The kept place, as the location island stores it: Köln, a place of the stand-in. */
const KEPT = { at: "ags:05315000", label: "Köln", how: "manual" } as const;

let browser: Browser;
const apis: { close(): Promise<void> }[] = [];
const shells: ChildProcess[] = [];

beforeAll(async () => {
  const api = await startApiStandIn({ refreshAuth: BEARER });
  // every API answer 500 ms late (the owner's limit for one): the place's reads, one after the other, miss the page's wait
  const slow = await startApiStandIn({ refreshAuth: BEARER, delayMs: 500 });
  apis.push(api, slow);
  shells.push(await startShell(PORT, { VIAFREI_API_URL: api.url, VIAFREI_API_KEY: API.key, WEB_TILE_TIMEOUT_MS: "2000" }));
  shells.push(await startShell(SLOW_PORT, { VIAFREI_API_URL: slow.url, VIAFREI_API_KEY: API.key, WEB_TILE_TIMEOUT_MS: "2000" }));
  browser = await chromium.launch();
}, 60_000);
afterAll(async () => {
  await browser?.close();
  for (const s of shells) s.kill();
  for (const a of apis) await a.close();
});

/** Open `url` on the tablet; `kept`: a place the island remembers. */
async function open(url: string, kept: boolean): Promise<{ readonly page: Page; readonly asked: string[]; readonly documents: string[]; readonly close: () => Promise<void> }> {
  const ctx = await browser.newContext({ userAgent: UA, viewport: TABLET, hasTouch: true, isMobile: true, deviceScaleFactor: 2, extraHTTPHeaders: { "Sec-GPC": "1" } });
  await ctx.route(THIRD_PARTY, (r) => r.fulfill({ status: 204, body: "" }));
  if (kept) await ctx.addInitScript((k) => localStorage.setItem("viafrei.place", JSON.stringify(k)), KEPT);
  const page = await ctx.newPage();
  const asked: string[] = [];
  page.on("request", (q) => {
    if (q.url().includes(PLACE_FUEL_PATH)) asked.push(new URL(q.url()).search);
  });
  const documents: string[] = [];
  await ctx.route(url, async (r) => {
    if (r.request().resourceType() !== "document") return r.fallback();
    const answer = await r.fetch();
    documents.push(await answer.text());
    return r.fulfill({ response: answer });
  });
  await page.goto(url, { waitUntil: "load" });
  return { page, asked, documents, close: () => ctx.close() };
}

/** The fuel card once its cards are in and it is in view: its no-script line hidden, its prices in, asked once. */
async function pricesShown(page: Page, asked: readonly string[]): Promise<void> {
  const slot = page.locator("#pcard-fuel .pcard__fuelslot");
  await slot.waitFor({ state: "attached", timeout: 15_000 });
  await slot.scrollIntoViewIfNeeded();
  await page.waitForSelector("#pcard-fuel .pcard__fuelout .place-fuel", { state: "attached", timeout: 15_000 });
  expect(await page.locator("#pcard-fuel .pcard__fueljs").isHidden()).toBe(true);
  expect(await page.locator("#pcard-fuel .pcard__fuelfailed").isHidden()).toBe(true);
  expect(await page.locator("#pcard-fuel .pcard__fuelout").innerText()).not.toBe("");
  expect(asked).toEqual(["?place=koeln&lang=ru"]);
}

describe("the place fuel card asks its prices whatever put the cards in (800 x 1280, touch)", () => {
  it("the home with no place of its own: the island's cards of the kept place", async () => {
    const { page, asked, close } = await open(`http://127.0.0.1:${String(PORT)}/ru`, true);
    // the server located nothing (GPC): the slot is empty in the first HTML, the island fills it
    await page.locator("#place-slot #pcard-fuel").waitFor({ state: "attached", timeout: 15_000 });
    await pricesShown(page, asked);
    await close();
  });

  it("the place page: the cards streamed after its head", async () => {
    const { page, asked, close } = await open(`http://127.0.0.1:${String(PORT)}/ru/place/koeln`, false);
    await pricesShown(page, asked);
    await close();
  });

  it("the place page whose cards missed the page's wait: it loads itself again once, whole", async () => {
    const { page, asked, documents, close } = await open(`http://127.0.0.1:${String(SLOW_PORT)}/ru/place/koeln`, false);
    await pricesShown(page, asked);
    // the first answer had the late block, the second the cards: two documents, no placeholder left
    expect(documents.map((b) => b.includes('id="place-late"'))).toEqual([true, false]);
    expect(await page.locator("#place-late, [data-vf-fill]").count()).toBe(0);
    await close();
  });
});
