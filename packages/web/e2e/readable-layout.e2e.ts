/**
 * What the pictures of 0.21.0 showed and no check caught:
 *   - no text column of the home is narrower than about twenty characters at 1024, 1280 and 1440 px, with and without a
 *     place (a long time beside a report left its text five letters a line);
 *   - no two words of neighbouring elements run together on a phone ("LizenztextUnsere Auswertung");
 *   - a card of the business page is as tall as its own content, not as its neighbour.
 */
import type { ChildProcess } from "node:child_process";
import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startApiStandIn } from "./api-stand-in.js";
import { cardsArrived, PERSON_UA } from "./cards-later.js";
import { wholePage } from "./page-heights.js";
import { startShell } from "./server.js";

const PORT = 9044;
const BASE = `http://127.0.0.1:${String(PORT)}`;
/** "About twenty": a column of these characters, at the text's own average width, is the narrowest accepted. */
const CHARS_MIN = 17;
const THIRD_PARTY = /googletagmanager\.com|google-analytics\.com|clarity\.ms/u;
let browser: Browser;
let api: Awaited<ReturnType<typeof startApiStandIn>>;
let shell: ChildProcess;
beforeAll(async () => {
  api = await startApiStandIn();
  shell = await startShell(PORT, { VIAFREI_API_URL: api.url });
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
  shell?.kill();
  await api?.close();
});

async function on(path: string, width: number, run: (page: Page) => Promise<void>): Promise<void> {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, userAgent: PERSON_UA });
  try {
    await ctx.route(THIRD_PARTY, (r) => r.fulfill({ status: 204, body: "" }));
    const page = await ctx.newPage();
    await page.goto(BASE + path);
    await cardsArrived(page);
    await wholePage(page);
    await run(page);
  } finally {
    await ctx.close();
  }
}

/** Every text in view that wraps to three lines or more, in a column narrower than `min` of its own characters. */
const narrowTexts = (page: Page, min: number): Promise<string[]> =>
  page.evaluate((least) => {
    const pen = document.createElement("canvas").getContext("2d")!;
    const out: string[] = [];
    for (const e of document.querySelectorAll<HTMLElement>("main *")) {
      const own = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent ?? "").join("").trim();
      const s = getComputedStyle(e);
      if (own === "" || s.display.startsWith("inline") || e.closest("svg") !== null || !e.checkVisibility()) continue;
      const text = (e.innerText ?? "").replace(/\s+/gu, " ").trim();
      if (text.length < 30) continue;
      const range = document.createRange();
      range.selectNodeContents(e);
      const lines = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.bottom / 6))).size;
      if (lines < 3) continue;
      pen.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
      const room = e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
      const chars = room / (pen.measureText(text).width / text.length);
      if (chars < least) out.push(`${e.closest("[id]")?.id ?? "?"} ${e.tagName.toLowerCase()}.${e.className}: ${chars.toFixed(1)} characters, "${text.slice(0, 50)}"`);
    }
    return out;
  }, min);

describe("no text column of the home is narrower than about twenty characters", () => {
  for (const lang of ["de", "en"] as const)
    for (const [name, query] of [["no place", ""], ["Köln", "?at=ags:05315000"]] as const)
      for (const width of [1024, 1280, 1440])
        it(`${lang}, ${name}, ${String(width)} px`, async () => {
          await on(`/${lang}${query}`, width, async (page) => {
            expect(await narrowTexts(page, CHARS_MIN)).toEqual([]);
          });
        });
  it("the check finds a squeezed column", async () => {
    await on("/de", 1280, async (page) => {
      // by the CSSOM: the page's policy refuses an added style sheet
      await page.locator(".report > div").evaluateAll((els) => els.forEach((e) => ((e as HTMLElement).style.maxWidth = "3rem")));
      expect((await narrowTexts(page, CHARS_MIN)).length).toBeGreaterThan(0);
    });
  });
});

/** Two neighbouring inline elements whose words touch: no space in the source, no generated separator, one line. */
const joinedWords = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const out: string[] = [];
    const generated = (e: Element, at: "::before" | "::after"): boolean => !/^(none|normal|"")$/u.test(getComputedStyle(e, at).content);
    for (const b of document.querySelectorAll<HTMLElement>("main p, main li, main span, main a")) {
      const a = b.previousElementSibling;
      if (a === null || b.previousSibling !== a || b.closest("svg") !== null || !b.checkVisibility() || !a.checkVisibility()) continue;
      if (getComputedStyle(a).display !== "inline" || getComputedStyle(b).display !== "inline") continue;
      if (generated(a, "::after") || generated(b, "::before")) continue;
      const left = a.textContent ?? "";
      const right = b.textContent ?? "";
      if (!/[\p{L}\p{N}]$/u.test(left) || !/^[\p{L}\p{N}]/u.test(right)) continue;
      const ra = [...a.getClientRects()].at(-1);
      const rb = b.getClientRects()[0];
      const space = parseFloat(getComputedStyle(b).marginLeft) + parseFloat(getComputedStyle(b).paddingLeft) + parseFloat(getComputedStyle(a).marginRight) + parseFloat(getComputedStyle(a).paddingRight);
      if (ra !== undefined && rb !== undefined && Math.abs(ra.bottom - rb.bottom) < 12 && rb.left - ra.right < 2 && space < 2) out.push(`${left.slice(-25)}|${right.slice(0, 25)}`);
    }
    return out;
  });

describe("no words run together", () => {
  for (const [name, path] of [["home", "/de"], ["home with Köln", "/de?at=ags:05315000"], ["business", "/de/business"], ["place", "/de/place/koeln"], ["station", "/de/station/koeln-hbf"], ["road", "/de/autobahn/a7"]] as const)
    for (const width of [390, 1280])
      it(`${name}, ${String(width)} px`, async () => {
        await on(path, width, async (page) => {
          expect(await joinedWords(page)).toEqual([]);
        });
      });
  it("the check finds a join", async () => {
    await on("/de/business", 390, async (page) => {
      await page.evaluate(() => {
        const p = document.querySelector("main")!.insertBefore(document.createElement("p"), document.querySelector("main")!.firstChild);
        for (const w of ["Lizenztext", "Unsere"]) p.appendChild(document.createElement("span")).textContent = w;
      });
      expect((await joinedWords(page)).length).toBeGreaterThan(0);
    });
  });
});

describe("a business card is as tall as its content", () => {
  for (const lang of ["de", "en"] as const)
    for (const width of [768, 1280])
      it(`${lang}, ${String(width)} px: no empty area in a card`, async () => {
        await on(`/${lang}/business`, width, async (page) => {
          const gaps = await page.locator(".biz-case, .proof__cell .tile").evaluateAll((cards) =>
            cards.map((c) => {
              const s = getComputedStyle(c);
              const box = c.getBoundingClientRect();
              let at = box.top + parseFloat(s.paddingTop);
              let widest = 0;
              for (const k of c.children) {
                const r = k.getBoundingClientRect();
                widest = Math.max(widest, r.top - at);
                at = r.bottom;
              }
              return { n: (c as HTMLElement).dataset["case"] ?? c.id, gap: Math.round(Math.max(widest, box.bottom - parseFloat(s.paddingBottom) - at)) };
            }),
          );
          expect(gaps.length, "six cases and three figures").toBe(9);
          for (const g of gaps) expect(g.gap, `card ${String(g.n)}`).toBeLessThan(48);
        });
      });
});
