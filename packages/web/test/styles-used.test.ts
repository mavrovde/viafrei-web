/**
 * Every class the stylesheets name is written by the site's code, whole or put together with a value
 * (`pcard--${state}`, `${cls}-name`). A style nobody writes is weight on every page.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const PACKAGES = join(import.meta.dirname, "../..");
const read = (dir: string, ext: RegExp): string => readdirSync(join(PACKAGES, dir), { recursive: true, encoding: "utf8" }).filter((f) => ext.test(f)).map((f) => readFileSync(join(PACKAGES, dir, f), "utf8")).join("\n");
/** Classes no file writes, and why the style stays. */
const ELSEWHERE: Readonly<Record<string, string>> = {
  mwc: "the pill of the home's motorway chips, which write `mwk` in its place: which of the two is right is open",
};

const css = (read("web/src", /\.css$/u) + read("design/src", /\.css$/u)).replace(/\/\*[\s\S]*?\*\/|url\([^)]*\)/gu, "");
const code = read("web/src", /\.(?:ts|astro)$/u) + read("design/src", /\.ts$/u);
const written = new Set(code.match(/[\w-]+/gu));
/** What stands before a value put into a name: `pcard--${…}`, `"since--" + …`. */
const prefixes = new Set([...code.matchAll(/([\w-]*[-_])(?:\$\{|["'`] ?\+)/gu)].map((m) => m[1] ?? "").filter((p) => p.length > 2));
/** What follows a value that is a class itself: `${cls}-name`. */
const suffixes = [...new Set([...code.matchAll(/\}([-_]{1,2}[a-z][\w-]*)/gu)].map((m) => m[1] ?? ""))];
const isWritten = (c: string): boolean => written.has(c) || [...prefixes].some((p) => c.startsWith(p)) || suffixes.some((x) => c.endsWith(x) && written.has(c.slice(0, -x.length)));

describe("the stylesheets", () => {
  it("every class is written by the code", () => {
    const classes = [...new Set([...css.matchAll(/\.(-?[a-z_][\w-]*)/giu)].map((m) => m[1] ?? ""))].sort((a, b) => a.localeCompare(b));
    expect(classes.length).toBeGreaterThan(800);
    const unwritten = classes.filter((c) => !isWritten(c) && ELSEWHERE[c] === undefined);
    expect(unwritten, "delete the style").toEqual([]);
  });
});
