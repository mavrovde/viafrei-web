/** A link is as tall as a finger by its padding, never by the height of its lines: a long one breaks, and its lines then stood a target apart (a credit on the Land index, viafrei-web#358). */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const STYLES = new URL("../src/styles/", import.meta.url);
const sheets = readdirSync(STYLES, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".css"));
const read = (file: string): string => readFileSync(new URL(file, STYLES), "utf8");

describe("the height of a link", () => {
  it("no stylesheet makes a line as tall as a tap target", () => {
    expect(sheets.length).toBeGreaterThan(10);
    expect(sheets.filter((f) => /line-height:\s*(?:var\(--target\)|44px)/u.test(read(f)))).toEqual([]);
  });
  it("a page's rule for all its links leaves the credits as the site writes them", () => {
    for (const [file, page] of [["state-page.css", ":is(.statepage, .stateindex)"], ["energy-page.css", ".energypage"]] as const) expect(read(file)).toContain(`${page} a:not(:where(.credit a, .sources__line a)) {`);
  });
});
