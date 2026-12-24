/**
 * What a road source says of its own data at a place (viafrei-api#563): a city that records little outside its centre, so
 * that no entry is no all-clear. The API credits such a source for a point in its area whether or not it lists a row of it,
 * and gives the sentence as the last of the source's conditions (`meta.notesByFamily`); every reader of a point's road
 * answer (`/v1/road-conditions`: the place's roads card, the station's traffic) credits it with the sentence, with no row
 * of its own, and with only other sources' rows.
 *
 * An answer without rows credits every source it asked, all over Germany, each with the conditions of its licence: those
 * are no statement about this place. A statement is one note more than the source list states for the source
 * (`legalNotesOf`), in whatever language. A source the list does not hold, and one before the list is read, counts as
 * stating: a condition too many is shown, never a statement left out.
 */
import { legalNotesOf } from "../site/source-list.js";
import type { BlockRead } from "./common.js";

/** The families that say something of their data here; none of `elsewhere`, which stand in a block of their own. */
export function statingFamilies(r: BlockRead, elsewhere: (family: string) => boolean = () => false): readonly string[] {
  return r.meta.attribution
    .filter((a) => a.domain === "roads" && !elsewhere(a.family))
    .filter((a) => {
      const n = r.meta.notesByFamily[a.family];
      return n !== undefined && n.condition.length > 0 && n.condition.length + n.purpose.length > (legalNotesOf(a.family) ?? 0);
    })
    .map((a) => a.family);
}
