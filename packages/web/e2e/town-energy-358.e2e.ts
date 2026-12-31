/**
 * The pages on fuel and charging in a town (viafrei-web#358) in a real browser, over the built site and the API's stand-in:
 * a person's prices come into the page on fuel by themselves and by the grade picked, an automatic browser and one without
 * JavaScript get none; the page on charging folds past its first rows, and nothing is wider than a phone.
 */
import { type ChildProcess } from "node:child_process";
import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { startApiStandIn } from "./api-stand-in.js";
import { PERSON_UA } from "./cards-later.js";
import { startShell } from "./server.js";

const PORT = 8872;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const PRICE = /\d,\d{2}\s?€|1,(?:7[1-9]|8[1-5])/u;
let browser: Browser;
let shell: ChildProcess;
let api: { readonly url: string; close(): Promise<void> };

beforeAll(async () => {
  api = await startApiStandIn();
  shell = await startShell(PORT, { VIAFREI_API_URL: api.url });
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
  shell?.kill();
  await api?.close();
});
/** A page as a person opens it: prices are for people, and a headless browser says by its name that it is none. */
async function open<T>(path: string, o: Parameters<Browser["newContext"]>[0], look: (page: Page) => Promise<T>): Promise<T> {
  const context = await browser.newContext({ userAgent: PERSON_UA, ...o });
  try {
    const page = await context.newPage();
    expect((await page.goto(`${BASE}${path}`))?.status()).toBe(200);
    return await look(page);
  } finally {
    await context.close();
  }
}

describe("fuel in a town", () => {
  it("a person: the prices of the whole town come without a click, and again by the grade picked", async () => {
    await open("/de/place/koeln/fuel", {}, async (page) => {
      const out = page.locator(".pcard__fuelout");
      await out.locator(".place-fuel").waitFor();
      expect(await out.innerText()).toMatch(PRICE);
      expect(await out.innerText()).toContain("MTS-K");
      const asked = page.waitForRequest((r) => r.url().includes("/fragment/place-fuel") && r.url().includes("diesel"));
      await out.locator('button[value="diesel"]').click();
      expect(new URL((await asked).url()).searchParams.get("town")).toBe("1");
      await out.locator('button[value="diesel"][aria-pressed="true"]').waitFor();
    });
  });
  it("an automatic browser: the list is refused, and no price stands on the page", async () => {
    await open("/de/place/koeln/fuel", { userAgent: PERSON_UA.replace("Chrome/", "HeadlessChrome/") }, async (page) => {
      const out = page.locator(".pcard__fuelout .place-fuel");
      await out.waitFor();
      expect(await out.innerText()).toContain(BLOCKS_COPY.de.fuel.viewOnly);
      expect(await out.locator(".fuelst__head").count()).toBe(0);
      expect(await page.locator("main").innerText()).not.toMatch(PRICE);
    });
  });
  it("without JavaScript: no price, and the sentence that says why", async () => {
    const said = await open("/de/place/koeln/fuel", { javaScriptEnabled: false }, (page) => page.locator("main").innerText());
    expect(said).toContain("JavaScript");
    expect(said).not.toMatch(PRICE);
  });
});

describe("charging in a town", () => {
  it("shows the first rows and opens the rest on its line", async () => {
    await open("/de/place/berlin/charging", {}, async (page) => {
      const rows = page.locator("#nearest .evst__head:visible");
      const before = await rows.count();
      await page.locator("#nearest details.pcard__rest > summary").click();
      expect(await rows.count()).toBeGreaterThan(before);
    });
  });
});

describe("a phone", () => {
  it.each(["/de/place/koeln/fuel", "/de/place/berlin/charging", "/de/charging", "/el/place/berlin/charging"])("%s is no wider than its window", async (path) => {
    const over = await open(path, { viewport: { width: 360, height: 740 } }, (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth));
    expect(over).toBeLessThanOrEqual(0);
  });
});
