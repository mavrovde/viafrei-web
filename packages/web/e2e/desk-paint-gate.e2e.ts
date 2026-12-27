/**
 * LCP 1 (owner 2026-12-20): the desktop dashboard paints at once, laid out. The paint gate of #1180 held every block of
 * a desk grid unseen until the desk script had run at the end of the streamed grid (or for 2 s): a real desktop's render
 * delay of 1.9-3.4 s at p75 (RUM, 2026-12-13..20). Now the stylesheet shows the folds and caps closed from the first
 * paint (`deskFirstPaintCss`), and only the home's band waits, for the heat script right after it. Checked in a real
 * browser, because a stylesheet's text says nothing about either:
 *
 *   - with the desk script taken out of the page (as if it had not run yet), every block of each grid is visible at once
 *     and every section the page folds stands closed;
 *   - with the scripts in, the load shifts less than #1180's budget (the layout-shift entries from the first paint);
 *   - the home with its heat script taken out too: the first row at once, the band after the 2 s safety;
 *   - a grid with no desk script (the news page) never waits.
 *
 * What this does NOT measure: a busy device's paint while the grid is still parsed (a CPU throttle), the phone, where
 * nothing waits.
 *
 * Run in the pinned Linux image (`e2e-arm.sh`).
 */
import type { ChildProcess } from "node:child_process";
import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DESK_FOLD_KEEPS } from "../src/features/desk/first-paint.js";
import { DESK_PAGES } from "../src/features/desk/pages.js";
import { placePath } from "../src/site/places.js";
import { stationPath } from "../src/site/stations.js";
import { startApiStandIn } from "./api-stand-in.js";
import { startShell } from "./server.js";

const PORT = 8992;
const ID = { IMPRESSUM_NAME: "Gate Probe", IMPRESSUM_STREET: "Probeweg 7", IMPRESSUM_CITY: "00000 Probe", IMPRESSUM_EMAIL: "gate@example.invalid" };
const THIRD_PARTY = /googletagmanager\.com|google-analytics\.com|clarity\.ms/u;
/** A page of each desk grid (`DESK_PAGES`). */
const PATHS: Readonly<Record<string, string>> = { home: "/de", station: stationPath("de", "koeln-hbf"), road: "/de/autobahn/a7", place: placePath("de", "koeln"), connect: "/de/connect" };
/** The safety's delay of the home's band (site.css `desk-show`), and the margin a loaded container needs past it. */
const SAFETY_MS = 2000;
const PAST_MS = 600;
/** #1180's layout-shift budget on a desktop. */
const CLS_MAX = 0.1;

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

/** The page's HTML with the inline script that sets `mark` taken out (the desk's `data-desk-on`, the heat's `data-desk-heat`). */
function withoutScript(html: string, mark: string): { html: string; removed: boolean } {
  const at = html.indexOf(`"${mark}"`);
  if (at < 0) return { html, removed: false };
  const start = html.lastIndexOf("<script", at);
  const end = html.indexOf("</script>", at);
  if (start < 0 || end < 0) return { html, removed: false };
  return { html: html.slice(0, start) + html.slice(end + "</script>".length), removed: true };
}

async function open(path: string, cut: readonly string[]): Promise<{ page: Page; removed: boolean }> {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.route(THIRD_PARTY, (r) => r.abort());
  let removed = cut.length === 0;
  if (cut.length > 0) {
    await ctx.route(url(path), async (route) => {
      const res = await route.fetch();
      let html = await res.text();
      removed = true;
      for (const m of cut) {
        const c = withoutScript(html, m);
        removed &&= c.removed;
        html = c.html;
      }
      await route.fulfill({ response: res, body: html });
    });
  }
  const page = await ctx.newPage();
  page.setDefaultTimeout(10_000);
  // the page's layout shifts from its first paint on, as the browser reports them (CLS: none after an input)
  await page.addInitScript(() => {
    type Src = { node: Node | null; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly };
    const w = window as unknown as { vfShift: number; vfShiftSrc: string[] };
    w.vfShift = 0;
    w.vfShiftSrc = [];
    const name = (n: Node | null): string => {
      if (!(n instanceof Element)) return n?.nodeName ?? "?";
      const own = `${n.tagName.toLowerCase()}${n.id ? `#${n.id}` : ""}${n.classList.length > 0 ? `.${[...n.classList].join(".")}` : ""}`;
      const up = n.parentElement;
      return up ? `${up.tagName.toLowerCase()}${up.id ? `#${up.id}` : ""}${up.classList.length > 0 ? `.${[...up.classList].join(".")}` : ""} > ${own}` : own;
    };
    new PerformanceObserver((l) => {
      for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean; startTime: number; sources: Src[] }[]) {
        if (e.hadRecentInput) continue;
        w.vfShift += e.value;
        // which boxes moved (the browser's own sources), for the failure's message
        for (const s of e.sources) w.vfShiftSrc.push(`${e.value.toFixed(3)}@${String(Math.round(e.startTime))}ms ${name(s.node)} y${String(Math.round(s.previousRect.y))}->${String(Math.round(s.currentRect.y))} h${String(Math.round(s.previousRect.height))}->${String(Math.round(s.currentRect.height))}`);
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto(url(path), { waitUntil: "domcontentloaded" });
  return { page, removed };
}

/**
 * The grid's blocks and how many of them are not visible: the grid's children, and inside a `display: contents` wrapper
 * (the home's columns, the station's top box) its children in turn, down to the first box that is laid out. A line a
 * block hides by its own design (a fuel card's "loading" line keeps its place unseen) is no block of the grid.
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

/** The sections a page folds (its configuration's selectors) and how many of them stand closed: only what a folded one keeps is shown. */
const closedFolds = (page: Page, fold: string, keeps: string): Promise<{ sections: number; closed: number; open: string }> =>
  page.evaluate(
    ([sel, keep]) => {
      const all = Array.from(document.querySelectorAll(sel!)).filter((s) => s.getClientRects().length > 0);
      const isClosed = (s: Element): boolean => {
        const own = s.querySelector(":scope > details.fold");
        if (own) return !own.hasAttribute("open") && getComputedStyle(own.querySelector(":scope > summary")!).display !== "none";
        const isHidden = (c: Element): boolean => getComputedStyle(c).display === "none";
        // a credit its licence wants in sight stays (`stpage__keep`): the list is there for it, and folded all the same
        const onlyKept = (c: Element): boolean => c.matches(".stpage__sources") && Array.from(c.children).every((li) => li.matches(".stpage__keep") || isHidden(li));
        return Array.from(s.children).every((c) => c.matches(keep!) || isHidden(c) || onlyKept(c));
      };
      const open = all.filter((s) => !isClosed(s));
      return { sections: all.length, closed: all.length - open.length, open: open.slice(0, 3).map((s) => s.id || s.className).join(" | ") };
    },
    [fold, keeps] as const,
  );

describe("the dashboard paints at once, laid out (LCP 1: no paint gate)", () => {
  for (const [scope, c] of DESK_PAGES) {
    const path = PATHS[scope]!;
    it(`${path} at 1280 px: with the desk script taken out, every block of the grid is visible at once and every fold stands closed`, async () => {
      const { page, removed } = await open(path, ["data-desk-on"]);
      try {
        expect(removed, "the desk script was in the page and was taken out").toBe(true);
        expect(await page.evaluate(() => document.querySelector(".desk")?.hasAttribute("data-desk-on") ?? true)).toBe(false);
        const now = await hiddenInGrid(page, null);
        expect(now.boxes).toBeGreaterThan(0);
        expect(now.hidden, `nothing waits for the desk script: ${now.which}`).toBe(0);
        const folds = await closedFolds(page, c.fold, DESK_FOLD_KEEPS);
        expect(folds.closed, `closed from the first paint: ${folds.open}`).toBe(folds.sections);
      } finally {
        await page.context().close();
      }
    });
    it(`${path} at 1280 px: with the scripts in, the grid is marked, nothing is hidden, and the load shifts less than ${String(CLS_MAX)}`, async () => {
      const { page } = await open(path, []);
      try {
        await page.waitForLoadState("load");
        await page.waitForTimeout(PAST_MS);
        expect(await page.evaluate(() => document.querySelector(".desk")?.hasAttribute("data-desk-on") ?? false)).toBe(true);
        expect((await hiddenInGrid(page, null)).hidden).toBe(0);
        const { shift, src } = await page.evaluate(() => {
          const w = window as unknown as { vfShift: number; vfShiftSrc: string[] };
          return { shift: w.vfShift, src: w.vfShiftSrc };
        });
        // the measured value, one line per page, for the run's record
        console.log(`CLS ${path} ${shift.toFixed(4)}`);
        expect(shift, `layout shift, its sources: ${src.join(" | ")}`).toBeLessThan(CLS_MAX);
      } finally {
        await page.context().close();
      }
    });
  }

  it("the home at 1280 px: with the heat script taken out too, the first row is visible at once and the band after the safety", async () => {
    const { page, removed } = await open("/de", ["data-desk-on", "data-desk-heat"]);
    try {
      expect(removed).toBe(true);
      const first = await page.evaluate(() => [".desk__col--place", ".desk__col--ask"].map((s) => getComputedStyle(document.querySelector(`${s} > *`)!).visibility));
      expect(first).toEqual(["visible", "visible"]);
      expect((await hiddenInGrid(page, ".desk__col--now")).hidden, "the band waits for the heat script").toBeGreaterThan(0);
      await page.waitForTimeout(SAFETY_MS + PAST_MS);
      const after = await hiddenInGrid(page, ".desk__col--now");
      expect(after.hidden, `the band shown after the safety: ${after.which}`).toBe(0);
    } finally {
      await page.context().close();
    }
  });

  it("the news page at 1280 px, a grid with no desk script, never waits: its heading is visible at once", async () => {
    const { page } = await open("/de/news", []);
    try {
      expect(await page.evaluate(() => getComputedStyle(document.querySelector(".desk h1")!).visibility)).toBe("visible");
      expect((await hiddenInGrid(page, null)).hidden).toBe(0);
    } finally {
      await page.context().close();
    }
  });
});
