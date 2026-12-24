/**
 * viafrei-api#563: a city says that it records few roadworks outside its centre. The API credits it for a place in the
 * city whether or not it gives a row of its; the roads card then shows the sentence beside the city's credit, also when
 * every row it lists is another source's.
 */
import { describe, expect, it } from "vitest";
import { renderPlaceCards, type PlaceCardReads } from "../src/blocks/place-cards.js";
import type { BlockRead } from "../src/blocks/common.js";
import { snapshotOf } from "./api-mock.js";
import { first, text as textOf } from "@viafrei/design/testing";

type Json = Record<string, unknown>;
const NOW = new Date("2026-12-24T09:00:00Z");
const SAID = "Die Stadt trägt Baustellen vor allem in der Innenstadt ein.";
const NONE: PlaceCardReads = { roads: null, weather: null, parking: null, lorry: null, charging: null, nearby: null, stops: null, speed: null };
const credit = (family: string, domain = "roads"): Json => ({ family, domain, publisher: `Amt ${family}`, text: `Quelle ${family}`, licence: "dl-de/by-2-0", licenceUrl: "https://www.govdata.de/dl-de/by-2-0", url: "https://example.org/", shareAlike: false });
const said = (...families: string[]): Json => Object.fromEntries(families.map((f) => [f, { condition: [SAID], purpose: [] }]));

function card(families: Json[], notesByFamily: Json, rows: readonly string[] = ["zz_land"], data: Json = {}, around: Json = {}): string {
  const s = snapshotOf<{ data: Json; meta: Json }>("listRoadConditions")!;
  const row = { ...(s.data["situations"] as Json[])[0], alsoFrom: [], road: "B2" };
  const conditions = Object.values(notesByFamily).flatMap((n) => (n as { condition: string[] }).condition);
  const roads = {
    data: { ...s.data, situations: rows.map((f, i) => ({ ...row, id: `${f}:${String(i)}`, sourceFamily: f })), ...data },
    meta: { ...s.meta, warnings: [], attribution: families, freshness: [], notes: { condition: conditions, purpose: [] }, notesByFamily, around },
    heldMs: 0, stale: false,
  } as unknown as BlockRead;
  return textOf(first(renderPlaceCards("de", { ...NONE, roads }, { label: "Musterstadt", slug: "musterstadt", now: NOW }), "#pcard-roads")!);
}

describe("the roads card and what a source says of its data", () => {
  it("shows it once beside the city's credit, though every row is another source's", () => {
    const text = card([credit("zz_land"), credit("zz_stadt")], said("zz_stadt"));
    expect(text.split(SAID)).toHaveLength(2);
    expect(text).toContain("Quelle zz_stadt");
    expect(text).toContain("Quelle zz_land");
  });
  it("shows it with a row of the city's, and with no row at all", () => {
    expect(card([credit("zz_stadt")], said("zz_stadt"), ["zz_stadt"]).split(SAID)).toHaveLength(2);
    expect(card([credit("zz_stadt")], said("zz_stadt"), []).split(SAID)).toHaveLength(2);
  });
  it("credits no source for nothing: one that says nothing, one of another domain, one the answer names elsewhere", () => {
    expect(card([credit("zz_land"), credit("zz_stadt")], {})).not.toContain("Quelle zz_stadt");
    expect(card([credit("zz_land"), credit("zz_stadt", "weather")], said("zz_stadt"))).not.toContain("Quelle zz_stadt");
    expect(card([credit("zz_land"), credit("zz_stadt")], said("zz_stadt"), ["zz_land"], { lorry: { networks: [{ covered: false, coveredFamilies: ["zz_stadt"] }] } })).not.toContain("Quelle zz_stadt");
    expect(card([credit("zz_land"), credit("zz_stadt")], said("zz_stadt"), ["zz_land"], {}, { roadContext: [{ kind: "x", sourceFamily: "zz_stadt" }] })).not.toContain("Quelle zz_stadt");
  });
});
