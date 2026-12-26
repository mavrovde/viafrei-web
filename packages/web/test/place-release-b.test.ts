/**
 * Release B on the place cards (viafrei-api release/b): the stops card's step-free survey (`listStopBoards`
 * include=survey), the road card's lorry networks (`listRoadConditions` include=lorry) and the parking card's nearest
 * charging site (`listParkingOptions` include=nearest_charging), said as prod 0.11.7 said them — and nothing, with no
 * error, from an answer without them (today's API). The world's Release B parts carry the release's required fields.
 */
import { describe, expect, it } from "vitest";
import { all, text } from "@viafrei/design/testing";
import type { BlockRead } from "../src/blocks/common.js";
import { equipmentHtml, stopEquipment } from "../src/features/place/stop-survey.js";
import { placeLorry } from "../src/blocks/place-lorry.js";
import { nearChargerFamilies, placeChargerHtml } from "../src/features/place/parking-near.js";
import { sourcesFoot } from "../src/blocks/common.js";
import { parkingOptions, roadLorry } from "../e2e/api-world-place.js";
import { attributionOf, stopBoards } from "../e2e/api-world-station.js";
import type { Lang } from "../src/site/pages.js";

const stopSurveyHtml = (lang: Lang, survey: unknown, facilities: unknown = null): string => equipmentHtml(lang, stopEquipment(lang, survey, facilities, []));

const textOf = (html: string): string => html.replace(/<[^>]+>/gu, "").replace(/\s+/gu, " ").trim();
const KOELN = "50.9413,6.9583";

/** The release's required fields (viafrei-api release/b `api/openapi.json`), each part's. */
const REQUIRED = {
  StopSurvey: ["source", "validated", "lifts", "ramps", "guidance", "stepFree"],
  NearestCharging: ["name", "operator", "maxPowerKw", "distanceM", "sourceFamily", "location"],
  RoadLorry: ["networks", "longLorryRoads", "longCreditedFamilies", "note", "odblOffer"],
  RoadLorryNetwork: ["network", "covered", "coveredFamilies", "creditedFamilies", "groups", "kinds", "odblDatabases", "priority", "readDates", "restrictions"],
  RoadLorryRestriction: ["id", "kind", "group", "value", "unit", "sign", "publishedText", "additionalSigns", "street", "municipality", "direction", "days", "times", "distanceM", "location", "sourceFamily", "sourceFamilies"],
} as const;
const keysOf = (o: unknown): string[] => Object.keys(o as object).sort();

describe("the stand-in's Release B parts carry the release's fields, only when asked", () => {
  it("stops: the Dom stop's survey with include=survey, none without", () => {
    const asked = stopBoards(new URLSearchParams({ at: KOELN, radius_m: "5000", include: "survey" })) as { stops: Record<string, unknown>[] };
    const surveyed = asked.stops.filter((s) => s["survey"] !== undefined);
    expect(surveyed).toHaveLength(1);
    expect(keysOf(surveyed[0]!["survey"])).toEqual([...REQUIRED.StopSurvey].sort());
    const plain = stopBoards(new URLSearchParams({ at: KOELN, radius_m: "5000" })) as { stops: Record<string, unknown>[] };
    expect(plain.stops.some((s) => "survey" in s)).toBe(false);
    expect(attributionOf({ sources: ["vbb_haltestellenzugaenge"] })).toHaveLength(1);
  });

  it("parking: the Messe site's nearest charger with include=nearest_charging, absent without", () => {
    const asked = parkingOptions(new URLSearchParams({ at: KOELN, radius_m: "5000", include: "nearest_charging" })) ?? [];
    const with_ = asked.filter((r) => r["nearestCharging"] !== undefined);
    expect(with_).toHaveLength(1);
    expect(keysOf(with_[0]!["nearestCharging"])).toEqual([...REQUIRED.NearestCharging].sort());
    expect((parkingOptions(new URLSearchParams({ at: KOELN, radius_m: "5000" })) ?? []).some((r) => "nearestCharging" in r)).toBe(false);
  });

  it("roads: the lorry part around Köln, every network and restriction whole; none elsewhere", () => {
    const l = roadLorry(KOELN)!;
    expect(keysOf(l)).toEqual([...REQUIRED.RoadLorry].sort());
    for (const n of l.networks) expect(keysOf(n)).toEqual([...REQUIRED.RoadLorryNetwork].sort());
    for (const r of l.networks.flatMap((n) => n.restrictions)) expect(keysOf(r)).toEqual([...REQUIRED.RoadLorryRestriction].sort());
    expect(roadLorry("52.52,13.405")).toBeUndefined();
  });
});

describe("the stations card's survey line (#1075)", () => {
  it("a city publisher is named, its counts said, behind the facilities fold", () => {
    const html = stopSurveyHtml("de", { source: "vbb_haltestellenzugaenge", validated: null, lifts: 3, ramps: 0, guidance: 0, stepFree: null });
    expect(textOf(html)).toBe("AusstattungErhebung VBB: 3 Aufzüge");
    expect(all(html, "details").map((e) => e.attrs["class"])).toContain("pcard__more");
    expect(textOf(stopSurveyHtml("en", { source: "vbb_haltestellenzugaenge", validated: null, lifts: 1, ramps: 2, guidance: 0, stepFree: null }))).toContain("survey by VBB: 1 lift, 2 ramps");
  });
  it("a BFRK survey says its data status: checked only when validated", () => {
    const de = (validated: boolean | null) => textOf(stopSurveyHtml("de", { source: "bfrk_spnv", validated, lifts: 2, ramps: 0, guidance: 0, stepFree: "yes", boarding: { level: 1, limited: 0, none: 0 } }));
    expect(de(true)).toMatch(/^AusstattungBFRK-Erhebung: /u);
    expect(de(null)).toContain("BFRK-Erhebung, ungeprüft: ");
  });
  it("nothing from an answer without a survey, or a survey that counted nothing", () => {
    expect(stopSurveyHtml("de", undefined)).toBe("");
    expect(stopSurveyHtml("de", { source: "vbb_haltestellenzugaenge", validated: null, lifts: 0, ramps: 0, guidance: 0, stepFree: null })).toBe("");
  });
});

describe("the parking card's charger line (#891 C3)", () => {
  const charger = { name: "Ladepark Messe", operator: "RheinEnergie", maxPowerKw: 150, distanceM: 110, sourceFamily: "afir_chargecloud_stat" };
  it("names the power, the distance and the operator, in the page's words", () => {
    expect(textOf(placeChargerHtml("de", charger))).toBe("In der Nähe (Luftlinie): Ladesäule 150 kW, 110 m (RheinEnergie)");
    expect(textOf(placeChargerHtml("en", charger))).toBe("Nearby (straight line): EV charger 150 kW, 110 m (RheinEnergie)");
    expect(all(placeChargerHtml("de", charger), 'span[translate="no"]').map(text)).toContain("RheinEnergie");
    // linked to its point where the answer gives one (`nearestCharging.location`), unlinked where it does not
    expect(placeChargerHtml("de", { ...charger, location: { lat: 50.9475, lon: 6.9822 } })).toMatch(/href="https:\/\/www\.openstreetmap\.org\/\?mlat=50\.9475\d*&amp;mlon=6\.9822/u);
    expect(placeChargerHtml("de", charger)).not.toContain("openstreetmap.org");
  });
  it("credits the charger's family, and says nothing from an answer without one", () => {
    expect(nearChargerFamilies([{ nearestCharging: charger }, {}])).toEqual([{ sourceFamily: "afir_chargecloud_stat" }]);
    expect(placeChargerHtml("de", undefined)).toBe("");
    expect(nearChargerFamilies([{}])).toEqual([]);
  });
});

describe("the road card's lorry block (#943, #1193)", () => {
  const read = (data: unknown): BlockRead => ({
    data,
    meta: { generatedAt: "2026-12-11T00:00:00Z", attribution: attributionOf({ sources: ["lorry_sevas_nrw"] }), notes: { condition: [], purpose: [] }, notesByFamily: {} } as unknown as BlockRead["meta"],
    heldMs: 0,
    stale: false,
  });
  it("one block per covering network, its ODbL line inside it, kept out of the foot", () => {
    const l = placeLorry("de", read({ situations: [], lorry: roadLorry(KOELN) }));
    expect((l.html.match(/class="pcard__lorry-db"/gu) ?? []).length).toBe(1);
    const t = textOf(l.html);
    expect(t).toContain("Lkw-Beschränkungen im Umkreis von 5 km (NRW.Mobidrom (SEVAS), gesondert geführte Datenbank unter ODbL 1.0):");
    expect(t).toContain("Durchfahrtshöhe 3,8");
    expect(t).toContain("Trankgasse, Köln");
    expect(t).toContain("Weitere Einträge im Umkreis: 1, davon ohne Straßenangabe: 1.");
    expect(t).toContain("Lkw-Vorrangrouten im Umkreis: Rheinuferstraße, Severinsbrücke");
    expect(all(l.html, "footer.pcard__lorry-credit p.credit").length).toBeGreaterThan(0);
    expect([...l.inBlock]).toEqual(["lorry_sevas_nrw"]);
    expect(l.foot).toEqual([]);
    // the foot's short line names the in-block publisher too (#1120)
    expect(textOf(sourcesFoot("de", '<p class="credit">Autobahn GmbH des Bundes, dl-de/by-2-0</p>', l.inBlockCredits))).toContain("NRW.Mobidrom GmbH");
  });
  it("nothing from an answer without the lorry part (today's API), or with no network covering the point", () => {
    expect(placeLorry("de", read({ situations: [] })).html).toBe("");
    const none = roadLorry(KOELN)!;
    expect(placeLorry("de", read({ situations: [], lorry: { ...none, networks: none.networks.map((n) => ({ ...n, covered: false })) } })).html).toBe("");
  });
});
