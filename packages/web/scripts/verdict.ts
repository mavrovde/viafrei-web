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
