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
    // after the H1 (and since when its object is not reported, where that is so), the first block and the lead, so they stay neighbours (seo-241: `</h1>`, `#page-first`, the intro)
    expect(head).toMatch(/<\/h1>\}\n\s*\{last !== undefined && <p class="lead" id="last-reported">[^\n]*<\/p>\}\n\s*\{first !== null && <div class="pagefirst" id="page-first" set:html=\{first\} \/>\}\n\s*<slot \/>\n\s*\{island !== null && <script is:inline set:html=\{island\} \/>\}\n\s*<SheetLink href=\{sheet\} \/>\n<Fragment set:html=\{close\} \/>/);
    expect(src("components/Hero.astro")).toMatch(/hero__pitch[^\n]*\n\s*<\/div>\n\s*\{island !== null && <script is:inline set:html=\{island\} \/>\}/);
    expect(src("layouts/Base.astro")).toMatch(/<slot \/>\n\s*<HeaderIslandRest \/>\n[^\n]*\n\s*<Fragment set:html=\{pageCreditsSlot\([^\n]*\)\} \/>\n\s*<\/main>/);
  });

  it("the whole sheet: taken once, after a streamed page's head; a page written whole keeps it at the body's end", () => {
    const locals: { sheet?: string | null; sheetLate?: boolean } = {};
    leaveSheet(locals, "/_a/site.css");
    expect(locals.sheetLate).toBe(false);
    expect(takeSheet(locals)).toBe("/_a/site.css");
    expect(takeSheet(locals)).toBeNull();
    // a lab page type's: fetched after the first paint (`SheetLink`, `lib/late-sheet.ts`)
    leaveSheet(locals, "/_a/site.css", true);
    expect(locals.sheetLate).toBe(true);
    // the road page is written whole: its lead (the LCP) paints on the inline rules, not behind the sheet
    expect(src("layouts/RoadPage.astro")).toMatch(/<PageHead [^>]*sheet=\{false\}/);
    expect(src("components/PageHead.astro")).toMatch(/const sheet = linkSheet \? takeSheet\(Astro\.locals\) : null;/);
    expect(src("layouts/Base.astro")).toMatch(/\{!late && <SheetRest \/>\}\n\s*<\/body>/);
    // a lab page type's page written whole holds back its footer, not its main, until the sheet has come
    expect(src("layouts/Base.astro")).toMatch(/<\/main>\n(?:\s*\{\/\*[^]*?\*\/\}\n)?\s*\{late && <SheetRest \/>\}\n(?:\s*\{\/\*[^]*?\*\/\}\n)?\s*<Footer /);
    // the station's live board (its largest first-screen block) paints before it: the sheet follows the board, written
    // by its cards (`StationMain`), which take it before they wait for their read, ahead of the footer's `SheetRest`
    expect(src("layouts/StationPage.astro")).toMatch(/<PageHead [^>]*sheet=\{false\}[^\n]*\n\s*<StationMain [^\n]*\/>\n\s*<\/div>/);
    expect(src("layouts/StationPage.astro")).not.toContain("SheetRest");
    expect(src("components/StationMain.astro")).toMatch(/const sheet = takeSheet\(Astro\.locals\);\nconst read = await Astro\.props\.from;/);
    expect(src("components/StationMain.astro")).toContain("set:html={held ?? cards}");
    expect(src("components/StationMain.astro")).toContain("{held === null && <SheetLink href={sheet} />}");
    expect(src("layouts/StationPage.astro")).toMatch(/<Base [^>]*firstScreen="station"/);
  });
});
