/**
 * The ports of prod 0.11.7 this branch carries for the station and place pages: the road sites (`foldRoadSites`), a
 * KVB unit's Kennung (`kvbUnitLabel`), a departure's own line colour (`lineColourOf`) and a stop's "Ausstattung"
 * disclosure naming what is out of service. The rows are SYNTHETIC, shaped as the contract's.
 */
import { describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import type { Situation } from "../src/features/situation/situation.js";
import { departureOf } from "../src/features/station/departures.js";
import { lineBadge, lineColourOf } from "../src/features/station/line-badge.js";
import { equipmentHtml, stopEquipment } from "../src/features/place/stop-survey.js";
import { foldRoadSites, ROAD_SITE_FOLD_M, roadSiteKey, siteSituation } from "../src/lib/road-sites.js";
import type { Lang } from "../src/site/pages.js";

const stopSurveyHtml = (lang: Lang, survey: unknown, facilities: unknown = null): string => equipmentHtml(lang, stopEquipment(lang, survey, facilities, []));

const sit = (id: string, o: Partial<Situation>): Situation => ({
  id, kind: "roadworks", direction: "north", directionText: "Richtung Köln", location: { lat: 50.9, lon: 6.9 },
  validity: { from: "2026-12-01T00:00:00Z", until: null }, lanes: null, delayMin: null,
  headline: "A3 Köln-Mülheim - Leverkusen", description: null, textLanguage: "de", road: "A3", ...o,
}) as Situation;
/** A point `m` metres north of 50.9, 6.9. */
const north = (m: number): { lat: number; lon: number } => ({ lat: 50.9 + m / 111_195, lon: 6.9 });

describe("road sites (0.11.7's foldRoadSites)", () => {
  it("one works site's two directions are one row, said in both directions, its most severe member first", () => {
    const rows = [sit("a", {}), sit("b", { kind: "closure", direction: "south", headline: "A3 Leverkusen - Köln-Mülheim", location: north(800) })];
    const sites = foldRoadSites(rows, (x) => x);
    expect(sites).toHaveLength(1);
    expect(sites[0]!.members.map((x) => x.id)).toEqual(["a", "b"]);
    const one = siteSituation(sites[0]!, (x) => x);
    expect([one.id, one.kind, one.direction, one.directionText]).toEqual(["b", "closure", "both", null]);
  });
  it("a jam, a far member, another road or another stretch is never folded", () => {
    expect(roadSiteKey(sit("j", { kind: "jam" }))).toBeNull();
    const rows = [sit("a", {}), sit("far", { location: north(ROAD_SITE_FOLD_M + 200) }), sit("b9", { road: "B9", headline: "B9 Köln-Mülheim - Leverkusen" }), sit("x", { headline: "A3 Dellbrück - Bergisch Gladbach" })];
    expect(foldRoadSites(rows, (x) => x)).toHaveLength(4);
  });
  it("a street's two works fold only within 250 m, by their place text", () => {
    const street = (id: string, m: number): Situation => sit(id, { road: null, headline: "Baustelle", description: "Köln, Aachener Straße", location: north(m) });
    expect(foldRoadSites([street("a", 0), street("b", 200)], (x) => x)).toHaveLength(1);
    expect(foldRoadSites([street("a", 0), street("b", 400)], (x) => x)).toHaveLength(2);
    // a street message with no place text is never folded: its headline alone is a generic word
    const bare = (id: string): Situation => sit(id, { road: null, headline: "Bauarbeiten", description: null });
    expect(roadSiteKey(bare("a"))).toBeNull();
    expect(foldRoadSites([bare("a"), bare("b")], (x) => x)).toHaveLength(2);
  });
});

describe("a departure's own line colour (0.11.7's lineColourOf)", () => {
  it("BVG's U7 blue fills the badge with white text; a colour no ink reaches 4.5:1 on, or none, keeps the mode's token", () => {
    expect(lineColourOf("0065AE")).toEqual({ bg: "#0065ae", ink: "light" });
    expect(lineColourOf("#ffd800")).toEqual({ bg: "#ffd800", ink: "dark" });
    expect(lineColourOf("#808080")).toBeNull();
    expect(lineColourOf("blue")).toBeNull();
    expect(lineColourOf(undefined)).toBeNull();
    const html = lineBadge("U7", "subway", lineColourOf("#0065ae"));
    expect(first(html, "rect")?.attrs["fill"]).toBe("#0065ae");
    expect(first(html, "span.pcard__badge--own.pcard__badge--light")).not.toBeNull();
    expect(all(lineBadge("U7", "subway"), "svg")).toEqual([]);
  });
  it("the line name takes the ink the route's text colour names, when that ink reads on the fill", () => {
    // the feed's black text on yellow is the dark ink, its white text on blue the white
    expect(lineColourOf("#FFD800", "#000000")).toEqual({ bg: "#ffd800", ink: "dark" });
    expect(lineColourOf("#0065AE", "#FFFFFF")).toEqual({ bg: "#0065ae", ink: "light" });
    // a text colour that would not read (white on yellow) falls back to the better ink; a malformed one is ignored
    expect(lineColourOf("#FFD800", "#FFFFFF")).toEqual({ bg: "#ffd800", ink: "dark" });
    expect(lineColourOf("#0065AE", "white")).toEqual({ bg: "#0065ae", ink: "light" });
    expect(lineColourOf(null, "#FFFFFF")).toBeNull();
  });
  it("a departure takes the colour its answer carries, and none when the answer carries none", () => {
    const d = { plannedAt: "2026-12-01T10:00:00Z", line: "U7", routeType: 400 };
    expect(departureOf({ ...d, lineColor: "#0065AE", lineTextColor: "#FFFFFF" })?.colour).toEqual({ bg: "#0065ae", ink: "light" });
    expect(departureOf({ ...d, lineColor: "#FFD800", lineTextColor: "#000000" })?.colour).toEqual({ bg: "#ffd800", ink: "dark" });
    expect(departureOf({ ...d, lineColor: null, lineTextColor: null })?.colour).toBeNull();
    expect(departureOf(d)?.colour).toBeNull();
  });
});

describe("a stop's Ausstattung disclosure (#1147)", () => {
  const unit = (id: string, kind: string, state: string, family: string, position: string | null, label: string | null = null): Record<string, unknown> => ({ id, kind, state, sourceFamily: family, position, equipmentNo: null, label, descriptionShown: label === null });
  const fac = { facilities: [unit("equipment:kvb:009-01", "elevator", "inactive", "kvb_aufzugsstoerung", "Aufzug Dom/Hbf Bahnsteig", "009-01"), unit("equipment:kvb:009-51", "escalator", "active", "kvb_fahrtreppenstoerung", "Fahrtreppe Dom/Hbf", "009-51")] };
  it("its summary names what is out of service per kind; the line names a unit by its label where its source asks that its description is not shown", () => {
    const html = stopSurveyHtml("de", null, fac);
    expect(text(first(html, "summary")!)).toBe("Ausstattung · Aufzüge: 1 außer Betrieb");
    expect(text(first(html, ".pcard__fac")!)).toBe("außer Betrieb: 009-01");
    expect(html).not.toContain("Bahnsteig");
    expect(first(html, "details")?.attrs["open"]).toBeUndefined();
  });
  it("a unit out of service by its place, else its whole position, else its number, else its id", () => {
    const out = { ...unit("equipment:1", "elevator", "inactive", "db_fasta", "Aufzug 04 zu Gleis 2"), equipmentNo: "77" };
    const named = (u: Record<string, unknown>): string => text(first(stopSurveyHtml("de", null, { facilities: [u] }), ".pcard__fac")!);
    expect([named({ ...out, place: "zu Gleis 2" }), named(out), named({ ...out, place: null }), named({ ...out, place: null, equipmentNo: null }), named({ ...out, nameShared: true })]).toEqual(["zu Gleis 2", "Aufzug 04 zu Gleis 2", "77", "equipment:1", "77"].map((x) => `außer Betrieb: ${x}`));
    // two that would read alike are told by their whole positions, whatever their kinds: the line says none
    const pair = ["Aufzug 1", "Fahrtreppe 2"].map((n, i) => ({ ...out, id: n, kind: ["elevator", "escalator"][i], position: `${n} zu Bahnsteig 1/2`, place: "zu Bahnsteig 1/2" }));
    expect(text(first(stopSurveyHtml("de", null, { facilities: pair }), ".pcard__fac")!)).toBe("außer Betrieb: Aufzug 1 zu Bahnsteig 1/2, Fahrtreppe 2 zu Bahnsteig 1/2");
  });
  it("in every language its words; with every unit working the summary is the bare word; no units and no survey, nothing", () => {
    expect(text(first(stopSurveyHtml("en", null, fac), "summary")!)).toBe("Facilities · Lifts: 1 out of service");
    const ok = { facilities: [unit("equipment:1", "elevator", "active", "db_fasta", "Gleis 1")] };
    expect(text(first(stopSurveyHtml("de", null, ok), "summary")!)).toBe("Ausstattung");
    expect(all(stopSurveyHtml("de", null, ok), ".pcard__fac strong")).toHaveLength(0);
    expect(stopSurveyHtml("de", null, null)).toBe("");
    expect(stopSurveyHtml("de", null, { facilities: [] })).toBe("");
  });
});
