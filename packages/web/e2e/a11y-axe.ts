/**
 * The axe half of the accessibility suite (#381 item 6), cut into AXE_PARTS files (`a11y-axe-<k>.e2e.ts`) so no one
 * file holds most of the browser run: it was 960 of a11y.e2e.ts's 1014 s in release run 47804545479, and a file is
 * the unit a shard takes. Part k audits the pages of the map at the positions p with p mod AXE_PARTS = k − 1, in
 * light and dark; together the parts audit every page in both schemes (`axePaths`, judged in test/shard-plan.test.ts).
 * Against the BUILT shell with tiles from the API stand-in: axe-core (WCAG 2.0/2.1/2.2 A and AA) reports zero
 * `serious` or `critical` violations. A part that audited no page is a failure, not a pass (§5b).
 *
 * Before a release WEB_AUDIT_PAGES chooses (scripts/changed-pages.ts): the kinds of pages, or `all`, each once, in German,
 * and all in part 1. Without it, as every night, the parts audit every page in every language.
 */
import type { ChildProcess } from "node:child_process";
import { AxeBuilder } from "@axe-core/playwright";
import type { NodeResult, Result } from "axe-core";
import { chromium, type Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LIVE_LANGS, PAGES, pathFor } from "../src/site/pages.js";
import { HOME_REFRESH_CONTENT, homeReload } from "../src/lib/auto-reload.js";
import { startShell } from "./server.js";
import { startApiStandIn } from "./api-stand-in.js";

/** How many files the axe audit is cut into. */
export const AXE_PARTS = 4;

/** One address of each page of the map that is chosen. */
const a11yPathsOf = (pages: string): readonly string[] => PAGES.filter((p) => pages === "all" || pages.split(",").includes(p.id)).map((p) => pathFor(p.id, "de"));

/** Every page of the map in every live language, in the map's order. */
export const a11yPaths = (): readonly string[] => PAGES.flatMap((p) => LIVE_LANGS.map((l) => pathFor(p.id, l)));

/** Part `part` (1 … AXE_PARTS) of the pages: those at the positions p with p mod AXE_PARTS = part − 1. */
export const axePaths = (part: number, chosen: string | undefined = process.env["WEB_AUDIT_PAGES"]): readonly string[] =>
  chosen === undefined ? a11yPaths().filter((_, p) => p % AXE_PARTS === part - 1) : part === 1 ? a11yPathsOf(chosen) : [];

/** The axe audit of one part, on its own shell at `port`. */
export function axeSuite(part: number, port: number): void {
  let shell: ChildProcess;
  let stub: Awaited<ReturnType<typeof startApiStandIn>>;
  let browser: Browser;
  const audited: string[] = [];
  const paths = axePaths(part);

  beforeAll(async () => {
    stub = await startApiStandIn();
    shell = await startShell(port, {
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

  describe(`axe: zero serious or critical violations (#381), part ${String(part)} of ${String(AXE_PARTS)}`, () => {
    for (const scheme of ["light", "dark"] as const) {
      for (const path of paths) {
        it(`${path} (${scheme})`, async () => {
          const ctx = await browser.newContext({ viewport: { width: 390, height: 900 }, colorScheme: scheme });
          const page = await ctx.newPage();
          await page.goto(`http://127.0.0.1:${String(port)}${path}`, { waitUntil: "networkidle" });
          const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
          // No exception any more: the home's 20-minute reload (owner 2026-10-03, D3 amended) is a script
          // (`lib/auto-reload.ts`) and its meta refresh stands only inside <noscript>, which a browser running
          // scripts never parses — so `meta-refresh` is judged on the home like everywhere. The home still reloads.
          const home = LIVE_LANGS.some((l) => path === pathFor("start", l));
          // `$` and not `getAttribute(selector)`: the latter WAITS up to 30 s for an absent element (measured: 98 × 30 s).
          expect(await page.$('meta[http-equiv="refresh"]'), path).toBeNull();
          if (home) expect(homeReload(await page.content()), `${path}: the reload is gone`).toEqual({ noscript: HOME_REFRESH_CONTENT, script: true });
          const bad = r.violations
            .filter((v: Result) => v.impact === "serious" || v.impact === "critical")
            .map((v: Result) => `${v.id} (${v.impact}): ${v.nodes.map((n: NodeResult) => n.target.join(" ")).slice(0, 3).join(" | ")}`);
          expect(bad, path).toEqual([]);
          audited.push(`${path}:${scheme}`);
          await ctx.close();
        });
      }
    }
    it("audited every page of its part in both schemes — not nothing", () => {
      expect(audited).toHaveLength(paths.length * 2);
      // a release's choice may hold no page of the map (a station's page alone)
      if (process.env["WEB_AUDIT_PAGES"] === undefined) expect(audited.length).toBeGreaterThanOrEqual(8);
    });
  });
}
