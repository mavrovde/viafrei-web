/**
 * A source file holds one thing and is read whole: at most `MAX_LINES` lines. A longer one is split by what it is
 * about, as `styles/site.css` was. The words of the pages and the recorded answers are JSON, and are not counted.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const MAX_LINES = 500;
const PACKAGES = join(import.meta.dirname, "../..");
const CODE = /\.(?:ts|mjs|js|astro|svelte|css)$/u;

const linesOf = (text: string): number => text.replace(/\n$/u, "").split("\n").length;
/** The files longer than `MAX_LINES`, each with its length. */
const tooLong = (files: readonly (readonly [string, string])[]): string[] => files.filter(([, text]) => linesOf(text) > MAX_LINES).map(([f, text]) => `${f}: ${String(linesOf(text))}`);

const sources = ["web/src", "design/src"].flatMap((dir) =>
  readdirSync(join(PACKAGES, dir), { recursive: true, encoding: "utf8" })
    .filter((f) => CODE.test(f))
    .map((f) => [`${dir}/${f}`, readFileSync(join(PACKAGES, dir, f), "utf8")] as const),
);

describe("the length of a source file", () => {
  it(`is at most ${String(MAX_LINES)} lines`, () => {
    expect(sources.length).toBeGreaterThan(500);
    for (const ending of [".ts", ".astro", ".css"]) expect(sources.some(([f]) => f.endsWith(ending)), ending).toBe(true);
    expect(tooLong(sources), "split it by what it is about").toEqual([]);
  });

  it("is judged by its lines: the last one allowed passes, one more is named", () => {
    const text = (n: number): string => "x\n".repeat(n);
    expect(tooLong([["a.ts", text(MAX_LINES)], ["b.ts", text(MAX_LINES + 1)], ["c.ts", `${text(MAX_LINES)}x`]])).toEqual(["b.ts: 501", "c.ts: 501"]);
  });
});
