/**
 * A source of a licence class nobody has ruled on is caught here (data-steward ruling FS8): it may not fold with its data
 * until the steward has read the class. The list is the API's own, as recorded; a new recording with a new class is red.
 */
import { readFileSync } from "node:fs";
import { FOLD_RULED_LICENCES, alwaysShownText } from "@viafrei/design";
import { describe, expect, it } from "vitest";
import { oncePerPage } from "../src/shared/licence-class.js";

type Source = { readonly family: string; readonly licence: string; readonly attribution: string | null };
const SOURCES = (JSON.parse(readFileSync(new URL("./fixtures/api-snapshots/listSources.json", import.meta.url), "utf8")) as { data: Source[] }).data;

/** Another spelling of a ruled class: the same licence in other words. */
const SPELLINGS: Readonly<Record<string, string>> = {
  "Creative Commons Zero 1.0 Universal (CC0 1.0)": "CC0 1.0",
  "Open Database License 1.0": "ODbL 1.0",
  "Open Database License 1.0 (ODbL 1.0)": "ODbL 1.0",
  "Open Data (freie Nutzung), keine benannte Lizenz": "LICENSE_FREE_USE_OPEN_DATA",
  "Keine Lizenz gesetzt (AFIR-Datenbereitstellung, Art. 20 VO (EU) 2023/1804)": "AFIR Art. 20, keine Lizenz angegeben",
};

/** The sources of no known class: neither ruled nor always shown. */
const unknownClasses = (sources: readonly Source[]): string[] => [
  ...new Set(
    sources
      .filter((s) => !FOLD_RULED_LICENCES.includes(SPELLINGS[s.licence] ?? s.licence))
      .filter((s) => !alwaysShownText(s.attribution ?? ""))
      .map((s) => s.licence),
  ),
];

describe("the licence classes of the sources", () => {
  it("catches a source of a class nobody has ruled on", () => {
    expect(unknownClasses([{ family: "zz", licence: "Musterlizenz 1.0", attribution: "Daten: Musterstadt" }])).toEqual(["Musterlizenz 1.0"]);
  });
  it("every source of the recorded list is of a ruled class, or its lines are always shown", () => {
    expect(SOURCES.length).toBeGreaterThan(300);
    expect(unknownClasses(SOURCES), "a new class: ask the data steward, then add it to FOLD_RULED_LICENCES").toEqual([]);
  });
  it("every class stands at its data or once per page as the steward ruled, a new one at its data", () => {
    // 2026-12-30: what stands in view at the data; the last two are asked of the steward, and stand there until then
    const atTheData = /^(?:ODbL|Open Database License|GeoNutzV|CC BY 3\.0|Nutzungsbedingungen Toll Collect|CC BY 4\.0 plus the MTS-K|lizenzfrei|LICENSE_RESTRICTED_USE)/u;
    const wrong = [...new Set(SOURCES.map((s) => s.licence))].filter((x) => oncePerPage(x) === atTheData.test(x));
    expect(wrong, "a class nobody has placed").toEqual([]);
  });
  it("every spelling names a ruled class", () => {
    for (const ruled of Object.values(SPELLINGS)) expect(FOLD_RULED_LICENCES).toContain(ruled);
  });
});
