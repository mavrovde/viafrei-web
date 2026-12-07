/**
 * The browser suite's sequencer: vitest's own order, and `--shard k/n` cut by measured time (`shard-plan.ts`) instead
 * of by the hash of each file's path. Without `--shard` it runs every file, as before. With `--shard`, a file
 * missing from shard-seconds.json is an error that names it.
 */
import { relative, sep } from "node:path";
import { BaseSequencer, type TestSpecification } from "vitest/node";
import { missingSeconds, planShards, shardSeconds } from "./shard-plan.js";

export class TimedSequencer extends BaseSequencer {
  override async shard(files: TestSpecification[]): Promise<TestSpecification[]> {
    const shard = this.ctx.config.shard;
    if (shard === undefined) return files;
    const root = this.ctx.config.root;
    const pathOf = (s: TestSpecification): string => relative(root, s.moduleId).split(sep).join("/");
    const paths = files.map(pathOf);
    const seconds = shardSeconds();
    const missing = missingSeconds(paths, seconds);
    if (missing.length > 0) throw new Error(`no measured seconds in packages/web/e2e/shard-seconds.json for: ${missing.join(", ")} — add each file's time, or the shards are cut blind`);
    const plan = planShards(paths, shard.count, seconds);
    const mine = new Set(plan[shard.index - 1] ?? []);
    return Promise.resolve(files.filter((s) => mine.has(pathOf(s))));
  }
}
