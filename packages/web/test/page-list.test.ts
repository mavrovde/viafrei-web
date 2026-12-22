/** The browser suites' page list names every page file of the site (owner 2026-12-22: "on every page type"). */
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { PAGE_TYPES, TEXT_PAGES } from "../e2e/page-list.js";

describe("the page list of the browser suites", () => {
  it("names every page file under src/pages/[lang], and no file that is gone", () => {
    const files = readdirSync(fileURLToPath(new URL("../src/pages/[lang]", import.meta.url)), { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".astro"));
    expect(files.length).toBeGreaterThan(20);
    expect([...new Set([...PAGE_TYPES.map((p) => p.file), ...TEXT_PAGES])].sort()).toEqual(files.sort());
  });
});
