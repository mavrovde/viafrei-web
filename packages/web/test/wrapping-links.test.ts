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
    for (const [file, page] of [["state-page.css", ":is(.statepage, .stateindex)"], ["energy-page.css", ".energypage"]] as const) expect(read(file)).toContain(`${page} a:not(:where(.credit a, .sources__line a, .tile__licence a)) {`);
  });
  it("in a row of text the link's height is the row's padding, never the distance of its lines", () => {
    // each of these stands alone in its row, or in a line of links
    const ALONE = [".stpage__jump a", ".stpage-list a", ".stlive__reset", ".stlive__all a, .stlive__back a"];
    const tall = sheets.flatMap((f) => [...read(f).matchAll(/^([^{}\n]+) \{ display: inline-block; min-height: var\(--target\); padding-block: calc\(\(var\(--target\) - 1lh\) \/ 2\); \}\n([\s\S]{0,700})/gmu)].map((m) => ({ f, rule: m[1]!, next: m[2]! })));
    expect(tall.length).toBeGreaterThan(ALONE.length);
    const open = tall.filter((x) => !ALONE.includes(x.rule) && !/:has\(> a:only-of-type\) \{ padding-block: calc\(\(var\(--target\) - 1lh\) \/ 2\); \}\n[^\n]+ > a:only-of-type \{ margin-block: calc\(\(1lh - var\(--target\)\) \/ 2\); \}/u.test(x.next));
    expect(open.map((x) => `${x.f}: ${x.rule}`)).toEqual([]);
  });
  it("the sentence on our own figures' licence is written as the credits beside it", () => {
    expect(read("site/base.css")).toContain(".credit, .tile__licence { margin: 0; font-size: var(--fs-0); color: var(--fg-muted);");
  });
});
