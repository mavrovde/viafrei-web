/**
 * #863: on a place page, choosing another place used to swap the cards alone — the H1, the title, the URL and the
 * place bar kept the old place, so the cards of B stood under a page headed A. Against the REAL built shell and the
 * API stand-in (`api-stand-in.ts`, each catalogue place its own name and point; the cards' leads name no place, as
 * the API-written cards say none), in a real browser: a choice in
 * the sheet is that place's own page, an emulated position is the home showing it, and the back button returns to
 * the place before. On the home the in-place swap stays.
 */
import type { ChildProcess } from "node:child_process";
import { chromium, type Browser, type BrowserContext, type Page, type Request } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startShell } from "./server.js";
import { startApiStandIn } from "./api-stand-in.js";

const PORT = 8834;
const BASE = `http://127.0.0.1:${String(PORT)}`;
let browser: Browser;
let shell: ChildProcess;
let api: Awaited<ReturnType<typeof startApiStandIn>>;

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

/** What the reader sees of the place: the heading, the title, the address and every card's lead. */
async function seen(page: Page): Promise<{ h1: string; title: string; path: string; leads: string[] }> {
  return {
    // the heading is the place, then what the page holds of it ("Berlin: Sperrungen, …")
    h1: ((await page.locator("h1").first().textContent()) ?? "").split(":")[0]!.trim(),
    title: await page.title(),
    path: new URL(page.url()).pathname,
    leads: await page.$$eval("#place-slot .pcard__lead", (ls) => ls.map((l) => (l.textContent ?? "").trim())),
  };
}

/** #1112: no sheet to open — the position bar is on the page; the place radio takes the focus to its box. */
async function openSheet(page: Page): Promise<void> {
  await page.click("#place-pill");
  await page.waitForSelector("#place-bar #place-hq:focus");
}

async function pageAt(ctx: BrowserContext, path: string): Promise<Page> {
  const page = await ctx.newPage();
  await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
  await page.waitForSelector("#place-slot .pcard");
  return page;
}

describe("another place chosen on a place page is that place's page (#863)", () => {
  it("a sheet choice: H1, title, URL and every card name the new place, none the old; back returns", async () => {
    const ctx = await browser.newContext({ viewport: { width: 1000, height: 900 } });
    const page = await pageAt(ctx, "/de/place/berlin");
    expect((await seen(page)).h1).toBe("Berlin");
    await openSheet(page);
    await Promise.all([page.waitForURL(/\/de\/place\/muenchen$/u), page.click("#place-bar a.place-opt:has-text('München')")]);
    await page.waitForSelector("#place-slot .pcard");
    const after = await seen(page);
    expect(after.path).toBe("/de/place/muenchen");
    expect(after.h1).toBe("München");
    expect(after.title).toContain("München");
    expect(after.title).not.toContain("Berlin");
    expect(after.leads.length).toBeGreaterThan(0);
    for (const l of after.leads) expect(l).not.toContain("Berlin");
    expect(await page.locator('link[rel="canonical"]').getAttribute("href")).toMatch(/\/de\/place\/muenchen$/u);
    await page.goBack({ waitUntil: "networkidle" });
    const back = await seen(page);
    expect(back.path).toBe("/de/place/berlin");
    expect(back.h1).toBe("Berlin");
    await ctx.close();
  });

  it("an emulated position: the home with the position's cards, none naming the old place; back returns", async () => {
    const ctx = await browser.newContext({ viewport: { width: 1000, height: 900 }, geolocation: { latitude: 52.0, longitude: 9.0, accuracy: 20 }, permissions: ["geolocation"] });
    const page = await pageAt(ctx, "/en/place/hamburg");
    expect((await seen(page)).h1).toBe("Hamburg");
    await openSheet(page);
    await Promise.all([page.waitForURL(`${BASE}/en`), page.click("#place-geo")]);
    await page.waitForFunction(() => (document.getElementById("place-pill-label")?.textContent ?? "").includes("Teststadt"));
    await page.waitForSelector("#place-slot .pcard");
    const after = await seen(page);
    expect(after.path).toBe("/en");
    expect(after.title).not.toContain("Hamburg");
    for (const l of after.leads) expect(l).not.toContain("Hamburg");
    expect(((await page.locator("#place-pill-label").textContent()) ?? "").trim()).toBe("Teststadt");
    await page.goBack({ waitUntil: "networkidle" });
    expect((await seen(page)).h1).toBe("Hamburg");
    await ctx.close();
  });

  it("on the home a choice swaps the cards in place, and the place bar follows", async () => {
    const ctx = await browser.newContext({ viewport: { width: 1000, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/de`, { waitUntil: "networkidle" });
    await openSheet(page);
    await page.locator("#place-hq").pressSequentially("wehl", { delay: 20 });
    await page.locator("#place-hresults a.place-opt", { hasText: "Wehlheiden" }).first().click({ timeout: 2000 });
    await page.waitForFunction(() => (document.getElementById("place-pill-label")?.textContent ?? "").includes("Wehlheiden"));
    expect(new URL(page.url()).pathname).toBe("/de");
    await ctx.close();
  });

  it("#1158: on the home a town's chip opens the town's page (a city opens its place page from every page)", async () => {
    const ctx = await browser.newContext({ viewport: { width: 1000, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/de`, { waitUntil: "networkidle" });
    await Promise.all([page.waitForURL(`${BASE}/de/place/koeln`, { timeout: 2000 }), page.click("#place-bar a.place-opt:has-text('Köln')")]);
    expect(((await page.locator("#place-pill-label").textContent()) ?? "").trim()).toBe("Köln");
    await ctx.close();
  });
});

describe("#1170 'use my location' is added to my places on the ★ click", () => {
  it("the ★ appears after the position's cards, its click adds the area as a chip, and the chip works after a reload", async () => {
    const ctx = await browser.newContext({ viewport: { width: 1000, height: 900 }, geolocation: { latitude: 52.0, longitude: 9.0, accuracy: 20 }, permissions: ["geolocation"] });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/de`, { waitUntil: "networkidle" });
    // a granted permission loads the position on its own; the bar's button asks again either way
    await page.click("#place-geo");
    await page.waitForFunction(() => (document.getElementById("place-pill-label")?.textContent ?? "").includes("Teststadt"));
    await page.waitForSelector("#place-mine:visible", { timeout: 2000 });
    // nothing in my places before the click
    expect(await page.evaluate(() => localStorage.getItem("viafrei.place.recent"))).toBeNull();
    await page.click("#place-mine");
    await page.waitForSelector("#place-recent a.place-opt:has-text('Teststadt')", { timeout: 2000 });
    expect(await page.locator("#place-mine").isVisible()).toBe(false);
    const recent = JSON.parse((await page.evaluate(() => localStorage.getItem("viafrei.place.recent"))) ?? "[]") as { at: string; label: string }[];
    expect(recent.map((r) => r.label)).toEqual(["Teststadt"]);
    // the area key (the rounded cell), never the position
    expect(recent[0]?.at).toMatch(/^pt:/u);
    // the chip stays after a reload, and is pressed while its place is shown
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForSelector("#place-recent a.place-opt:has-text('Teststadt')", { timeout: 2000 });
    expect(await page.locator("#place-mine").isVisible()).toBe(false);
    await ctx.close();
  });
});

describe("the pill's word for a browser position (2.3.8)", () => {
  it("says 'rounded, about 500 m' in every language — never 'exact' — and the pill fits a 390 px screen", async () => {
    const WORD: Record<string, string> = { de: "gerundet, ca. 500 m", en: "rounded, about 500 m", ru: "округлено, около 500 м", bg: "закръглено, около 500 м", uk: "округлено, близько 500 м", ro: "rotunjit, circa 500 m", tr: "yuvarlatılmış, yaklaşık 500 m" };
    for (const [lang, word] of Object.entries(WORD)) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 52.0, longitude: 9.0, accuracy: 20 }, permissions: ["geolocation"] });
      const page = await ctx.newPage();
      await page.goto(`${BASE}/${lang}`, { waitUntil: "networkidle" });
      await page.waitForFunction((w) => document.getElementById("place-pill-how")?.textContent === w, word);
      const box = await page.$eval("#place-pill", (e) => e.getBoundingClientRect().toJSON() as DOMRect);
      expect(box.left, lang).toBeGreaterThanOrEqual(0);
      expect(box.right, lang).toBeLessThanOrEqual(390);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), lang).toBeLessThanOrEqual(390);
      await ctx.close();
    }
  });
});

/** #335: the newest choice wins while the permission or older cards are slow: `test/island-newest-335.test.ts` walks every cell of the table, this walks the page itself. */
describe.each([
  { name: "desktop", viewport: { width: 1000, height: 900 } },
  { name: "phone", viewport: { width: 390, height: 844 } },
])("a choice made while something older is still on its way ($name)", ({ viewport }) => {
  const BONN = { at: "ags:05314000", label: "Bonn", how: "manual" };

  const label = async (page: Page): Promise<string> => ((await page.locator("#place-pill-label").textContent()) ?? "").trim();
  const kept = (page: Page): Promise<string | null> => page.evaluate(() => (JSON.parse(localStorage.getItem("viafrei.place") ?? "null") as { label: string } | null)?.label ?? null);
  /** A phone folds the bar into one line as soon as Bonn is named (#1177): the visitor opens it first. A desktop shows every row. */
  const openBar = async (page: Page): Promise<void> => {
    const opener = page.locator("#place-open");
    if (await opener.isVisible()) await opener.click();
    expect(await page.locator("#place-geo").isVisible()).toBe(true);
  };

  /** The home with Bonn kept and the bar open; `slow` holds the permission's answer, or every ask for cards, until it is let go. */
  async function slowHome(slow: "permission" | "cards"): Promise<{ ctx: BrowserContext; page: Page; asked: () => number; letGo: () => Promise<void> }> {
    const ctx = await browser.newContext({ viewport, geolocation: { latitude: 52.0, longitude: 9.0, accuracy: 900 }, permissions: ["geolocation"] });
    ctx.setDefaultTimeout(2000);
    await ctx.addInitScript(
      ({ kept, hold }) => {
        // once per tab: what the visitor forgot stays forgotten on the way back
        if (sessionStorage.getItem("seeded") !== null) return;
        sessionStorage.setItem("seeded", "1");
        localStorage.setItem("viafrei.place", JSON.stringify(kept));
        if (!hold) return;
        const query = navigator.permissions.query.bind(navigator.permissions);
        const go = new Promise<void>((resolve) => document.addEventListener("test:go", () => resolve()));
        navigator.permissions.query = (d) => go.then(() => query(d));
      },
      { kept: BONN, hold: slow === "permission" },
    );
    const page = await ctx.newPage();
    const asks: Request[] = [];
    const waiting: (() => Promise<void>)[] = [];
    let holding = slow === "cards";
    await page.route("**/fragment/place", async (r) => {
      asks.push(r.request());
      if (holding) waiting.push(() => r.continue());
      else await r.continue();
    });
    await page.goto(`${BASE}/de`, { waitUntil: "load" });
    // the island comes in a file of its own, after the first paint: once it runs, Bonn's hold is on and the bar listens
    await page.waitForSelector("#place-slot[data-pending]", { state: "attached" });
    if (holding) await expect.poll(() => asks.length).toBe(1);
    const before = asks.length;
    await openBar(page);
    // opening the bar is no choice: Bonn is still kept, named and waited for, and nothing more was asked
    expect([await page.locator("#place-slot[data-pending]").count(), await label(page), await kept(page), asks.length]).toEqual([1, "Bonn", "Bonn", before]);
    const letGo = async (): Promise<void> => {
      holding = false;
      const tick = (): Promise<void> => page.evaluate(() => navigator.permissions.query({ name: "geolocation" }).then(() => new Promise((done) => setTimeout(done, 0))));
      await page.evaluate(() => document.dispatchEvent(new CustomEvent("test:go")));
      await tick();
      // an ask the page has given up is let go as well: its answer must change nothing
      await Promise.all(waiting.splice(0).map((go) => go()));
      // every answer has reached the page, and the page has read it
      for (const ask of asks) await (await ask.response())?.finished();
      await tick();
    };
    return { ctx, page, asked: () => asks.length, letGo };
  }
  const query = (page: Page): string => new URL(page.url()).search;
  /** Nothing is held or marked as loading any more. */
  const settled = async (page: Page): Promise<void> => void (await page.waitForFunction(() => document.querySelector("#place-slot[data-pending], #place-slot.is-updating, #place-pill[aria-busy]") === null));
  /** The line with "forget place" is hidden until the kept place is shown; its button is pressed all the same. */
  const forget = (page: Page): Promise<void> => page.$eval("#place-kept-forget", (e) => (e as HTMLElement).click());
  const pickWehlheiden = async (page: Page): Promise<void> => {
    await openSheet(page);
    await page.locator("#place-hq").pressSequentially("wehl", { delay: 20 });
    await page.locator("#place-hresults a.place-opt", { hasText: "Wehlheiden" }).first().click();
  };
  /** Another page and back: the home begins again from what is stored and from its address. */
  const awayAndBack = async (page: Page): Promise<void> => {
    await page.goto(`${BASE}/de/news`, { waitUntil: "load" });
    await page.goBack({ waitUntil: "networkidle" });
    await settled(page);
  };

  for (const slow of ["permission", "cards"] as const) {
    it(`slow ${slow}, then "forget place": what the server showed, at once; nothing kept, also after back`, async () => {
      const { ctx, page, letGo } = await slowHome(slow);
      await forget(page);
      await settled(page);
      const shown = await label(page);
      expect(shown).not.toBe("Bonn");
      await letGo();
      expect([await label(page), await kept(page), query(page)]).toEqual([shown, null, ""]);
      await awayAndBack(page);
      expect([await label(page), await kept(page)]).not.toContain("Bonn");
      await ctx.close();
    });

    it(`slow ${slow}, then "Ganz Deutschland": no place's cards come after it, also after back`, async () => {
      const { ctx, page, letGo } = await slowHome(slow);
      await page.click("#place-scope-de");
      await letGo();
      const seenNow = async (): Promise<unknown[]> => [await page.locator("#place-slot .pcard").count(), query(page)];
      expect(await seenNow()).toEqual([0, "?scope=de"]);
      await awayAndBack(page);
      expect(await seenNow()).toEqual([0, "?scope=de"]);
      await ctx.close();
    });

    it(`slow ${slow}, then a pick: the picked place, also after back`, async () => {
      const { ctx, page, letGo } = await slowHome(slow);
      await pickWehlheiden(page);
      await letGo();
      await expect.poll(() => label(page)).toContain("Wehlheiden");
      await settled(page);
      expect(await kept(page)).toContain("Wehlheiden");
      await awayAndBack(page);
      expect(await label(page)).toContain("Wehlheiden");
      await ctx.close();
    });

    it(`slow ${slow}, then "use my location": the position's cards, also after back`, async () => {
      const { ctx, page, letGo } = await slowHome(slow);
      await page.click("#place-geo");
      await letGo();
      await expect.poll(() => label(page)).toContain("Teststadt");
      await settled(page);
      expect(await kept(page)).toContain("Teststadt");
      await awayAndBack(page);
      await expect.poll(() => label(page)).toContain("Teststadt");
      await ctx.close();
    });
  }

  for (const first of ["a pick", "use my location"]) {
    it(`${first} with slow cards, then "forget place": never written again, and not in the address`, async () => {
      const { ctx, page, asked, letGo } = await slowHome("cards");
      if (first === "a pick") await pickWehlheiden(page);
      else await page.click("#place-geo");
      await expect.poll(asked).toBe(2);
      await forget(page);
      await settled(page);
      const shown = await label(page);
      await letGo();
      expect([await label(page), await kept(page), query(page)]).toEqual([shown, null, ""]);
      await awayAndBack(page);
      expect([await label(page), await kept(page)]).not.toContain("Bonn");
      await ctx.close();
    });
  }
});
