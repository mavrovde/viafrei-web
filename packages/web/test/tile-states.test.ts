import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { RENDERED_STATES, TILE_STATES, stateClass } from "@viafrei/design";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|astro|svelte|css)$/.test(name)) out.push(p);
  }
  return out;
}

describe("a tile's states", () => {
  it("are five, of which four are rendered: loading is the placeholder's alone", () => {
    expect([...TILE_STATES]).toEqual(["ok", "stale", "empty", "error", "loading"]);
    expect([...RENDERED_STATES]).toEqual(["ok", "stale", "empty", "error"]);
    for (const s of RENDERED_STATES) expect(stateClass(s)).toBe(`is-${s}`);
    // @ts-expect-error — loading is not a rendered state, and the runtime agrees
    expect(() => stateClass("loading")).toThrow(/not a rendered state/);
  });

  it("`is-loading` is written only where the placeholder is printed (lib/fill.ts) and styled (site.css) (#564)", () => {
    const files = walk(SRC);
    expect(files.length).toBeGreaterThan(10);
    const writers = files.filter((f) => readFileSync(f, "utf8").includes("is-loading")).map((f) => f.slice(SRC.length + 1));
    expect(writers.sort((a, b) => a.localeCompare(b))).toEqual(["lib/fill.ts", "styles/site.css"]);
  });
});
