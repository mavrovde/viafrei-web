/**
 * A source of a licence class nobody has ruled on is caught here (data-steward ruling FS8): it may not fold with its data
 * until the steward has read the class. The list is the API's own, as recorded; a new recording with a new class is red.
 */
import { readFileSync } from "node:fs";
import { FOLD_RULED_LICENCES, alwaysShownText } from "@viafrei/design";
import { all, text } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import { sourcesFoot } from "../src/blocks/common.js";
import { type Attribution, metaOf } from "../src/shared/answer-meta.js";
import { creditsOf } from "../src/shared/credit-lines.js";
import { oncePerPage } from "../src/shared/licence-class.js";
import { creditTextOf } from "../src/site/summary-credit.js";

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
    // 2026-12-30: what stands in view at the data; the last two are ruled there by the name of the licence
    const atTheData = /^(?:ODbL|Open Database License|GeoNutzV|CC BY 3\.0|Nutzungsbedingungen Toll Collect|CC BY 4\.0 plus the MTS-K|lizenzfrei|LICENSE_RESTRICTED_USE)/u;
    const wrong = [...new Set(SOURCES.map((s) => s.licence))].filter((x) => oncePerPage(x) === atTheData.test(x));
    expect(wrong, "a class nobody has placed").toEqual([]);
  });
  it("the steward's rulings by name: a use bound to its purpose stands at the data, open data without a named licence once per page", () => {
    for (const licence of ["LICENSE_RESTRICTED_USE_FREE_OF_CHARGE", "lizenzfrei (conditionForUse)"]) {
      expect(SOURCES.some((s) => s.licence === licence), licence).toBe(true);
      expect(oncePerPage(licence), licence).toBe(false);
    }
    expect(oncePerPage("LICENSE_FREE_USE_OPEN_DATA")).toBe(true);
  });
  it("every source of the DWD, and the BKG's register of places, stays in view at the data, whole, on a page of any kind", () => {
    const asked = SOURCES.filter((s) => s.family.startsWith("dwd_") || s.family === "bkg_gvisys");
    expect(asked.map((s) => s.family)).toEqual(expect.arrayContaining(["bkg_gvisys", "dwd_road_forecast", "dwd_warnings", "dwd_warnings_en"]));
    for (const s of asked) {
      const line = s.attribution ?? expect.fail(`${s.family} has no line`);
      expect(alwaysShownText(line), s.family).toBe(true);
      const credit: Attribution = { family: s.family, domain: "x", publisher: s.family, text: line, licence: s.licence, licenceUrl: "https://example.org/l", shareAlike: false, shareAlikeOffer: null, termsUrl: null, sourceUrl: "https://example.org/s" };
      const meta = metaOf({ requestId: "r", generatedAt: "2026-12-30T00:00:00Z", language: "de", asOf: null, attribution: [credit], notes: { condition: [], purpose: [] }, warnings: [] }) ?? expect.fail("no meta");
      for (const overview of [false, true]) {
        const foot = sourcesFoot("de", creditsOf({ lang: "de", meta }, [credit]), "", overview);
        const folded = all(foot, "details").map((d) => text(d)).join(" ");
        const shown = all(foot, "p.credit").map((p) => text(p)).filter((x) => !folded.includes(x));
        expect(shown.map((x) => x.slice(0, line.length)), `${s.family} ${String(overview)}`).toContain(creditTextOf(credit).slice(0, line.length));
      }
    }
  });
  it("every spelling names a ruled class", () => {
    for (const ruled of Object.values(SPELLINGS)) expect(FOLD_RULED_LICENCES).toContain(ruled);
  });
});
