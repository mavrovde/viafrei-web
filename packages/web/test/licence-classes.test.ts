/**
 * A source of a licence class nobody has ruled on is caught here (data-steward ruling FS8): it may not fold with its data
 * until the steward has read the class. The list is the API's own, as recorded; a new recording with a new class is red.
 */
import { readFileSync } from "node:fs";
import { FOLD_RULED_LICENCES, FOLD_UNRULED_CREDITS, alwaysShownText } from "@viafrei/design";
import { describe, expect, it } from "vitest";

type Source = { readonly family: string; readonly licence: string; readonly attribution: string | null };
const SOURCES = (JSON.parse(readFileSync(new URL("./fixtures/api-snapshots/listSources.json", import.meta.url), "utf8")) as { data: Source[] }).data;

/** Another spelling of a ruled class: the same licence in other words. */
const SPELLINGS: Readonly<Record<string, string>> = {
  "Creative Commons Zero 1.0 Universal (CC0 1.0)": "CC0 1.0",
  "Open Database License 1.0": "ODbL 1.0",
  "Open Database License 1.0 (ODbL 1.0)": "ODbL 1.0",
  "Keine Lizenz gesetzt (AFIR-Datenbereitstellung, Art. 20 VO (EU) 2023/1804)": "AFIR Art. 20, keine Lizenz angegeben",
};
/** Classes that wait for the steward's word. The list may only get shorter. */
const WAITING: readonly string[] = ["Open Data (freie Nutzung), keine benannte Lizenz"];

/** The sources of no known class: neither ruled, nor always shown, nor named as unruled. */
const unknownClasses = (sources: readonly Source[]): string[] => [
  ...new Set(
    sources
      .filter((s) => !FOLD_RULED_LICENCES.includes(SPELLINGS[s.licence] ?? s.licence))
      .filter((s) => !alwaysShownText(s.attribution ?? "") && !FOLD_UNRULED_CREDITS.some((re) => re.test(s.attribution ?? "")))
      .map((s) => s.licence),
  ),
];

describe("the licence classes of the sources", () => {
  it("catches a source of a class nobody has ruled on", () => {
    expect(unknownClasses([{ family: "zz", licence: "Musterlizenz 1.0", attribution: "Daten: Musterstadt" }])).toEqual(["Musterlizenz 1.0"]);
  });
  it("every source of the recorded list is of a ruled class, or its lines are always shown", () => {
    expect(SOURCES.length).toBeGreaterThan(300);
    expect(unknownClasses(SOURCES), "a new class: ask the data steward, then add it to FOLD_RULED_LICENCES or FOLD_UNRULED_CREDITS").toEqual(WAITING);
  });
  it("every spelling names a ruled class", () => {
    for (const ruled of Object.values(SPELLINGS)) expect(FOLD_RULED_LICENCES).toContain(ruled);
  });
});
