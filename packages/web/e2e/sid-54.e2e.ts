/**
 * #54: the SID occupancy's consent step on a motorway page, in a real Chromium against the BUILT server, with the API
 * stand-in's SID world (`api-world-sid.ts`: the A7's parking read holds two Toll Collect SID sites, withheld until the
 * read carries `accept_terms`).
 *
 *  - AC2: before the click, no request for occupancy leaves the page (none to `/fragment/sid`, no read with
 *    `accept_terms`) and no figure is shown; without script the button stays hidden and nothing is asked;
 *  - AC3: after the click, the figures stand with the API's SID source line and the data steward's condition note;
 *  - AC4: a failed read leaves the card as it was, with one quiet line in the card (api #111 K2) and no banner, and the button can be pressed again;
 *  - AC5: at 375 px, by keyboard (the button in the tab order, pressed with Enter), in all 22 languages, no
 *    horizontal scroll before or after;
 *  - AC6: an accepted read with no reading shows nothing: no zero, no line saying so.
 * The fragment's own contract (403 without the token, never cached) is `test/sid.test.ts`.
 * Linux only, like every browser suite here (the laptop is macOS).
 */
import type { ChildProcess } from "node:child_process";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { motorwayPath } from "../src/site/motorways.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";
import { startApiStandIn } from "./api-stand-in.js";
import { SID_CREDIT, SID_PURPOSE, SID_SITES, type SidMode } from "./api-world-sid.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { percentText } from "../src/features/place/parking-rows.js";
import { startShell } from "./server.js";

const PORT = 8869;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const ID = { IMPRESSUM_NAME: "SID Probe", IMPRESSUM_STREET: "Probeweg 54", IMPRESSUM_CITY: "00000 Probe", IMPRESSUM_EMAIL: "sid@example.invalid" };
const PERSON_UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const GATE = ".sid-gate[data-sid-road='A7']";
const BUTTON = `${GATE} .sid-gate__btn`;
const OUT = `${GATE} .sid-gate__out`;

const sid: { mode: SidMode } = { mode: "figures" };
let browser: Browser;
let shell: ChildProcess | undefined;
let api: Awaited<ReturnType<typeof startApiStandIn>>;

beforeAll(async () => {
  api = await startApiStandIn({ sid });
  shell = await startShell(PORT, { ...ID, VIAFREI_API_URL: api.url });
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
  shell?.kill();
  await api?.close();
});

type Opened = { ctx: BrowserContext; page: Page; asked: string[] };
/** The A7's page in `lang`, at `width`, the requests to `/fragment/sid` kept. */
async function open(lang: Lang, width: number, js = true): Promise<Opened> {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, userAgent: PERSON_UA, javaScriptEnabled: js });
  const page = await ctx.newPage();
  const asked: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/fragment/sid")) asked.push(r.postData() ?? "");
  });
  const r = await page.goto(`${BASE}${motorwayPath(lang, "A7")}`);
  expect(r?.status(), lang).toBe(200);
  return { ctx, page, asked };
}
const acceptReads = (): string[] => api.hits.filter((h) => h.startsWith("/v1/motorways/A7/parking-options") && h.includes("accept_terms="));
const noHorizontalScroll = (page: Page): Promise<boolean> => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
/** The button reached and pressed by keyboard: focused, left and re-entered with the Tab key, pressed with Enter. */
async function pressByKeyboard(page: Page): Promise<void> {
  await page.locator(BUTTON).waitFor({ state: "visible" });
  await page.locator(BUTTON).focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  expect(await page.evaluate((sel) => document.activeElement === document.querySelector(sel), BUTTON)).toBe(true);
  await page.keyboard.press("Enter");
}
/** What the gate's output shows a reader once the click has settled. */
async function settled(page: Page): Promise<{ text: string; figures: number; busy: string | null; disabled: boolean; hidden: boolean }> {
  await page.waitForFunction((sel) => document.querySelector(sel)?.getAttribute("aria-busy") !== "true", GATE);
  return page.evaluate(
    ([gate, out, button]) => ({
      text: (document.querySelector(out)?.textContent ?? "").trim(),
      figures: document.querySelectorAll(`${out} .sid-figures li`).length,
      busy: document.querySelector(gate)?.getAttribute("aria-busy") ?? null,
      disabled: (document.querySelector(button) as HTMLButtonElement | null)?.disabled ?? true,
      hidden: (document.querySelector(button) as HTMLButtonElement | null)?.hidden === true,
    }),
    [GATE, OUT, BUTTON] as const,
  );
}

describe("#54 AC2: nothing is asked or shown before the acceptance", () => {
  it("375 px, with script: the button shown, no figure, no request for occupancy; without script: the button hidden, nothing asked", async () => {
    sid.mode = "figures";
    const before = acceptReads().length;
    for (const js of [true, false]) {
      const { ctx, page, asked } = await open("de", 375, js);
      expect(await page.locator(GATE).count()).toBe(1);
      // the click script comes with the page's late scripts: with script the button shows once it has run
      if (js) await page.locator(BUTTON).waitFor({ state: "visible" });
      else await page.waitForLoadState("load");
      expect(await page.locator(BUTTON).isVisible()).toBe(js);
      expect(await page.locator(`${OUT} .sid-figures`).count()).toBe(0);
      expect(await page.locator(OUT).textContent()).toBe("");
      await page.waitForTimeout(300);
      expect(asked).toEqual([]);
      await ctx.close();
    }
    expect(acceptReads().length).toBe(before);
  });
});

describe("#54 AC2, AC5 at a desktop width: the card stands with its rows and its consent step in view", () => {
  it("1200 px: the parking card stands open, the button visible, pressed by keyboard it shows the figures with their reading time", async () => {
    sid.mode = "figures";
    const { ctx, page, asked } = await open("de", 1200);
    // a card with rows is not folded by the desk script (owner 2026-12-22)
    await page.locator(".desk[data-desk-on]").waitFor({ state: "attached" });
    expect(await page.locator("#mwk-parking").getAttribute("data-desk")).toBeNull();
    expect(await page.locator("#mwk-parking li").first().isVisible()).toBe(true);
    await page.locator(BUTTON).waitFor({ state: "visible" });
    expect(asked).toEqual([]);
    await pressByKeyboard(page);
    const s = await settled(page);
    expect(s.figures).toBe(SID_SITES.length);
    expect(await page.locator(`${OUT} .sid-figures li`).first().isVisible()).toBe(true);
    expect(await page.locator(`${OUT} .sid-figures li time`).first().isVisible()).toBe(true);
    // the accepted terms and the publisher with the words of its notes in view; the licence sentence in the closed line
    expect(await page.locator(`${OUT} .sid-figures > p.sid-notice`).isVisible()).toBe(true);
    expect(await page.locator(`${OUT} .sid-figures .sources__view`).filter({ hasText: `(SID), ${BLOCKS_COPY.de.sources.caution.uncertain}` }).isVisible()).toBe(true);
    expect(await page.locator(`${OUT} .sid-figures details.sources p.tile__licence`).count()).toBe(1);
    expect(await noHorizontalScroll(page)).toBe(true);
    expect(asked.length).toBe(1);
    await ctx.close();
  });
});

describe("#54 AC3, AC5: accepted by keyboard at 375 px, in every language", () => {
  it(`all ${String(LIVE_LANGS.length)} languages: the figures, the SID source line and the ruling's note; no horizontal scroll`, async () => {
    sid.mode = "figures";
    expect(LIVE_LANGS.length).toBe(22);
    for (const lang of LIVE_LANGS) {
      const { ctx, page, asked } = await open(lang, 375);
      // the page's language tag: the language itself or its regional form (pt-PT)
      expect((await page.evaluate(() => document.documentElement.lang)).split("-")[0], lang).toBe(lang);
      expect(await noHorizontalScroll(page), `${lang}: before`).toBe(true);
      const reads = acceptReads().length;
      await pressByKeyboard(page);
      const s = await settled(page);
      expect(s.figures, lang).toBe(SID_SITES.length);
      expect(s.hidden, `${lang}: the button goes once the figures stand`).toBe(true);
      for (const site of SID_SITES) expect(s.text, lang).toContain(site.name);
      // api #111 A1: per site the published percentage in the language's own form, the status word and the static capacity, labelled
      const p = BLOCKS_COPY[lang].place.parking;
      for (const site of SID_SITES) {
        expect(s.text, lang).toContain(fill(p.pctShare, { p: percentText(lang, site.percent) }));
        expect(s.text, lang).toContain(site.state === "filling" ? p.stFilling : p.stFree);
        expect(s.text, lang).toContain(fill(p.capStatic, { n: site.capacity }));
        // no free-space figure: the free words are not written for any count
        expect(s.text, lang).not.toContain(fill(p.free, { n: site.free }));
      }
      // the provider's purpose note as the API delivers it, once
      expect(s.text.split(SID_PURPOSE).length - 1, lang).toBe(1);
      // the API's SID attribution line, whole, as its link to the provider's conditions
      expect(await page.locator(`${OUT} .sid-figures p.credit a`).first().textContent(), lang).toBe(SID_CREDIT.text);
      // the ruling's condition note: the source, section 2 and the terms' link written out (de and en byte for byte in the unit test)
      const href = lang === "de" ? "/terms#sid" : `/${lang}/terms#sid`;
      const licence = (await page.locator(`${OUT} .sid-figures p.tile__licence`).textContent()) ?? "";
      expect(licence, lang).toContain(": Toll Collect GmbH, Stellplatz-Informationsdienst (SID) via Mobilithek. ");
      expect(licence.endsWith(`: https://viafrei.de${href}`), lang).toBe(true);
      expect(await page.locator(`${OUT} .sid-figures p.tile__licence a[href="${href}"]`).count(), lang).toBe(1);
      expect(await noHorizontalScroll(page), `${lang}: after`).toBe(true);
      expect(asked.length, lang).toBe(1);
      expect(JSON.parse(asked[0] ?? "{}")).toMatchObject({ road: "A7", lang, accept: "sid-terms-1" });
      expect(acceptReads().length, lang).toBe(reads + 1);
      await ctx.close();
    }
  });
});

describe("an API that still answers the earlier shape (a free count, no percent): the row as before", () => {
  it("the figures as they were written, none of the new words", async () => {
    sid.mode = "old";
    try {
      const { ctx, page } = await open("de", 375);
      await pressByKeyboard(page);
      const s = await settled(page);
      const p = BLOCKS_COPY.de.place.parking;
      expect(s.figures).toBe(SID_SITES.length);
      for (const site of SID_SITES) {
        expect(s.text).toContain(fill(p.free, { n: site.free }));
        expect(s.text).not.toContain(fill(p.capStatic, { n: site.capacity }));
      }
      expect(s.text).not.toContain(p.stFilling);
      expect(s.text).not.toContain(SID_PURPOSE);
      await ctx.close();
    } finally {
      sid.mode = "figures";
    }
  });
});


describe("#54 AC4: a failed read shows the page without occupancy, with one quiet line in the card and no banner (api #111 K2)", () => {
  it("the one line in the output, no banner, the button pressable again", async () => {
    sid.mode = "fail";
    try {
      const { ctx, page, asked } = await open("en", 375);
      const alerts = await page.locator("[role=alert], .motorway__error").count();
      await pressByKeyboard(page);
      const s = await settled(page);
      expect(asked.length).toBe(1);
      expect(s).toMatchObject({ text: "The occupancy cannot be read at the moment.", figures: 0, busy: null, disabled: false, hidden: false });
      expect(await page.locator("[role=alert], .motorway__error").count()).toBe(alerts);
      expect(await noHorizontalScroll(page)).toBe(true);
      await ctx.close();
    } finally {
      sid.mode = "figures";
    }
  });
});

describe("#54 AC6: no reading shows nothing", () => {
  it("an accepted read with no figure: nothing in the output, no zero, no line saying so", async () => {
    sid.mode = "none";
    try {
      const { ctx, page, asked } = await open("de", 375);
      await pressByKeyboard(page);
      const s = await settled(page);
      expect(asked.length).toBe(1);
      expect(s).toMatchObject({ text: "", figures: 0, busy: null });
      expect(await page.locator(`${OUT} .sid-figures`).count()).toBe(1);
      expect(await page.locator(`${OUT} .sid-figures`).innerHTML()).toBe("");
      await ctx.close();
    } finally {
      sid.mode = "figures";
    }
  });
});
