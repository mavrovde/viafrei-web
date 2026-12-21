/**
 * The pages at a phone's width, 390 × 844 (owner 2026-12-10: "the mobile design looks broken").
 *
 * - The station page is one column: its section is `stpage` alone. With the main-stations rows' class `station` on it
 *   (since the 12-09 API move), site.css's `.station` grid of two columns laid its blocks alternately into a 0 px
 *   column, which made the page about 30,000 px tall with live cards 162 px wide.
 * - No text stands at the screen's edge: every element with text of its own starts at least `GUTTER_MIN` from the left
 *   (the "Frag deine KI" box stood outside every `.wrap`, its heading, questions and buttons at 0 px).
 * - A place page never says "Ganz Deutschland gewählt": it shows its place's cards whatever the header's choice.
 * - The topics (18–19 boxes) stand behind "+ Themen (n)", a native fold that opens without a script.
 * - A folded tile ("+ … anzeigen") is a line, not a failed card: the neutral rim, the same gap above and below its line.
 */
import type { ChildProcess } from "node:child_process";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pathFor } from "../src/site/pages.js";
import { placePath } from "../src/site/places.js";
import { stationPath } from "../src/site/stations.js";
import { startApiStandIn } from "./api-stand-in.js";
import { PERSON_UA, cardsArrived } from "./cards-later.js";
import { startShell } from "./server.js";

const PORT = 9004;
const ID = { IMPRESSUM_NAME: "Phone Probe", IMPRESSUM_STREET: "Probeweg 7", IMPRESSUM_CITY: "00000 Probe", IMPRESSUM_EMAIL: "phone@example.invalid" };
const THIRD_PARTY = /googletagmanager\.com|google-analytics\.com|clarity\.ms/u;
const PHONE = { width: 390, height: 844 } as const;
/** A station card at 390 px spans the column: at least this wide (the broken ones were 162 px). */
const STATION_CARD_MIN = 300;
/** The least distance from the screen's left edge to any text at 390 px (the page's gutter is 16 px). */
const GUTTER_MIN = 12;

let browser: Browser;
let api: Awaited<ReturnType<typeof startApiStandIn>>;
let shell: ChildProcess;

beforeAll(async () => {
  // the home's jams read fails (as the stand-in's world had it when the folded-tile test was written): a failed read on
  // a folded tile is the case the neutral rim is for
  api = await startApiStandIn({ nowUnanswered: ["jams"] });
  shell = await startShell(PORT, { ...ID, VIAFREI_API_URL: api.url });
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
  shell?.kill();
  await api?.close();
});

async function open(path: string, o: { readonly js?: boolean; readonly keptGermany?: boolean } = {}): Promise<{ readonly ctx: BrowserContext; readonly page: Page }> {
  // a person's browser (a headless agent declares automation, which the cards' fragment refuses, #1221)
  const ctx = await browser.newContext({ viewport: PHONE, javaScriptEnabled: o.js ?? true, userAgent: PERSON_UA });
  await ctx.route(THIRD_PARTY, (r) => r.fulfill({ status: 204, body: "" }));
  const page = await ctx.newPage();
  // the device's kept "Ganz Deutschland" (the island's `remember`), as a visitor who chose it on the home has it
  if (o.keptGermany === true) await page.addInitScript(() => localStorage.setItem("viafrei.place", JSON.stringify({ at: null, label: "", how: "germany", m: new Date().toISOString().slice(0, 7) })));
  await page.goto(`http://127.0.0.1:${String(PORT)}${path}`, { waitUntil: "load" });
  // the page a person ends with: an object page's around cards swapped into their frames
  if (o.js !== false) await cardsArrived(page);
  return { ctx, page };
}

describe("the station page on a phone (390 px)", () => {
  for (const lang of ["de", "en"] as const) {
    it(`${lang}: one column, every card the column's width, the blocks stacked one under the other`, async () => {
      const { ctx, page } = await open(stationPath(lang, "koeln-hbf"));
      try {
        const cols = await page.$eval("section.stpage", (s) => getComputedStyle(s).gridTemplateColumns.trim().split(/\s+/u).length);
        expect(cols).toBe(1);
        expect(await page.$eval("section.stpage", (s) => s.classList.contains("station"))).toBe(false);
        const widths = await page.$$eval(".stpage__card", (cs) => cs.map((c) => [c.id, c.getBoundingClientRect().width] as const));
        expect(widths.length).toBeGreaterThan(0);
        for (const [id, w] of widths) expect(w, id).toBeGreaterThanOrEqual(STATION_CARD_MIN);
        // stacked: each block of the section starts at the column's left edge and below the one before it (the broken grid
        // put every other block in a 0 px column beside the one before, its content overflowing at the wrong width)
        const blocks = await page.$$eval("section.stpage > *", (bs) => bs.map((b) => { const r = b.getBoundingClientRect(); return { left: r.left, top: r.top, bottom: r.bottom, h: r.height }; }).filter((b) => b.h > 0));
        const left = blocks[0]?.left ?? 0;
        for (const [i, b] of blocks.entries()) {
          expect(Math.abs(b.left - left), `block ${String(i)}`).toBeLessThan(1);
          if (i > 0) expect(b.top, `block ${String(i)}`).toBeGreaterThanOrEqual((blocks[i - 1]?.bottom ?? 0) - 1);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      } finally {
        await ctx.close();
      }
    });
  }
});

/**
 * The station page's height with its area's cards folded (owner 2026-12-10): no taller than the same page under prod
 * 0.11.7's fold rules (`STATION_CARDS_OPEN` 0: every card of the area stands as its head, a legal notice and one "show"
 * line, the fuel card excepted). The reference is measured on the same page in the same browser: every fold closed and
 * anything of an area card outside its head, notice, fold and credit footer taken out, so a card that escaped its fold
 * makes the page taller than the reference.
 */
describe("the station page's height with its cards folded (390 px)", () => {
  for (const lang of ["de", "en"] as const) {
    it(`${lang}: no taller than the page under 0.11.7's fold rules`, async () => {
      const { ctx, page } = await open(stationPath(lang, "koeln-hbf"));
      try {
        const folded = await page.$$eval(".place__cards details.fold", (ds) => ds.filter((d) => (d as HTMLDetailsElement).open).length);
        expect(folded, "a fold stands open at 390 px").toBe(0);
        expect(await page.$$eval(".place__cards details.fold", (ds) => ds.length)).toBeGreaterThan(0);
        const height = await page.evaluate(() => document.documentElement.scrollHeight);
        const reference = await page.evaluate(() => {
          for (const d of Array.from(document.querySelectorAll<HTMLDetailsElement>(".place__cards details.fold"))) d.open = false;
          const keep = (e: Element): boolean => e.matches("header, .pcard__notice, details.fold, footer.pcard__foot");
          for (const card of Array.from(document.querySelectorAll(".place__cards article.pcard:not(#pcard-fuel)")))
            for (const e of Array.from(card.children)) if (!keep(e)) (e as HTMLElement).style.display = "none";
          return document.documentElement.scrollHeight;
        });
        expect(height).toBeLessThanOrEqual(reference + 1);
      } finally {
        await ctx.close();
      }
    });
  }
});

describe("text keeps the gutter on a phone (390 px)", () => {
  const pages = (["de", "en"] as const).flatMap((lang) => [pathFor("start", lang), placePath(lang, "koeln"), stationPath(lang, "koeln-hbf")]);
  for (const path of pages) {
    it(`${path}: no text starts nearer than ${String(GUTTER_MIN)} px to the left edge`, async () => {
      const { ctx, page } = await open(path);
      try {
        const flush = await page.evaluate((min) => {
          const out: string[] = [];
          for (const e of Array.from(document.body.querySelectorAll("*"))) {
            const own = Array.from(e.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim() !== "");
            if (!own && !(e instanceof HTMLButtonElement || e instanceof HTMLAnchorElement)) continue;
            if (!e.checkVisibility({ visibilityProperty: true })) continue;
            const r = e.getBoundingClientRect();
            if (r.width === 0 || r.height === 0 || r.right <= 0) continue;
            if (r.left < min) out.push(`${e.tagName.toLowerCase()}.${String(e.className)} at ${r.left.toFixed(0)}: ${(e.textContent ?? "").trim().slice(0, 40)}`);
          }
          return out;
        }, GUTTER_MIN);
        expect(flush).toEqual([]);
      } finally {
        await ctx.close();
      }
    });
  }
});

describe("a place page on a phone names no Germany note (390 px)", () => {
  for (const lang of ["de", "en"] as const) {
    it(`${lang}: with "Ganz Deutschland" kept on the device, the place page shows no Germany note`, async () => {
      const { ctx, page } = await open(placePath(lang, "koeln"), { keptGermany: true });
      try {
        // the island has read the kept choice: the header's Germany radio is on
        await page.waitForFunction(() => document.getElementById("place-scope-de")?.getAttribute("aria-checked") === "true");
        expect(await page.locator("#place-de-note").count()).toBe(0);
        expect(await page.locator(".placehead__note").count()).toBe(0);
      } finally {
        await ctx.close();
      }
    });
  }
});

describe("the topics stand behind a fold on a phone (390 px)", () => {
  for (const js of [true, false]) {
    for (const lang of ["de", "en"] as const) {
      const word = lang === "de" ? "Themen" : "Topics";
      it(`${lang}, ${js ? "with" : "without"} a script: "+ ${word} (n)" opens the boxes`, async () => {
        const { ctx, page } = await open(placePath(lang, "koeln"), { js });
        try {
          const opts = page.locator(".tpf__opts").first();
          // the topic boxes the line counts: those inside its fold (a card's own filter boxes, such as the charging
          // card's bands, wear the same chip class and are not topics)
          const n = await page.locator(".tpf__fold .tpf__opt").count();
          expect(n).toBeGreaterThan(0);
          expect(await opts.evaluate((e) => e.checkVisibility())).toBe(false);
          const line = page.locator(".tpf__fold > .fold__summary").first();
          expect((await line.textContent())?.trim()).toBe(`${word} (${String(n)})`);
          await line.click();
          expect(await opts.evaluate((e) => e.checkVisibility())).toBe(true);
          const box = page.locator(".tpf__opt input").first();
          const was = await box.isChecked();
          await box.click();
          expect(await box.isChecked()).toBe(!was);
        } finally {
          await ctx.close();
        }
      });
    }
  }
});

describe("a folded tile is a line, not a failed card (390 px)", () => {
  for (const lang of ["de", "en"] as const) {
    it(`${lang}: the home's folded tiles have one neutral rim and as much room under their line as above it`, async () => {
      const { ctx, page } = await open(pathFor("start", lang));
      try {
        const tiles = await page.$$eval(".tile:has(> details.fold:not([open]))", (ts) =>
          ts.map((t) => {
            const line = t.querySelector(":scope > .fold > .fold__summary")?.getBoundingClientRect() ?? null;
            const r = t.getBoundingClientRect();
            return { id: t.id, error: t.classList.contains("is-error"), rim: getComputedStyle(t).borderTopColor, above: line === null ? -1 : line.top - r.top, below: line === null ? -1 : r.bottom - line.bottom };
          }),
        );
        expect(tiles.length).toBeGreaterThan(0);
        // the stand-in's home folds a tile whose read failed: the case the rim was red for
        expect(tiles.some((t) => t.error)).toBe(true);
        expect([...new Set(tiles.map((t) => t.rim))], "one rim for every folded tile").toHaveLength(1);
        for (const t of tiles) expect(Math.abs(t.below - t.above), t.id).toBeLessThanOrEqual(1);
      } finally {
        await ctx.close();
      }
    });
  }
});
