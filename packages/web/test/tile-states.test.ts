import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { TILE_STATES } from "@viafrei/design";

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
  it("are four, each data's own", () => {
    expect([...TILE_STATES]).toEqual(["ok", "stale", "empty", "error"]);
  });

  it("`is-loading` is written only where the cards' placeholder is printed (lib/fill.ts, #564)", () => {
    const files = walk(SRC);
    expect(files.length).toBeGreaterThan(10);
    const writers = files.filter((f) => readFileSync(f, "utf8").includes("is-loading")).map((f) => f.slice(SRC.length + 1));
    expect(writers.sort((a, b) => a.localeCompare(b))).toEqual(["lib/fill.ts"]);
  });
});
