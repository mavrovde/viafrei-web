/**
 * viafrei-api#563: a city says that it records few roadworks outside its centre. The API credits it for a place in the
 * city whether or not it gives a row of its; the roads card then shows the sentence beside the city's credit, also when
 * every row it lists is another source's.
 */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { renderPlaceCards, type PlaceCardReads } from "../src/blocks/place-cards.js";
import type { BlockRead } from "../src/blocks/common.js";
import { nearbyCard, type StationHeader } from "../src/blocks/station-page.js";
import { holdSourceRows, sourceRowsOf } from "../src/site/source-list.js";
import { snapshotOf } from "./api-mock.js";
import { first, text as textOf } from "@viafrei/design/testing";

type Json = Record<string, unknown>;
const NOW = new Date("2026-12-24T09:00:00Z");
const SAID = "Die Stadt trägt Baustellen vor allem in der Innenstadt ein.";
const NONE: PlaceCardReads = { roads: null, weather: null, parking: null, lorry: null, charging: null, nearby: null, stops: null, speed: null };
const credit = (family: string, domain = "roads"): Json => ({ family, domain, publisher: `Amt ${family}`, text: `Quelle ${family}`, licence: "dl-de/by-2-0", licenceUrl: "https://www.govdata.de/dl-de/by-2-0", url: "https://example.org/", shareAlike: false });
const said = (...families: string[]): Json => Object.fromEntries(families.map((f) => [f, { condition: [SAID], purpose: [] }]));

/** The API's source list with `family` and the notes its licence asks. */
function list(family: string, condition: readonly string[]): void {
  const recorded = JSON.parse(readFileSync(new URL("./fixtures/api-snapshots/listSources.json", import.meta.url), "utf8")) as { data: Json[]; meta: Json };
  const row = { ...recorded.data[0], family, attribution: `Quelle ${family}` };
  holdSourceRows(sourceRowsOf({ data: [...recorded.data, row], meta: { ...recorded.meta, notesByFamily: { [family]: { condition, purpose: [] } } } }));
}
afterEach(() => holdSourceRows(null));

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
  it("shows it though the answer names the city in its Stands and its counts", () => {
    const data = { sourceStamps: [{ family: "zz_stadt", lastCheckedAt: NOW.toISOString(), unchangedSince: null, possiblyStale: false }], counts: [{ sourceFamily: "zz_land", situations: 1 }, { sourceFamily: "zz_stadt", situations: 4 }] };
    const text = card([credit("zz_land"), credit("zz_stadt")], said("zz_stadt"), ["zz_land"], data);
    expect(text.split(SAID)).toHaveLength(2);
    expect(text).toContain("Quelle zz_stadt");
  });
  it("shows it on the roads card though the city reaches the page only as the second source of an Autobahn row", () => {
    const row = { ...(snapshotOf<{ data: { situations: Json[] } }>("listRoadConditions")!.data.situations)[0], id: "a:1", sourceFamily: "autobahn", alsoFrom: ["zz_stadt"], road: "A9" };
    const land = { ...row, id: "b:1", sourceFamily: "zz_land", alsoFrom: [], road: "B2" };
    for (const situations of [[row, land], [row]]) expect(card([credit("autobahn"), credit("zz_land"), credit("zz_stadt")], said("zz_stadt"), [], { situations }).split(SAID)).toHaveLength(2);
  });
  it("shows it with no road row beside a lorry network's credit", () => {
    const lorry = { longCreditedFamilies: ["zz_lkw"] };
    expect(card([credit("zz_lkw"), credit("zz_stadt")], said("zz_stadt"), [], { lorry }).split(SAID)).toHaveLength(2);
  });
  it("leaves Autobahn GmbH's own to the motorways card, and a condition of the licence alone to the source's rows", () => {
    expect(card([credit("zz_land"), credit("autobahn")], said("autobahn"))).not.toContain(SAID);
    list("zz_stadt", [SAID]);
    expect(card([credit("zz_land"), credit("zz_stadt")], said("zz_stadt"))).not.toContain(SAID);
    const both = { zz_stadt: { condition: ["Eine Bedingung.", SAID], purpose: [] } };
    expect(card([credit("zz_land"), credit("zz_stadt")], both)).toContain(SAID);
  });
  it("credits no source for nothing: one that says nothing, one of another domain, one of the road context", () => {
    expect(card([credit("zz_land"), credit("zz_stadt")], {})).not.toContain("Quelle zz_stadt");
    expect(card([credit("zz_land"), credit("zz_stadt", "weather")], said("zz_stadt"))).not.toContain("Quelle zz_stadt");
    expect(card([credit("zz_land"), credit("zz_stadt")], said("zz_stadt"), ["zz_land"], {}, { roadContext: [{ kind: "x", sourceFamily: "zz_stadt" }] })).not.toContain("Quelle zz_stadt");
  });
});

describe("the station's traffic and what a source says of its data", () => {
  const h = { slug: "musterstadt-hbf", name: "Musterstadt Hbf" } as unknown as StationHeader;
  const station = (families: Json[], notesByFamily: Json, rows: readonly string[]): string => {
    const s = snapshotOf<{ data: Json; meta: Json }>("listRoadConditions")!;
    const row = { ...(s.data["situations"] as Json[])[0], alsoFrom: [], road: "B2", distanceM: 300 };
    const data = { ...s.data, situations: rows.map((f, i) => ({ ...row, id: `${f}:${String(i)}`, sourceFamily: f })) };
    const roads = { data, meta: { ...s.meta, warnings: [], attribution: families, freshness: [], notes: { condition: [], purpose: [] }, notesByFamily }, heldMs: 0, stale: false } as unknown as BlockRead;
    return textOf(first(nearbyCard("de", h, null, roads, null, NOW), "#pcard-station-nearby")!);
  };
  it("shows it with no row at all, and only the stating source's credit", () => {
    const text = station([credit("zz_land"), credit("zz_stadt")], said("zz_stadt"), []);
    expect(text.split(SAID)).toHaveLength(2);
    expect(text).toContain("Quelle zz_stadt");
    expect(text).not.toContain("Quelle zz_land");
  });
  it("shows it with only other sources' rows", () => {
    const text = station([credit("zz_land"), credit("zz_stadt")], said("zz_stadt"), ["zz_land"]);
    expect(text.split(SAID)).toHaveLength(2);
    expect(text).toContain("Quelle zz_land");
  });
  it("credits nobody where no source says anything but its licence's conditions", () => {
    expect(station([credit("zz_land"), credit("zz_stadt")], {}, [])).not.toContain("Quelle");
    list("zz_stadt", [SAID]);
    expect(station([credit("zz_land"), credit("zz_stadt")], said("zz_stadt"), [])).not.toContain("Quelle");
  });
});
