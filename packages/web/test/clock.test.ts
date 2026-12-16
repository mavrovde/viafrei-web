/**
 * 2.6.60 cut: the test build's frozen server clock (`src/site/clock.ts`). The visual gate froze only the browser,
 * so the connect shots changed on the day the Kiel card's stated end passed. The server now renders at the
 * browser's instant, in a test build only.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { FROZEN_NOW_ENV, siteNow, testClockBuilt } from "../src/site/clock.js";
import { KIEL_CARD_EXPIRES, connectExamples } from "../src/site/live-examples.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..", "..");
const g = globalThis as { __VF_TEST_CLOCK__?: boolean };
/** Before the Kiel card's stated end: the fixture's instant, the visual gate's FROZEN_AT. */
const BEFORE = "2026-10-03T08:00:00.000Z";
const AFTER = new Date(KIEL_CARD_EXPIRES.getTime() + 60_000);
const keys = (now: Date): string[] => connectExamples(now).map((e) => e.key);

afterEach(() => {
  delete g.__VF_TEST_CLOCK__;
});

describe("a build without the seam (the image's)", () => {
  it("never reads the frozen instant", () => {
    expect(testClockBuilt()).toBe(false);
    const t0 = Date.now();
    const now = siteNow({ [FROZEN_NOW_ENV]: BEFORE }).getTime();
    expect(now).toBeGreaterThanOrEqual(t0);
    expect(now).toBeLessThanOrEqual(Date.now());
  });
});

describe("a test build (VF_TEST_BUILD=1)", () => {
  it("renders at the frozen instant, so a card past its end on the calendar stays", () => {
    g.__VF_TEST_CLOCK__ = true;
    expect(testClockBuilt()).toBe(true);
    expect(siteNow({ [FROZEN_NOW_ENV]: BEFORE }).toISOString()).toBe(BEFORE);
    expect(keys(siteNow({ [FROZEN_NOW_ENV]: BEFORE }))).toContain("kiel");
    // the same build after the card's end: the card is gone, so the instant (not the build) decides
    expect(keys(siteNow({ [FROZEN_NOW_ENV]: AFTER.toISOString() }))).not.toContain("kiel");
  });

  it("uses the real clock without the variable, and refuses an unreadable one", () => {
    g.__VF_TEST_CLOCK__ = true;
    const t0 = Date.now();
    expect(siteNow({}).getTime()).toBeGreaterThanOrEqual(t0);
    expect(() => siteNow({ [FROZEN_NOW_ENV]: "soon" })).toThrow(/not an instant/);
  });
});

describe("the wiring", () => {
  const read = (p: string): string => readFileSync(join(ROOT, p), "utf8");
  it("the image never builds the seam in; the root web:build does; the bundler defines it from the flag", () => {
    expect(read("Dockerfile")).not.toMatch(/VF_TEST_BUILD/);
    expect(read("Dockerfile")).toMatch(/npm run build -w @viafrei\/web/);
    const scripts = (JSON.parse(read("package.json")) as { scripts: Record<string, string> }).scripts;
    expect(scripts["web:build"]).toBe("VF_TEST_BUILD=1 npm run build -w @viafrei/web");
    expect(read("packages/web/astro.config.mjs")).toContain(`define: { __VF_TEST_CLOCK__: JSON.stringify(process.env["VF_TEST_BUILD"] === "1") }`);
  });

  it("the connect page renders at siteNow(); the visual gate gives both shells the browser's instant and checks the cards", () => {
    expect(read("packages/web/src/layouts/ConnectPage.astro")).toContain("connectExamples(siteNow())");
    const visual = read("packages/web/scripts/visual.ts");
    expect(visual.match(/startShell\(1899[01], \{ VF_FROZEN_NOW: frozen,/g)).toHaveLength(2);
    expect(visual).toContain("const frozen = FROZEN_AT.toISOString();");
    expect(visual).toContain("const cardsWant = connectExamples(FROZEN_AT)");
  });

  it("the News page judges its long closures in force at siteNow(), so the frozen shell lists the world's closures", () => {
    expect(read("packages/web/src/components/NewsTraffic.astro")).toMatch(/newsTrafficFromApi\(lang, \{[^}]*now: \(\) => siteNow\(\) \}\)/u);
  });
});
