/**
 * #1065 against the REAL built shell and the API stand-in (`api-stand-in.ts`: the contract
 * mock's answers over HTTP; no database, no network): a place page's HTML — and the home's
 * place block at the IP rung — carries the fuel card's frame with no price,
 * no station price row and no MTS-K figure, in de and en, with JavaScript on
 * or off; in a person's browser the prices appear in the same card with NO
 * click once the card is in view, and the MCP site door is asked once; a
 * crawler's browser gets the sentence. The MCP listener is a loopback stub
 * recording every refresh; nothing reaches a provider.
 */
import { execFileSync, type ChildProcess } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Browser } from "playwright";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PLACE_FUEL_PATH } from "../src/lib/place-fuel.js";
import { all } from "@viafrei/design/testing";
import { LIVE_LANGS } from "../src/site/pages.js";
import { placePath } from "../src/site/places.js";
import { startApiStandIn } from "./api-stand-in.js";
import { VERIFIED_CRAWLER, cardsArrived } from "./cards-later.js";
import { startShell } from "./server.js";
import { API, BEARER } from "../test/refresh-api.js";
import { L10N_PACKS, appSource } from "../test/app-source.js";

const PORT = 8853;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
const NAV = { "user-agent": CHROME, "sec-fetch-mode": "navigate", "sec-fetch-dest": "document", "sec-fetch-site": "none", "sec-fetch-user": "?1", accept: "text/html" };
/** A price of the API's recorded fuel stations (`listFuelOptions`: 1.71 to 1.85, shown "1,71<sup>0</sup>" and "1,710 €/l"). */
const PRICE = /1[,.](?:7[1-9]|8[1-5])(?:<sup>)?0/;
const FUEL_DATA = /€\/l|EUR\/l|MTS-K|Markttransparenzstelle|Beispiel-Tankstelle/;

let browser: Browser;
let shell: ChildProcess;
let mcp: { url: string; refreshes: string[]; close(): Promise<void> };
let geoDir: string;

/** viafrei-api's stand-in: the contract mock's answers, and `POST /v1/refreshes` recorded behind the site key (401 without it). */
async function startMcp(): Promise<typeof mcp> {
  const s = await startApiStandIn({ refreshAuth: BEARER });
  return { url: s.url, refreshes: s.refreshes, close: () => s.close() };
}

/** The fuel card's article out of a page. */
const fuelCard = (html: string): string => /<article class="pcard[^"]*" id="pcard-fuel"[\s\S]*?<\/article>/.exec(html)?.[0] ?? "";

beforeAll(async () => {
  mcp = await startMcp();
  geoDir = mkdtempSync(join(tmpdir(), "vf-1065-geo-"));
  const here = fileURLToPath(new URL(".", import.meta.url));
  execFileSync("node", [join(here, "..", "..", "..", "scripts", "geoip-build.mjs"), "--release", "2026-10", "--out", join(geoDir, "geoip.vfgeo"), "--min-de-ranges", "1"], { input: readFileSync(join(here, "..", "test", "fixtures", "geoip-fixture.csv")), stdio: ["pipe", "ignore", "inherit"] });
  shell = await startShell(PORT, { VIAFREI_API_URL: mcp.url, VIAFREI_API_KEY: API.key, GEOIP_FILE: join(geoDir, "geoip.vfgeo"), WEB_TILE_TIMEOUT_MS: "2000" });
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
  shell?.kill();
  await mcp?.close();
  if (geoDir) rmSync(geoDir, { recursive: true, force: true });
});
beforeEach(() => {
  mcp.refreshes.length = 0;
});

describe("#1065: the place page's HTML holds no fuel price", () => {
  for (const lang of ["de", "en"] as const) {
    for (const [who, h] of [["a person's navigation", NAV], ["GPTBot", { "user-agent": "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)" }]] as const) {
      it(`/${lang}/place/koeln, ${who}: the fuel card's frame and heading, no price, no station row, no MTS-K line`, async () => {
        const res = await fetch(`${BASE}/${lang}/place/koeln`, { headers: h });
        expect(res.status).toBe(200);
        const html = await res.text();
        const card = fuelCard(html);
        expect(all(card, ".pcard__fuelslot").length, "the fuel card is framed").toBe(1);
        expect(card).toMatch(/<h3 class="pcard__title"/);
        expect(html).not.toMatch(PRICE);
        expect(html).not.toMatch(FUEL_DATA);
        expect(html, "no fill marker on the cards").not.toMatch(/<div class="place-fill" data-vf-fill=/);
      });
    }
    it(`/${lang} with a location (the home's IP rung): the place block's fuel card is deferred too`, async () => {
      const html = await (await fetch(`${BASE}/${lang}`, { headers: { ...NAV, "x-forwarded-for": "192.0.2.77" } })).text();
      // the place block (the home's own Germany-wide fuel TILE is not this issue's)
      const block = /<section class="place" id="place-cards"[\s\S]*?<\/section>/.exec(html)?.[0] ?? "";
      expect(block).not.toBe("");
      expect(all(fuelCard(block), ".pcard__fuelslot").length).toBe(1);
      expect(block).not.toMatch(PRICE);
      expect(block).not.toMatch(FUEL_DATA);
    });
  }
  it("the document renders asked nothing", () => {
    expect(mcp.refreshes).toEqual([]);
  });
});

// Owner 2026-10-27: a station page's area carries the city page's fuel card (#1084) — "users see the fuel, agents and
// crawlers - no", the same deferral as the place and motorway pages.
describe("#1084 + #1065: the station page's HTML holds no fuel price either", () => {
  for (const lang of ["de", "en"] as const) {
    for (const [who, h] of [["a person's navigation", NAV], ["GPTBot", { "user-agent": "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)" }], ["ClaudeBot", { "user-agent": "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0)" }]] as const) {
      it(`/${lang}/station/koeln-hbf, ${who}: the fuel card's frame, no price, no station row, no MTS-K line`, async () => {
        // owner 2026-12-21: anyone the edge has not verified gets the area's frames (no datum, no slot: the cards come
        // later from the person-gated fragment); a verified search engine gets the cards, the fuel card its slot
        for (const verified of [false, true]) {
          const res = await fetch(`${BASE}/${lang}/station/koeln-hbf`, { headers: verified ? { ...h, ...VERIFIED_CRAWLER } : h });
          expect(res.status).toBe(200);
          const html = await res.text();
          expect(html.includes('class="place place--later"'), `frames (${String(verified)})`).toBe(!verified);
          expect(all(fuelCard(html), ".pcard__fuelslot").length, "the fuel card is framed").toBe(verified ? 1 : 0);
          expect(html).not.toMatch(PRICE);
          expect(html).not.toMatch(FUEL_DATA);
        }
      });
    }
  }
  it("an approved crawler's browser the edge has not verified (JavaScript on) on a station page: the cards arrive, the fuel card says its sentence, no price, nothing asked", async () => {
    const ctx = await browser.newContext({ userAgent: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/en/station/koeln-hbf`, { waitUntil: "networkidle" });
    // 0.20.1: a search engine never gets the 403 of the cards' fragment, proved by the edge or not; the prices stay a person's
    await cardsArrived(page);
    await page.locator("#pcard-fuel .pcard__fuelslot").scrollIntoViewIfNeeded();
    await page.waitForSelector("#pcard-fuel .pcard__fuelout .place-fuel", { timeout: 2_000 });
    expect(await page.locator("#pcard-fuel .pcard__fuelout").textContent()).toBe("The prices are shown only to a person viewing this page.");
    expect(await page.content()).not.toMatch(PRICE);
    await ctx.close();
    expect(mcp.refreshes).toEqual([]);
  });
  it("a verified crawler's browser (JavaScript on) on a station page: the sentence, no price, nothing asked", async () => {
    const ctx = await browser.newContext({ userAgent: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", extraHTTPHeaders: VERIFIED_CRAWLER });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/en/station/koeln-hbf`, { waitUntil: "networkidle" });
    // the slot, not the card: the grid stretches a station's fuel card to its row (beside the long transport card), so
    // centring the CARD leaves its slot above the window; a person scrolling down passes the slot.
    await page.locator("#pcard-fuel .pcard__fuelslot").scrollIntoViewIfNeeded();
    await page.waitForSelector("#pcard-fuel .pcard__fuelout .place-fuel", { timeout: 2_000 });
    expect(await page.locator("#pcard-fuel .pcard__fuelout").textContent()).toBe("The prices are shown only to a person viewing this page.");
    expect(await page.content()).not.toMatch(PRICE);
    await ctx.close();
    expect(mcp.refreshes).toEqual([]);
  });
  it("a person's view of a station page: the prices fill the card once it is in view", async () => {
    const ctx = await browser.newContext({ userAgent: CHROME });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/de/station/koeln-hbf`, { waitUntil: "networkidle" });
    await cardsArrived(page);
    // the slot, not the card: the grid stretches a station's fuel card to its row (beside the long transport card), so
    // centring the CARD leaves its slot above the window; a person scrolling down passes the slot.
    await page.locator("#pcard-fuel .pcard__fuelslot").scrollIntoViewIfNeeded();
    await page.waitForSelector("#pcard-fuel .pcard__fuelout .place-fuel", { timeout: 2_000 });
    expect(await page.locator("#pcard-fuel .pcard__fuelout").innerHTML()).toMatch(PRICE);
    await ctx.close();
  });
});

describe("#1065: a person's view shows the prices with no click", () => {
  it("the card in view: the prices fill the same card, the site door is asked once — and nothing was asked before it came into view", async () => {
    const ctx = await browser.newContext({ userAgent: CHROME, viewport: { width: 400, height: 300 } });
    const page = await ctx.newPage();
    const asked: string[] = [];
    page.on("request", (q) => {
      if (q.url().includes(PLACE_FUEL_PATH)) asked.push(q.url());
    });
    await page.goto(`${BASE}/de/place/koeln`, { waitUntil: "networkidle" });
    // below the fold of a small window: no fragment yet
    expect(await page.locator("#pcard-fuel").isVisible()).toBe(true);
    const at = await page.locator("#pcard-fuel .pcard__fuelslot").evaluate((e) => ({ top: Math.round(e.getBoundingClientRect().top), scrollY: Math.round(window.scrollY), h: window.innerHeight }));
    expect(at.top < at.h, `the fuel card starts below the fold of a 400×300 window: ${JSON.stringify(at)}`).toBe(false);
    expect(asked, "nothing is asked for a card not yet in view").toEqual([]);
    expect(mcp.refreshes).toEqual([]);
    await page.locator("#pcard-fuel .pcard__fuelslot").scrollIntoViewIfNeeded();
    await page.waitForSelector("#pcard-fuel .pcard__fuelout .place-fuel", { timeout: 10_000 });
    const out = (await page.locator("#pcard-fuel .pcard__fuelout").innerHTML()) ?? "";
    expect(out).toMatch(PRICE);
    expect(out).toContain("MTS-K");
    expect(await page.locator("#pcard-fuel .pcard__fueljs").isHidden()).toBe(true);
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain(`${PLACE_FUEL_PATH}?place=koeln&lang=de`);
    expect(mcp.refreshes).toHaveLength(1);
    // asked at Köln's point, answered as Köln (`snap`), the point the slot's fragment reads the prices at
    expect(JSON.parse(mcp.refreshes[0] ?? "{}")).toMatchObject({ source: "fuel-prices-de", subject: { at: expect.stringMatching(/^pt:50\.9\d*,6\.9\d*$/u), snap: true } });
    await ctx.close();
  });

  it("JavaScript off: the sentence that prices need JavaScript, and no price", async () => {
    const ctx = await browser.newContext({ userAgent: CHROME, javaScriptEnabled: false });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/en/place/koeln`, { waitUntil: "networkidle" });
    expect(await page.locator("#pcard-fuel .pcard__fueljs").textContent()).toBe("Loading the prices needs JavaScript on this page.");
    expect(await page.content()).not.toMatch(PRICE);
    await ctx.close();
    expect(mcp.refreshes).toEqual([]);
  });

  it("a crawler's browser (JavaScript on): the card says the prices are for a person viewing the page, nothing is asked", async () => {
    const ctx = await browser.newContext({ userAgent: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/en/place/koeln`, { waitUntil: "networkidle" });
    await page.locator("#pcard-fuel .pcard__fuelslot").scrollIntoViewIfNeeded();
    await page.waitForSelector("#pcard-fuel .pcard__fuelout .place-fuel", { timeout: 10_000 });
    expect(await page.locator("#pcard-fuel .pcard__fuelout").textContent()).toBe("The prices are shown only to a person viewing this page.");
    expect(await page.content()).not.toMatch(PRICE);
    await ctx.close();
    expect(mcp.refreshes).toEqual([]);
  });

  it("the fragment asked from another site, as a HEAD or as a prefetch: the sentence, no data", async () => {
    const url = `${BASE}${PLACE_FUEL_PATH}?place=koeln&lang=en`;
    const fetchy = { "user-agent": CHROME, "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" };
    for (const h of [{ ...fetchy, "sec-fetch-site": "cross-site" }, { ...fetchy, "sec-fetch-site": "same-origin", "sec-purpose": "prefetch" }]) {
      const r = await fetch(url, { headers: h });
      expect(r.headers.get("x-robots-tag")).toBe("noindex, nofollow, noarchive, nosnippet");
      expect(r.headers.get("cache-control")).toBe("private, no-store");
      const body = await r.text();
      expect(body).toContain("The prices are shown only to a person viewing this page.");
      expect(body).not.toMatch(PRICE);
    }
    const head = await fetch(url, { method: "HEAD", headers: { ...fetchy, "sec-fetch-site": "same-origin" } });
    expect(head.headers.get("cache-control")).toBe("private, no-store");
    expect(mcp.refreshes).toEqual([]);
  });
});

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Each language's price-time words ("Preis von {t}", "prix de {t}", "{t} fiyatı" …), read from the digest's own packs. */
// viafrei-web#53: the strings of the retired digest, recorded from its catalogues (test/fixtures/app-facts.json)
const L10N = (lang: string): string => appSource(L10N_PACKS[lang] ?? `packages/digest/src/presentation/l10n/${lang}.ts`)!;
const priceTimeWords = (lang: string): string => {
  const m = /"fuel\.board\.seen":\s*"([^"]+)"/.exec(L10N(lang));
  if (m === null) throw new Error(`no fuel.board.seen in ${lang}.js`);
  return m[1]!;
};
const stationCountWords = (lang: string): string => {
  const m = /"fuel\.sample":\s*"([^"]+)"/.exec(L10N(lang));
  if (m === null) throw new Error(`no fuel.sample in ${lang}.js`);
  return m[1]!;
};
/**
 * A template's words with its `{n}`/`{t}` as a number, for a case-blind search of the page — at the start of a text
 * node or after a separator, as the fuel card and tile print it ("· Preis von 11:55", ">312 Tankstellen"), so a
 * sentence of another card that merely contains the word ("Вне станций: 2 велосипеда", shared bikes) is not one.
 */
const templateRe = (tpl: string, slot: string): RegExp => new RegExp(`(?:^|>|·)\\s*${tpl.split(slot).map((w) => escapeRe(w)).join("\\d[\\d\\s.,:]*")}`, "i");
/** The API's recorded synthetic stations (`listFuelOptions`): "Beispiel-Tankstelle 1" on "Beispielweg 1", and so on. */
const STATION = /Beispiel-Tankstelle \d+|Beispielweg \d+/;
const FIGURE = /\b[12][.,]\d{3}\s*(?:€|EUR)|€\/l|EUR\/l|tankerk|MTS-K|Markttransparenzstelle|Verbraucherinformation/i;
/** The head's crawlable text: the title, every meta content, every JSON-LD block. */
const headParts = (html: string): string[] => [
  ...[...html.matchAll(/<title>([\s\S]*?)<\/title>/g)].map((m) => m[1]!),
  ...[...html.matchAll(/<meta\b[^>]*\bcontent="([^"]*)"/g)].map((m) => m[1]!),
  ...[...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]!),
];

describe("#1065 steward C3: no place page, in any live language, carries a fuel datum — body, title, meta/OG or JSON-LD", () => {
  it("the fixture would leak if the gate did not hold: a person's fragment carries the prices, a station and the MTS-K note", async () => {
    const r = await fetch(`${BASE}${PLACE_FUEL_PATH}?place=koeln&lang=de`, { headers: { "user-agent": CHROME, "sec-fetch-site": "same-origin", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" } });
    const body = await r.text();
    expect(body).toMatch(PRICE);
    expect(body).toMatch(STATION);
    expect(body).toMatch(FIGURE);
    expect(body).toMatch(templateRe(priceTimeWords("de"), "{t}"));
  });

  for (const lang of LIVE_LANGS) {
    it(`${placePath(lang, "koeln")}: no Tankerkönig string, MTS-K note, price, station, price time or station count`, async () => {
      for (const h of [NAV, { "user-agent": "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)" }]) {
        const res = await fetch(`${BASE}${placePath(lang, "koeln")}`, { headers: h });
        expect(res.status, lang).toBe(200);
        const html = await res.text();
        const card = fuelCard(html);
        expect(all(card, ".pcard__fuelslot").length, `${lang}: the fuel card is framed`).toBe(1);
        // #1088: the card's place chip names the place. The API-written frame reads no fuel row (M14), so it names no ring
        // (38df48a: only the cards that read a ring of their own carry one); the digest's chip gave the nearest station's.
        const chip = /<a class="pcard__at"[\s\S]*?<\/a>/.exec(card)?.[0] ?? "";
        expect(chip.replace(/<[^>]+>/g, ""), `${lang}: the place chip`).toBe("Köln");
        expect(card.replace(chip, "").replace(/<[^>]+>/g, ""), `${lang}: the fuel card holds no figure`).not.toMatch(/\d/);
        expect(html, lang).not.toMatch(PRICE);
        expect(html, lang).not.toMatch(FIGURE);
        expect(html, lang).not.toMatch(STATION);
        expect(html, `${lang}: the price-time words`).not.toMatch(templateRe(priceTimeWords(lang), "{t}"));
        expect(html, `${lang}: a fuel station count`).not.toMatch(templateRe(stationCountWords(lang), "{n}"));
        const head = headParts(html);
        expect(head.length, `${lang}: the head was read`).toBeGreaterThan(3);
        for (const part of head) {
          expect(part, lang).not.toMatch(PRICE);
          expect(part, lang).not.toMatch(FIGURE);
          expect(part, lang).not.toMatch(STATION);
        }
      }
      expect(mcp.refreshes, `${lang}: the document renders asked nothing`).toEqual([]);
    });
  }
});

/**
 * #1116 AC4 in a person's browser: the grade switch above the fuel rows puts the chosen grade's column first (the sort
 * of the stations by it is `place-tiles.test.ts`'s, over a fixture of several stations — the shell's fixture holds one
 * priced station near Köln; the API's recorded answer, several), keeps the choice on the device only after the click, never on load, and the next visit
 * asks with it. Every grade is a 44 px target.
 */
describe("#1116 AC4: the fuel grade switch in a person's browser", () => {
  it("nothing stored on load; a click leads every table with the grade and stores it; the next visit reads it", async () => {
    const ctx = await browser.newContext({ userAgent: CHROME });
    const page = await ctx.newPage();
    const asked: string[] = [];
    page.on("request", (q) => {
      if (q.url().includes(PLACE_FUEL_PATH)) asked.push(q.url());
    });
    const heads = (): Promise<string[][]> => page.locator("#pcard-fuel table.fuelst").evaluateAll((ts) => ts.map((t) => [...t.querySelectorAll("thead th")].map((th) => th.textContent ?? "")));
    await page.goto(`${BASE}/de/place/koeln`, { waitUntil: "networkidle" });
    await page.locator("#pcard-fuel .pcard__fuelslot").scrollIntoViewIfNeeded();
    await page.waitForSelector("#pcard-fuel .fuelg__opt", { timeout: 2_000 });
    expect(await page.evaluate(() => localStorage.getItem("viafrei.fuelgrade")), "nothing stored on load").toBeNull();
    expect(asked).toHaveLength(1);
    expect(asked[0]).not.toContain("grade=");
    // every station's table: the recorded answer lists several stations near Köln
    expect(new Set((await heads()).map((h) => h.join("|")))).toEqual(new Set(["Super E5|Super E10|Diesel"]));
    expect(await page.locator("#pcard-fuel .fuelg__opt").evaluateAll((bs) => bs.map((b) => [(b as HTMLButtonElement).value, b.getAttribute("aria-pressed")]))).toEqual([
      ["e5", "false"],
      ["e10", "false"],
      ["diesel", "false"],
    ]);
    for (const [w, h] of await page.locator("#pcard-fuel .fuelg__opt").evaluateAll((bs) => bs.map((b) => b.getBoundingClientRect()).map((r) => [r.width, r.height]))) {
      expect(w, "a grade's width").toBeGreaterThanOrEqual(44);
      expect(h, "a grade's height").toBeGreaterThanOrEqual(44);
    }

    await page.locator('#pcard-fuel .fuelg__opt[value="diesel"]').click();
    await page.waitForSelector('#pcard-fuel .fuelg__opt[value="diesel"][aria-pressed="true"]', { timeout: 2_000 });
    expect(asked.at(-1)).toContain("grade=diesel");
    expect(new Set((await heads()).map((h) => h.join("|")))).toEqual(new Set(["Diesel|Super E5|Super E10"]));
    expect(await page.evaluate(() => localStorage.getItem("viafrei.fuelgrade")), "stored after the click").toBe("diesel");

    const before = asked.length;
    await page.goto(`${BASE}/de/place/koeln`, { waitUntil: "networkidle" });
    await page.locator("#pcard-fuel .pcard__fuelslot").scrollIntoViewIfNeeded();
    await page.waitForSelector('#pcard-fuel .fuelg__opt[value="diesel"][aria-pressed="true"]', { timeout: 2_000 });
    expect(asked.slice(before).every((u) => u.includes("grade=diesel"))).toBe(true);
    expect(new Set((await heads()).map((h) => h.join("|")))).toEqual(new Set(["Diesel|Super E5|Super E10"]));
    await ctx.close();
  });
});
