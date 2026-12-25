/**
 * Every class the stylesheets name is written by the site's code, whole or put together with a value. A style nobody
 * writes is weight on every page. A name put together counts by what is fixed in it: `pcard--${state}`, `${cls}-name`.
 * A short start (`am-${kind}`) would let every class through that begins so; `STARTS` names those and their values.
 *
 * What this does not see: the values after `--`. `pcard--gone` passes because the code writes `pcard--${state}`,
 * whether or not a state is called `gone`.
 */
import { RENDERED_STATES } from "@viafrei/design";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import de from "../src/blocks/copy/de.json" with { type: "json" };

const PACKAGES = join(import.meta.dirname, "../..");
/** The files of a folder as one text, their comments left out: a class a comment names is not written. */
const read = (dir: string, ext: RegExp): string =>
  readdirSync(join(PACKAGES, dir), { recursive: true, encoding: "utf8" })
    .filter((f) => ext.test(f))
    .map((f) => readFileSync(join(PACKAGES, dir, f), "utf8").replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|^\s*\/\/.*$/gmu, ""))
    .join("\n");
const amenities = Object.keys(de.mw.amenity.words).map((k) => k.replaceAll("_", "-"));
/** The short starts of a class and what the code puts behind them. */
const STARTS: Readonly<Record<string, readonly string[]>> = {
  "am-": amenities, // an amenity of a parking place, the card's filter reads it
  "nb-": amenities, // an amenity beside the parking place
  "is-": RENDERED_STATES, // a tile's state
};

const sheets = read("web/src", /\.css$/u) + read("design/src", /\.css$/u);
const css = sheets.replace(/url\([^)]*\)/gu, "");
const code = read("web/src", /\.(?:ts|astro)$/u) + read("design/src", /\.ts$/u);
const written = new Set(code.match(/[\w-]+/gu));
for (const [start, values] of Object.entries(STARTS)) for (const v of values) written.add(start + v);
/** What stands before a value: `pcard--${…}`, `"since--" + …`. */
const prefixes = [...new Set([...code.matchAll(/([a-z][\w-]*--)(?:\$\{|["'`] ?\+)/gu)].map((m) => m[1] ?? ""))];
/** What follows a value that is a class itself: `${cls}-name`. */
const suffixes = [...new Set([...code.matchAll(/\}([-_]{1,2}[a-z][\w-]*)/gu)].map((m) => m[1] ?? ""))];
const isWritten = (c: string): boolean => written.has(c) || prefixes.some((p) => c.startsWith(p)) || suffixes.some((x) => c.endsWith(x) && written.has(c.slice(0, -x.length)));

describe("the stylesheets", () => {
  const classes = [...new Set([...css.matchAll(/\.(-?[a-z_][\w-]*)/giu)].map((m) => m[1] ?? ""))].sort((a, b) => a.localeCompare(b));

  it("every class is written by the code", () => {
    expect(classes.length).toBeGreaterThan(800);
    const unwritten = classes.filter((c) => !isWritten(c));
    expect(unwritten, "delete the style").toEqual([]);
  });
  it("a pattern a style paints with is drawn by the code: a missing one paints nothing", () => {
    const painted = [...new Set([...sheets.matchAll(/url\(#([\w-]+)\)/gu)].map((m) => m[1] ?? ""))];
    expect(painted.filter((id) => !code.includes(`id="${id}"`))).toEqual([]);
  });
  it("a class that only begins like a written one is refused", () => {
    expect(["mw-nobody", "am-nobody", "nb-nobody", "is-nobody", "mwc-nobody"].filter(isWritten)).toEqual([]);
    expect(["am-accessible-toilet", "is-empty", "pcard--attention", "fuel__station-name"].filter((c) => !isWritten(c))).toEqual([]);
  });
});
