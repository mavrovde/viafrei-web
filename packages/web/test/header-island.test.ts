/**
 * The header's location island is written after the page's H1 (`lib/header-island.ts`): the header leaves it, the first
 * `PageHead`/`Hero` takes it, the end of `<main>` takes what is left — once, never two islands.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { leaveHeaderIsland, leaveSheet, takeHeaderIsland, takeSheet } from "../src/lib/header-island.js";

const src = (f: string): string => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");

describe("lib/header-island: the header's island after the H1, taken once", () => {
  it("the first taker gets it, every later one nothing", () => {
    const locals: { headerIsland?: string | null } = {};
    expect(takeHeaderIsland(locals)).toBeNull();
    leaveHeaderIsland(locals, "island()");
    expect(takeHeaderIsland(locals)).toBe("island()");
    expect(takeHeaderIsland(locals)).toBeNull();
  });

  it("the header leaves it and writes no island of its own; PageHead writes it after its H1, first block and lead; main's end takes the rest", () => {
    const header = src("components/Header.astro");
    expect(header).toContain("leaveHeaderIsland(Astro.locals, ownIsland);");
    expect(header).not.toMatch(/set:html=\{ownIsland\}/);
    const head = src("components/PageHead.astro");
    // after the H1, the first block and the lead, so they stay neighbours (seo-241: `</h1>`, `#page-first`, the intro)
    expect(head).toMatch(/<\/h1>\}\n\s*\{first !== null && <div class="pagefirst" id="page-first" set:html=\{first\} \/>\}\n\s*<slot \/>\n\s*\{island !== null && <script is:inline set:html=\{island\} \/>\}\n\s*\{sheet !== null && <link rel="stylesheet" href=\{sheet\} \/>\}\n<Fragment set:html=\{close\} \/>/);
    expect(src("components/Hero.astro")).toMatch(/hero__pitch[^\n]*\n\s*<\/div>\n\s*\{island !== null && <script is:inline set:html=\{island\} \/>\}/);
    expect(src("layouts/Base.astro")).toMatch(/<slot \/>\n\s*<HeaderIslandRest \/>\n\s*<\/main>/);
  });

  it("the whole sheet: taken once, after a streamed page's head; a page written whole keeps it at the body's end", () => {
    const locals: { sheet?: string | null } = {};
    leaveSheet(locals, "/_a/site.css");
    expect(takeSheet(locals)).toBe("/_a/site.css");
    expect(takeSheet(locals)).toBeNull();
    // the road page is written whole: its lead (the LCP) paints on the inline rules, not behind the sheet
    expect(src("layouts/RoadPage.astro")).toMatch(/<PageHead [^>]*sheet=\{false\}/);
    expect(src("components/PageHead.astro")).toMatch(/const sheet = linkSheet \? takeSheet\(Astro\.locals\) : null;/);
    expect(src("layouts/Base.astro")).toMatch(/<SheetRest \/>\n\s*<\/body>/);
    // the station's own cards (its largest first-screen block) paint before it: the sheet follows them
    expect(src("layouts/StationPage.astro")).toMatch(/<PageHead [^>]*sheet=\{false\}[^\n]*\n\s*<StationMain [^\n]*\/>\n\s*<SheetRest \/>/);
    expect(src("layouts/StationPage.astro")).toMatch(/<Base [^>]*firstCss=\{STATION_FIRST_SCREEN_CSS\}/);
  });
});
