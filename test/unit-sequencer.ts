/**
 * The unit suite's sequencer: `--shard k/n` cut by each file's measured seconds (test/unit-seconds.json, from a CI run's
 * log) instead of by the hash of its path, so the four jobs of ci.yml end together. Inside a shard the order is vitest's own.
 *
 * The table is a help, not a gate: a file it does not know costs its mean, so a new test needs no entry. Every file is
 * in exactly one shard whatever the table says (test/unit-sequencer.test.ts); the browser suite, whose files take
 * minutes, refuses an unknown one (packages/web/e2e/timed-sequencer.ts).
 */
import { readFileSync } from "node:fs";
import { relative, sep } from "node:path";
import { BaseSequencer, type TestSpecification } from "vitest/node";
import { planShards } from "../packages/web/e2e/shard-plan.js";

/** The measured seconds of the unit test files, by their path from the repository root. */
export function unitSeconds(): Readonly<Record<string, number>> {
  return JSON.parse(readFileSync(new URL("./unit-seconds.json", import.meta.url), "utf8")) as Record<string, number>;
}

export class UnitSequencer extends BaseSequencer {
  private pathOf(s: TestSpecification): string {
    return relative(this.ctx.config.root, s.moduleId).split(sep).join("/");
  }

  override async shard(files: TestSpecification[]): Promise<TestSpecification[]> {
    const shard = this.ctx.config.shard;
    if (shard === undefined) return files;
    const mine = new Set(planShards(files.map((s) => this.pathOf(s)), shard.count, unitSeconds())[shard.index - 1] ?? []);
    return Promise.resolve(files.filter((s) => mine.has(this.pathOf(s))));
  }
}
