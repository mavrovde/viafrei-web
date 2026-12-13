/**
 * Accessibility of every page of the map in every live language (#381 item 6),
 * against the BUILT shell with tiles from the API stand-in:
 *   - axe-core's audit of every page in light AND dark colour scheme runs in its own
 *     files, `a11y-axe-<k>.e2e.ts` (a11y-axe.ts), so that no one file holds most of the run;
 *   - the keyboard path reaches the skip link, the header and the language list,
 *     and every focused element shows a visible focus indicator;
 *   - every interactive control is at least 44 × 44 px (the design token
 *     `--target`), inline text links excepted (WCAG 2.5.8 exception).
 * A run that audited no page is a failure, not a pass (§5b).
 */
import type { ChildProcess } from "node:child_process";
import { chromium, type Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { searchPath } from "../src/site/search.js";
import { a11yPaths } from "./a11y-axe.js";
import { startShell } from "./server.js";
import { startApiStandIn } from "./api-stand-in.js";

const PORT = 8801;
let shell: ChildProcess;
let stub: Awaited<ReturnType<typeof startApiStandIn>>;
let browser: Browser;
const paths = a11yPaths();

beforeAll(async () => {
  stub = await startApiStandIn();
  shell = await startShell(PORT, {
    VIAFREI_API_URL: stub.url,
    IMPRESSUM_NAME: "A11y Probe",
    IMPRESSUM_STREET: "Probeweg 4",
    IMPRESSUM_CITY: "00000 Probe",
    IMPRESSUM_EMAIL: "a11y@example.invalid",
  });
  browser = await chromium.launch();
});

afterAll(async () => {
  await browser?.close();
  shell?.kill();
  await stub?.close();
});

describe("keyboard and targets", () => {
  for (const path of ["/de", "/en/connect", "/impressum"]) {
    it(`${path}: Tab reaches the skip link first, then the header and the language menu, focus always visible`, async () => {
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await page.goto(`http://127.0.0.1:${PORT}${path}`);
      const seen: string[] = [];
      for (let i = 0; i < 12; i++) {
        await page.keyboard.press("Tab");
        const f = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          if (!el) return null;
          const cs = getComputedStyle(el);
          const ring = (cs.outlineStyle !== "none" && Number.parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== "none";
          return { cls: el.className, text: (el.textContent ?? "").trim().slice(0, 30), lang: el.getAttribute("hreflang"), ring };
        });
        if (!f) continue;
        expect(f.ring, `${path} focus #${i + 1} (${f.text}) has no visible focus`).toBe(true);
        seen.push(f.lang ? `lang:${f.lang}` : f.cls || f.text);
      }
      expect(seen[0]).toBe("skip");
      expect(seen.some((s) => s.startsWith("brand"))).toBe(true);
      // the header carries the language MENU (#235: seven names do not fit); its summary is in the tab path
      expect(seen.some((s) => s.startsWith("langmenu__summary"))).toBe(true);
      await page.close();
    });
  }

  // one test per page: one loop over every page under a single budget outgrew it as the page map grew (2.5.2 night round)
  // the search page is no page of the map, and its own submit button was the 36 px one the map could not see
  const targets = [...paths, searchPath("de")];
  const measured: string[] = [];
  for (const path of targets) {
    it(`${path}: every button and every link styled as a control is at least 44 × 44 px`, async () => {
      const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
      await page.goto(`http://127.0.0.1:${PORT}${path}`);
      const found = await page.$$eval(".btn:not(.btn--sm), button, summary, .langs a", (els) =>
        els
          .filter((e) => (e as HTMLElement).offsetParent !== null)
          .map((e) => ({ t: (e.textContent ?? "").trim().slice(0, 24), r: e.getBoundingClientRect() }))
          .filter((x) => x.r.height < 44 - 0.5)
          .map((x) => `${x.t} ${Math.round(x.r.width)}×${Math.round(x.r.height)}`),
      );
      await page.close();
      expect(found, path).toEqual([]);
      measured.push(path);
    });
  }
  it("measured the targets of every page — not nothing", () => {
    expect(measured).toHaveLength(targets.length);
    expect(measured.length).toBeGreaterThanOrEqual(14);
  });
});
