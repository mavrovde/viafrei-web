/**
 * What a road source says of its own data at a place (viafrei-api#563): a city that records little outside its centre, so
 * that no entry is no all-clear. The API credits such a source for a point in its area whether or not it lists a row of it,
 * and names the sentence in `meta.statements`; every reader of a point's road answer (`/v1/road-conditions`: the place's
 * roads card, the station's traffic) credits it, with no row of its own, and with only other sources' rows. The sentence
 * itself is among the source's notes (`meta.notesByFamily`), so its credit line prints it, once, in the language the
 * statement names (`noteHtml`). An answer without `meta.statements` states nothing.
 */
import type { BlockRead } from "./common.js";

/** The credited families that say something of their data here; none of `elsewhere`, which stand in a block of their own. */
export function statingFamilies(r: BlockRead, elsewhere: (family: string) => boolean = () => false): readonly string[] {
  const stating = new Set((r.meta.statements ?? []).map((x) => x.family));
  return r.meta.attribution.map((a) => a.family).filter((f) => stating.has(f) && !elsewhere(f));
}
