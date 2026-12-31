/**
 * How a check of the pages ends: 0 right, 1 a page is wrong, 2 "could not check". A page that is wrong outranks what
 * could not be checked beside it, for the night takes a 2 for no finding and lets a release go (scripts/night.sh try).
 */
export type Verdict = 0 | 1 | 2;

/** The page itself is wrong: what the check waits for is not in it, though it was served. */
export class PageFault extends Error {}

/** The verdict of several. */
export function worst(...codes: readonly Verdict[]): Verdict {
  if (codes.includes(1)) return 1;
  return codes.includes(2) ? 2 : 0;
}

/** What an error that a check met says. */
export const verdictOf = (e: unknown): Verdict => (e instanceof PageFault ? 1 : 2);

/** What a check judged: its verdict, and the lines that say why. */
export type Judged = { readonly code: Verdict; readonly lines: readonly string[] };

/**
 * How a check ends that reads its pages one after the other: `met` is the error that stopped it, undefined for none,
 * and `judged` its judgement over what was read before. A page found wrong there is said, and counts, beside the error;
 * a "right" over half the pages is not. Prints the lines and returns the exit code.
 */
export function ending(name: string, met: unknown, judged: Judged, print: (line: string) => void): Verdict {
  if (met === undefined) {
    for (const l of judged.lines) print(l);
    return judged.code;
  }
  const code = verdictOf(met);
  print(`✗ ${name}: ${code === 2 ? "could not check — " : ""}${(met as Error).message}`);
  if (judged.code === 1) for (const l of judged.lines) print(l);
  return worst(code, judged.code);
}
