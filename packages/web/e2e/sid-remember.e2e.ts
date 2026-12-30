/**
 * Owner 2026-12-22: the acceptance of the terms' section 2 is remembered in the browser, and a browser that holds it is
 * never asked again. In a real Chromium against the BUILT server, a person's browser (a normal Chrome agent, as the
 * person-path suites present), with the API stand-in's SID world on a motorway's parking card AND a place's lorry card
 * (`api-world-sid.ts`, `place`).
 *
 *  - a first visit asks: the button and the question stand, nothing is fetched, nothing is stored;
 *  - the click shows the figures and stores ONE entry (`viafrei.sid.terms`: the accepted version and the time);
 *  - a reload, and a fresh load of each page type in each of two languages, shows the figures with NO interaction: the
 *    question is not in the card, the button is not shown, and the script itself sent the stored version;
 *  - "forget my acceptance" (one quiet button under the figures, no dialog) clears the entry and the card asks again,
 *    on that page and on the next load of the other page type;
 *  - an entry of another version asks; without script nothing is asked or shown whatever the storage holds.
 * The script's branches are `test/sid-store.test.ts`; the fragment's own contract (403 without the token) `test/sid.test.ts`.
 * Linux only, like every browser suite here (the laptop is macOS).
 */
import type { ChildProcess } from "node:child_process";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { SID_ACCEPT, SID_STORE_KEY } from "../src/lib/sid.js";
import { motorwayPath } from "../src/site/motorways.js";
import type { Lang } from "../src/site/pages.js";
import { TERMS } from "../src/legal/terms.js";
import { startApiStandIn } from "./api-stand-in.js";
import { SID_CREDIT, SID_SITES, type SidMode } from "./api-world-sid.js";
import { startShell } from "./server.js";

const PORT = 8870;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const ID = { IMPRESSUM_NAME: "SID Probe", IMPRESSUM_STREET: "Probeweg 54", IMPRESSUM_CITY: "00000 Probe", IMPRESSUM_EMAIL: "sid@example.invalid" };
const PERSON_UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/** The two page types that offer the question: a motorway's parking card (read by road) and a place's lorry card (read at a point). */
const KINDS = {
  motorway: { path: (lang: Lang) => motorwayPath(lang, "A7"), gate: ".sid-gate[data-sid-road='A7']" },
  place: { path: (lang: Lang) => `/${lang}/place/koeln`, gate: "#pcard-lorry .sid-gate[data-sid-at]" },
} as const;
type Kind = keyof typeof KINDS;

const sid: { mode: SidMode; readonly place: boolean } = { mode: "figures", place: true };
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

type Stored = { readonly name: string; readonly value: string };
/** A person's browser at a phone's width, with what its storage already holds for this site. */
function person(stored: readonly Stored[] = [], js = true): Promise<BrowserContext> {
  return browser.newContext({ viewport: { width: 375, height: 900 }, userAgent: PERSON_UA, javaScriptEnabled: js, storageState: { cookies: [], origins: [{ origin: BASE, localStorage: [...stored] }] } });
}
type Opened = { page: Page; asked: Record<string, unknown>[]; dialogs: string[] };
/** A fresh load of a page type in `ctx` (a new tab), the requests to `/fragment/sid` and any dialog kept; the gate is in the page. */
async function load(ctx: BrowserContext, kind: Kind, lang: Lang): Promise<Opened> {
  const page = await ctx.newPage();
  const asked: Record<string, unknown>[] = [];
  const dialogs: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/fragment/sid")) asked.push(JSON.parse(r.postData() ?? "{}") as Record<string, unknown>);
  });
  page.on("dialog", (d) => {
    dialogs.push(d.message());
    void d.dismiss();
  });
  const r = await page.goto(`${BASE}${KINDS[kind].path(lang)}`);
  expect(r?.status(), `${kind} ${lang}`).toBe(200);
  // a place's cards arrive after the page (the later fragment): the gate comes with them
  await page.locator(KINDS[kind].gate).waitFor({ state: "attached" });
  // a place's lorry card is folded on a phone: opened here, so that "shown" is what a reader sees
  await page.evaluate((sel) => {
    for (let e = document.querySelector(sel)?.parentElement ?? null; e !== null; e = e.parentElement) if (e instanceof HTMLDetailsElement) e.open = true;
  }, KINDS[kind].gate);
  return { page, asked, dialogs };
}
type Card = { every: boolean; notice: boolean; noticeText: string; question: number; questionText: string; button: boolean; figures: number; figuresShown: boolean; forget: boolean; credit: string; note: number; termsLinks: number };
/** What the gate shows a reader. */
async function card(page: Page, kind: Kind): Promise<Card> {
  const g = page.locator(KINDS[kind].gate);
  const figures = g.locator(".sid-gate__out .sid-figures li");
  const n = await figures.count();
  // a figure for every site the gate withheld (a motorway's card both sites, a place's card those among its nearest)
  const ids = ((await g.getAttribute("data-sid-ids")) ?? "").split(",").filter((x) => x !== "");
  return {
    every: ids.length > 0 && n === ids.length,
    // the accepted terms and the publisher with the words of its notes, beside the figures: in the card, in view, no click
    // needed; the notes themselves stand in the closed line of sources (data-steward 2026-12-30)
    notice: n > 0 && (await g.locator(".sid-figures > p.sid-notice").isVisible()) && (await g.locator(".sid-figures .sources__view").filter({ hasText: `(SID), ${BLOCKS_COPY[(await page.evaluate(() => document.documentElement.lang.slice(0, 2))) as Lang].sources.caution.uncertain}` }).isVisible()),
    noticeText: n === 0 ? "" : (await g.locator(".sid-figures > p.sid-notice").innerText()).trim(),
    question: await g.locator(".sid-gate__q").count(),
    // the rendered words beside the button (a hidden button has none)
    questionText: (await g.locator(".sid-gate__accept").innerText()).trim(),
    button: await g.locator(".sid-gate__btn").isVisible(),
    figures: n,
    figuresShown: n > 0 && (await figures.first().isVisible()),
    forget: await g.locator(".sid-gate__forget").isVisible(),
    credit: n === 0 ? "" : ((await g.locator(".sid-figures p.credit a").first().textContent()) ?? ""),
    note: await g.locator(".sid-figures p.tile__licence").count(),
    termsLinks: await g.locator(".sid-figures p.tile__licence a[href$='/terms#sid']").count(),
  };
}
/** The gate once its figures stand, with no action of the test's. */
async function figuresBy(page: Page, kind: Kind): Promise<Card> {
  await page.locator(`${KINDS[kind].gate} .sid-gate__out .sid-figures li`).first().waitFor({ state: "visible" });
  return card(page, kind);
}
const entryOf = (page: Page): Promise<string | null> => page.evaluate((k) => window.localStorage.getItem(k), SID_STORE_KEY);
const keysOf = (page: Page): Promise<string[]> => page.evaluate(() => Object.keys(window.localStorage));
const acceptReads = (): number => api.hits.filter((h) => h.includes("accept_terms=")).length;
const entry = (accept: string): Stored => ({ name: SID_STORE_KEY, value: JSON.stringify({ accept, at: "2026-12-01T10:00:00.000Z" }) });

describe("the acceptance is given once and remembered", () => {
  it("first visit asks; accept shows figures and stores the version and the time; reload asks nothing and shows figures", async () => {
    const ctx = await person();
    const reads = acceptReads();
    const { page, asked, dialogs } = await load(ctx, "motorway", "de");
    await page.locator(`${KINDS.motorway.gate} .sid-gate__btn`).waitFor({ state: "visible" });
    await page.waitForTimeout(300);
    const before = await card(page, "motorway");
    expect(before).toMatchObject({ question: 1, button: true, figures: 0, forget: false });
    expect(before.questionText).toContain(BLOCKS_COPY.de.sid.remember);
    expect(asked).toEqual([]);
    expect(acceptReads()).toBe(reads);
    expect(await entryOf(page)).toBeNull();

    const t0 = Date.now();
    await page.locator(`${KINDS.motorway.gate} .sid-gate__btn`).click();
    const after = await figuresBy(page, "motorway");
    expect(after.notice).toBe(true);
    expect(after.noticeText).toContain("Sie haben den Nutzungsbedingungen (Abschnitt 2, Lkw-Stellplätze) zugestimmt.");
    expect(after).toMatchObject({ question: 0, button: false, figures: SID_SITES.length, figuresShown: true, forget: true, credit: SID_CREDIT.text, note: 1, termsLinks: 1 });
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatchObject({ road: "A7", accept: SID_ACCEPT });
    const kept = JSON.parse((await entryOf(page)) ?? "null") as Record<string, unknown>;
    expect(Object.keys(kept).sort()).toEqual(["accept", "at"]);
    expect(kept["accept"]).toBe(SID_ACCEPT);
    expect(Date.parse(String(kept["at"]))).toBeGreaterThanOrEqual(t0 - 1000);
    expect(Date.parse(String(kept["at"]))).toBeLessThanOrEqual(Date.now() + 1000);
    // no cookie was set for it
    expect(await ctx.cookies()).toEqual([]);

    asked.length = 0;
    await page.reload();
    await page.locator(KINDS.motorway.gate).waitFor({ state: "attached" });
    const again = await figuresBy(page, "motorway");
    expect(again).toMatchObject({ question: 0, button: false, figures: SID_SITES.length, figuresShown: true, forget: true, credit: SID_CREDIT.text, note: 1, termsLinks: 1 });
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatchObject({ road: "A7", accept: SID_ACCEPT });
    // the entry is the click's: a view rewrites nothing
    expect(JSON.parse((await entryOf(page)) ?? "null")).toEqual(kept);
    expect(dialogs).toEqual([]);
    await ctx.close();
  });

  it("after one accept, a fresh load of each page type in each language shows the figures with no interaction at all, the question absent", async () => {
    const ctx = await person();
    const first = await load(ctx, "motorway", "de");
    await first.page.locator(`${KINDS.motorway.gate} .sid-gate__btn`).click();
    await figuresBy(first.page, "motorway");
    await first.page.close();
    for (const lang of ["de", "en", "pl"] as const) {
      for (const kind of ["place", "motorway"] as const) {
        const reads = acceptReads();
        const { page, asked, dialogs } = await load(ctx, kind, lang);
        const c = await figuresBy(page, kind);
        const where = `${kind} ${lang}`;
        // the licence notice beside the figures: the accepted terms (linked) and the terms' own purpose sentence
        expect(c.notice, where).toBe(true);
        expect(c.noticeText, where).toContain(TERMS[lang].items[0]!.text);
        expect(c.noticeText, where).toContain(BLOCKS_COPY[lang].sid.accepted.split("{terms}")[0]!.trim());
        expect(await page.locator(`${KINDS[kind].gate} .sid-figures > p.sid-notice a[href$='/terms#sid']`).isVisible(), where).toBe(true);
        expect(c, where).toMatchObject({ every: true, question: 0, button: false, figuresShown: true, forget: true, credit: SID_CREDIT.text, note: 1, termsLinks: 1 });
        // not a word of the question is left in the card
        expect(c.questionText, where).toBe("");
        expect(await page.locator(`${KINDS[kind].gate} .sid-gate__q`).count(), where).toBe(0);
        expect(await page.locator(`${KINDS[kind].gate} .sid-gate__forget`).textContent(), where).toBe(BLOCKS_COPY[lang].sid.forget);
        expect(asked, where).toHaveLength(1);
        expect(asked[0], where).toMatchObject({ lang, accept: SID_ACCEPT });
        expect(typeof asked[0]![kind === "place" ? "at" : "road"], where).toBe("string");
        expect(acceptReads(), where).toBeGreaterThan(reads);
        expect(dialogs, where).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), where).toBe(true);
        await page.close();
      }
    }
    await ctx.close();
  });

  it("withdraw: the quiet button clears the entry and the card asks again, there and on the other page type; accepting on a place card is remembered alike", async () => {
    const ctx = await person([entry(SID_ACCEPT), { name: "vf.probe", value: "kept" }]);
    const { page, asked, dialogs } = await load(ctx, "place", "de");
    await figuresBy(page, "place");
    await page.locator(`${KINDS.place.gate} .sid-gate__forget`).click();
    await page.locator(`${KINDS.place.gate} .sid-gate__btn`).waitFor({ state: "visible" });
    expect(await card(page, "place")).toMatchObject({ question: 1, button: true, figures: 0, forget: false });
    expect(await keysOf(page)).not.toContain(SID_STORE_KEY);
    expect(await keysOf(page)).toContain("vf.probe");
    expect(dialogs).toEqual([]);
    expect(asked).toHaveLength(1);

    const reads = acceptReads();
    const other = await load(ctx, "motorway", "de");
    await other.page.locator(`${KINDS.motorway.gate} .sid-gate__btn`).waitFor({ state: "visible" });
    await other.page.waitForTimeout(300);
    expect(await card(other.page, "motorway")).toMatchObject({ question: 1, button: true, figures: 0, forget: false });
    expect(other.asked).toEqual([]);
    expect(acceptReads()).toBe(reads);

    // and the other way round: accepted on the place card, the open motorway tab follows, a fresh one asks nothing
    await page.locator(`${KINDS.place.gate} .sid-gate__btn`).click();
    expect(await figuresBy(page, "place")).toMatchObject({ every: true, question: 0, button: false, forget: true });
    expect(asked[1]).toMatchObject({ accept: SID_ACCEPT });
    expect(await figuresBy(other.page, "motorway")).toMatchObject({ question: 0, button: false, figures: SID_SITES.length, forget: true });
    await ctx.close();
  });
});

describe("who never accepted this version gets no figure", () => {
  it("an entry of another version, or one that is not the script's shape: the card asks, nothing is fetched", async () => {
    for (const stored of [entry("sid-terms-0"), { name: SID_STORE_KEY, value: SID_ACCEPT }, { name: SID_STORE_KEY, value: "true" }]) {
      const ctx = await person([stored]);
      const reads = acceptReads();
      for (const kind of ["motorway", "place"] as const) {
        const { page, asked } = await load(ctx, kind, "de");
        await page.locator(`${KINDS[kind].gate} .sid-gate__btn`).waitFor({ state: "visible" });
        await page.waitForTimeout(300);
        expect(await card(page, kind), `${kind} ${stored.value}`).toMatchObject({ question: 1, button: true, figures: 0, forget: false });
        expect(asked, stored.value).toEqual([]);
        await page.close();
      }
      expect(acceptReads(), stored.value).toBe(reads);
      await ctx.close();
    }
  });

  it("without script, whatever the storage holds: no button, no figure, nothing asked", async () => {
    const ctx = await person([entry(SID_ACCEPT)], false);
    const reads = acceptReads();
    const { page, asked } = await load(ctx, "motorway", "de");
    await page.waitForLoadState("load");
    await page.waitForTimeout(300);
    expect(await card(page, "motorway")).toMatchObject({ button: false, figures: 0, forget: false });
    expect(asked).toEqual([]);
    expect(acceptReads()).toBe(reads);
    await ctx.close();
  });

  it("a failed read of a remembered acceptance: one quiet line in the card (api #111 K2), the button to try again with the terms' link and forget, still no question", async () => {
    sid.mode = "fail";
    try {
      const ctx = await person([entry(SID_ACCEPT)]);
      const { page, asked } = await load(ctx, "motorway", "en");
      await page.locator(`${KINDS.motorway.gate} .sid-gate__btn`).waitFor({ state: "visible" });
      // the terms' link and "forget" stand under the button while the read fails
      expect(await card(page, "motorway")).toMatchObject({ question: 0, button: true, figures: 0, forget: true });
      expect(await page.locator(`${KINDS.motorway.gate} .sid-gate__kept a[href="/en/terms#sid"]`).isVisible()).toBe(true);
      expect(await page.locator(`${KINDS.motorway.gate} .sid-gate__out`).textContent()).toBe(BLOCKS_COPY.en.sid.unread);
      expect(asked).toHaveLength(1);
      sid.mode = "figures";
      await page.locator(`${KINDS.motorway.gate} .sid-gate__btn`).click();
      expect(await figuresBy(page, "motorway")).toMatchObject({ question: 0, button: false, figures: SID_SITES.length, forget: true });
      await ctx.close();
    } finally {
      sid.mode = "figures";
    }
  });
});
