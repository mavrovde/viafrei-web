/**
 * The header's location island is written after the page's H1 (`lib/header-island.ts`): the header leaves it, the first
 * `PageHead`/`Hero` takes it, the end of `<main>` takes what is left — once, never two islands.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { leaveHeaderIsland, takeHeaderIsland } from "../src/lib/header-island.js";

const src = (f: string): string => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");

describe("lib/header-island: the header's island after the H1, taken once", () => {
  it("the first taker gets it, every later one nothing", () => {
    const locals: { headerIsland?: string | null } = {};
    expect(takeHeaderIsland(locals)).toBeNull();
    leaveHeaderIsland(locals, "island()");
    expect(takeHeaderIsland(locals)).toBe("island()");
    expect(takeHeaderIsland(locals)).toBeNull();
  });

  it("the header leaves it and writes no island of its own; PageHead writes it right after its H1; main's end takes the rest", () => {
    const header = src("components/Header.astro");
    expect(header).toContain("leaveHeaderIsland(Astro.locals, ownIsland);");
    expect(header).not.toMatch(/set:html=\{ownIsland\}/);
    const head = src("components/PageHead.astro");
    expect(head).toMatch(/<h1 id=\{h1Id\} translate="no">\{h1\}<\/h1>\}\n\s*\{island !== null && <script is:inline set:html=\{island\} \/>\}/);
    expect(src("components/Hero.astro")).toMatch(/hero__pitch[^\n]*\n\s*<\/div>\n\s*\{island !== null && <script is:inline set:html=\{island\} \/>\}/);
    expect(src("layouts/Base.astro")).toMatch(/<slot \/>\n\s*<HeaderIslandRest \/>\n\s*<\/main>/);
  });
});
