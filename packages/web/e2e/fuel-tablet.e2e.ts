/**
 * Fuel prices on a tablet (owner 2026-12-19: "I do not see fuel prices on my tablet"), against the REAL built shell and
 * the API stand-in (the contract mock's answers over HTTP; no network), on a touch screen at a phone's 390 px, a
 * portrait tablet's 768 px and a landscape tablet's 1024 px:
 *  - the home's national fuel tile (GET /v1/fuel/national): each grade's row with its price and its station count is
 *    on screen, no "NaN" anywhere in the tile (web 0.16.0 read a `sample` the API never sent);
 *  - the place page's fuel card (/de/place/koeln): the late cards land, the card's script finds its place by the
 *    hidden place link and, once the card is in view, fills it with the prices, which are on screen.
 */
import type { ChildProcess } from "node:child_process";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type BrowserContext, type Locator } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PLACE_FUEL_PATH } from "../src/lib/place-fuel.js";
import { startApiStandIn } from "./api-stand-in.js";
import { startShell } from "./server.js";
import { API, BEARER } from "../test/refresh-api.js";

const PORT = 9021;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const THIRD_PARTY = /googletagmanager\.com|google-analytics\.com|clarity\.ms/u;
/** A touch device's browser: Chrome on an Android tablet (a person's browser, so the fuel card asks for its prices). */
const TABLET_UA = "Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const WIDTHS = [
  { name: "phone", width: 390, height: 844 },
  { name: "tablet portrait", width: 768, height: 1024 },
  { name: "tablet landscape", width: 1024, height: 768 },
] as const;
/** A price of the API's recorded fuel stations, as the place card prints it. */
const PLACE_PRICE = /1[,.](?:7[1-9]|8[1-5])(?:<sup>)?0/u;
/** Where a run keeps its screenshots (ignored by git), for a person to look at. */
const SHOTS = fileURLToPath(new URL("../test-results/fuel-tablet/", import.meta.url));

let browser: Browser;
let api: Awaited<ReturnType<typeof startApiStandIn>>;
let shell: ChildProcess;

beforeAll(async () => {
  api = await startApiStandIn({ refreshAuth: BEARER });
  shell = await startShell(PORT, { VIAFREI_API_URL: api.url, VIAFREI_API_KEY: API.key, WEB_TILE_TIMEOUT_MS: "2000" });
  browser = await chromium.launch();
  mkdirSync(SHOTS, { recursive: true });
});
afterAll(async () => {
  await browser?.close();
  shell?.kill();
  await api?.close();
});

async function tablet(w: (typeof WIDTHS)[number]): Promise<BrowserContext> {
  const ctx = await browser.newContext({ userAgent: TABLET_UA, viewport: { width: w.width, height: w.height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await ctx.route(THIRD_PARTY, (r) => r.fulfill({ status: 204, body: "" }));
  return ctx;
}

/** On screen: rendered, not clipped to nothing, and inside the viewport's width once scrolled to. */
async function onScreen(l: Locator, width: number): Promise<{ readonly visible: boolean; readonly box: { x: number; y: number; width: number; height: number } | null }> {
  await l.scrollIntoViewIfNeeded();
  const box = await l.boundingBox();
  const visible = (await l.isVisible()) && box !== null && box.width > 0 && box.height > 0 && box.x >= 0 && box.x + box.width <= width + 1;
  return { visible, box };
}

describe("the home's national fuel tile on a touch screen", () => {
  for (const w of WIDTHS) {
    it(`${w.name} (${String(w.width)} px): every grade's price and station count is on screen, no NaN`, async () => {
      const ctx = await tablet(w);
      const page = await ctx.newPage();
      await page.goto(`${BASE}/de`, { waitUntil: "load" });
      const tile = page.locator("#tile-fuel");
      expect(await tile.count()).toBe(1);
      const rows = tile.locator("li.fuel-nat__row");
      expect(await rows.count()).toBe(3);
      for (let i = 0; i < 3; i += 1) {
        const row = rows.nth(i);
        const at = await onScreen(row, w.width);
        expect(at.visible, `row ${String(i)} at ${String(w.width)} px: ${JSON.stringify(at.box)}`).toBe(true);
        expect(await row.locator(".fuel-nat__cheap strong").innerText()).toMatch(/^\d,\d{3}\s€\/l$/u);
        expect(await row.locator(".fuel-nat__sample").innerText()).toMatch(/^\d{1,3}(?:\.\d{3})* Tankstellen$/u);
      }
      expect(await tile.innerText()).not.toMatch(/NaN/u);
      expect(await tile.locator(".fuel-nat__window").innerText()).toMatch(/^\d{1,3}(?:\.\d{3})* mit Preis/u);
      await tile.screenshot({ path: `${SHOTS}home-${String(w.width)}.png` });
      await ctx.close();
    });
  }
});

describe("the place page's fuel card on a touch screen", () => {
  for (const w of WIDTHS) {
    it(`${w.name} (${String(w.width)} px): the late cards land, the card finds its place and its prices are on screen`, async () => {
      const ctx = await tablet(w);
      const page = await ctx.newPage();
      const asked: string[] = [];
      page.on("request", (q) => {
        if (q.url().includes(PLACE_FUEL_PATH)) asked.push(q.url());
      });
      await page.goto(`${BASE}/de/place/koeln`, { waitUntil: "load" });
      const slot = page.locator("#pcard-fuel .pcard__fuelslot");
      await slot.waitFor({ state: "attached", timeout: 15_000 });
      // the hidden link the card's script finds its place by (#124)
      expect(await page.locator("#pcard-fuel").evaluate((e) => e.closest(".place")?.querySelector("a.place__page")?.getAttribute("href") ?? null)).toBe("/de/place/koeln");
      await slot.scrollIntoViewIfNeeded();
      await page.waitForSelector("#pcard-fuel .pcard__fuelout .place-fuel", { timeout: 15_000 });
      const out = page.locator("#pcard-fuel .pcard__fuelout");
      expect(await out.innerHTML()).toMatch(PLACE_PRICE);
      expect(await page.locator("#pcard-fuel .pcard__fuelfailed").isHidden()).toBe(true);
      const at = await onScreen(out, w.width);
      expect(at.visible, `the prices at ${String(w.width)} px: ${JSON.stringify(at.box)}`).toBe(true);
      // the first price row is on screen too, not only its frame
      const firstPrice = out.locator("table, ul, ol").first();
      expect((await onScreen(firstPrice, w.width)).visible, `the first price list at ${String(w.width)} px`).toBe(true);
      expect(asked.length).toBeGreaterThanOrEqual(1);
      await page.locator("#pcard-fuel").screenshot({ path: `${SHOTS}place-${String(w.width)}.png` });
      await ctx.close();
    });
  }
});
