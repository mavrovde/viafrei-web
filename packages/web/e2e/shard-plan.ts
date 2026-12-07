/**
 * Which browser files a shard runs, by measured time instead of by the hash of their path. Vitest's own `--shard k/n`
 * sorts the files by the sha1 of their path and cuts the list into runs of equal COUNT, so a shard's time is luck: in
 * release run 47804545479 shard 1 drew a11y.e2e.ts (1014 s), tiles.e2e.ts (147 s) and site.e2e.ts (66 s) and ran
 * 1448 s, while shards 2–4 ran 231–383 s. Here every file carries its measured seconds (`shard-seconds.json`, from
 * that run's logs) and the files go, longest first, each to the shard with the least time so far (ties: the lower
 * shard, then the path), so the plan is the same on every runner and every shard ends near the mean.
 *
 * A browser file the table does not know stops the run (`missingSeconds`, thrown by the sequencer with the file's
 * path), and test/shard-plan.test.ts fails until the table lists every browser file and nothing else, so a new file
 * is measured or estimated on purpose. The planner itself costs an unknown file at the table's mean; only its own
 * tests reach that.
 */
import { readFileSync } from "node:fs";

/** The measured seconds of each browser file, by its path from the repository root. */
export function shardSeconds(): Readonly<Record<string, number>> {
  return JSON.parse(readFileSync(new URL("./shard-seconds.json", import.meta.url), "utf8")) as Record<string, number>;
}

/** The files the table holds no seconds for, in the order given. */
export function missingSeconds(files: readonly string[], seconds: Readonly<Record<string, number>>): readonly string[] {
  return files.filter((f) => !Object.hasOwn(seconds, f));
}

/** The files of each of `count` shards (index 0 = shard 1), each list in the order given. */
export function planShards(files: readonly string[], count: number, seconds: Readonly<Record<string, number>>): readonly (readonly string[])[] {
  if (!Number.isInteger(count) || count < 1) throw new Error(`shard count ${String(count)} is no positive whole number`);
  const known = Object.values(seconds);
  const mean = known.length === 0 ? 1 : known.reduce((a, b) => a + b, 0) / known.length;
  const cost = (f: string): number => seconds[f] ?? mean;
  const totals = Array.from({ length: count }, () => 0);
  const shardOf = new Map<string, number>();
  for (const f of [...files].sort((a, b) => cost(b) - cost(a) || (a < b ? -1 : a > b ? 1 : 0))) {
    const i = totals.reduce((best, t, j) => (t < (totals[best] as number) ? j : best), 0);
    totals[i] = (totals[i] as number) + cost(f);
    shardOf.set(f, i);
  }
  return totals.map((_, i) => files.filter((f) => shardOf.get(f) === i));
}
