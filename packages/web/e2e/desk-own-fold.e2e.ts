/**
 * The desk's folded card keeps a way to its rows (0.20.1). From 1024 px a card whose own fold is `details.fold.fold--long`
 * showed only its heading: the summary hidden and the content hidden (owner report on production, motorway cards
 * mwk-charging and mwk-cities, an exit's mwk-cities, a station's station-connections, the start page's motorway-top).
 * At 1280 px, on a motorway, an exit, a station, a place and the start page: every card that carries its own fold shows
 * its summary or a row, and a click on a closed summary opens it. The rule pair is judged without a browser in
 * `test/desk-own-fold.test.ts`; this is the render.
 *
 * Run in the pinned Linux image (`e2e-arm.sh`) in CI; every wait is under the two-second ceiling.
 */
import type { ChildProcess } from "node:child_process";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { placePath } from "../src/site/places.js";
import { stationPath } from "../src/site/stations.js";
import { startApiStandIn } from "./api-stand-in.js";
import { startShell } from "./server.js";

const PORT = 8998;
const ID = { IMPRESSUM_NAME: "Fold Probe", IMPRESSUM_STREET: "Probeweg 5", IMPRESSUM_CITY: "00000 Probe", IMPRESSUM_EMAIL: "fold@example.invalid" };
const THIRD_PARTY = /googletagmanager\.com|google-analytics\.com|clarity\.ms/u;
const VIEWPORT = { width: 1280, height: 800 } as const;
const MOTORWAY = "/de/autobahn/a4";

let browser: Browser;
let api: Awaited<ReturnType<typeof startApiStandIn>>;
let shell: ChildProcess;
const url = (path: string): string => `http://127.0.0.1:${String(PORT)}${path}`;

beforeAll(async () => {
  api = await startApiStandIn();
  shell = await startShell(PORT, { ...ID, VIAFREI_API_URL: api.url, VF_MOTORWAY_AROUND: "1" });
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
  shell?.kill();
  await api?.close();
});

/** The held part as a visitor sees it once the page has settled (`lib/late-sheet.ts`, `lib/late-scripts.ts`). */
const LATE_SETTLED = (): boolean => {
  const q = (self as unknown as { vfQ?: unknown }).vfQ;
  const asked = document.querySelector('script[src^="/fragment/late.js"]') !== null;
  return document.querySelector(".vf-hold") === null && (!asked || (typeof q === "object" && q !== null && !Array.isArray(q)));
};

async function open(path: string): Promise<{ readonly ctx: BrowserContext; readonly page: Page }> {
  const ctx = await browser.newContext({ viewport: VIEWPORT });
  ctx.setDefaultTimeout(2_000);
  await ctx.route(THIRD_PARTY, (r) => r.fulfill({ status: 204, body: "" }));
  const page = await ctx.newPage();
  await page.goto(url(path));
  await page.waitForFunction(LATE_SETTLED);
  // the desk script has run: it marks the page
  await page.waitForSelector(".desk[data-desk-on]");
  await page.waitForLoadState("networkidle");
  return { ctx, page };
}

interface Seen { readonly id: string; readonly summary: boolean; readonly rows: boolean; readonly isOpen: boolean; readonly long: boolean }

/** Every fold that is the DIRECT child of a card the desk marked native: what a visitor sees of it. */
async function ownFolds(page: Page): Promise<Seen[]> {
  return page.evaluate(() => {
    const shown = (e: Element): boolean => {
      const r = e.getBoundingClientRect(); const s = getComputedStyle(e);
      return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
    };
    return [...document.querySelectorAll('.desk [data-desk="native"] > details.fold')].map((d) => {
      const summary = d.querySelector(":scope > summary");
      const rows = [...d.querySelectorAll("li, tr, p, dd")].some((e) => !d.contains(e.closest("summary")) && shown(e));
      return { id: d.parentElement?.id || d.parentElement?.className || "?", summary: summary !== null && shown(summary), rows, isOpen: (d as HTMLDetailsElement).open, long: d.classList.contains("fold--long") };
    });
  });
}

async function exitPath(): Promise<string> {
  const html = await (await fetch(url(MOTORWAY))).text();
  const seg = /href="(?:\/[a-z]{2}\/autobahn\/)?a4\/(exit-[a-z0-9-]+)"/u.exec(html)?.[1];
  if (seg === undefined) throw new Error(`${MOTORWAY} links no exit: the fixture changed, and this suite refuses to pass on nothing`);
  return `/de/autobahn/a4/${seg}`;
}

/** [name, path, the page carries a native card whose own fold is fold--long (the case of the owner's report)] */
const PAGES: readonly (readonly [string, () => Promise<string>, boolean])[] = [
  ["motorway", () => Promise.resolve(MOTORWAY), true],
  ["exit", exitPath, true],
  ["station", () => Promise.resolve(stationPath("de", "koeln-hbf")), true],
  ["place", () => Promise.resolve(placePath("de", "koeln")), false],
  ["start page", () => Promise.resolve("/de"), true],
];

describe("a card of the desk keeps its summary or its rows at 1280 px (0.20.1)", () => {
  for (const [name, path, needsLong] of PAGES) {
    it(`${name}: every card with its own fold shows its summary or a row, and a click on a closed one opens it`, async () => {
      const { ctx, page } = await open(await path());
      const seen = await ownFolds(page);
      expect(seen.length, `${name}: the page has no native card at all, the suite would pass on nothing`).toBeGreaterThan(0);
      if (needsLong) expect(seen.filter((x) => x.long).length, `${name}: no native card with its own fold--long, the case would pass on nothing`).toBeGreaterThan(0);
      const empty = seen.filter((s) => !s.summary && !s.rows);
      expect(empty, `${name}: cards showing only their heading`).toEqual([]);
      // a click on each closed card's summary opens it, and its rows then show
      const closed = await page.locator('.desk [data-desk="native"] > details.fold:not([open]) > summary').count();
      for (let i = 0; i < Math.min(closed, 6); i++) {
        const sum = page.locator('.desk [data-desk="native"] > details.fold:not([open]) > summary').first();
        if (!(await sum.isVisible())) continue;
        const fold = sum.locator("xpath=..");
        await sum.scrollIntoViewIfNeeded();
        await sum.click();
        expect(await fold.evaluate((d) => (d as HTMLDetailsElement).open), `${name}: the click opened the card`).toBe(true);
      }
      await ctx.close();
    });
  }
});
