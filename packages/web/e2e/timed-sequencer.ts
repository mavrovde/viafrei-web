/**
 * The browser suite's sequencer: vitest's own order, and `--shard k/n` cut by measured time (`shard-plan.ts`) instead
 * of by the hash of each file's path. Without `--shard` it runs every file, as before.
 */
import { relative, sep } from "node:path";
import { BaseSequencer, type TestSpecification } from "vitest/node";
import { planShards, shardSeconds } from "./shard-plan.js";

export class TimedSequencer extends BaseSequencer {
  override async shard(files: TestSpecification[]): Promise<TestSpecification[]> {
    const shard = this.ctx.config.shard;
    if (shard === undefined) return files;
    const root = this.ctx.config.root;
    const pathOf = (s: TestSpecification): string => relative(root, s.moduleId).split(sep).join("/");
    const plan = planShards(files.map(pathOf), shard.count, shardSeconds());
    const mine = new Set(plan[shard.index - 1] ?? []);
    return Promise.resolve(files.filter((s) => mine.has(pathOf(s))));
  }
}
