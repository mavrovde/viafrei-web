/**
 * #1120 in a browser, against the REAL built shell and the API stand-in (`api-stand-in.ts`: the contract mock's answers over HTTP) (no database, no
 * network), on Köln's place page — its cards carry OpenStreetMap, transit, charging, parking and road lines:
 *
 *  - the RAW server response (no script has run): the page has one "Quellen und Lizenzen" disclosure, at its foot
 *    (`lib/page-credits.ts`), whose credit lines are the register's own strings in full, each once, with licence links and
 *    the share-alike line; every card that owes one names its publishers and links there; OpenStreetMap's, every ODbL
 *    line, the fuel terms, Toll Collect's and every line with a condition note stand at the cards;
 *  - the disclosure opens and closes with the keyboard, a card's link opens it, and it has an accessible name (axe `summary-name`);
 *  - printed, every folded line is visible although no disclosure was opened;
 *  - opening and closing it writes nothing to localStorage, sessionStorage or a cookie (the click-only rule);
 *  - at 360 px and on a desktop, with the disclosure open, nothing scrolls sideways.
 */
import { type ChildProcess } from "node:child_process";
import { AxeBuilder } from "@axe-core/playwright";
import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { all, text } from "@viafrei/design/testing";
import { startApiStandIn } from "./api-stand-in.js";
import { startShell } from "./server.js";
import { appReference, type AppAny } from "../test/app-reference.js";
const { LICENCE_CATALOGUE } = await appReference(import.meta.url, "@viafrei/ingest");
// the year rule is the site's own copy, held equal to the register's at every edge by test/attribution-year.test.ts
import { datedCredit as datedAttribution } from "../src/site/attribution-year.js";
const { ATTRIBUTION } = await appReference(import.meta.url, "@viafrei/ingest");

/** #1176: on a phone a place's cards after the first (a station's area: every card) are folded; a person opens a card's fold first. */
async function unfold(page: Page): Promise<void> {
  // opened as a person's click does, without one: a desktop or print shows no summary to click (it is open there by CSS)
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

/** The register's credit strings, dated as a line renders them (#804: the year of retrieval is the reader's year). */
const REGISTER: readonly string[] = [
  ...Object.values(ATTRIBUTION as Record<string, AppAny>).map((r) => r.text),
  ...Object.values(LICENCE_CATALOGUE as Record<string, AppAny>).flatMap((r) => (r.attribution === null ? [] : [r.attribution])),
].flatMap((t) => [datedAttribution(t, new Date()), datedAttribution(t, new Date("2026-10-03T10:00:00Z"))]);
/** A line a person must see whole (#1120's table; data-steward ruling 2026-11-03 adds GeoNutzV, the DWD and CC BY 3.0). */
const IN_VIEW = /OpenStreetMap|Open Database License|ODbL|Tankerkönig|MTS-K|Toll Collect|GeoNutzV|Deutscher Wetterdienst|CC BY 3\.0/u;

const licenceLinks = (part: Parameters<typeof all>[0]): ReturnType<typeof all> => all(part, "a").filter((e) => (e.attrs["rel"] ?? "").split(" ").includes("license"));

describe("#1120: the card sources on Köln's place page", () => {
  it("the raw server response carries every register line once in the page's list, with its licence link — the must-see lines at their cards", async () => {
    const html = await (await fetch(`${BASE}${PAGE}`)).text();
    const lists = all(html, "details.sources");
    expect(lists, "one list on the page").toHaveLength(1);
    const list = lists[0]!;
    expect(all(list, "summary").map(text)).toEqual(["Quellen und Lizenzen"]);
    const lines = all(list, "p.credit").map((p) => text(p).replace(/\s+/gu, " "));
    expect(lines.length).toBeGreaterThan(5);
    expect(new Set(lines).size, "each line once").toBe(lines.length);
    for (const t of lines) expect(REGISTER.some((r) => t.includes(r)), `a folded line is the register's own string in full: ${t}`).toBe(true);
    expect(all(list, ".credit__note"), "a line with a condition note is never folded").toHaveLength(0);
    expect(licenceLinks(list).length, "licence links inside").toBeGreaterThan(5);
    expect(all(list, "p.tile__licence").length, "the share-alike line inside").toBeGreaterThan(0);
    // nothing in it waits for a script
    expect(all(list, "template")).toHaveLength(0);
    // the cards name their publishers, each marked as a name, and link to the list
    const named = all(html, "footer.pcard__foot p.sources__line");
    expect(named.length).toBeGreaterThan(8);
    for (const p of named) {
      expect(all(p, "a").map((a) => a.attrs["href"])).toEqual(["#page-sources"]);
      expect(all(p, 'span[translate="no"]').length).toBeGreaterThan(0);
    }
    // a line that a person must see stands whole in view where the page names its source first, and at each later card as
    // the publisher and the licence, each linked; in the list only beside the sentence on our adapted figures
    const inView = all(html.replace(/<details class="sources">[\s\S]*?<\/details>/u, ""), "p.credit");
    const said = inView.map((p) => text(p).replace(/\s+/gu, " "));
    const short = said.indexOf("© OpenStreetMap-Mitwirkende, ODbL");
    expect(short, "a card names it again").toBeGreaterThan(-1);
    const whole = said.findIndex((t) => t.includes("© OpenStreetMap-Mitwirkende") && t.includes("ODbL 1.0"));
    expect(whole, "the whole line is in view").toBeGreaterThan(-1);
    expect(whole, "and stands before the first short one").toBeLessThan(short);
    for (const [i, p] of inView.entries()) if (said[i] === said[short]) expect(licenceLinks(p)).toHaveLength(2);
    for (const t of lines.filter((l) => IN_VIEW.test(l))) expect(said, t).toContain(t);
  }, 30_000);

  it("the disclosure opens and closes with the keyboard and has an accessible name", async () => {
    const ctx = await browser.newContext({ viewport: PHONE });
    const page = await ctx.newPage();
    await page.goto(`${BASE}${PAGE}`);
    await unfold(page);
    const summary = page.locator("details.sources > summary");
    const open = (): Promise<boolean> => page.locator("details.sources").evaluate((d) => (d as HTMLDetailsElement).open);
    const folded = page.locator("details.sources p.credit").first();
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
    // a card's link leads to the list and shows it
    await page.locator("#pcard-charging .sources__line a").click();
    expect(new URL(page.url()).hash).toBe("#page-sources");
    expect(await folded.isVisible()).toBe(true);
    const r = await new AxeBuilder({ page }).include("details.sources").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((x) => x.target.join(" ")).join(", ")}`)).toEqual([]);
    expect(r.passes.map((p) => p.id)).toContain("summary-name");
    await ctx.close();
  }, 60_000);

  it("printed, every folded line is visible without opening a disclosure", async () => {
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

  it("opening and closing the disclosure writes nothing to storage or a cookie", async () => {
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
    const summaries = page.locator("details.sources > summary");
    const k = await summaries.count();
    expect(k).toBe(1);
    for (let i = 0; i < k; i++) await summaries.nth(i).click();
    expect(await page.locator("details.sources[open]").count()).toBe(k);
    for (let i = 0; i < k; i++) await summaries.nth(i).click();
    expect(await page.locator("details.sources[open]").count()).toBe(0);
    expect(await page.evaluate(() => (window as unknown as { __vfWrites: string[] }).__vfWrites.slice())).toEqual(before);
    expect(await ctx.cookies()).toEqual(cookiesBefore);
    await ctx.close();
  }, 60_000);

  for (const [name, viewport] of [["360 px", PHONE], ["desktop", DESKTOP]] as const) {
    it(`${name}: every disclosure open, nothing scrolls sideways`, async () => {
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
