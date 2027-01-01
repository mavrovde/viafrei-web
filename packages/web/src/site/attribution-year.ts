/**
 * The year of retrieval in a credit line (#804) — the site's copy of
 * `@viafrei/ingest`'s `datedAttribution`, because the shell may not import a
 * package that holds a database (`check_web_boundary.sh`). Held equal to it by
 * `test/attribution-year.test.ts`, on both sides of the Berlin New Year.
 *
 * A line that names "Stadt Aachen" and "das Jahr des Datenbezugs in Klammern"
 * carries the token in the register; the page prints the reader's Berlin year,
 * by the clock of the request that renders it. A line of an answer of viafrei-api
 * comes dated, with the year that answer was read in.
 */

/** The token a register line carries where the year of retrieval stands. */
export const RETRIEVAL_YEAR = "{Jahr}";

const YEAR = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Berlin", year: "numeric" });

/** A credit line with its year of retrieval resolved to `now`'s Berlin year; any other line unchanged. */
export function datedCredit(text: string, now: Date): string {
  return text.includes(RETRIEVAL_YEAR) ? text.split(RETRIEVAL_YEAR).join(YEAR.format(now)) : text;
}

/**
 * Asks how a credit line may stand in `printed`: its year of retrieval is the year its answer was read in, which is not
 * today's for an answer of the old year shown in the new one. So the line in each year `printed` names, from `since` (last
 * year; a check of recorded answers names the year of its oldest) to `now`'s; any other line as it is.
 */
export function creditsPrintedIn(printed: string, now: Date, since = Number(YEAR.format(now)) - 1): (text: string) => string[] {
  const years = [...new Set(printed.match(/\b20\d\d\b/gu))].filter((y) => Number(y) >= since && y <= YEAR.format(now));
  return (text) => (text.includes(RETRIEVAL_YEAR) ? years.map((y) => text.split(RETRIEVAL_YEAR).join(y)) : [text]);
}

/**
 * The register lines a page's tiles carry (the "sources" block, #378): each
 * line DATED first, because the tiles print it dated — a register line holding
 * the token would otherwise match no tile and be dropped, or print the token
 * itself (2.2.6, the GeoNutzV lines). The lines come back dated, in the year the
 * tile prints.
 */
export function shownCredits<T extends { readonly attribution: string }>(lines: readonly T[], html: string, now: Date): T[] {
  const printed = creditsPrintedIn(html, now);
  return lines
    .flatMap((l) => printed(l.attribution).map((attribution) => ({ ...l, attribution })))
    .filter((l) => html.includes(l.attribution.replace(/&/g, "&amp;")) || html.includes(l.attribution));
}
