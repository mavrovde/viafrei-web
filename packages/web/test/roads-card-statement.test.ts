/**
 * viafrei-api#563: a city says that it records few roadworks outside its centre. The API credits it for a place in the
 * city whether or not it gives a row of its, and names the sentence in `meta.statements`, where it stands among the
 * city's notes too; the roads card then shows it once beside the city's credit, also when every row is another source's.
 */
import { describe, expect, it } from "vitest";
import { renderPlaceCards } from "../src/features/place/set.js";
import type { PlaceCardReads } from "../src/features/place/reads.js";
import type { BlockRead } from "../src/blocks/common.js";
import { metaOf } from "../src/shared/answer-meta.js";
import { nearbyCard } from "../src/features/station/nearby.js";
import type { StationHeader } from "../src/features/station/sections.js";
import { snapshotOf } from "./api-mock.js";
import { all, first, text as textOf } from "@viafrei/design/testing";

type Json = Record<string, unknown>;
const NOW = new Date("2026-12-24T09:00:00Z");
const SAID = "Die Stadt trägt Baustellen vor allem in der Innenstadt ein.";
const NONE: PlaceCardReads = { roads: null, weather: null, parking: null, lorry: null, charging: null, nearby: null, stops: null, speed: null };
const credit = (family: string, domain = "roads"): Json => ({ family, domain, publisher: `Amt ${family}`, text: `Quelle ${family}`, licence: "dl-de/by-2-0", licenceUrl: "https://www.govdata.de/dl-de/by-2-0", url: "https://example.org/", shareAlike: false });
/** What an answer's meta carries of the notes: a condition of `families`, and, stated, the sentence as the source's own. */
type Notes = { readonly notesByFamily: Json; readonly statements?: readonly Json[] };
const noted = (...families: string[]): Notes => ({ notesByFamily: Object.fromEntries(families.map((f) => [f, { condition: ["Eine Bedingung.", SAID], purpose: [] }])) });
const said = (...families: string[]): Notes => ({ ...noted(...families), statements: families.map((family) => ({ family, text: SAID, textLanguage: "de", area: "01002000" })) });
const NOTHING: Notes = { notesByFamily: {} };

/** A road answer as the site reads it (`metaOf`). */
function roadsOf(data: Json, families: Json[], notes: Notes, around: Json = {}): BlockRead {
  const s = snapshotOf<{ data: Json; meta: Json }>("listRoadConditions")!;
  const condition = Object.values(notes.notesByFamily).flatMap((n) => (n as { condition: string[] }).condition);
  const attribution = families.map((a) => ({ ...(s.meta["attribution"] as Json[])[0], ...a }));
  const meta = metaOf({ ...s.meta, warnings: [], attribution, freshness: [], notes: { condition, purpose: [] }, ...notes, around })!;
  return { data: { ...s.data, ...data }, meta, heldMs: 0, stale: false } as unknown as BlockRead;
}

function cardHtml(lang: "de" | "ru", families: Json[], notes: Notes, rows: readonly string[] = ["zz_land"], data: Json = {}, around: Json = {}): string {
  const row = { ...(snapshotOf<{ data: Json }>("listRoadConditions")!.data["situations"] as Json[])[0], alsoFrom: [], road: "B2" };
  const roads = roadsOf({ situations: rows.map((f, i) => ({ ...row, id: `${f}:${String(i)}`, sourceFamily: f })), ...data }, families, notes, around);
  return renderPlaceCards(lang, { ...NONE, roads }, { label: "Musterstadt", slug: "musterstadt", now: NOW });
}
const card = (...a: Parameters<typeof cardHtml> extends [unknown, ...infer R] ? R : never): string => textOf(first(cardHtml("de", ...a), "#pcard-roads")!);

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
  it("marks it with the language the answer names for it", () => {
    const text = "Orașul înregistrează puține șantiere.";
    const notes = { notesByFamily: { zz_stadt: { condition: [text], purpose: [] } }, statements: [{ family: "zz_stadt", text, textLanguage: "ro", area: null }] };
    const marked = (n: Notes, lang: string): string[] => all(cardHtml("ru", [credit("zz_land"), credit("zz_stadt")], n), `#pcard-roads .credit__note[lang="${lang}"]`).map(textOf);
    expect(marked(notes, "ro")).toEqual([text]);
    expect(marked(said("zz_stadt"), "de")).toContain(SAID);
  });
  it("takes no note for a statement where the answer names none", () => {
    expect(card([credit("zz_land"), credit("zz_stadt")], noted("zz_stadt"))).not.toContain("Quelle zz_stadt");
  });
  it("leaves Autobahn GmbH's own to the motorways card, and one of the road context to its block", () => {
    expect(card([credit("zz_land"), credit("autobahn")], said("autobahn"))).not.toContain(SAID);
    expect(card([credit("zz_land"), credit("zz_stadt")], said("zz_stadt"), ["zz_land"], {}, { roadContext: [{ kind: "x", sourceFamily: "zz_stadt" }] })).not.toContain("Quelle zz_stadt");
  });
});

describe("the station's traffic and what a source says of its data", () => {
  const h = { slug: "musterstadt-hbf", name: "Musterstadt Hbf" } as unknown as StationHeader;
  const station = (families: Json[], notes: Notes, rows: readonly string[]): string => {
    const row = { ...(snapshotOf<{ data: Json }>("listRoadConditions")!.data["situations"] as Json[])[0], alsoFrom: [], road: "B2", distanceM: 300 };
    const roads = roadsOf({ situations: rows.map((f, i) => ({ ...row, id: `${f}:${String(i)}`, sourceFamily: f })) }, families, notes);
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
  it("credits nobody where the answer names no statement, whatever its notes", () => {
    for (const notes of [NOTHING, noted("zz_stadt")]) expect(station([credit("zz_land"), credit("zz_stadt")], notes, [])).not.toContain("Quelle");
  });
});
