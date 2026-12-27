/** How much a home tile shows, and what a distance means (the main app's figures). */
/** Up to this many source rows on a places tile, plus every stale one. */
export const TILE_SOURCE_ROWS = 6;
/** The ranked reports shown before the fold. */
export const REPORT_ROWS = 3;
/** The longest jams named under the cities. */
export const CITY_JAM_ROWS = 3;
/** A junction this close is "at" it, not "near" it. */
export const AT_JUNCTION_MAX_M = 2_000;
/** The age below which a figure is "just now", in seconds. */
export const JUST_NOW_S = 45;
/** The delay from which a jam's row says it, in seconds. */
export const JAM_DELAY_MIN_S = 60;
/** The least full scale of the punctuality bars, in per cent, so that small shares do not fill them. */
export const PUNCTUALITY_BAR_MIN = 5;
