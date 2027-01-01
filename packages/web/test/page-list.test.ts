/** The browser suites' page list names every page file of the site (owner 2026-12-22: "on every page type"). */
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { PAGE_TYPES, TEXT_PAGES } from "../e2e/page-list.js";
import TABLE from "../e2e/pages-tested.json" with { type: "json" };
import { PAGES } from "../src/site/pages.js";

describe("the page list of the browser suites", () => {
  it("names every page file under src/pages/[lang], and no file that is gone", () => {
    const files = readdirSync(fileURLToPath(new URL("../src/pages/[lang]", import.meta.url)), { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".astro"));
    expect(files.length).toBeGreaterThan(20);
    expect([...new Set([...PAGE_TYPES.map((p) => p.file), ...TEXT_PAGES])].sort()).toEqual(files.sort());
    // the kinds of pages a release chooses from (scripts/changed-pages.ts): each page file is one, and a page of the map has its name
    expect(Object.values(TABLE.pages).sort()).toEqual(files.sort());
    for (const p of PAGES) expect(Object.keys(TABLE.pages), p.id).toContain(p.id);
  });

  it("the table of what each browser file tests names every file, kinds that exist, and the page a file opens", () => {
    const dir = new URL("../e2e/", import.meta.url);
    const files = readdirSync(dir).filter((f) => f.endsWith(".e2e.ts")).map((f) => f.slice(0, -".e2e.ts".length));
    const tests = TABLE.tests as Readonly<Record<string, readonly string[] | "site">>;
    expect(Object.keys(tests).sort()).toEqual(files.sort());
    for (const f of TABLE.small) expect(files, "the small set").toContain(f);
    // a file for "site" that the small set leaves out runs at night alone (the language check did, and nobody saw it): the table says so
    expect(Object.keys(TABLE.night).sort(), "the files no release runs").toEqual(Object.keys(tests).filter((f) => tests[f] === "site" && !TABLE.small.includes(f)).sort());
    // what a file asks for by the site's own path makers, it opens or links to; one test more is no harm
    const opens = [[/\bmotorwayPath\(/u, "motorway"], [/\bstationPath\(/u, "station"], [/\bplacePath\(/u, "place"], [/\broadPath\(/u, "road"], [/\btownEnergyPath\(/u, "town-fuel"]] as const;
    for (const [f, kinds] of Object.entries(tests)) {
      if (kinds === "site") continue;
      expect(kinds.length, f).toBeGreaterThan(0);
      for (const k of kinds) expect(Object.keys(TABLE.pages), f).toContain(k);
      const text = readFileSync(new URL(`${f}.e2e.ts`, dir), "utf8");
      const asked = opens.filter(([re]) => re.test(text)).map(([, k]) => k as string);
      if (/\bPAGES\b.*from "..\/src\/site\/pages.js"/u.test(text)) asked.push(...PAGES.map((p) => p.id));
      const named = [...text.matchAll(/\bpathFor\("([a-z0-9]+)"/gu)].map((m) => m[1] ?? "");
      for (const k of new Set([...asked, ...named])) expect(kinds, `${f} opens ${k}: name it in e2e/pages-tested.json`).toContain(k);
    }
  });
});
