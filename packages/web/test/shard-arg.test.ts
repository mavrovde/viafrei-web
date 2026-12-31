/** `--shard k/n` of the visual gate: the shards are disjoint and together the whole list, and a bad one is refused. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { shardArg, shardWalk } from "../scripts/shard-arg.js";

const walk = (arg: string, n: number): { places: number[]; taken: number; seen: number } => {
  const w = shardWalk(shardArg([arg]));
  const places = Array.from({ length: n }, (_, i) => i).filter(() => w.mine());
  return { places, taken: w.taken(), seen: w.seen() };
};

describe("--shard of the visual gate", () => {
  it("cuts the list into disjoint shards that are together the whole of it", () => {
    for (const n of [1, 2, 3, 7]) {
      const parts = Array.from({ length: n }, (_, k) => walk(`--shard=${String(k + 1)}/${String(n)}`, 23));
      expect(parts.flatMap((p) => p.places).sort((a, b) => a - b)).toEqual(Array.from({ length: 23 }, (_, i) => i));
      for (const p of parts) expect([p.taken, p.seen]).toEqual([p.places.length, 23]);
    }
  });

  it("takes everything without --shard", () => {
    expect(shardArg(["node", "visual.ts", "--update"])).toEqual({ index: 1, count: 1 });
  });

  it("refuses a shard that is not k/n with 1 ≤ k ≤ n, and two of them", () => {
    for (const bad of ["--shard=0/2", "--shard=3/2", "--shard=1", "--shard=", "--shard", "--shard=1/0", "--shard=1/2x"]) expect(() => shardArg([bad]), bad).toThrow(/takes k\/n/u);
    expect(() => shardArg(["--shard=1/2", "--shard=2/2"])).toThrow(/takes k\/n/u);
  });

  it("the visual gate asks it once in every loop over its shots, and judges the count of both", () => {
    const t = readFileSync(new URL("../scripts/visual.ts", import.meta.url), "utf8");
    const loops = t.split("\n").flatMap((l, i, all) => (/^ {4}for \(const .*of SCHEMES\) \{$/u.test(l) ? [all[i + 1] ?? ""] : []));
    expect(loops.length).toBe(7);
    for (const l of loops) expect(l).toMatch(/^ {6}if \(!mine\(\w*[sS]hotName\(.*\)\)\) continue;$/u);
    // of the shots that are chosen alone, and a loop that walks another name than its list says leaves the count short
    expect(t).toContain("const mine = (name: string): boolean => chosen.has(name) && walk.mine();");
    expect(t).toContain("if (walk.seen() !== chosen.size || shots !== walk.taken())");
  });
});
