/**
 * The one line of sources of every card (owner and data-steward, 2026-12-30) in a browser, against the built shell and the
 * API stand-in (no database, no network), on Köln's place page:
 *
 *  - the raw answer has the lines in full, closed, one for each card; nothing waits for a script or a request;
 *  - on a phone a card's line, the names and words beside it and every open note together are at most two rows high and as
 *    wide as the card, also on the home page and the business page, whose figures stand in tiles;
 *  - a line opens and closes with the keyboard and has an accessible name (axe `summary-name`);
 *  - printed, every credit is laid out although nothing was opened;
 *  - opening and closing writes nothing to storage or a cookie and asks the server for nothing;
 *  - with every line open nothing scrolls sideways.
 */
import { type ChildProcess } from "node:child_process";
import { AxeBuilder } from "@axe-core/playwright";
import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { all, text } from "@viafrei/design/testing";
import { startApiStandIn } from "./api-stand-in.js";
import { startShell } from "./server.js";

/** On a phone some cards are folded: opened as a person does, without a click (a desktop or print shows no summary to click). */
async function unfold(page: Page): Promise<void> {
  await page.$$eval("details.pcard__fold:not([open])", (ds) => ds.forEach((d) => d.setAttribute("open", "")));
}

const PORT = 8983;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const PAGE = "/de/place/koeln";
const PHONE = { width: 360, height: 800 };
const DESKTOP = { width: 1280, height: 900 };

let browser: Browser;
let shell: ChildProcess;
let api: Awaited<ReturnType<typeof startApiStandIn>>;

beforeAll(async () => {
  api = await startApiStandIn();
  shell = await startShell(PORT, { VIAFREI_API_URL: api.url, WEB_TILE_TIMEOUT_MS: "2000" });
  browser = await chromium.launch();
}, 120_000);
afterAll(async () => {
  await browser?.close();
  shell?.kill();
  await api?.close();
});

const LINE = "footer.sources__line";

describe("the line of sources on Köln's place page", () => {
  it("the raw answer carries each card's credits in one closed line, each once", async () => {
    const html = await (await fetch(`${BASE}${PAGE}`)).text();
    const cards = all(html, "article.pcard").filter((c) => all(c, "p.credit").length > 0);
    expect(cards.length).toBeGreaterThan(8);
    for (const card of cards) {
      const id = card.attrs["id"] ?? "";
      expect(all(card, LINE), id).toHaveLength(1);
      expect(all(card, "details.sources").map((d) => "open" in d.attrs), id).toEqual([false]);
      const lines = all(card, "p.credit").map((p) => text(p).replace(/\s+/gu, " "));
      expect(new Set(lines).size, id).toBe(lines.length);
      expect(all(card, "details.sources p.credit"), id).toHaveLength(lines.length);
      expect(all(card, "template"), id).toHaveLength(0);
    }
  }, 30_000);

  it.each([[PAGE, 8], ["/de", 3], ["/de/business", 1]] as const)("%s: on a phone what a card or a tile shows of its sources, the line and every note beside it, takes its full width and at most two rows", async (path, more) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    await page.goto(`${BASE}${path}`);
    await unfold(page);
    await page.$$eval(`details:not(.sources, [open]):has(${LINE})`, (ds) => ds.forEach((d) => d.setAttribute("open", "")));
    // no exception by the number of names: a third row only where the words do not fit two of the card's own width, and
    // which licences may ask for so many is held in test/card-sources-pages.test.ts
    const measured = await page.$$eval(`:is(.pcard, .tile) ${LINE}`, (es) =>
      es.filter((e) => e.getBoundingClientRect().height > 0).map((e) => {
        const [s, card] = [getComputedStyle(e), e.parentElement!];
        const box = getComputedStyle(card);
        const notes = [...card.querySelectorAll(":scope .sources__note")].reduce((h, n) => h + n.getBoundingClientRect().height, 0);
        const width = card.clientWidth - parseFloat(box.paddingLeft) - parseFloat(box.paddingRight);
        const words = [...e.querySelectorAll("summary, .sources__view")].reduce((sum, x) => {
          // each row of a text is a box of its own
          const range = document.createRange();
          const texts = document.createTreeWalker(x, NodeFilter.SHOW_TEXT);
          let own = 0;
          while (texts.nextNode() !== null) {
            range.selectNodeContents(texts.currentNode);
            own += [...range.getClientRects()].reduce((w, r) => w + r.width, 0);
          }
          return sum + own;
        }, 0);
        // a row is as high as the smallest target a name's link may have
        return {
          id: e.closest("[id]")?.id ?? "",
          rows: (e.getBoundingClientRect().height - parseFloat(s.paddingTop) - parseFloat(s.borderTopWidth) + notes) / 28,
          most: words > 2 * width ? Math.ceil(words / width) + 1 : 2,
          narrower: width - e.getBoundingClientRect().width,
        };
      }),
    );
    expect(measured.length).toBeGreaterThan(more);
    expect(measured.filter((x) => x.rows > x.most || x.narrower > 1)).toEqual([]);
    await ctx.close();
  }, 60_000);

  for (const [path, label] of [["/de/place/koeln", "Quellen und Lizenzen"], ["/en/place/koeln", "Sources and licences"]] as const) {
    it(`${path}: a source of two licences is on the road card once (#1193), its publishers and the stricter licence in view on a phone`, async () => {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } });
      const page = await ctx.newPage();
      await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
      const card = page.locator("#pcard-roads");
      expect(await card.locator(".pcard__lorry-db").count(), "the lorry rows are on the card").toBeGreaterThan(0);
      const view = card.locator(".sources__view");
      for (const step of ["as it comes", "every fold open"]) {
        expect((await card.locator("p.credit").allTextContents()).filter((x) => x.replace(/\s+/gu, " ").includes("NRW.Mobidrom GmbH (SEVAS)")), step).toHaveLength(1);
        expect(await card.locator("details.sources > summary").innerText(), step).toBe(label);
        expect(await view.isVisible(), step).toBe(true);
        expect((await view.innerText()).split("NRW.Mobidrom GmbH, © OpenStreetMap (ODbL)"), step).toHaveLength(2);
        await unfold(page);
      }
      const credits = await card.locator("p.credit").allTextContents();
      expect(new Set(credits).size).toBe(credits.length);
      await ctx.close();
    }, 60_000);
  }

  it("a line opens and closes with the keyboard and has an accessible name", async () => {
    const ctx = await browser.newContext({ viewport: PHONE });
    const page = await ctx.newPage();
    await page.goto(`${BASE}${PAGE}`);
    await unfold(page);
    const card = page.locator(`#pcard-charging ${LINE}`);
    const summary = card.locator("details.sources > summary");
    const open = (): Promise<boolean> => card.locator("details.sources").evaluate((d) => (d as HTMLDetailsElement).open);
    const folded = card.locator("details.sources p.credit").first();
    expect(await open()).toBe(false);
    expect(await folded.isVisible()).toBe(false);
    await summary.focus();
    await page.keyboard.press("Enter");
    expect(await open()).toBe(true);
    expect(await folded.isVisible()).toBe(true);
    await page.keyboard.press("Space");
    expect(await open()).toBe(false);
    // the focus moved there by Tab, too: it is in the page's tab order
    expect(await summary.evaluate((s) => s.tabIndex)).toBeGreaterThanOrEqual(0);
    const r = await new AxeBuilder({ page }).include("details.sources").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((x) => x.target.join(" ")).join(", ")}`)).toEqual([]);
    expect(r.passes.map((p) => p.id)).toContain("summary-name");
    await ctx.close();
  }, 60_000);

  it("printed, every credit is visible without opening a line", async () => {
    const ctx = await browser.newContext({ viewport: DESKTOP });
    const page = await ctx.newPage();
    await page.goto(`${BASE}${PAGE}`);
    await unfold(page);
    const lines = page.locator("details.sources p.credit");
    const n = await lines.count();
    expect(n).toBeGreaterThan(5);
    const visible = async (): Promise<number> => (await Promise.all(Array.from({ length: n }, (_, i) => lines.nth(i).isVisible()))).filter(Boolean).length;
    expect(await visible()).toBe(0);
    await page.emulateMedia({ media: "print" });
    expect(await visible()).toBe(n);
    expect(await page.locator("details.sources[open]").count()).toBe(0);
    await ctx.close();
  }, 60_000);

  it("opening and closing the lines writes nothing to storage or a cookie and asks for nothing", async () => {
    const ctx = await browser.newContext({ viewport: PHONE });
    await ctx.addInitScript(() => {
      const w = window as unknown as { __vfWrites: string[] };
      w.__vfWrites = [];
      const proto = Storage.prototype as unknown as Record<string, (this: Storage, ...a: unknown[]) => unknown>;
      for (const name of ["setItem", "removeItem", "clear"]) {
        const orig = proto[name]!;
        proto[name] = function (this: Storage, ...a: unknown[]) {
          w.__vfWrites.push(`${this === window.localStorage ? "local" : "session"}.${name}:${String(a[0])}`);
          return orig.apply(this, a);
        };
      }
      const cookie = Object.getOwnPropertyDescriptor(Document.prototype, "cookie")!;
      Object.defineProperty(document, "cookie", {
        configurable: true,
        get: () => cookie.get!.call(document) as string,
        set: (v: string) => {
          w.__vfWrites.push(`cookie:${v.split("=")[0] ?? ""}`);
          cookie.set!.call(document, v);
        },
      });
    });
    const page = await ctx.newPage();
    await page.goto(`${BASE}${PAGE}`);
    await unfold(page);
    await page.waitForLoadState("networkidle");
    const before = await page.evaluate(() => (window as unknown as { __vfWrites: string[] }).__vfWrites.slice());
    const cookiesBefore = await ctx.cookies();
    const asked: string[] = [];
    page.on("request", (r) => asked.push(r.url()));
    const summaries = page.locator(`article.pcard ${LINE} details.sources > summary`);
    const k = Math.min(await summaries.count(), 6);
    expect(k).toBeGreaterThan(1);
    for (let i = 0; i < k; i++) await summaries.nth(i).press("Enter");
    expect(await page.locator("details.sources[open]").count()).toBe(k);
    for (let i = 0; i < k; i++) await summaries.nth(i).press("Enter");
    expect(await page.locator("details.sources[open]").count()).toBe(0);
    expect(await page.evaluate(() => (window as unknown as { __vfWrites: string[] }).__vfWrites.slice())).toEqual(before);
    expect(await ctx.cookies()).toEqual(cookiesBefore);
    expect(asked.filter((u) => /source|credit|licen/u.test(u))).toEqual([]);
    await ctx.close();
  }, 60_000);

  for (const [name, viewport] of [["360 px", PHONE], ["desktop", DESKTOP]] as const) {
    it(`${name}: every line open, nothing scrolls sideways`, async () => {
      const ctx = await browser.newContext({ viewport });
      const page = await ctx.newPage();
      await page.goto(`${BASE}${PAGE}`);
      await unfold(page);
      await page.locator("details.sources").evaluateAll((ds) => ds.forEach((d) => ((d as HTMLDetailsElement).open = true)));
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
      await ctx.close();
    }, 60_000);
  }
});
