/** The words of a station's board that the card and its further steps share: a side's sentences, the place a departure leaves from, the count of the window. */
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { int, isObj } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import type { BoardChoices } from "./board-choices.js";
import type { BoardSide } from "./board-filter.js";
import type { Departure } from "./departures.js";
import type { TravelMode } from "./travel-mode.js";

export type Side = BoardSide;

type LiveCopy = (typeof BLOCKS_COPY)[Lang]["station"]["live"];
/** A panel's words: the departures' or the arrivals'. */
export function sideWordsOf(l: LiveCopy, side: Side): { readonly error: string; readonly none: string; readonly lead: string; readonly more: string; readonly col: string | null; readonly chipsId: string } {
  return side === "arr"
    ? { error: l.arrivalsError, none: l.arrivalsNone, lead: l.arrivalsLead, more: l.arrivalsMore, col: l.colFrom, chipsId: "station-arrivals" }
    : { error: l.boardError, none: l.boardNone, lead: l.boardLeadMixed, more: l.boardMore, col: null, chipsId: "station-board" };
}

/** Which place a mode leaves from when the answer's choices do not say: a train a track, a tram or U-Bahn a Steig, a bus a stand. */
const PLACE_BY_TRAVEL: Readonly<Record<TravelMode, "track" | "stop" | "stand">> = { long: "track", regional: "track", sbahn: "track", subway: "stop", tram: "stop", bus: "stand", sev: "stand" };

/**
 * The place column's words (#1092 item 3, prod 0.11.7's digest `placeText`): "Gleis 8 D-G" for a station track,
 * "Steig 11" for a tram or U-Bahn platform, "Bussteig 85 (Ersatzverkehr)" for the stand a replacement bus leaves from,
 * a plain value verbatim. The kind is the answer's (`PlaceChoice.kind`, by its value or its key), else the mode's.
 */
export function placeWords(lang: Lang, choices: BoardChoices | null, d: Departure): string | null {
  const pf = d.platform;
  if (pf === null) return null;
  const head = pf.split(/\s/u)[0] ?? pf;
  const kind = choices?.places.find((p) => p.value === pf || p.key === pf)?.kind ?? choices?.places.find((p) => p.key === head)?.kind ?? PLACE_BY_TRAVEL[d.travel];
  const f = BLOCKS_COPY[lang].station.live.f;
  if (kind === "track") return fill(f.track, { p: pf });
  if (kind === "stop") return fill(f.stop, { p: pf });
  if (kind === "stand") return fill(d.travel === "sev" ? f.standSev : f.stand, { p: pf });
  return pf;
}
/** How many rows the API's window matched; the rows given where it does not say. */
export function matchedOf(data: Readonly<Record<string, unknown>>, given: number): number {
  const w = isObj(data["window"]) ? data["window"] : {};
  return int(w["matched"]) ?? given;
}
