/**
 * The mutants no test can tell from the source, each with its reason (`equivalent.json`). An entry names its mutant by
 * what it says, not by a line number, so it holds when the file moves. It excuses as many mutants as it says and no more:
 * one that fits none any more is an error, and so is a second line of the same words, which wants a look of its own.
 */
import list from "./equivalent.json" with { type: "json" };
import type { Mutant } from "./mutants.js";

export type Equivalent = { readonly file: string; /** The source line the mutant begins on, trimmed. */ readonly line: string; readonly was: string; readonly now: string; /** How many mutants of the file it is meant for, where the same line stands more than once. */ readonly times?: number; readonly why: string };

type Module = { readonly file: string; readonly text: string; readonly mutants: readonly Mutant[] };

/** Whether an entry names a mutant of this text. */
const names = (e: Equivalent, m: Mutant, lines: readonly string[]): boolean => m.was === e.was && m.now === e.now && lines[m.line - 1]?.trim() === e.line;

/** Whether a mutant of this file is listed. */
export function listedIn(file: string, text: string, entries: readonly Equivalent[] = list): (m: Mutant) => boolean {
  const lines = text.split("\n");
  const mine = entries.filter((e) => e.file === file);
  return (m) => mine.some((e) => names(e, m, lines));
}

/** Which mutants of these modules (numbered through all of them) are listed, and the entries of these modules that do not fit as often as they say. */
export function asWhole(modules: readonly Module[], entries: readonly Equivalent[] = list): { readonly equivalent: ReadonlySet<number>; readonly stale: readonly (Equivalent & { readonly found: number })[] } {
  const equivalent = new Set<number>();
  const stale: (Equivalent & { readonly found: number })[] = [];
  let first = 0;
  for (const { file, text, mutants } of modules) {
    const lines = text.split("\n");
    for (const e of entries.filter((x) => x.file === file)) {
      const fits = mutants.flatMap((m, i) => (names(e, m, lines) ? [first + i] : []));
      if (fits.length !== (e.times ?? 1)) stale.push({ ...e, found: fits.length });
      else for (const i of fits) equivalent.add(i);
    }
    first += mutants.length;
  }
  return { equivalent, stale };
}
