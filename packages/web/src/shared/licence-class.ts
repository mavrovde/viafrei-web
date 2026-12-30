/**
 * What of a source stands in view beside a card's closed line of sources, by the class of its licence (data-steward
 * 2026-12-30, "one closed line per card"). The class is read off the licence the API names for the source, never off the
 * source: a new source needs nothing here. A licence nobody has ruled on keeps its name and its label in view.
 */
/** The licence the API names for what the site wrote itself. */
export const EDITORIAL_LICENCE = "ViaFrei editorial content (informational, not legal advice)";

/**
 * `inside`: nothing in view. `name`: the publisher's name. `changed`: the name, and once for all of them that the data was
 * changed (GeoNutzV § 3). `labelled`: the name and the licence's short label (ODbL 4.3). `holders`: every holder of rights
 * the line names (CC BY 3.0 4 b). `prescribed`: "Quelle: <publisher>", word for word. `notice`: the publisher's own notice.
 * `consumer`, `uncertain`: the name and a caution in few words. `unruled`: the name and the licence as the API calls it.
 */
export type InView = { readonly form: "inside" | "name" | "changed" | "holders" | "prescribed" | "notice" } | { readonly form: "labelled" | "consumer" | "uncertain" | "unruled"; readonly label: string };

const CLASSES: readonly (readonly [RegExp, InView])[] = [
  [/\bMTS-K\b/u, { form: "consumer", label: "MTS-K" }],
  [/^Nutzungsbedingungen\b.*\bSID\b/u, { form: "uncertain", label: "SID" }],
  [/\bODbL\b|Open Database Licen[cs]e/u, { form: "labelled", label: "ODbL" }],
  [/\bGeoNutzV\b/u, { form: "changed" }],
  [/^CC BY 3\.0\b/u, { form: "holders" }],
  [/^LICENSE_RESTRICTED_USE_FREE_OF_CHARGE$|^lizenzfrei \(conditionForUse\)$/u, { form: "name" }],
  // the notice may stand behind the line: these licences fix what it says, not its place
  [/^CC BY(?:-SA)?(?: 4\.0)?$|^dl-de\/by-2-0$|^Datenlizenz Deutschland – Namensnennung – Version 2\.0$|^open data \(Autobahn GmbH\)$/u, { form: "inside" }],
  // no licence is named
  [/^AFIR Art\. 20, keine Lizenz angegeben$|^Keine Lizenz gesetzt \(AFIR-Datenbereitstellung\b|^Open Data \(freie Nutzung\), keine benannte Lizenz$|^LICENSE_FREE_USE_OPEN_DATA$/u, { form: "inside" }],
  // nothing is owed
  [/^CC0 1\.0$|^Creative Commons Zero 1\.0 Universal \(CC0 1\.0\)$|^dl-de\/zero-2-0$/u, { form: "inside" }],
  // the site's own words
  [/^ViaFrei (?:editorial content|service metadata) \(/u, { form: "inside" }],
];

/**
 * Two publishers whose own law asks more than the licence the API names (§ 7 DWDG; the BKG's terms of use): their line
 * says so until the API states it of a source (`credit_placement=at_data`); then these two go.
 */
const BY_LAW: readonly (readonly [RegExp, InView])[] = [
  [/Deutscher Wetterdienst/u, { form: "prescribed" }],
  [/© BKG\b/u, { form: "notice" }],
];

/** A licence as a credit line names it, for a line whose source states none apart. */
const IN_LINE = /\bMTS-K\b|\bODbL\b|Open Database Licen[cs]e|\bGeoNutzV\b|\bCC BY 3\.0\b|\bCC BY(?:-SA)?(?: 4\.0)?\b|\bCC0 1\.0\b|\bdl-de\/(?:by|zero)-2-0\b|Datenlizenz Deutschland – (?:Namensnennung|Zero) – Version 2\.0/u;
const SAID: ReadonlyMap<string, string> = new Map([["Datenlizenz Deutschland – Zero – Version 2.0", "dl-de/zero-2-0"]]);
const licenceIn = (line: string): string => {
  const said = IN_LINE.exec(line)?.[0] ?? "";
  return SAID.get(said) ?? said;
};

/** What stands in view of a source: by its licence (null: the one its line names) and its credit line. */
export function inViewOf(licence: string | null, line: string): InView {
  const law = BY_LAW.find(([re]) => re.test(line));
  if (law !== undefined) return law[1];
  const named = licence ?? licenceIn(line);
  return CLASSES.find(([re]) => re.test(named))?.[1] ?? (named === "" ? { form: "name" } : { form: "unruled", label: named });
}
/** Whether a card that shows no single publisher's figure (a green lamp, a zero, a total) may give such a source as a number. */
export const countable = (v: InView): boolean => v.form === "inside" || v.form === "name" || v.form === "changed";
