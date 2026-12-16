/**
 * The location line is a fixed box: the header's island (its script after the page's H1, `lib/header-island.ts`) swaps
 * the server's line for the device's place, and the swap moves nothing — for a browser that keeps a place, the place bar
 * has one height in every frame from the header's end on (the kept line is laid out, unseen, from the head script after
 * the bar), on a slow line that paints while the document streams, and no node of the bar moves up or down. Against the REAL built shell and viafrei-api's contract mock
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
/** The slow line's download rate: a page's bytes take seconds, so frames are painted while the document streams. */
const SLOW_BYTES_PER_S = 40_000;
const SLOW_NAV_MS = 45_000;
/** The layout-shift score a sideways move of the bar's words may add: rounds to CLS 0.00. */
const MAX_SIDEWAYS_SCORE = 0.001;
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

type Shift = { readonly value: number; readonly inBar: boolean; readonly at: number; readonly dy: number };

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
        for (const e of l.getEntries() as unknown as { value: number; startTime: number; hadRecentInput: boolean; sources?: { node?: Node | null; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }[] }[]) {
          if (e.hadRecentInput) continue;
          const inBar = (e.sources ?? []).some((s) => s.node instanceof Element && s.node.closest("#place-bar") !== null);
          const dy = Math.max(0, ...(e.sources ?? []).filter((x) => x.node instanceof Element && x.node.closest("#place-bar") !== null).map((x) => Math.abs(x.currentRect.y - x.previousRect.y) + Math.abs(x.currentRect.height - x.previousRect.height)));
          w.__shifts.push({ value: e.value, inBar, at: e.startTime, dy });
        }
      }).observe({ type: "layout-shift", buffered: true });
      // the bar's height in every layout from the moment the header is whole — <main> has begun, so the bar and the head
      // script after it have arrived — on (a ResizeObserver reports the first one and each change); before that the bar
      // itself is still arriving
      const h = window as unknown as { __heights: number[]; __headerEnd: number | null };
      h.__heights = [];
      h.__headerEnd = null;
      const seen = new MutationObserver(() => {
        const bar = document.getElementById("place-bar");
        if (bar === null || document.querySelector("main") === null) return;
        seen.disconnect();
        h.__headerEnd = performance.now();
        new ResizeObserver((es) => { for (const e of es) h.__heights.push(e.borderBoxSize[0]?.blockSize ?? e.contentRect.height); }).observe(bar);
      });
      seen.observe(document, { childList: true, subtree: true });
    });
  return ctx;
}

const barHeight = (page: Page): Promise<number> => page.locator("#place-bar").evaluate((e) => e.getBoundingClientRect().height);

describe("the location line keeps its box through the island's swap", () => {
  for (const screen of SCREENS) {
    it(`${screen.name}: the bar keeps one height from the header's end through the swap, and no node of the bar moves up or down`, async () => {
      const ctx = await context(screen, true);
      const page = await ctx.newPage();
      // the device's place, kept by "Mein Standort" on the home (#1187's way), then each page swaps its line to it
      // (at #1187's width, where the bar's "Mein Standort" is in view, not behind its fold), then back to the screen's
      await page.setViewportSize({ width: 1000, height: 900 });
      await page.goto(`${BASE}${HOME}`, { waitUntil: "networkidle" });
      await page.click("#place-geo");
      await expect.poll(() => page.evaluate(() => localStorage.getItem("viafrei.place"))).not.toBeNull();
      await page.setViewportSize({ width: screen.width, height: screen.height });
      // the document arrives slowly (a slow line), so the browser paints the bar before the island's script has come:
      // a bar that changed its height at the swap would show it in the frames recorded below
      const cdp = await ctx.newCDPSession(page);
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: SLOW_BYTES_PER_S, uploadThroughput: -1 });
      for (const path of PAGES) {
        await page.goto(`${BASE}${path}`, { waitUntil: "load", timeout: SLOW_NAV_MS });
        // the swap happened: the pill names the device's place, no longer the server's line
        await expect.poll(async () => ((await page.locator("#place-pill-label").textContent()) ?? "").trim()).toContain("Teststadt");
        const heights = await page.evaluate(() => (window as unknown as { __heights: number[] }).__heights);
        expect(heights.length, path).toBeGreaterThan(0);
        expect(new Set([...heights, await barHeight(page)]), path).toEqual(new Set([await barHeight(page)]));
        // the shifts from the header's end on (before it, the bar itself is still arriving)
        const { shifts, end } = await page.evaluate(() => {
          const w = window as unknown as { __shifts: Shift[]; __headerEnd: number | null };
          return { shifts: w.__shifts, end: w.__headerEnd };
        });
        expect(end, path).not.toBeNull();
        // the swap's new words may move a node of the bar sideways (a shorter place name: the pill's chevron, a narrower
        // desktop column, which the beta notice beside it takes up); no node of the bar moves up or down or changes its
        // height, and what moves sideways scores under 0.001 (CLS 0.00)
        const after = shifts.filter((s) => s.inBar && s.at >= (end ?? 0));
        expect(after.filter((s) => s.dy > 0), path).toEqual([]);
        expect(after.reduce((n, s) => n + s.value, 0), path).toBeLessThan(MAX_SIDEWAYS_SCORE);
      }
      await ctx.close();
    }, 2 * PAGES.length * SLOW_NAV_MS);
  }
});
