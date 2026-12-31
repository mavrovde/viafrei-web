/**
 * The browser suite's shards, cut by measured time (e2e/shard-plan.ts): the table of seconds lists every browser file
 * and nothing else, every file runs in exactly one shard, no shard of the matrix plans more than 6 minutes,
 * and the axe parts together audit every page once. No browser runs here.
 */
import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { TestSpecification } from "vitest/node";
import { AXE_PARTS, a11yPaths, axePaths } from "../e2e/a11y-axe.js";
import { missingSeconds, planShards, shardSeconds } from "../e2e/shard-plan.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { TimedSequencer } from "../e2e/timed-sequencer.js";

/** The browser matrix (pages-nightly.yml, browser): `--shard k/SHARDS`; test/workflows.test.ts holds the workflow to it. */
const SHARDS = 9;
const files = readdirSync(new URL("../e2e/", import.meta.url))
  .filter((f) => f.endsWith(".e2e.ts"))
  .map((f) => `packages/web/e2e/${f}`)
  .sort();
const sum = (fs: readonly string[], s: Readonly<Record<string, number>>): number => fs.reduce((a, f) => a + (s[f] ?? 0), 0);

describe("the browser suite's shards, by measured time", () => {
  it("the table of seconds lists every browser file, and no file that is gone", () => {
    expect(Object.keys(shardSeconds()).sort()).toEqual(files);
  });

  it("every file in exactly one shard of the matrix, none planned over 6 minutes, the longest at most the shortest plus one file", () => {
    const s = shardSeconds();
    const plan = planShards(files, SHARDS, s);
    expect(plan).toHaveLength(SHARDS);
    expect(plan.flat().sort()).toEqual(files);
    const totals = plan.map((p) => sum(p, s));
    expect(Math.max(...totals)).toBeLessThanOrEqual(6 * 60);
    expect(Math.max(...totals) - Math.min(...totals)).toBeLessThanOrEqual(Math.max(...Object.values(s)));
  });

  it("longest first to the least loaded shard, ties to the lower shard and the earlier path; an unknown file costs the mean; no count is refused", () => {
    expect(planShards(["c", "a", "b", "d"], 2, { a: 5, b: 5, c: 9, d: 1 })).toEqual([["c", "d"], ["a", "b"]]);
    // "x" costs the mean of the table (2): it goes to the empty shard, and "a" after it beside it; with no table every file costs 1
    expect(planShards(["a", "b", "x"], 2, { a: 1, b: 3 })).toEqual([["b"], ["a", "x"]]);
    expect(planShards(["b", "a"], 2, {})).toEqual([["a"], ["b"]]);
    expect(planShards(["a"], 3, { a: 1 })).toEqual([["a"], [], []]);
    for (const n of [0, 1.5, -1]) expect(() => planShards(["a"], n, {})).toThrow(/no positive whole number/u);
  });

  it("the sequencer runs its shard's files, by their path from the root, and every file without --shard", async () => {
    const spec = (f: string) => ({ moduleId: `/repo/${f}` }) as unknown as TestSpecification;
    const specs = files.map(spec);
    const seq = (shard: { index: number; count: number } | undefined) => new TimedSequencer({ config: { root: "/repo", shard } } as never);
    const plan = planShards(files, SHARDS, shardSeconds());
    for (let k = 1; k <= SHARDS; k++) expect((await seq({ index: k, count: SHARDS }).shard(specs)).map((s) => s.moduleId)).toEqual(plan[k - 1]!.map((f) => `/repo/${f}`));
    expect(await seq(undefined).shard(specs)).toBe(specs);
    expect(await seq({ index: SHARDS + 1, count: SHARDS }).shard(specs)).toEqual([]);
  });

  it("the sequencer refuses a browser file the table holds no seconds for, and names it", async () => {
    const seq = new TimedSequencer({ config: { root: "/repo", shard: { index: 1, count: SHARDS } } } as never);
    const specs = [...files, "packages/web/e2e/unmeasured-new.e2e.ts"].map((f) => ({ moduleId: `/repo/${f}` }) as unknown as TestSpecification);
    await expect(seq.shard(specs)).rejects.toThrow(/shard-seconds\.json for: packages\/web\/e2e\/unmeasured-new\.e2e\.ts — /u);
    expect(missingSeconds(["a", "b", "c"], { b: 1 })).toEqual(["a", "c"]);
    expect(missingSeconds(["toString"], {})).toEqual(["toString"]);
  });

  it("the axe parts audit every page of the map once, each part a file of its own", () => {
    const parts = Array.from({ length: AXE_PARTS }, (_, k) => axePaths(k + 1));
    expect(parts.flat().sort()).toEqual([...a11yPaths()].sort());
    expect(new Set(parts.flat()).size).toBe(a11yPaths().length);
    for (const p of parts) expect(p.length).toBeGreaterThanOrEqual(4);
    // a release's choice: each chosen page once, in German, all in the first part
    expect(axePaths(1, "news,station,terms")).toEqual(["/de/news", "/terms"]);
    expect(axePaths(1, "all")).toHaveLength(a11yPaths().length / LIVE_LANGS.length);
    expect(axePaths(1, "station")).toEqual([]);
    expect(axePaths(2, "all")).toEqual([]);
    expect(files.filter((f) => /a11y-axe-\d+\.e2e\.ts$/u.test(f))).toEqual(Array.from({ length: AXE_PARTS }, (_, k) => `packages/web/e2e/a11y-axe-${String(k + 1)}.e2e.ts`));
  });
});
