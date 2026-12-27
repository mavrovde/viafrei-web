/** Which modules the mutation check judges and by which tests, and how a night's work is cut into parts. */
import seconds from "../../../../test/unit-seconds.json" with { type: "json" };

/**
 * What a mutant must change to count: a decision on what is shown. The rule is on the syntax tree (`written.ts`), and
 * every run prints how many mutants it left out and why.
 *
 * The modules held: every mutant of theirs is killed or named in `equivalent.json`, and a new one that lives is red.
 */
const HELD: readonly RegExp[] = [
  /^packages\/web\/src\/api\/(?!cache\/lines\.ts$)/, // the lines are what the cache writes to the log
  /^packages\/web\/src\/location\//,
  /^packages\/web\/src\/news\//,
  /^packages\/web\/src\/blocks\/(?:motorway-(?:ampel-parts|card|card-pager|charging-gap|ends|filter-form|first|fuel|jam|measured|near|pager|strategies|top|you)|lorry-words|hatched-marks)\.ts$/,
  /^packages\/web\/src\/blocks\/(?:place-(?:alerts|cards|lorry|map|pick|punctuality|sharing)|parking-(?:amenities|forecast)|map-app|osm-near|facility-name)\.ts$/,
  /^packages\/web\/src\/blocks\/(?:charging-(?:filter-bar|prices)|common|copy|heads|example-fuel|fuel-page|place-fuel|city-traffic|context-block|speed-(?:facts|town)|station-index)\.ts$/,
];
/** Modules that decide too and are not held yet: said on every whole run, so that nobody takes its green for theirs. */
export const NOT_HELD = "shared/, most of blocks/, features/ and lib/; of api/ only cache/lines.ts, which writes the log";

export const inScope = (file: string): boolean => HELD.some((r) => r.test(file));

/** Tests that read a function's own text or measure its length, by their full names: with the switches in it they fail,
 * and judge no mutant. Any other test that fails with no mutant on ends the check. */
const SOURCE_TEXT: readonly RegExp[] = [/inline-scripts\.test\.ts > /, /> stays inside the island budget /, /> prints the island minified from this very source /];

export const readsSourceText = (test: string): boolean => SOURCE_TEXT.some((r) => r.test(test));

/**
 * A test file that takes longer than this (`test/unit-seconds.json`) is not asked: a dozen of them, which render page
 * after page, take more than half of the suite's time, and a decision only they notice wants a small test of its own.
 */
const TOO_LONG_S = 10;

export const isAsked = (testFile: string, measured: Readonly<Record<string, number>> = seconds): boolean => (measured[testFile] ?? 0) <= TOO_LONG_S;

/** The part of the modules a shard judges: the dearest first, each to the part with the least work so far. */
export function shareOf<T>(all: readonly T[], shard: { readonly index: number; readonly count: number }, cost: (x: T) => number): T[] {
  const parts = Array.from({ length: shard.count }, () => ({ sum: 0, mine: new Set<T>() }));
  for (const x of [...all].sort((a, b) => cost(b) - cost(a))) {
    const [least] = [...parts].sort((a, b) => a.sum - b.sum);
    if (least === undefined) break;
    least.sum += cost(x);
    least.mine.add(x);
  }
  return all.filter((x) => parts[shard.index - 1]?.mine.has(x));
}
