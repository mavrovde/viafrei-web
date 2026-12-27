/**
 * The mutants no test can tell from the source, each with its reason (`equivalent.json`). An entry names its mutant by
 * what it says, not by a line number, so it holds when the file moves; an entry that fits no mutant any more is an error.
 */
import list from "./equivalent.json" with { type: "json" };
import type { Mutant } from "./mutants.js";

export type Equivalent = { readonly file: string; /** The source line the mutant begins on, trimmed. */ readonly line: string; readonly was: string; readonly now: string; readonly why: string };

type Module = { readonly file: string; readonly text: string; readonly mutants: readonly Mutant[] };

/** Which mutants of these modules (numbered through all of them) are listed, and the entries of these modules that fit none. */
export function asWhole(modules: readonly Module[], entries: readonly Equivalent[] = list): { readonly equivalent: ReadonlySet<number>; readonly stale: readonly Equivalent[] } {
  const equivalent = new Set<number>();
  const stale: Equivalent[] = [];
  let first = 0;
  for (const { file, text, mutants } of modules) {
    const lines = text.split("\n");
    for (const e of entries.filter((x) => x.file === file)) {
      const fits = mutants.flatMap((m, i) => (m.was === e.was && m.now === e.now && lines[m.line - 1]?.trim() === e.line ? [first + i] : []));
      if (fits.length === 0) stale.push(e);
      for (const i of fits) equivalent.add(i);
    }
    first += mutants.length;
  }
  return { equivalent, stale };
}
