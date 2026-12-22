/**
 * The station page against the REAL built shell and the API stand-in (`api-stand-in.ts`: the contract mock's Köln Hbf), three asks of 2.4.5:
 *
 *  - #1084: the page carries the place cards of the station's position — the stations card marks "dieser Bahnhof",
 *    since #1109 the charging card read at the station's own point, no lifts card for the station's own lifts — the topic filter hides a card at once, one card's
 *    ↻ asks for that card alone (200, then 304), a dead or slow area is that block's loading state (its error sentence without script) while the rest of the
 *    page renders, and nothing scrolls sideways at 320, 375 and 390 px;
 *  - owner 2026-10-27: every block of the page carries the freshness sign — a data time or date — and its relative
 *    age is written by the island;
 *  - #1094: the lifts card lists every unit (20, production's count at Köln Hbf) with no "more" button, while the
 *    departure board keeps its "more departures" fold (#1091).
 *
 * The source halves are `packages/digest/src/server/station-area-1084.test.ts`,
 * `packages/digest/src/presentation/station-live-freshness.test.ts` and
 * `packages/digest/src/presentation/station-facilities-1094.test.ts`. Measured in the Linux image only.
 */
import type { ChildProcess } from "node:child_process";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { stationPath } from "../src/site/stations.js";
import { t } from "../src/i18n/index.js";
import { NOW } from "./fixture-world.js";
import { FRAMES, PERSON_UA, VERIFIED_CRAWLER, cardsArrived } from "./cards-later.js";
import { startApiStandIn } from "./api-stand-in.js";
import { startShell } from "./server.js";
import { appReference } from "../test/app-reference.js";
const { POI_NEEDS } = await appReference(import.meta.url, "@viafrei/ingest");

const PORT = 8937;
const PROXY_PORT = 8938;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const PROXIED = `http://127.0.0.1:${String(PROXY_PORT)}`;
/** The proxied shell with the cards' frames switched off: the cards read with the page, as before 2026-12-21. */
const FRAMES_OFF_PORT = 8939;
const FRAMES_OFF = `http://127.0.0.1:${String(FRAMES_OFF_PORT)}`;
const KOELN = stationPath("de", "koeln-hbf");
let browser: Browser;
let shell: ChildProcess;
let proxiedShell: ChildProcess;
let framesOffShell: ChildProcess;
let api: Awaited<ReturnType<typeof startApiStandIn>>;
let proxy: Server;
/** How the proxy answers the station area: as the API does, a 503, or later than the shell waits. */
let areaMode: "pass" | "dead" | "slow" = "pass";
/** The area's read: the place cards of the station's point, viafrei-api's one bundled read (`listPlaceCards`). */
const isAreaRead = (url: string): boolean => url.startsWith("/v1/place-cards?");

beforeAll(async () => {
  api = await startApiStandIn();
  proxy = createServer((req, res) => {
    const url = req.url ?? "/";
    if (isAreaRead(url) && areaMode === "dead") {
      res.writeHead(503).end();
      return;
    }
    const forward = async (): Promise<void> => {
      const r = await fetch(`${api.url}${url}`, { headers: { "if-none-match": String(req.headers["if-none-match"] ?? "") } });
      const headers: Record<string, string> = {};
      r.headers.forEach((v, k) => {
        if (k !== "content-encoding" && k !== "content-length" && k !== "transfer-encoding" && k !== "connection") headers[k] = v;
      });
      res.writeHead(r.status, headers).end(Buffer.from(await r.arrayBuffer()));
    };
    if (isAreaRead(url) && areaMode === "slow") setTimeout(() => void forward().catch(() => res.destroy()), 1500);
    else void forward().catch(() => res.destroy());
  });
  await new Promise<void>((r) => proxy.listen(0, "127.0.0.1", () => r()));
  const proxyUrl = `http://127.0.0.1:${String((proxy.address() as AddressInfo).port)}`;
  shell = await startShell(PORT, { VIAFREI_API_URL: api.url, WEB_TILE_TIMEOUT_MS: "2000" });
  proxiedShell = await startShell(PROXY_PORT, { VIAFREI_API_URL: proxyUrl, WEB_TILE_TIMEOUT_MS: "500" });
  framesOffShell = await startShell(FRAMES_OFF_PORT, { VIAFREI_API_URL: proxyUrl, WEB_TILE_TIMEOUT_MS: "500", WEB_PLACE_CARDS_LATER: "0" });
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
  shell?.kill();
  proxiedShell?.kill();
  framesOffShell?.kill();
  proxy?.closeAllConnections();
  await new Promise<void>((r) => (proxy ? proxy.close(() => r()) : r()));
  await api?.close();
});

/**
 * The station page as a browser gets it. Owner 2026-12-21: a person's document carries the area's frames and its script
 * swaps the cards in (`cardsArrived`, waited for with script on); the document rendered with the cards in it is a
 * verified crawler's (the edge's `search` class, `crawler`), which the tests without script read.
 */
async function open(o: { readonly width?: number; readonly js?: boolean; readonly crawler?: boolean; readonly base?: string; readonly path?: string; readonly clockAt?: Date } = {}): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext({ viewport: { width: o.width ?? 390, height: 900 }, javaScriptEnabled: o.js ?? true, userAgent: PERSON_UA, ...(o.crawler === true ? { extraHTTPHeaders: VERIFIED_CRAWLER } : {}) });
  ctx.setDefaultTimeout(2000);
  const page = await ctx.newPage();
  if (o.clockAt !== undefined) await page.clock.install({ time: o.clockAt });
  await page.goto(`${o.base ?? BASE}${o.path ?? KOELN}`, { waitUntil: o.js === false ? "domcontentloaded" : "networkidle" });
  if (o.js !== false) await cardsArrived(page);
  return { ctx, page };
}

/** owner 2026-12-10 (390 px round): on a phone the topic boxes stand behind "+ Themen (n)"; the person opens it first. */
async function unfold(page: Page): Promise<void> {
  const line = page.locator(".tpf__fold:not([open]) > .fold__summary").first();
  if ((await line.count()) > 0 && (await line.isVisible())) await line.click();
}

/** The area's cards a visitor sees. */
const shownArea = (page: Page): Promise<string[]> =>
  page.$$eval("#place-slot article.pcard", (cs) => cs.filter((c) => !(c as HTMLElement).hidden && getComputedStyle(c).display !== "none").map((c) => c.id.replace(/^pcard-/u, "")));

describe("#1084: the place cards of the station's position", () => {
  it("the area renders below the station: the stations card marks this station, the station's charging card (#1109), no own-lifts card", async () => {
    const { ctx, page } = await open({ js: false, crawler: true });
    const ids = await shownArea(page);
    expect(ids).toContain("stations");
    expect(ids).toContain("parking");
    // #1109: the charging card is the station's own (read at its StaDa point), since the fixture wires the filtered charging as `http.ts` does (#1081)
    expect(ids).toContain("charging");
    expect(ids).not.toContain("lifts");
    expect((await page.textContent("#pcard-stations .pcard__here"))?.trim()).toBe("dieser Bahnhof");
    expect(await page.getAttribute("#pcard-stations a[aria-current=page]", "href")).toBe(KOELN);
    // the station's own live part is still there, above the area
    expect(await page.locator("#pcard-station-board").count()).toBe(1);
    await ctx.close();
  });

  it("#1085: the station page shows the place Ampel and its map for the station's position, without script too", async () => {
    const { ctx, page } = await open({ js: false, crawler: true });
    const amp = page.locator("#place-slot #place-ampel");
    expect(await amp.count()).toBe(1);
    expect(await amp.isVisible()).toBe(true);
    expect((await page.textContent("#place-ampel .ampel__title"))?.trim()).toMatch(/^Ampel für Köln Hbf/u);
    expect(await page.locator("#place-ampel .ampel__lamp.is-on").count()).toBe(1);
    const map = page.locator("#place-ampel figure.pam svg.pam__svg");
    expect(await map.count()).toBe(1);
    expect((await map.boundingBox())?.width ?? 0).toBeGreaterThan(100);
    // the map is labelled by the Ampel's heading, its own title and its description; the caption credits what was drawn
    expect((await map.getAttribute("aria-labelledby"))?.split(" ")).toHaveLength(3);
    expect((await page.textContent("#place-ampel .pam__cap"))?.length ?? 0).toBeGreaterThan(20);
    // the Ampel stands above the cards it reads
    const [a, c] = await page.evaluate(() => [document.querySelector("#place-ampel")!.getBoundingClientRect().top, document.querySelector("#place-slot .place__cards")!.getBoundingClientRect().top]);
    expect(a).toBeLessThan(c);
    await ctx.close();
  });

  it("the topic filter hides a card at once, the others stay", async () => {
    const { ctx, page } = await open();
    const before = await shownArea(page);
    expect(before).toContain("parking");
    await unfold(page);
    await page.uncheck("#tpf input[value=parking]");
    await expect.poll(() => shownArea(page)).toEqual(before.filter((x) => x !== "parking"));
    await ctx.close();
  });

  it("↻ asks for that area card alone — 200, then 304 — and the page is not reloaded", async () => {
    const { ctx, page } = await open();
    const seen: { url: string; status: number }[] = [];
    page.on("response", (r) => {
      if (r.url().includes("/fragment/card?")) seen.push({ url: r.url(), status: r.status() });
    });
    await page.evaluate(() => {
      (window as unknown as { vfMark: number }).vfMark = 1;
    });
    await page.locator("#pcard-stations .pcard__refresh").click();
    await expect.poll(() => seen.length).toBe(1);
    expect(seen[0]!.url).toContain("area=1");
    expect(seen[0]!.url).toContain("card=stations");
    expect(seen[0]!.status).toBe(200);
    await page.waitForFunction(() => document.querySelectorAll("[aria-busy]").length === 0);
    await page.locator("#pcard-stations .pcard__refresh").click();
    await expect.poll(() => seen.length).toBe(2);
    expect(seen[1]!.status).toBe(304);
    expect(await page.evaluate(() => (window as unknown as { vfMark?: number }).vfMark)).toBe(1);
    await ctx.close();
  });

  // owner 2026-12-21: a person's browser asks the cards after the page (`lib/place-cards-later.ts`): a dead or slow area
  // is the frames' loading sentence while the fragment is asked again; then a slow one's cards, a dead one's error
  // sentence; the station's own cards render either way
  for (const mode of ["dead", "slow"] as const) {
    it(`a ${mode} area in a person's browser: the loading sentence, then the cards or the error sentence; the station's own cards render`, async () => {
      areaMode = mode;
      try {
        const ctx = await browser.newContext({ viewport: { width: 390, height: 900 }, userAgent: PERSON_UA });
        const page = await ctx.newPage();
        await page.addInitScript(() => {
          new MutationObserver((ms) => {
            if (ms.some((m) => m.target instanceof HTMLElement && m.target.matches(".pcard__laterloading") && !m.target.hidden)) (window as unknown as { vfLoadingSeen?: boolean }).vfLoadingSeen = true;
          }).observe(document, { subtree: true, attributes: true, attributeFilter: ["hidden"] });
        });
        await page.goto(`${PROXIED}${stationPath("de", "koeln-hbf")}`, { waitUntil: "load" });
        await page.locator(FRAMES).evaluate((s) => s.scrollIntoView());
        await page.waitForFunction(() => (window as unknown as { vfLoadingSeen?: boolean }).vfLoadingSeen === true, undefined, { timeout: 5_000 });
        if (mode === "slow") {
          // the slow read lands while the fragment is asked again: the cards stand in their place, as the page's
          // loading state did before (2.4.6)
          await page.waitForSelector("section#place-cards:not(.place--later) article.pcard", { timeout: 25_000 });
          expect(await page.locator(FRAMES).count()).toBe(0);
        } else {
          // the waits spent (`RETRY_WAITS_MS`): the error sentence stands in the frames, no card's datum
          await page.waitForSelector(`${FRAMES} #pcard-stations .pcard__latererror:not([hidden])`, { timeout: 25_000 });
          expect(await page.locator(`${FRAMES} .pcard__laterjs:not([hidden])`).count()).toBe(0);
          expect(await page.locator(`${FRAMES} .pcard__laterloading:not([hidden])`).count()).toBe(0);
          expect((await page.locator(`${FRAMES} #pcard-stations .pcard__latererror`).textContent())?.trim()).toBe("Diese Quelle antwortet gerade nicht. Wir zeigen lieber nichts als eine alte Zahl als neue.");
          expect(await page.locator(`${FRAMES} li`).count()).toBe(0);
        }
        expect(await page.locator("#pcard-station-board").count()).toBe(1);
        expect(await page.locator("#pcard-station-lifts").count()).toBe(1);
        await ctx.close();
      } finally {
        areaMode = "pass";
      }
    });
  }

  // a person without script keeps the frames: each card says that it needs JavaScript (nothing was asked, so no source
  // failed), no card's datum; the station's own cards render
  it("a person without script: the area's frames say that the cards need JavaScript, never the error sentence; the station's own cards render", async () => {
    const { ctx, page } = await open({ base: PROXIED, js: false });
    expect(await page.locator(FRAMES).count()).toBe(1);
    expect((await page.locator(`${FRAMES} #pcard-stations .pcard__laterjs:visible`).textContent())?.trim()).toBe("Das Laden dieser Karten braucht JavaScript auf dieser Seite.");
    expect(await page.locator(`${FRAMES} .pcard__latererror:visible`).count()).toBe(0);
    expect(await page.locator(`${FRAMES} .pcard__laterloading:visible`).count()).toBe(0);
    expect(await page.locator(`${FRAMES} li`).count()).toBe(0);
    expect(await page.locator("#pcard-station-board").count()).toBe(1);
    expect(await page.locator("#pcard-station-lifts").count()).toBe(1);
    await ctx.close();
  });

  // the area's server-rendered loading state (2.4.6) stands where the cards are read with the page: with the cards'
  // frames switched off (`WEB_PLACE_CARDS_LATER` 0), a 5xx or a deadline is that block's
  // loading state, which says the error sentence without script
  for (const mode of ["dead", "slow"] as const) {
    it(`frames off: a ${mode} area is that block's loading state, which says the error sentence without script; the station's own cards render`, async () => {
      areaMode = mode;
      try {
        const { ctx, page } = await open({ base: FRAMES_OFF, js: false });
        expect(await page.locator(FRAMES).count()).toBe(0);
        expect(await page.locator("section#place-cards.stpart--loading").count()).toBe(1);
        expect((await page.locator("section#place-cards p.place__none:visible").textContent())?.trim()).toBe("Diese Quelle antwortet gerade nicht. Wir zeigen lieber nichts als eine alte Zahl als neue.");
        expect(await page.locator("section#place-cards article.pcard").count()).toBe(0);
        expect(await page.locator("#pcard-station-board").count()).toBe(1);
        expect(await page.locator("#pcard-station-lifts").count()).toBe(1);
        await ctx.close();
      } finally {
        areaMode = "pass";
      }
    });
  }

  // a verified crawler's document reads the area with the page (`cardsLater` is off for the `search` class), so a dead
  // area is that block's loading state there, as in 2.4.6; a slow one is waited for on a crawler's budget (#1310) and
  // stands as cards. Each case on a language whose area the proxied shell has not read yet: the shell keeps the API's
  // answers per language, and a kept area answers in place of a dead one
  it("a verified crawler's document: a dead area is that block's loading state, which says the error sentence without script; the station's own cards render", async () => {
    areaMode = "dead";
    try {
      const { ctx, page } = await open({ base: PROXIED, js: false, crawler: true, path: stationPath("en", "koeln-hbf") });
      expect(await page.locator(FRAMES).count()).toBe(0);
      expect(await page.locator("section#place-cards.stpart--loading").count()).toBe(1);
      expect((await page.locator("section#place-cards p.place__none:visible").textContent())?.trim()).toBe(t("en", "tile.errorNote"));
      expect(await page.locator("section#place-cards article.pcard").count()).toBe(0);
      expect(await page.locator("#pcard-station-board").count()).toBe(1);
      expect(await page.locator("#pcard-station-lifts").count()).toBe(1);
      await ctx.close();
    } finally {
      areaMode = "pass";
    }
  });
  it("a verified crawler's document: a slow area is waited for, the cards in the document", async () => {
    areaMode = "slow";
    try {
      const { ctx, page } = await open({ base: PROXIED, js: false, crawler: true, path: stationPath("fr", "koeln-hbf") });
      expect(await page.locator(FRAMES).count()).toBe(0);
      expect(await page.locator("section#place-cards.stpart--loading").count()).toBe(0);
      expect(await page.locator("section#place-cards article.pcard").count()).toBeGreaterThan(0);
      expect(await page.locator("#pcard-station-board").count()).toBe(1);
      await ctx.close();
    } finally {
      areaMode = "pass";
    }
  });

  for (const width of [320, 375, 390] as const) {
    it(`${String(width)} px: nothing scrolls sideways`, async () => {
      const { ctx, page } = await open({ width });
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(over).toBeLessThanOrEqual(0);
      await ctx.close();
    });
  }
});

describe("owner 2026-10-27: every station-page block says how fresh its data is", () => {
  for (const lang of ["de", "en"] as const) {
    it(`${lang}: each live block and each area card read from a polled feed carries the sign with its data time`, async () => {
      const { ctx, page } = await open({ js: false, crawler: true, path: stationPath(lang, "koeln-hbf") });
      const blocks = await page.$$eval("article.pcard", (cs) =>
        cs.map((c) => ({ id: c.id, sign: c.querySelector(".pcard__head .fresh") !== null, time: c.querySelector(".fresh time") !== null, ask: c.querySelector(".fresh")?.textContent ?? "" })),
      );
      const live = blocks.filter((b) => b.id.startsWith("pcard-station-"));
      expect(live.map((b) => b.id)).toEqual(expect.arrayContaining(["pcard-station-board", "pcard-station-lifts", "pcard-station-platforms", "pcard-station-alerts"]));
      for (const b of live) {
        expect(b.sign, b.id).toBe(true);
        expect(b.time, b.id).toBe(true);
      }
      const area = blocks.filter((b) => !b.id.startsWith("pcard-station-"));
      for (const b of area) {
        // reference data no polled feed reads (OpenStreetMap's places — since #1117 one card per everyday need — and the
        // gazetteer's neighbours) carries no clock
        if (b.id === "pcard-pois" || b.id === "pcard-neighbours" || POI_NEEDS.some((n) => b.id === `pcard-${n}`)) continue;
        expect(b.sign, b.id).toBe(true);
        // fuel's prices are read when asked: its sign says so instead of a clock
        if (b.id !== "pcard-fuel") expect(b.time, b.id).toBe(true);
      }
      await ctx.close();
    });
  }

  it("the relative age is written by the island", async () => {
    const { ctx, page } = await open({ clockAt: new Date(NOW.getTime() + 3 * 60_000) });
    const ages = await page.$$eval("article.pcard .fresh__age", (xs) => xs.map((x) => x.textContent ?? ""));
    expect(ages.length).toBeGreaterThan(4);
    expect(ages.every((a) => a.trim() !== ""), ages.join(" | ")).toBe(true);
    await ctx.close();
  });
});

describe("#1094/#1175: a large station's lifts are all in the page, the faults first; the board keeps its fold", () => {
  for (const js of [true, false] as const) {
    it(`JavaScript ${js ? "on" : "off"}: every lift is listed, those out of service first and in view, the working ones behind one fold; the board's 'more departures' is there`, async () => {
      const { ctx, page } = await open({ js });
      // #1094 (no limit on lifts): every unit stays in the page
      expect(await page.locator("#pcard-station-lifts ul.stlive__lifts > li").count()).toBe(20);
      // #1175 (owner 2026-11-05, decision 2: #1175 wins over #1094): the faults stand first and open, the working ones
      // are behind ONE fold beside the footer's "Quellen und Lizenzen" (#1120), none of them lost
      expect(await page.locator("#pcard-station-lifts details:not(.sources)").count()).toBe(1);
      expect(await page.locator("#pcard-station-lifts details:not(.sources) li.stlive__lift--inactive").count()).toBe(0);
      expect(await page.locator("#pcard-station-lifts li.stlive__lift--inactive").count()).toBe(2);
      const firstLift = page.locator("#pcard-station-lifts ul.stlive__lifts > li").first();
      expect(await firstLift.getAttribute("class")).toContain("stlive__lift--inactive");
      expect(await firstLift.isVisible()).toBe(true);
      expect(await page.locator("#pcard-station-lifts details:not(.sources) li").count()).toBe(18);
      // owner 2026-12-22: the platforms show their first page, the rest behind one line
      expect(await page.locator("#pcard-station-platforms details:not(.sources)").count()).toBe(1);
      // #1147: the board is two panels, Abfahrt | Ankunft — each keeps its own rows fold
      expect(await page.locator("#pcard-station-board-dep details.pcard__more--rows").count()).toBe(1);
      expect(await page.locator("#pcard-station-board-arr details.pcard__more--rows").count()).toBe(1);
      await ctx.close();
    });
  }
});
