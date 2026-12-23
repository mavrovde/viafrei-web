/**
 * The surroundings blocks of a place's cards (viafrei-web#306, #307, #308, #309) in a browser, from the built shell, on
 * the one place the API stand-in answers them for (`api-world-city.ts`):
 *  1  every block's first page of rows is in view with no click, no fold around it, at a phone's and a desktop's width,
 *     and the page does not scroll sideways;
 *  2  the same on the visual gate's clock, which stands before the day the world was recorded: its pictures show all four;
 *  3  a read that failed shows its own error line in its card, in view, beside the card's own rows.
 * The failed read is asked first and in English: the shell keeps a language's bundle apart, so neither answers for the other.
 */
import type { ChildProcess } from "node:child_process";
import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import type { Lang } from "../src/site/pages.js";
import { placePath } from "../src/site/places.js";
import { startApiStandIn } from "./api-stand-in.js";
import { CITY_BLOCKS, CITY_FORECAST, CITY_SLUG, cityRows, type CityMode } from "./api-world-city.js";
import { PERSON_UA } from "./cards-later.js";
import { FROZEN_AT } from "../scripts/visual.js";
import { startShell } from "./server.js";

const PORT = 9046;
const THIRD_PARTY = /googletagmanager\.com|google-analytics\.com|clarity\.ms/u;

const city: { mode: CityMode; clock?: number } = { mode: "fail" };
let browser: Browser;
let api: Awaited<ReturnType<typeof startApiStandIn>>;
let shell: ChildProcess;

beforeAll(async () => {
  api = await startApiStandIn({ city });
  shell = await startShell(PORT, { VIAFREI_API_URL: api.url });
  browser = await chromium.launch();
}, 120_000);
afterAll(async () => {
  await browser?.close();
  shell?.kill();
  await api?.close();
});

async function open(lang: Lang, width: number): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, userAgent: PERSON_UA });
  ctx.setDefaultTimeout(2_000);
  await ctx.route(THIRD_PARTY, (r) => r.fulfill({ status: 204, body: "" }));
  const page = await ctx.newPage();
  const res = await page.goto(`http://127.0.0.1:${String(PORT)}${placePath(lang, CITY_SLUG)}`);
  expect(res?.status()).toBe(200);
  // the desktop's own script has run
  if (width >= 1024) await page.waitForFunction(() => document.querySelector(".desk")?.hasAttribute("data-desk-on") !== false);
  return page;
}

/** How many of the elements are drawn. */
const drawn = (page: Page, selector: string): Promise<number> => page.locator(selector).evaluateAll((all) => all.filter((e) => e.checkVisibility() && e.getBoundingClientRect().height > 0).length);
/** All four are in view: each block's rows, a forecast on a parking row. */
async function allFour(page: Page): Promise<void> {
  for (const b of CITY_BLOCKS) expect(await drawn(page, cityRows(b)), b.id).toBe(b.rows);
  expect(await drawn(page, CITY_FORECAST), "the forecast").toBeGreaterThan(0);
}

describe("the surroundings blocks of a place", () => {
  it("a read that failed: its error line in view in its card, beside the card's own rows", async () => {
    const page = await open("en", 390);
    for (const [card, id] of [["roads", "pcard-city-traffic"], ["roads", "pcard-context"], ["stations", "pcard-coaches"]] as const) {
      const block = page.locator(`#pcard-${card} div:has(> #${id})`);
      expect(await block.locator(".pcard__note").innerText(), id).toBe(BLOCKS_COPY.en.place.error);
      expect(await block.locator(".pcard__note").isVisible(), id).toBe(true);
    }
    expect(await page.locator("#pcard-stations .pcard__stop").first().isVisible()).toBe(true);
    await page.context().close();
  }, 30_000);

  it.each([390, 1280])("%i px: each block's first page of rows in view with no click, and the forecast after the measured value", async (width) => {
    city.mode = "answer";
    const page = await open("de", width);
    await allFour(page);
    const row = await page.locator("#pcard-parking li", { hasText: "Prognose des Herausgebers" }).first().innerText();
    expect(row.search(/\b12\b/u)).toBeGreaterThanOrEqual(0);
    expect(row.search(/\b12\b/u)).toBeLessThan(row.indexOf("Prognose"));
    // the blocks stand with the card's rows, before its question lines and its sources
    for (const card of ["roads", "stations"]) expect(await page.locator(`#pcard-${card} .pcard__ask, #pcard-${card} .pcard__foot`).evaluateAll((after, head) => after.every((e) => (document.getElementById(head)?.compareDocumentPosition(e) ?? 0) & Node.DOCUMENT_POSITION_FOLLOWING), card === "roads" ? "pcard-city-traffic" : "pcard-coaches")).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await page.context().close();
  }, 30_000);

  it("all four on the visual gate's clock", async () => {
    city.mode = "answer";
    city.clock = FROZEN_AT.getTime();
    const page = await open("ru", 390);
    await allFour(page);
    await page.context().close();
  }, 30_000);
});
