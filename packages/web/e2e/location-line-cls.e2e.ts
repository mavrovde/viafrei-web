/**
 * The location line is a fixed box: the header's island (its script after the page's H1, `lib/header-island.ts`) swaps
 * the server's line for the device's place, and the swap moves nothing — the place bar is as high as the server drew it,
 * and no layout shift has a node of the bar as its source. Against the REAL built shell and viafrei-api's contract mock
 * over HTTP (`api-stand-in.ts`), in a real browser with an emulated position, on a phone and on a desktop.
 *
 * Run in the pinned Linux image (laptop results are not evidence): `npx vitest run --config packages/web/vitest.e2e.config.ts location-line-cls`.
 */
import type { ChildProcess } from "node:child_process";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startShell } from "./server.js";
import { startApiStandIn, type ApiStandIn } from "./api-stand-in.js";
import { pathFor } from "../src/site/pages.js";

const PORT = 9013;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const STREET = { lat: 52.000123, lon: 9.000456 };
/** A person's browser: the lookup asks only for a person (#1171 C3). */
const PERSON_UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const HOME = pathFor("start", "de");
const PAGES = ["/de/state/nordrhein-westfalen", pathFor("news", "de")] as const;
const SCREENS = [
  { name: "phone", width: 390, height: 844 },
  { name: "desktop", width: 1280, height: 900 },
] as const;
let browser: Browser;
let shell: ChildProcess;
let api: ApiStandIn;

beforeAll(async () => {
  api = await startApiStandIn();
  shell = await startShell(PORT, { VIAFREI_API_URL: api.url, WEB_TILE_TIMEOUT_MS: "2000" });
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
  shell?.kill();
  await api?.close();
});

type Shift = { readonly value: number; readonly inBar: boolean };

/** A context at `STREET` with the permission, or without script (the server's own line), at `screen`. */
async function context(screen: (typeof SCREENS)[number], script: boolean): Promise<BrowserContext> {
  const ctx = await browser.newContext({
    userAgent: PERSON_UA,
    viewport: { width: screen.width, height: screen.height },
    javaScriptEnabled: script,
    ...(script ? { geolocation: { latitude: STREET.lat, longitude: STREET.lon, accuracy: 15 }, permissions: ["geolocation"] } : {}),
  });
  ctx.setDefaultTimeout(4000);
  ctx.setDefaultNavigationTimeout(4000);
  if (script)
    // every layout shift from the first paint on, with whether one of its sources is a node of the place bar
    await ctx.addInitScript(() => {
      const w = window as unknown as { __shifts: Shift[] };
      w.__shifts = [];
      new PerformanceObserver((l) => {
        for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean; sources?: { node?: Node | null }[] }[]) {
          if (e.hadRecentInput) continue;
          const inBar = (e.sources ?? []).some((s) => s.node instanceof Element && s.node.closest("#place-bar") !== null);
          w.__shifts.push({ value: e.value, inBar });
        }
      }).observe({ type: "layout-shift", buffered: true });
    });
  return ctx;
}

const barHeight = (page: Page): Promise<number> => page.locator("#place-bar").evaluate((e) => e.getBoundingClientRect().height);

describe("the location line keeps its box through the island's swap", () => {
  for (const screen of SCREENS) {
    it(`${screen.name}: the bar is as high after the swap as the server drew it, and no shift has a node of the bar as its source`, async () => {
      const ctx = await context(screen, true);
      const page = await ctx.newPage();
      // the device's place, kept by "Mein Standort" on the home (#1187's way), then each page swaps its line to it
      // (at #1187's width, where the bar's "Mein Standort" is in view, not behind its fold), then back to the screen's
      await page.setViewportSize({ width: 1000, height: 900 });
      await page.goto(`${BASE}${HOME}`, { waitUntil: "networkidle" });
      await page.click("#place-geo");
      await expect.poll(() => page.evaluate(() => localStorage.getItem("viafrei.place"))).not.toBeNull();
      await page.setViewportSize({ width: screen.width, height: screen.height });
      const plain = await context(screen, false);
      const server = await plain.newPage();
      for (const path of PAGES) {
        await server.goto(`${BASE}${path}`, { waitUntil: "load" });
        const drawn = await barHeight(server);
        await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
        // the swap happened: the pill names the device's place, no longer the server's line
        await expect.poll(async () => ((await page.locator("#place-pill-label").textContent()) ?? "").trim()).toContain("Teststadt");
        expect(await barHeight(page), path).toBe(drawn);
        const shifts = await page.evaluate(() => (window as unknown as { __shifts: Shift[] }).__shifts);
        expect(shifts.filter((s) => s.inBar), path).toEqual([]);
      }
      await plain.close();
      await ctx.close();
    });
  }
});
