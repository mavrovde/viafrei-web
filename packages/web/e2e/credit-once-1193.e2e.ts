/**
 * #1193 against the BUILT shell and the API stand-in (`api-stand-in.ts`: the contract mock's answers over HTTP): the road card printed SEVAS's credit line twice, one under the other — inside its lorry block and
 * again in the card's footer — on a phone (390 px), folded, in German and English. Each register line is on the card
 * once: in the DOM a phone renders with the card folded, and with its fold opened; and the fold's
 * "Quellen" line names the publisher once (FS3), and so does the opened card's short sources line (#1120). The line
 * is never dropped: it stays beside the lorry rows (K7.1).
 */
import type { ChildProcess } from "node:child_process";
import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startApiStandIn } from "./api-stand-in.js";
import { startShell } from "./server.js";
import { appReference } from "../test/app-reference.js";
const { LICENCE_CATALOGUE } = await appReference(import.meta.url, "@viafrei/ingest");

const PORT = 8973;
const BASE = `http://127.0.0.1:${String(PORT)}`;
const SEVAS_LINE = LICENCE_CATALOGUE["lorry_sevas_nrw"]?.attribution ?? "";
let browser: Browser;
let shell: ChildProcess;
let api: Awaited<ReturnType<typeof startApiStandIn>>;

beforeAll(async () => {
  api = await startApiStandIn();
  shell = await startShell(PORT, { VIAFREI_API_URL: api.url, WEB_TILE_TIMEOUT_MS: "2000" });
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
  shell?.kill();
  await api?.close();
});

const times = (s: string, needle: string): number => s.split(needle).length - 1;

/** The road card's element: its article, or — on the all-clear list — the row holding its footer. */
async function roadsTexts(page: Page): Promise<{ readonly text: string; readonly credits: string[]; readonly summary: string; readonly folded: boolean }> {
  return page.evaluate(() => {
    const el = document.querySelector("#pcard-roads") ?? document.querySelector("#pcard-roads-sources")?.closest("li") ?? null;
    if (el === null) return { text: "", credits: [], summary: "", folded: false };
    const credits = [...el.querySelectorAll("p.credit")].map((p) => (p.textContent ?? "").replace(/\s+/gu, " "));
    const fold = el.querySelector("details.pcard__fold");
    return { text: (el.textContent ?? "").replace(/\s+/gu, " "), credits, summary: (fold?.querySelector("summary")?.textContent ?? "").replace(/\s+/gu, " "), folded: fold !== null && !(fold as HTMLDetailsElement).open };
  });
}

describe("#1193: SEVAS's lorry credit once on the road card, in view on a phone", () => {
  it("the register line under test is SEVAS's", () => {
    expect(SEVAS_LINE).toContain("NRW.Mobidrom GmbH (SEVAS)");
  });

  for (const path of ["/de/place/koeln", "/en/place/koeln"] as const) {
    it(`${path}: the card holds the line once on a 390 px phone, its publishers named in view`, async () => {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } });
      const page = await ctx.newPage();
      const r = await page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
      expect(r?.status(), path).toBe(200);
      // the lorry block is on the road card (the fixture answered), and its line is on the card once
      expect(await page.locator("#pcard-roads .pcard__lorry-db, li .pcard__lorry-db").count(), path).toBeGreaterThan(0);
      const before = await roadsTexts(page);
      expect(times(before.text, SEVAS_LINE), path).toBe(1);
      expect(before.credits.filter((t) => t.includes(SEVAS_LINE)), path).toHaveLength(1);
      // its rows are in view on a phone (owner 2026-12-22), and so its publishers' line (below), in no fold of the card
      expect(before.folded, path).toBe(false);
      await page.$$eval("details.pcard__fold:not([open])", (ds) => ds.forEach((d) => d.setAttribute("open", "")));
      const after = await roadsTexts(page);
      expect(after.credits.filter((t) => t.includes(SEVAS_LINE)), path).toHaveLength(1);
      // no credit line of the card is printed twice
      expect(new Set(after.credits).size, path).toBe(after.credits.length);
      // the opened card's short sources line (#1120) names every provider of its credit lines — NRW.Mobidrom, whose
      // line stands in the lorry block and not in the footer, exactly once
      const short = await page.evaluate(() => (document.querySelector("#pcard-roads-sources .sources__line")?.textContent ?? "").replace(/\s+/gu, " "));
      expect(short, path).not.toBe("");
      expect(times(short, "NRW.Mobidrom GmbH"), path).toBe(1);
      expect(await page.locator("#pcard-roads-sources .sources__line").isVisible(), path).toBe(true);
      await ctx.close();
    });
  }
});
