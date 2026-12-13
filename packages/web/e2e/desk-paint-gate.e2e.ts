/**
 * The dashboard's paint gate (the desk layout on a desktop): a grid whose layout emits the desk script keeps its blocks
 * unpainted until the script marks it laid out (`data-desk-on`), so no block moves after the first paint. Two
 * promises are checked in a real browser, because a stylesheet's text says nothing about either:
 *
 *   - the safety: with the desk script taken out of the page (as if it never ran), every block of the grid is shown
 *     after the safety's 2 s, the ones inside a `display: contents` wrapper (the home's columns, the station's top box)
 *     included, and none before it;
 *   - a grid with no desk script (the news page) never waits: its heading is visible at once, at 1280 px.
 *
 * What this does NOT measure: whether the first paint is the laid-out dashboard on a busy device (a layout-shift
 * probe under a CPU throttle measured that, 0 of 10 loads shifting); the phone, where nothing waits.
 *
 * Run in the pinned Linux image (`e2e-arm.sh`).
 */
import type { ChildProcess } from "node:child_process";
import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { placePath } from "../src/site/places.js";
import { stationPath } from "../src/site/stations.js";
import { startApiStandIn } from "./api-stand-in.js";
import { startShell } from "./server.js";

const PORT = 8992;
const ID = { IMPRESSUM_NAME: "Gate Probe", IMPRESSUM_STREET: "Probeweg 7", IMPRESSUM_CITY: "00000 Probe", IMPRESSUM_EMAIL: "gate@example.invalid" };
const THIRD_PARTY = /googletagmanager\.com|google-analytics\.com|clarity\.ms/u;
/** The grids that wait, each with the wrapper a `display: contents` box would hide its blocks in, if the safety missed it. */
const WAITING = [
  { path: "/de", wrapper: ".desk__col--now" },
  { path: stationPath("de", "koeln-hbf"), wrapper: ".desk__top" },
  { path: "/de/autobahn/a7", wrapper: null },
  { path: placePath("de", "koeln"), wrapper: null },
  { path: "/de/connect", wrapper: null },
] as const;
/** The safety's delay (site.css `desk-show`), and the margin a loaded container needs past it. */
const SAFETY_MS = 2000;
const PAST_MS = 600;

let browser: Browser;
let api: Awaited<ReturnType<typeof startApiStandIn>>;
let shell: ChildProcess;
const url = (path: string): string => `http://127.0.0.1:${String(PORT)}${path}`;

beforeAll(async () => {
  api = await startApiStandIn();
  shell = await startShell(PORT, { ...ID, VIAFREI_API_URL: api.url });
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
  shell?.kill();
  await api?.close();
});

/** The page's HTML with the desk script's element taken out: the one inline script that sets the mark. */
function withoutDeskScript(html: string): { html: string; removed: boolean } {
  const at = html.indexOf('"data-desk-on"');
  if (at < 0) return { html, removed: false };
  const start = html.lastIndexOf("<script", at);
  const end = html.indexOf("</script>", at);
  if (start < 0 || end < 0) return { html, removed: false };
  return { html: html.slice(0, start) + html.slice(end + "</script>".length), removed: true };
}

async function open(path: string, blockDesk: boolean): Promise<{ page: Page; removed: boolean }> {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.route(THIRD_PARTY, (r) => r.abort());
  let removed = false;
  if (blockDesk) {
    await ctx.route(url(path), async (route) => {
      const res = await route.fetch();
      const cut = withoutDeskScript(await res.text());
      removed = cut.removed;
      await route.fulfill({ response: res, body: cut.html });
    });
  }
  const page = await ctx.newPage();
  page.setDefaultTimeout(10_000);
  await page.goto(url(path), { waitUntil: "domcontentloaded" });
  return { page, removed };
}

/**
 * The grid's blocks — what the gate holds — and how many of them are not visible: the grid's children, and inside a
 * `display: contents` wrapper (the home's columns, the station's top box) its children in turn, down to the first box
 * that is laid out. A line a block hides by its own design (a fuel card's "loading" line keeps its place unseen) is no
 * block of the grid and is not counted.
 */
const hiddenInGrid = (page: Page, within: string | null): Promise<{ boxes: number; hidden: number; which: string }> =>
  page.evaluate((sel) => {
    const grid = document.querySelector(".desk");
    const scope = grid && sel ? grid.querySelector(sel) : grid;
    if (!scope) return { boxes: 0, hidden: -1, which: "" };
    const blocks: Element[] = [];
    const walk = (parent: Element): void => {
      for (const c of Array.from(parent.children)) {
        if (getComputedStyle(c).display === "contents") walk(c);
        else if (c.getClientRects().length > 0) blocks.push(c);
      }
    };
    walk(scope);
    const hidden = blocks.filter((e) => getComputedStyle(e).visibility !== "visible");
    const name = (e: Element): string => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ""}${e.className ? `.${String(e.className).split(" ").join(".")}` : ""}`;
    return { boxes: blocks.length, hidden: hidden.length, which: hidden.slice(0, 3).map(name).join(" | ") };
  }, within);

describe("the dashboard's paint gate, in a browser", () => {
  for (const w of WAITING) {
    it(`${w.path} at 1280 px: with the desk script taken out, its blocks wait, then the safety shows every one of them${w.wrapper ? ` (inside ${w.wrapper} too)` : ""}`, async () => {
      const { page, removed } = await open(w.path, true);
      try {
        expect(removed, "the desk script was in the page and was taken out").toBe(true);
        expect(await page.evaluate(() => document.querySelector(".desk")?.classList.contains("desk--wait") ?? false)).toBe(true);
        expect(await page.evaluate(() => document.querySelector(".desk")?.hasAttribute("data-desk-on") ?? true)).toBe(false);
        const before = await hiddenInGrid(page, null);
        expect(before.boxes).toBeGreaterThan(0);
        // still inside the safety's delay: nothing of the grid is shown yet (the gate holds without the script)
        expect(before.hidden, "every block waits before the safety").toBe(before.boxes);
        await page.waitForTimeout(SAFETY_MS + PAST_MS);
        const after = await hiddenInGrid(page, null);
        expect(after.hidden, `every block shown after the safety: ${after.which}`).toBe(0);
        if (w.wrapper !== null) {
          const inner = await hiddenInGrid(page, w.wrapper);
          expect(inner.boxes, `${w.wrapper} holds blocks`).toBeGreaterThan(0);
          expect(inner.hidden, `every block inside ${w.wrapper} shown after the safety`).toBe(0);
        }
      } finally {
        await page.context().close();
      }
    });
  }

  it("with the desk script in the page, the grid is marked laid out and every block is visible at once", async () => {
    const { page } = await open("/de", false);
    try {
      expect(await page.evaluate(() => document.querySelector(".desk")?.hasAttribute("data-desk-on") ?? false)).toBe(true);
      expect((await hiddenInGrid(page, null)).hidden).toBe(0);
    } finally {
      await page.context().close();
    }
  });

  it("the news page at 1280 px, a grid with no desk script, never waits: its heading is visible at once", async () => {
    const { page } = await open("/de/news", false);
    try {
      const h1 = await page.evaluate(() => {
        const h = document.querySelector(".desk h1");
        return h ? { visibility: getComputedStyle(h).visibility, wait: h.closest(".desk")?.classList.contains("desk--wait") ?? false } : null;
      });
      expect(h1).toEqual({ visibility: "visible", wait: false });
      expect((await hiddenInGrid(page, null)).hidden).toBe(0);
    } finally {
      await page.context().close();
    }
  });
});
