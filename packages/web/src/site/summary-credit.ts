/**
 * The credit under OUR words for a source's values (data-steward C1 and the ruling of 2026-12-23 on the DWD's warnings):
 * the register's `altered` line, never the source note, wherever a warning's level or hazard is translated, reworded,
 * counted, merged or reduced to the highest. Every place of the site that shows a warning says one of these, in German
 * too: the motorway card quotes the DWD's text, but names its level in our words, counts the warnings and adds the stretch.
 * The line is German in every language, as every credit line is.
 */
import catalogue from "../generated/catalogue.json" with { type: "json" };

/** The register's lines for a summary of a source's values (`altered`, the DWD's "Datenbasis: …, zusammengefasst"), by register id. */
const ALTERED: readonly (readonly [string, string])[] = catalogue.credits
  .flatMap((c) => (c.altered === null ? [] : [[c.id, c.altered] as const]))
  .sort((a, b) => b[0].length - a[0].length);

/** The `altered` line of the register entry a family belongs to (`dwd_warnings` → `dwd`, `dwd_road_forecast` → `dwd_road`), or null. */
export function alteredLineOf(family: string): string | null {
  return ALTERED.find(([id]) => family === id || family.startsWith(`${id}_`))?.[1] ?? null;
}

/** The DWD's official warnings, its German text and its own English one. */
export const isWarningsFamily = (family: string): boolean => /^dwd_warnings(?:_|$)/u.test(family);

/** The words an answer's source is credited with on the site: a warnings source by its summary line, any other by its own. */
export const creditTextOf = (a: { readonly family: string; readonly text: string }): string => (isWarningsFamily(a.family) ? (alteredLineOf(a.family) ?? a.text) : a.text);

/** A register line under a recorded answer, which is always our sentence: its `altered` words where the register has them. */
export const underOurWords = <C extends { readonly text: string; readonly altered: string | null }>(c: C): C => (c.altered === null ? c : { ...c, text: c.altered });
