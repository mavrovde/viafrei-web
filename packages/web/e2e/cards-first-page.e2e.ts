/**
 * Owner 2026-12-22: "the card should show first page of data anyway, next pages must be fold". On every page type
 * (`page-list.ts`) and at a phone's, a tablet's and a desktop's width:
 *
 *   1  a card with rows shows its first row in view with no click: drawn, not only in the HTML; no fold around it, no
 *      desktop script that closed the card (#1180).
 *   2  a card's next rows stand behind their own line, and opening it shows more rows: the pager, the "show all" fold and
 *      the desktop's "show all N" button.
 *
 *   3  no list in view is longer than one page without that line, whatever block it stands in (`WHOLE_LISTS` names the
 *      lists that are no data, each with its reason).
 *   4  at 1280 px a card the desktop closes (one without rows) keeps its heading and a line that opens it: 0.20.0 showed
 *      such a card's heading alone (0.20.1; the stylesheet's half is `test/desk-own-fold.test.ts`).
 *
 * The page's height in screens is printed for each, so a cap is set from what the CI measured.
 */
import type { ChildProcess } from "node:child_process";
import { chromium, type Browser, type BrowserContext, type ElementHandle, type Locator, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startApiStandIn } from "./api-stand-in.js";
import { PERSON_UA, cardsArrived } from "./cards-later.js";
import { wholePage } from "./page-heights.js";
import { CARDS, LONGEST, PAGE_TYPES, ROWS, WHOLE_LISTS } from "./page-list.js";
import { startShell } from "./server.js";

const PORT = 9041;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const THIRD_PARTY = /googletagmanager\.com|google-analytics\.com|clarity\.ms/u;
const VIEWS = [
  { width: 390, height: 844 },
  { width: 800, height: 1000 },
  { width: 1280, height: 800 },
] as const;
/**
 * The lines that open a card's next rows: a list's own fold, a table's, a pager's step, the desktop's button. Not a stop's
 * own next departures (`data-deps`), which may be none: `place-departures-938.e2e.ts` holds those.
 */
const NEXT = 'details:is(.pcard__rest, .pcard__more--rows, .pager[data-more]:not([data-deps])):not([open]) > summary, [data-desk="capped"] + .desk__more';

let browser: Browser;
let api: Awaited<ReturnType<typeof startApiStandIn>>;
let shell: ChildProcess;

beforeAll(async () => {
  api = await startApiStandIn();
  shell = await startShell(PORT, { VIAFREI_API_URL: api.url });
  browser = await chromium.launch();
});
const heights: Record<string, number> = {};
afterAll(async () => {
  console.log(`cards first page, screens: ${JSON.stringify(heights)}`);
  await browser?.close();
  shell?.kill();
  await api?.close();
});

async function open(path: string, viewport: (typeof VIEWS)[number]): Promise<{ readonly ctx: BrowserContext; readonly page: Page }> {
  const ctx = await browser.newContext({ viewport, userAgent: PERSON_UA });
  ctx.setDefaultTimeout(2_000);
  await ctx.route(THIRD_PARTY, (r) => r.fulfill({ status: 204, body: "" }));
  const page = await ctx.newPage();
  const res = await page.goto(BASE + path);
  if (res?.status() !== 200) throw new Error(`${path} answered ${String(res?.status())}`);
  await cardsArrived(page);
  await wholePage(page);
  // the desktop's own script has run where the page has one
  if (viewport.width >= 1024)
    await page.waitForFunction(() => {
      // the news page has the desk's columns and nothing to fold: no script of the desk
      const d = document.querySelector(".desk:not(.desk--news)");
      return d === null || d.hasAttribute("data-desk-on");
    });
  return { ctx, page };
}

const shownRows = (card: Locator): Promise<number> => card.evaluate((c, rows) => [...c.querySelectorAll(rows)].filter((r) => r.checkVisibility() && r.getBoundingClientRect().height > 0).length, ROWS);

describe("a card with rows shows its first page without a click (owner 2026-12-22)", () => {
  for (const type of PAGE_TYPES)
    for (const v of VIEWS)
      it(`${type.id} at ${String(v.width)} px`, async () => {
        const { ctx, page } = await open(await type.path(BASE, "de"), v);
        try {
          heights[`${type.id} ${String(v.width)}`] = Math.round((await page.evaluate(() => document.documentElement.scrollHeight / window.innerHeight)) * 100) / 100;
          const cards = await page.locator(CARDS).evaluateAll(
            (els, rows) =>
              els.flatMap((c) => {
                const all = [...c.querySelectorAll(rows)];
                if (all.length === 0) return [];
                const r = all[0]!.getBoundingClientRect();
                return [{ card: c.id !== "" ? c.id : c.className, first: all[0]!.checkVisibility() && r.height > 0 && r.width > 0 }];
              }),
            ROWS,
          );
          expect(cards.length, "the fixture's cards with rows").toBeGreaterThanOrEqual(type.cards);
          expect(cards.filter((c) => !c.first).map((c) => c.card), "cards whose first row needs a click").toEqual([]);
          const long = await page.evaluate(
            ({ whole, longest }) => {
              const out: string[] = [];
              for (const l of document.querySelectorAll("main :is(ul, ol, tbody)")) {
                const n = [...l.children].filter((r) => r.checkVisibility() && r.getBoundingClientRect().height > 0).length;
                if (n <= (l.closest(".mwk") === null ? longest.list : longest.motorwayCard)) continue;
                let named = false;
                let next = false;
                for (let e: Element | null = l, up = 0; e !== null && e.tagName !== "MAIN"; e = e.parentElement, up += 1) {
                  if (e.id in whole || [...e.classList].some((c) => c in whole)) named = true;
                  if (up <= 3 && e.nextElementSibling?.matches("details.pcard__more, .desk__more") === true) next = true;
                }
                if (!named && !next) out.push(`${l.closest("[id]")?.id ?? "?"} ${l.tagName}.${l.className}: ${String(n)}`);
              }
              return out;
            },
            { whole: WHOLE_LISTS, longest: LONGEST },
          );
          expect(long, "lists longer than one page with no next-page line").toEqual([]);
        } finally {
          await ctx.close();
        }
      });
});

/** Each card's left edge: the column it stands in. */
const lefts = (page: Page): Promise<string[]> => page.locator(".place__cards > .pcard").evaluateAll((els) => els.map((e) => `${e.id} ${String(Math.round(e.getBoundingClientRect().left))}`));

describe("a card's next rows open from their own line", () => {
  for (const type of PAGE_TYPES.filter((t) => ["home with a place", "place", "motorway", "station"].includes(t.id)))
    for (const v of VIEWS)
      it(`${type.id} at ${String(v.width)} px`, async () => {
        const { ctx, page } = await open(await type.path(BASE, "de"), v);
        try {
          let opened = 0;
          for (const card of await page.locator(CARDS).all()) {
            const line = card.locator(NEXT).first();
            if ((await line.count()) === 0 || !(await line.isVisible())) continue;
            const before = await shownRows(card);
            const columns = await lefts(page);
            await line.click();
            await expect.poll(() => shownRows(card), { timeout: 2_000, message: `${(await card.getAttribute("id")) ?? "a card"}: more rows once its line is opened` }).toBeGreaterThan(before);
            // the cards packed into columns (`lib/card-pack.ts`): none changes its column when one of them grows
            expect(await lefts(page)).toEqual(columns);
            opened += 1;
          }
          expect(opened, "the fixture has a card with a next page").toBeGreaterThan(0);
        } finally {
          await ctx.close();
        }
      });
});

describe("a card the desktop closes keeps a way in (0.20.1)", () => {
  const v = VIEWS[2];
  for (const type of PAGE_TYPES)
    it(`${type.id} at ${String(v.width)} px`, async () => {
      const { ctx, page } = await open(await type.path(BASE, "de"), v);
      try {
        // each closed section held by its own handle: the list of closed ones shrinks as they open
        for (const c of (await page.locator('.desk [data-desk="native"] > details.fold, .desk [data-desk="folded"]').elementHandles()) as ElementHandle<HTMLElement>[]) {
          if (!(await c.evaluate((e) => (e.parentElement ?? e).checkVisibility() && (e.matches("details") ? !(e as HTMLDetailsElement).open : true)))) continue;
          const line = await c.$(":scope > summary, :scope > .desk__more");
          const name = await c.evaluate((e) => e.closest("[id]")?.id ?? e.className);
          expect(line !== null && (await line.isVisible()), `${name}: its line`).toBe(true);
          await line!.click();
          const shown = await c.evaluate((e) => [...e.children].some((x) => !x.matches("summary, .desk__more, h2, h3, .pcard__head, .pcard__foot, .sources__line") && x.checkVisibility() && x.getBoundingClientRect().height > 0));
          expect(shown, `${name}: its content after one click`).toBe(true);
        }
      } finally {
        await ctx.close();
      }
    });
});

describe("a phone's own first page (`WEB_FOLD_CARD_ROWS_PHONE`)", () => {
  const ONE = 9042;
  let one: ChildProcess;
  beforeAll(async () => {
    one = await startShell(ONE, { VIAFREI_API_URL: api.url, WEB_FOLD_CARD_ROWS_PHONE: "1" });
  });
  afterAll(() => one?.kill());
  for (const js of [true, false])
    for (const [width, first] of [[390, 1], [800, 5]] as const)
      it(`${String(width)} px, JavaScript ${js ? "on" : "off"}: ${String(first)} of a motorway card's rows, the others with one press`, async () => {
        const ctx = await browser.newContext({ viewport: { width, height: 900 }, userAgent: PERSON_UA, javaScriptEnabled: js });
        ctx.setDefaultTimeout(2_000);
        try {
          await ctx.route(THIRD_PARTY, (r) => r.fulfill({ status: 204, body: "" }));
          const page = await ctx.newPage();
          await page.goto(`http://127.0.0.1:${String(ONE)}/de/autobahn/a7`);
          const rows = page.locator("#mwk-roadworks-rows > li");
          const shown = (): Promise<number> => rows.evaluateAll((els) => els.filter((e) => e.checkVisibility()).length);
          expect(await rows.count()).toBeGreaterThan(5);
          expect(await shown()).toBe(first);
          const line = page.locator("#mwk-roadworks-rows + details > summary");
          // the line says the rows it opens at this width, and the reader goes on at the first of them
          expect(await line.innerText()).toContain(`(${String(first + 1)}–`);
          await line.click();
          await expect.poll(shown).toBe(await rows.count());
          if (js) await expect.poll(() => rows.nth(first).evaluate((e) => e === document.activeElement)).toBe(true);
        } finally {
          await ctx.close();
        }
      });
});
