/**
 * Where a source's credit line must stand (data-steward 2026-12-30): once per page for the licences named here, which fix
 * what the notice says and not its place; in view at the data for every other, one that nobody has ruled on included.
 * What the source asks beyond its licence (a condition of use, a publisher's own law) keeps its line at the data as well
 * (`blocks/common.ts` `mustShow`).
 */
/** The licence the API names for what the site wrote itself. */
export const EDITORIAL_LICENCE = "ViaFrei editorial content (informational, not legal advice)";
const ONCE_PER_PAGE: ReadonlySet<string> = new Set([
  "CC BY 4.0",
  "CC BY",
  "CC BY-SA 4.0",
  "CC BY-SA",
  "dl-de/by-2-0",
  "Datenlizenz Deutschland – Namensnennung – Version 2.0",
  "open data (Autobahn GmbH)",
  // no licence is named
  "AFIR Art. 20, keine Lizenz angegeben",
  "Keine Lizenz gesetzt (AFIR-Datenbereitstellung, Art. 20 VO (EU) 2023/1804)",
  "Open Data (freie Nutzung), keine benannte Lizenz",
  "LICENSE_FREE_USE_OPEN_DATA",
  // nothing is owed
  "CC0 1.0",
  "Creative Commons Zero 1.0 Universal (CC0 1.0)",
  "dl-de/zero-2-0",
  // the site's own words
  EDITORIAL_LICENCE,
  "ViaFrei service metadata (no provider data)",
]);
export const oncePerPage = (licence: string): boolean => ONCE_PER_PAGE.has(licence);
