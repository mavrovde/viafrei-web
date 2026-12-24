/** `--shard k/n` of a script that takes a list of pages: shard k holds the places p of the list with p mod n = k - 1. */
export type Shard = { readonly index: number; readonly count: number };

/** The shard named on the command line, the whole list without one; a `--shard` that is not k/n with 1 ≤ k ≤ n throws. */
export function shardArg(argv: readonly string[]): Shard {
  const given = argv.filter((a) => a.startsWith("--shard"));
  if (given.length === 0) return { index: 1, count: 1 };
  const m = given.length === 1 ? /^--shard=([1-9]\d*)\/([1-9]\d*)$/u.exec(given[0] ?? "") : null;
  const shard = { index: Number(m?.[1]), count: Number(m?.[2]) };
  if (m === null || shard.index > shard.count) throw new Error(`--shard takes k/n with 1 ≤ k ≤ n, not '${given.join(" ")}'`);
  return shard;
}

/** Counts a list as it is walked: `mine()` once per item says whether the shard holds it; `taken` and `seen` count both. */
export function shardWalk(shard: Shard): { readonly mine: () => boolean; readonly taken: () => number; readonly seen: () => number } {
  let seen = 0;
  let taken = 0;
  return {
    mine: () => {
      const is = seen++ % shard.count === shard.index - 1;
      if (is) taken++;
      return is;
    },
    taken: () => taken,
    seen: () => seen,
  };
}
