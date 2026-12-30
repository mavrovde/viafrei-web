/**
 * What of a source stands in view beside a card's closed line of sources, by the class of its licence (data-steward
 * 2026-12-30, "one closed line per card"). The class is read off the licence the API names for the source, never off the
 * source: a new source needs nothing here. A licence nobody has ruled on keeps its name and its label in view.
 */
import type { Caution } from "./note-kinds.js";

/** The licence the API names for what the site wrote itself. */
export const EDITORIAL_LICENCE = "ViaFrei editorial content (informational, not legal advice)";

/**
 * `inside`: nothing in view. `name`: the publisher's name. `changed`: the name, and once for all of them that the data was
 * changed (GeoNutzV § 3). `labelled`: the name and the licence's short label (ODbL 4.3). `holders`: every holder of rights
 * the line names (CC BY 3.0 4 b). `prescribed`: "Quelle: <publisher>", word for word, or the words prescribed for changed data. `notice`: the publisher's own notice.
 * `cautioned`: the name, the label and a caution in few words. `unruled`: the name and the licence as the API calls it.
 */
export type InView = { readonly form: "inside" | "name" | "changed" | "holders" | "prescribed" | "notice"; readonly caution?: undefined } | { readonly form: "labelled" | "unruled"; readonly label: string; readonly caution?: undefined } | { readonly form: "cautioned"; readonly label: string; readonly caution: Caution };

const CLASSES: readonly (readonly [RegExp, InView])[] = [
  [/\bMTS-K\b/u, { form: "cautioned", label: "MTS-K", caution: "consumer_only" }],
  [/^Nutzungsbedingungen\b.*\bSID\b/u, { form: "cautioned", label: "SID", caution: "uncertain" }],
  [/\bODbL\b|Open Database Licen[cs]e/u, { form: "labelled", label: "ODbL" }],
  [/\bGeoNutzV\b/u, { form: "changed" }],
  [/^CC BY 3\.0\b/u, { form: "holders" }],
  [/^LICENSE_RESTRICTED_USE_FREE_OF_CHARGE$|^lizenzfrei \(conditionForUse\)$/u, { form: "name" }],
  // the notice may stand behind the line: these licences fix what it says, not its place
  [/^CC BY(?:-SA)?(?: 4\.0)?$|^dl-de\/by-2-0$|^Datenlizenz Deutschland – Namensnennung – Version 2\.0$|^open data \(Autobahn GmbH\)$/u, { form: "inside" }],
  // no licence is named
  [/^AFIR Art\. 20, keine Lizenz angegeben$|^Keine Lizenz gesetzt \(AFIR-Datenbereitstellung\b|^Open Data \(freie Nutzung\), keine benannte Lizenz$|^LICENSE_FREE_USE_OPEN_DATA$|^Open Data \(freie Nutzung\)$/u, { form: "inside" }],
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

/** The licences as a credit line names them, for a line whose source states none apart. */
const IN_LINE = /\bMTS-K\b|\bNutzungsbedingungen\b|\bODbL\b|Open Database Licen[cs]e|\bGeoNutzV\b|\bCC BY 3\.0\b|\bCC BY(?:-SA)?(?: 4\.0)?\b|\bCC0 1\.0\b|\bdl-de\/(?:by|zero)-2-0\b|Datenlizenz Deutschland – (?:Namensnennung|Zero) – Version 2\.0|\bOpen Data \(freie Nutzung\)|\beingeschränkte Nutzung\b/gu;
const SAID: ReadonlyMap<string, string> = new Map([["Datenlizenz Deutschland – Zero – Version 2.0", "dl-de/zero-2-0"], ["eingeschränkte Nutzung", "LICENSE_RESTRICTED_USE_FREE_OF_CHARGE"]]);
/** A line may name the licences of several parts: the one that asks for most is its own (the order of `CLASSES`). */
function classIn(line: string): InView | undefined {
  // the lorry spaces' terms are a licence of their own; terms that only quote another name that one too
  const said = (line.match(IN_LINE) ?? []).map((x) => SAID.get(x) ?? (x === "Nutzungsbedingungen" && /\bSID\b/u.test(line) ? "Nutzungsbedingungen SID" : x));
  return CLASSES.find(([re]) => said.some((x) => re.test(x)))?.[1];
}

/** What stands in view of a source: by its licence (null: the one its line names) and its credit line. */
export function inViewOf(licence: string | null, line: string): InView {
  const law = BY_LAW.find(([re]) => re.test(line));
  if (law !== undefined) return law[1];
  if (licence === null) return classIn(line) ?? { form: "name" };
  return CLASSES.find(([re]) => re.test(licence))?.[1] ?? { form: "unruled", label: licence };
}
/**
 * Whose name takes the room of the line first (`lib/sources-line.ts`): a notice or words a publisher or a law prescribes, a caution
 * a licence prescribes, a database's licence (ODbL 4.3), all holders of a right, then the names alone. A line has room for two or three.
 */
const RANK: readonly InView["form"][] = ["notice", "prescribed", "cautioned", "labelled", "holders", "changed", "name", "unruled", "inside"];
export const rankOf = (v: InView): number => RANK.indexOf(v.form);
