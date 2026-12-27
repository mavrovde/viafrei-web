/** The Länder of the punctuality tile, sorted into those with a share, those withheld and those without a trip observed. */
import type { NowArea } from "../germany-now.js";
import { PUNCTUALITY_BAR_MIN } from "./rules.js";

/**
 * The Länder with a share, by the owner rule: most observed trips first, then by Land code; the lead is the first. A
 * small Land with a few late trips never leads over the Länder that carry the traffic.
 */
export const rankedLands = (lands: readonly NowArea[]): readonly NowArea[] =>
  lands.filter((l) => l.withheld === null && l.observed > 0).sort((x, y) => y.observed - x.observed || (x.code < y.code ? -1 : x.code > y.code ? 1 : 0));

/** The Länder whose share is withheld, in the answer's order. */
export const withheldLands = (lands: readonly NowArea[]): readonly NowArea[] => lands.filter((l) => l.withheld !== null);
/** The Länder no trip was observed in, in the answer's order. */
export const silentLands = (lands: readonly NowArea[]): readonly NowArea[] => lands.filter((l) => l.withheld === null && l.observed === 0);
/** The share a full bar stands for. */
export const barScale = (ranked: readonly NowArea[]): number => Math.max(PUNCTUALITY_BAR_MIN, ...ranked.map((l) => l.sharePct));
