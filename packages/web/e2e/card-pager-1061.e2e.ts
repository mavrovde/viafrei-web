/**
 * #1061 against the REAL built shell and the API stand-in (`api-stand-in.ts`: the contract mock's answers over HTTP) (no database,
 * no network), at production scale (#1064).
 *
 *  - the motorway card pager (`motorway-card-pager.ts`), as prod's v0.11.7 paged the motorway cards: a card shows its
 *    first 12 rows, five of them in view, and the fold; the fold's steps from `/fragment/more`, chained, give every row once, in the order the
 *    no-script `?<card>=N` page lists them; opening the fold in a browser loads the next rows and moves focus there; the
 *    no-script page is a variant (noindex). A place card carries no pager (row #14); a stop's departures fold is
 *    `place-departures-938.e2e.ts`'s.
 *
 *  - the page-wide sweep (`entry-sweep.ts`): every entry says where, a placed entry carries its map links — over the
 *    motorway pages and the Köln place page, and over a planted page with one where line removed, which it refuses.
 */
import { type ChildProcess } from "node:child_process";
import { chromium, type Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { all as els } from "@viafrei/design/testing";
import { startApiStandIn } from "./api-stand-in.js";
import { startShell } from "./server.js";
import { sweepEntries } from "./entry-sweep.js";

const PORT = 8857;
const BASE = `http://127.0.0.1:${String(PORT)}`;

let browser: Browser;
let shell: ChildProcess;
let api: Awaited<ReturnType<typeof startApiStandIn>>;

beforeAll(async () => {
  // the sweep judges production's heaviest motorway pages: the A1 and the A7 at production scale (#1064)
  api = await startApiStandIn({ scale: "production" });
  shell = await startShell(PORT, { VIAFREI_API_URL: api.url, WEB_TILE_TIMEOUT_MS: "2000" });
  browser = await chromium.launch();
}, 120_000);
afterAll(async () => {
  await browser?.close();
  shell?.kill();
  await api?.close();
});

describe("the page-wide entry sweep (#1061)", () => {
  const get = async (path: string): Promise<string> => (await fetch(`${BASE}${path}`)).text();

  it("every entry of the A1, the A7 and the Köln place page says where; a placed one carries its map links", async () => {
    for (const road of ["a1", "a7"]) {
      const de = sweepEntries(await get(`/de/autobahn/${road}`));
      expect(de.entries, road).toBeGreaterThan(20);
      expect(de.noWhere, `de ${road}`).toBe(0);
      expect(de.placedNoMap, `de ${road}`).toEqual([]);
      for (const lang of ["en", "tr"]) {
        const s = sweepEntries(await get(`/${lang}/autobahn/${road}`));
        expect(s.entries, `${lang} ${road}`).toBe(de.entries);
        // a translated page leaves out only the publisher's German place words the German page quotes
        expect(s.noWhere, `${lang} ${road}`).toBeLessThanOrEqual(de.quoted);
        expect(s.placedNoMap, `${lang} ${road}`).toEqual([]);
      }
    }
    const koeln = sweepEntries(await get("/de/place/koeln"));
    expect(koeln.noWhere).toBe(0);
    expect(koeln.placedNoMap).toEqual([]);
  }, 60_000);

  it("the sweep can say no: a planted entry with its where line removed, a placed one with its map links removed", async () => {
    const html = await get("/de/autobahn/a1");
    const noWhere = html.replace(/<span class="entry__l entry__where">[\s\S]*?<\/span>(?=<span class="entry__l entry__dir">)/u, "");
    expect(sweepEntries(noWhere).noWhere).toBe(1);
    const placed = /<span class="entry__l entry__where">(?:(?!<\/span><span class="entry__l).)*<a [\s\S]*?<span class="entry__l entry__src">[\s\S]*?<\/span>/u.exec(html)?.[0];
    expect(placed, "the page holds a placed entry").toBeDefined();
    const noMap = html.replace(placed!, placed!.replace(/<span class="entry__l entry__src">[\s\S]*?<\/span>$/u, '<span class="entry__l entry__src">x</span>'));
    expect(sweepEntries(noMap).placedNoMap.length).toBeGreaterThan(0);
  }, 30_000);
});

describe("the motorway card pager (#1061, as prod 0.11.7)", () => {
  const get = async (path: string): Promise<string> => (await fetch(`${BASE}${path}`)).text();
  const card = (html: string, kind: string): string => {
    const at = html.indexOf(`id="mwk-${kind}"`);
    return at < 0 ? "" : html.slice(at, html.indexOf("</section>", at));
  };
  const rowIds = (html: string): string[] => [...html.matchAll(/<li id="(mw-pk\d+)"/gu)].map((m) => m[1]!);
  const unesc = (s: string): string => s.replace(/&amp;/gu, "&");

  it("the A7's parking card shows its first 12 rows and the fold; the steps, chained, give every row once, as the no-script page lists them", async () => {
    const html = await get("/de/autobahn/a7");
    const parking = card(html, "parking");
    expect(rowIds(parking).length).toBe(12);
    const more = /<details class="pcard__more(?: pcard__more--rows)? pager" data-more="([^"]+)"/u.exec(parking)?.[1];
    expect(more, "the parking card's fold").toBeDefined();
    const n = Number(/[?&]n=(\d+)/u.exec(unesc(more!))?.[1]);
    expect(n).toBeGreaterThan(24);
    expect(parking).toContain(`Nächste 19 (6–24 von ${String(n)})`);
    expect(els(parking, 'a[href="?parking=2"]').map((e) => e.attrs["rel"])).toContain("nofollow");
    const seen = [...rowIds(parking)];
    let next: string | undefined = unesc(more!);
    // every step gives 12 rows: the chain ends within the steps the count needs, never by a fixed cap (#200 lists all)
    for (let step = 0, steps = Math.ceil(n / 12); next !== undefined && step < steps; step += 1) {
      const r = await fetch(`${BASE}${next}`);
      expect([r.status, r.headers.get("cache-control"), r.headers.get("x-robots-tag")], next).toEqual([200, "no-store", "noindex, nofollow"]);
      const body = await r.text();
      seen.push(...rowIds(body));
      const m = /<details class="pcard__more(?: pcard__more--rows)? pager" data-more="([^"]+)"/u.exec(body)?.[1];
      next = m === undefined ? undefined : unesc(m);
      if (next === undefined) expect(body).toContain(`Ende der Liste (${String(n)} Einträge)`);
    }
    expect(seen.length).toBe(n);
    expect(new Set(seen).size).toBe(n);
    const all = await fetch(`${BASE}/de/autobahn/a7?parking=${String(Math.ceil(n / 12))}`);
    const allHtml = await all.text();
    expect(all.status).toBe(200);
    expect(rowIds(card(allHtml, "parking"))).toEqual(seen);
    expect(/<meta name="robots" content="([^"]+)"/u.exec(allHtml)?.[1]).toContain("noindex");
    // the other cards of the no-script page stay paged
    expect([...card(allHtml, "charging").matchAll(/<li id="mw-ch\d+"/gu)].length).toBeLessThanOrEqual(12);
  }, 60_000);

  it("a step for a list whose length changed is a 409; a malformed one a 400", async () => {
    expect((await fetch(`${BASE}/fragment/more?card=parking&lang=de&road=A7&n=9999&from=13`)).status).toBe(409);
    expect((await fetch(`${BASE}/fragment/more?card=parking&lang=de&road=A7&n=53&from=14`)).status).toBe(400);
  });

  it("opening the fold in a browser shows the page's other rows, loads the next 12 and moves focus to the first row that was not in view", async () => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto(`${BASE}/de/autobahn/a7`);
    const rows = page.locator("#mwk-parking li[id^=mw-pk]");
    expect(await rows.count()).toBe(12);
    // a card with rows is never folded, at no width (owner 2026-12-22): only its next page is
    expect(await rows.nth(4).isVisible()).toBe(true);
    expect(await rows.nth(5).isVisible(), "kept for the line").toBe(false);
    await page.locator("#mwk-parking details.pager > summary").first().click();
    await page.waitForFunction(() => document.querySelectorAll("#mwk-parking li[id^=mw-pk]").length === 24);
    expect(await page.evaluate(() => document.activeElement?.id ?? "")).toBe(await rows.nth(5).getAttribute("id"));
    for (const i of [5, 11, 12, 23]) expect(await rows.nth(i).isVisible(), `row ${String(i + 1)}`).toBe(true);
    await ctx.close();
  }, 60_000);
});
