/** The unit suite's shards (test/unit-sequencer.ts): disjoint, together every file, none far longer than another. */
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import type { TestSpecification } from "vitest/node";
import { REPO } from "./helpers.js";
import { UnitSequencer, unitSeconds } from "./unit-sequencer.js";

const COUNT = 4; // ci.yml's matrix (test/workflows.test.ts holds it to [1, 2, 3, 4] and --shard="$SHARD/4")
const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "packages/*.test.ts", "test/*.test.ts"], { cwd: REPO, encoding: "utf8" }).split("\n").filter((f) => f !== "").sort();
const spec = (f: string): TestSpecification => ({ moduleId: `/repo/${f}` }) as unknown as TestSpecification;
const seq = (shard?: { index: number; count: number }): UnitSequencer => new UnitSequencer({ config: { root: "/repo", shard } } as never);
const shardOf = async (index: number, of: readonly string[]): Promise<string[]> => (await seq({ index, count: COUNT }).shard(of.map(spec))).map((s) => s.moduleId.replace("/repo/", ""));
const seconds = unitSeconds();

describe("the unit suite's shards, by measured time", () => {
  it("hold every file once, one the table does not know included", async () => {
    expect(files.length).toBeGreaterThan(400);
    const all = [...files, "packages/web/test/unmeasured-new.test.ts"];
    const parts = await Promise.all([1, 2, 3, 4].map((k) => shardOf(k, all)));
    expect(parts.flat().sort()).toEqual([...all].sort());
  });

  it("end near each other: the longest is at most a tenth over the shortest, and no file is longer than half a shard", async () => {
    const totals = (await Promise.all([1, 2, 3, 4].map((k) => shardOf(k, files)))).map((p) => p.reduce((a, f) => a + (seconds[f] ?? 1), 0));
    expect(Math.max(...totals)).toBeLessThan(Math.min(...totals) * 1.1);
    expect(Math.max(...Object.values(seconds))).toBeLessThan(Math.min(...totals) / 2);
  });

  it("know the times of nine files in ten", () => {
    expect(files.filter((f) => f in seconds).length).toBeGreaterThan(files.length * 0.9);
  });

  it("run every file without --shard", async () => {
    const two = files.slice(0, 2).map(spec);
    expect(await seq().shard(two)).toBe(two);
  });
});
