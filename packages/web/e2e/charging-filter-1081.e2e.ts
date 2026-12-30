/**
 * #1081 (2.5.8), the browser layer of the charging filter, against the BUILT shell and the API stand-in (`api-stand-in.ts`: the contract mock's
 * answers over HTTP) — no database, no network. Every wait is bounded at 2 s.
 *
 *  - D1/D9, JavaScript off: the bar is a GET form; its submit puts the choice in the address (`ev_kw`), the page says
 *    what the filter kept, is `noindex, noarchive` and its canonical is the unfiltered page;
 *  - D1, JavaScript on: a change re-fetches the card alone — no navigation, the address follows, the focus stays on the
 *    box, and the count is in a polite live region ("N von M");
 *  - C2: a filter nothing in the circle matches names the filters and offers the way back, which leads to the
 *    unfiltered card;
 *  - C7: the filtered card holds the FILTERED list to its end, never an unfiltered row (the API's card carries its whole
 *    list; any link continuing it keeps the choice);
 *  - the station page's charging card carries the same bar, and a filtered station page is `noindex, follow, noarchive`.
 */
import type { ChildProcess } from "node:child_process";
import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { placePath } from "../src/site/places.js";
import { stationPath } from "../src/site/stations.js";
import { startApiStandIn } from "./api-stand-in.js";
import { PERSON_FETCH, PERSON_UA, VERIFIED_CRAWLER, cardsArrived } from "./cards-later.js";
import { startShell } from "./server.js";

/** #1176: on a phone a place's cards after the first (a station's area: every card) are folded; a person opens a card's fold first. */
async function unfold(page: Page): Promise<void> {
  // opened as a person's click does, without one: a desktop or print shows no summary to click (it is open there by CSS)
  await page.$$eval("details.pcard__fold:not([open])", (ds) => ds.forEach((d) => d.setAttribute("open", "")));
}

const PORT = 8987;
const PAGED_PORT = 8988;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const PAGED = `http://127.0.0.1:${String(PAGED_PORT)}`;
const PHONE = { width: 375, height: 812 };
const PLACE = placePath("de", "koeln");
const STATION = stationPath("de", "koeln-hbf");
/** The fixture's three sites inside the first ring: "fast" (50–150 kW) keeps the first and the third, never TankE's 22 kW. */
const FAST = ["Ladepark Köln-Deutz", "Ladesäule Ehrenfeld"];
const NOT_FAST = "Parkhaus Cäcilienstraße";

let browser: Browser;
let shell: ChildProcess | undefined;
let paged: ChildProcess | undefined;
let api: Awaited<ReturnType<typeof startApiStandIn>>;
let pagedApi: Awaited<ReturnType<typeof startApiStandIn>>;

beforeAll(async () => {
  [api, pagedApi] = await Promise.all([startApiStandIn(), startApiStandIn()]);
  [shell, paged] = await Promise.all([
    startShell(PORT, { VIAFREI_API_URL: api.url, WEB_TILE_TIMEOUT_MS: "2000" }),
    startShell(PAGED_PORT, { VIAFREI_API_URL: pagedApi.url, WEB_TILE_TIMEOUT_MS: "2000" }),
  ]);
  browser = await chromium.launch();
  // a first render warms the shell and the digest's caches, so no test meets a card still loading (and swapped in place)
  await Promise.all([fetch(`${BASE}${PLACE}`), fetch(`${PAGED}${PLACE}`), fetch(`${BASE}${STATION}`)].map((p) => p.then((r) => r.text())));
}, 120_000);
afterAll(async () => {
  await browser?.close();
  shell?.kill();
  paged?.kill();
  await Promise.all([api?.close(), pagedApi?.close()]);
});

const card = "#pcard-charging";
const names = (page: Page): Promise<string[]> =>
  page.locator(`${card} li[id^="charging-r"] .evst__head strong`).evaluateAll((xs) => xs.map((x) => (x.textContent ?? "").trim()));
const robots = (page: Page): Promise<string | null> => page.locator('meta[name="robots"]').getAttribute("content");
const canonical = (page: Page): Promise<string | null> => page.locator('link[rel="canonical"]').getAttribute("href");

describe("#1081 the charging filter in a browser", () => {
  it("D1/D9, JavaScript off: the GET form puts the choice in the address; the page is noindex, noarchive, canonical unfiltered", async () => {
    const ctx = await browser.newContext({ viewport: PHONE, javaScriptEnabled: false });
    ctx.setDefaultTimeout(2_000);
    const page = await ctx.newPage();
    await page.goto(`${BASE}${PLACE}`);
    await unfold(page);
    const form = page.locator(`${card} form.evf`);
    expect(await form.count()).toBe(1);
    expect(await form.getAttribute("method")).toBe("get");
    expect(await names(page)).toEqual([...FAST.slice(0, 1), NOT_FAST, FAST[1]]);
    expect(await robots(page)).not.toContain("noindex");
    await form.locator('input[name="ev_kw"][value="fast"]').check();
    await Promise.all([page.waitForURL((u) => u.searchParams.get("ev_kw") === "fast", { timeout: 2_000 }), form.locator("button.evf__apply").click()]);
    expect(await page.locator(`${card} input[name="ev_kw"][value="fast"]`).isChecked()).toBe(true);
    expect(await names(page)).toEqual(FAST);
    expect((await page.locator(`${card} .evf__count`).textContent()) ?? "").toMatch(/^2 von 3 Ladestandorten im Umkreis von 5,0 km passen/u);
    expect(await robots(page)).toBe("noindex, noarchive");
    expect(await canonical(page)).toMatch(new RegExp(`${PLACE.replace(/\//gu, "\\/")}$`, "u"));
    await ctx.close();
  });

  it("D1, JavaScript on: a change re-fetches the card alone — no navigation, the address follows, focus kept, the count read out", async () => {
    const ctx = await browser.newContext({ viewport: PHONE, javaScriptEnabled: true });
    ctx.setDefaultTimeout(2_000);
    const page = await ctx.newPage();
    await page.goto(`${BASE}${PLACE}`);
    await unfold(page);
    await page.evaluate(() => {
      (window as unknown as { vf1081?: number }).vf1081 = 1;
    });
    const box = page.locator(`${card} form.evf input[name="ev_kw"][value="fast"]`);
    await box.focus();
    // by the keyboard, on the focused box: with every fold just opened the page is still settling, and a pointer's
    // stability wait spent the whole 2 s budget on a loaded runner (the change event is the same)
    await page.keyboard.press("Space");
    expect(await box.isChecked()).toBe(true);
    await page.waitForFunction((sel) => document.querySelector(sel) !== null, `${card} .evf__count`, { timeout: 2_000 });
    await page.waitForFunction(() => new URLSearchParams(location.search).get("ev_kw") === "fast", undefined, { timeout: 2_000 });
    // no document load: the marker set on the first document survives (a replaceState is a same-document navigation)
    expect(await page.evaluate(() => (window as unknown as { vf1081?: number }).vf1081)).toBe(1);
    const live = page.locator(`${card} .evf__count`);
    expect(await live.getAttribute("aria-live")).toBe("polite");
    expect((await live.textContent()) ?? "").toMatch(/^2 von 3 /u);
    expect(await names(page)).toEqual(FAST);
    await page.waitForFunction(() => {
      const a = document.activeElement;
      return a instanceof HTMLInputElement && a.name === "ev_kw" && a.value === "fast";
    }, undefined, { timeout: 2_000 });
    await ctx.close();
  });

  it("C2: nothing matches — the filters are named, and the way back leads to the unfiltered card", async () => {
    const ctx = await browser.newContext({ viewport: PHONE, javaScriptEnabled: false });
    ctx.setDefaultTimeout(2_000);
    const page = await ctx.newPage();
    await page.goto(`${BASE}${PLACE}?ev_op=tanke&ev_kw=hpc`);
    await unfold(page);
    const none = page.locator(`${card} .evf__none`);
    expect(await none.count()).toBe(1);
    expect((await none.textContent()) ?? "").toContain("passt kein Ladestandort zur Auswahl: TankE, HPC ab 150 kW.");
    expect(await names(page)).toEqual([]);
    const back = none.locator("a.evf__reset");
    expect(await back.getAttribute("rel")).toBe("nofollow");
    await Promise.all([page.waitForURL((u) => !u.search.includes("ev_"), { timeout: 2_000 }), back.click()]);
    expect(await page.locator(`${card} .evf__none`).count()).toBe(0);
    expect(await names(page)).toEqual([FAST[0], NOT_FAST, FAST[1]]);
    await ctx.close();
  });

  for (const js of [true, false]) {
    // the API's card carries its whole list (no pager since the place cards read viafrei-api): the promise is the same —
    // the filtered card holds the whole filtered list and never an unfiltered row, and no link leaves the filter
    it(`C7, JavaScript ${js ? "on" : "off"}: the filtered card holds the filtered list to its end and shows no unfiltered row`, async () => {
      const ctx = await browser.newContext({ viewport: PHONE, javaScriptEnabled: js });
      ctx.setDefaultTimeout(2_000);
      const page = await ctx.newPage();
      await page.goto(`${PAGED}${PLACE}?ev_kw=fast`);
      await unfold(page);
      expect(await names(page)).toEqual(FAST);
      expect((await page.locator(card).innerText()).includes(NOT_FAST)).toBe(false);
      // any link that continues the card's list keeps the choice
      const more = await page.locator(`${card} details.pager a[rel="nofollow"]`).evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href));
      for (const href of more) expect(new URL(href).searchParams.get("ev_kw")).toBe("fast");
      await ctx.close();
    });
  }

  // owner 2026-12-21: without script the cards stand in the document a verified crawler gets (the edge's `search`
  // class); a person's browser asks them after the page (`cards-later.ts`), the filter riding in their address
  it("the station page: the same bar on its charging card, and a filtered station page is noindex, follow, noarchive", async () => {
    const ctx = await browser.newContext({ viewport: PHONE, javaScriptEnabled: false, extraHTTPHeaders: VERIFIED_CRAWLER });
    ctx.setDefaultTimeout(2_000);
    const page = await ctx.newPage();
    await page.goto(`${BASE}${STATION}`);
    await unfold(page);
    const form = page.locator(`${card} form.evf`);
    expect(await form.count()).toBe(1);
    expect(await robots(page)).not.toContain("noindex");
    await form.locator('input[name="ev_kw"][value="fast"]').check();
    await Promise.all([page.waitForURL((u) => u.searchParams.get("ev_kw") === "fast", { timeout: 2_000 }), form.locator("button.evf__apply").click()]);
    expect(await page.locator(`${card} input[name="ev_kw"][value="fast"]`).isChecked()).toBe(true);
    expect(await names(page)).toEqual(FAST);
    expect(await robots(page)).toBe("noindex, follow, noarchive");
    await ctx.close();
  });

  it("the station page in a person's browser: the cards arrive with the filter of the address, the bar on the charging card", async () => {
    const ctx = await browser.newContext({ viewport: PHONE, userAgent: PERSON_UA });
    ctx.setDefaultTimeout(2_000);
    const page = await ctx.newPage();
    await page.goto(`${BASE}${STATION}?ev_kw=fast`);
    await cardsArrived(page);
    await unfold(page);
    expect(await page.locator(`${card} form.evf`).count()).toBe(1);
    expect(await page.locator(`${card} input[name="ev_kw"][value="fast"]`).isChecked()).toBe(true);
    expect(await names(page)).toEqual(FAST);
    expect(await robots(page)).toBe("noindex, follow, noarchive");
    await ctx.close();
  });

  it("viafrei-web#287: the fragment answers only the query the page signed; a tab whose signature is refused reads its own page once and gets its cards, with no reload", async () => {
    // the query of the page's frames, as a person's script sends it, is answered; any change of it, or none of its signature, is a 403
    const html = await (await fetch(`${BASE}${STATION}?ev_kw=fast`)).text();
    const ask = (/<section class="place place--later"[^>]*\bdata-vf-cards="([^"]+)"/u.exec(html)?.[1] ?? "").replaceAll("&amp;", "&");
    expect(ask).toMatch(/&x=\d+&s=[A-Za-z0-9_-]{43}$/u);
    const asked = (q: string) => fetch(`${BASE}/fragment/place-cards?${q}`, { headers: PERSON_FETCH });
    expect((await asked(ask)).status).toBe(200);
    const q = new URLSearchParams(ask);
    for (const [k, v] of [["at", "52.52000,13.40500"], ["label", "Berlin Hbf"], ["lang", "en"], ["ev", "ev_kw=ultra"], ["x", String(Number(q.get("x")) + 60)], ["s", null], ["x", null]] as const) {
      const p = new URLSearchParams(ask);
      if (v === null) p.delete(k);
      else p.set(k, v);
      const res = await asked(p.toString());
      expect(res.status, `${k} ${String(v)}`).toBe(403);
      expect(res.headers.get("cache-control"), k).toBe("private, no-store");
      expect(await res.text(), k).toBe("");
    }

    const ctx = await browser.newContext({ viewport: PHONE, userAgent: PERSON_UA });
    ctx.setDefaultTimeout(2_000);
    const page = await ctx.newPage();
    // the tab's first ask is sent with another expiry than the signed one, as a tab left open past the lifetime sends
    const fragments: number[] = [];
    let documents = 0;
    let navigations = 0;
    page.on("framenavigated", (f) => {
      if (f === page.mainFrame()) navigations++;
    });
    page.on("request", (r) => {
      if (r.resourceType() !== "document" && new URL(r.url()).pathname === STATION) documents++;
    });
    page.on("response", (r) => {
      if (new URL(r.url()).pathname === "/fragment/place-cards") fragments.push(r.status());
    });
    let first = true;
    await page.route("**/fragment/place-cards?**", async (route) => {
      if (!first) return route.continue();
      first = false;
      // a tab past the lifetime reads a page signed in another second: read in the same one, it would carry the same query
      await new Promise((r) => setTimeout(r, 1_100));
      const u = new URL(route.request().url());
      u.searchParams.set("x", String(Number(u.searchParams.get("x")) - 1));
      return route.continue({ url: u.toString() });
    });
    await page.goto(`${BASE}${STATION}?ev_kw=fast`);
    await cardsArrived(page);
    await unfold(page);
    expect(fragments).toEqual([403, 200]);
    expect(documents, "the page's own address, read once by its script").toBe(1);
    expect(navigations, "no reload").toBe(1);
    expect(await names(page)).toEqual(FAST);
    await ctx.close();
  });
});
