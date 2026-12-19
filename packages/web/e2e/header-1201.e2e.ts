/**
 * #1201: the compact desktop header (from 1024 px, #1180) with a place kept on the device. The kept-place line ("Ihr
 * Browser merkt sich diesen Ort · Ort vergessen") made the place cell's one-line length its auto column's width, and the
 * beta notice beside it was squeezed into a ~60 px column: the header was 311 px tall at 1024 px in Chromium (213 px on
 * a motorway page at 1100 px), 310 px in the owner's own browser.
 *
 * At 1024, 1100, 1200, 1280 and 1440 px, with and without a kept place, on the home, a place page, a motorway page and
 * the news, the header is its two rows — the brand row and the place cell — and nothing more. Since the 2026-12-06
 * redesign (web#123 § 6) the beta notice is a pill in the brand row (`.beta-pop`), its line in a panel opened by a
 * click: the pill stays one short line inside the brand row, and the opened panel is never squeezed — at least 16rem
 * wide, at most three lines, nothing inside it overflowing, inside the viewport.
 * Chromium (owner 2026-11-06: Chromium first; this fault shows there at 213–311 px).
 *
 * Run in the pinned Linux image (`e2e-arm.sh`); every wait is under the two-second ceiling.
 */
import type { ChildProcess } from "node:child_process";
import { chromium, type Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pathFor } from "../src/site/pages.js";
import { placePath } from "../src/site/places.js";
import { startApiStandIn } from "./api-stand-in.js";
import { startShell } from "./server.js";

const PORT = 8976;
const ID = { IMPRESSUM_NAME: "Fold Probe", IMPRESSUM_STREET: "Probeweg 5", IMPRESSUM_CITY: "00000 Probe", IMPRESSUM_EMAIL: "fold@example.invalid" };
const THIRD_PARTY = /googletagmanager\.com|google-analytics\.com|clarity\.ms/u;
const KEPT = { at: "ags:06611000", how: "manual", label: "Kassel" };
const WIDTHS = [1024, 1100, 1200, 1280, 1440] as const;
const PAGES = [pathFor("start", "de"), placePath("en", "koeln"), "/en/motorway/a5", "/de/autobahn/a7", pathFor("news", "de")] as const;
const MIN_BETA = 16 * 16;

let browser: Browser;
let api: Awaited<ReturnType<typeof startApiStandIn>>;
let shell: ChildProcess;
const base = `http://127.0.0.1:${String(PORT)}`;

beforeAll(async () => {
  api = await startApiStandIn();
  shell = await startShell(PORT, { ...ID, VIAFREI_API_URL: api.url, VF_MOTORWAY_AROUND: "1" });
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
  shell?.kill();
  await api?.close();
});

describe("the compact header keeps the beta notice readable and stays two rows (#1201, the pill since web#123)", () => {
  const measured: Record<string, unknown> = {};
  afterAll(() => console.log(`header 1201: ${JSON.stringify(measured)}`));
  for (const kept of [true, false]) {
    for (const path of PAGES) {
      it(`${path} ${kept ? "with" : "without"} a kept place, ${WIDTHS.join("/")} px`, async () => {
        const bad: string[] = [];
        for (const width of WIDTHS) {
          const ctx = await browser.newContext({ viewport: { width, height: 900 } });
          ctx.setDefaultTimeout(2_000);
          await ctx.route(THIRD_PARTY, (r) => r.fulfill({ status: 204, body: "" }));
          if (kept) await ctx.addInitScript((k) => localStorage.setItem("viafrei.place", JSON.stringify(k)), KEPT);
          const page = await ctx.newPage();
          await page.goto(`${base}${path}`);
          // the island names the kept place in the header (the kept line shown), or the page has none
          if (kept) await page.locator("#place-kept:not([hidden])").first().waitFor({ state: "visible", timeout: 1_500 }).catch(() => undefined);
          const m = await page.evaluate(() => {
            const box = (s: string): DOMRect | null => document.querySelector(s)?.getBoundingClientRect() ?? null;
            const head = box(".site-head");
            const row = box(".site-head > .site-head__row");
            const pill = box(".site-head > .site-head__row .beta-pop__pill");
            const place = box(".site-head > .site-place");
            const pillOver = [...(document.querySelectorAll<HTMLElement>(".site-head .beta-pop__pill *"))].filter((e) => e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0).length;
            const inRow = pill !== null && row !== null && pill.top >= row.top - 1 && pill.bottom <= row.bottom + 1;
            const shown = document.querySelector<HTMLElement>("#place-kept")?.hidden === false;
            const compact = getComputedStyle(document.querySelector(".site-head")!).display === "grid";
            return { compact, shown, head: head?.height ?? 0, row: row?.height ?? 0, pillH: pill?.height ?? 0, inRow, place: place?.height ?? 0, pillOver };
          });
          // the notice's line, opened: the panel the pill opens
          await page.locator(".site-head .beta-pop__toggle").click();
          const p = await page.evaluate(() => {
            const panel = document.querySelector<HTMLElement>(".site-head .beta-pop__panel");
            const text = document.querySelector<HTMLElement>(".site-head .beta-pop .beta__text");
            const r = panel?.getBoundingClientRect();
            const lh = text === null ? 0 : parseFloat(getComputedStyle(text).lineHeight) || 16;
            const over = [...(document.querySelectorAll<HTMLElement>(".site-head .beta-pop__panel *"))].filter((e) => e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0).length;
            return { w: r?.width ?? 0, inView: r !== undefined && r.left >= 0 && r.right <= document.documentElement.clientWidth, lines: text === null ? 0 : Math.round(text.getBoundingClientRect().height / lh), over };
          });
          measured[`${path} ${String(width)} ${kept ? "kept" : "none"}`] = { head: Math.round(m.head), pill: Math.round(m.pillH), panel: Math.round(p.w), lines: p.lines, kept: m.shown };
          await ctx.close();
          expect(m.compact, `${path} at ${String(width)}: the compact header (#1180)`).toBe(true);
          if (kept) expect(m.shown, `${path} at ${String(width)}: the kept place is named in the header`).toBe(true);
          if (!m.inRow) bad.push(`${String(width)}: the beta pill is not inside the brand row`);
          if (m.pillH > 28) bad.push(`${String(width)}: the beta pill is ${String(Math.round(m.pillH))} px tall (one short line, at most 28)`);
          if (m.pillOver > 0) bad.push(`${String(width)}: ${String(m.pillOver)} element(s) of the beta pill overflow`);
          if (p.w < MIN_BETA - 1) bad.push(`${String(width)}: the opened beta notice is ${String(Math.round(p.w))} px wide (at least ${String(MIN_BETA)})`);
          if (p.lines > 3) bad.push(`${String(width)}: the opened beta notice runs to ${String(p.lines)} lines`);
          if (p.over > 0) bad.push(`${String(width)}: ${String(p.over)} element(s) of the opened beta notice overflow (a word broken off)`);
          if (!p.inView) bad.push(`${String(width)}: the opened beta notice runs past the viewport`);
          // two rows: the brand row (the pill inside it), then the place cell and the header's own padding
          const two = m.row + Math.max(m.place, 52) + 12;
          if (m.head > two) bad.push(`${String(width)}: the header is ${String(Math.round(m.head))} px tall, more than its two rows (${String(Math.round(two))})`);
        }
        expect(bad, `${path}: the beta notice keeps its width and the header its two rows`).toEqual([]);
      });
    }
  }
});
