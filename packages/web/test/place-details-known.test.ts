/** "Details are unknown" stands only where nothing is stated of a place: every member of every row type of the contract says something of it, or is named here as one that does not. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { calledOf, placeName } from "../src/features/facts/name.js";
import type { Schema } from "./schema-violations.js";

type Schemas = Readonly<Record<string, Schema>>;
const json = (name: string): unknown => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8"));
const PINNED = (json("api-openapi.json") as { readonly components: { readonly schemas: Schemas } }).components.schemas;
const NEXT = (json("api-next-schemas.json") as { readonly schemas: Schemas }).schemas;
const ALL: Schemas = { ...PINNED, ...NEXT };

/** Members that say nothing of the place itself. */
const SAYS_NOTHING: Readonly<Record<string, readonly string[]>> = {
  "what it is called, which the sentence says or finds missing": ["name", "kind", "category", "operator", "operatorKey", "brand"],
  "where it is": ["address", "street", "houseNo", "houseNumber", "number", "zip", "postcode", "place", "town", "nearStreet", "road", "junction", "nearestExit", "whereabouts", "location", "distanceM"],
  "which row it is": ["id", "slug"],
  "whose statement it is, and of when": ["sourceFamily", "alsoSourceFamilies", "alsoFamilies", "fromRegister", "ruleStatedBy", "termsRequired", "sourceVersion", "sourceEnded", "dataAsOf", "extractDate", "osmDataAsOf", "factsStatedOn", "factsUpdatedAt", "factsReadAt", "openingHoursAsOf", "openingObservedAt"],
  "what lies near it": ["nearbyAmenities", "nearestCharging"],
};
const SILENT = new Set(Object.values(SAYS_NOTHING).flat());
const properties = (s: Schema | undefined): Readonly<Record<string, Schema>> => (s?.["properties"] ?? {}) as Readonly<Record<string, Schema>>;
/** The rows the site names a place by: each with facts of a place, and the two whose facts stand in members of their own. */
const ROWS = [...new Set([...Object.keys(ALL).filter((n) => "moreFacts" in properties(ALL[n])), "FuelStation", "NearbyAmenity"])];

/** A value the schema allows, with something in every part of it. */
function sample(s: Schema): unknown {
  const ref = s["$ref"];
  if (typeof ref === "string") return sample(ALL[ref.split("/").pop()!]!);
  const values = s["enum"] as readonly unknown[] | undefined;
  if (values !== undefined) return values[0];
  if (s["properties"] !== undefined) return Object.fromEntries(Object.entries(properties(s)).map(([k, v]) => [k, sample(v)]));
  const type = [s["type"]].flat()[0];
  const of: Readonly<Record<string, () => unknown>> = { array: () => [sample(s["items"] as Schema)], object: () => ({ level: "1" }), boolean: () => true, integer: () => 1, number: () => 1.5 };
  return of[String(type)]?.() ?? "x";
}

describe("a place without a name", () => {
  it.each(ROWS)("%s: every member is a fact of it, or named as none", (name) => {
    const all = { ...properties(PINNED[name]), ...properties(NEXT[name]) };
    expect(Object.keys(all).length).toBeGreaterThan(3);
    const more = Object.keys(all).filter((k) => calledOf({ [k]: sample(all[k]!) }).more);
    expect({ known: more.filter((k) => SILENT.has(k)), missed: Object.keys(all).filter((k) => !more.includes(k) && !SILENT.has(k)) }).toEqual({ known: [], missed: [] });
  });
  it("every member named as none is one of a row's", () => {
    const sent = new Set(ROWS.flatMap((n) => [...Object.keys(properties(PINNED[n])), ...Object.keys(properties(NEXT[n]))]));
    expect([...SILENT].filter((k) => !sent.has(k))).toEqual([]);
  });
  it.each<readonly [string, Readonly<Record<string, unknown>>, string]>([
    ["a lorry park with its places for lorries", { capacityTruck: 20 }, "Parkplatz, Betreiber unbekannt"],
    ["a charging site with a point", { kind: "charging_station", chargePoints: [{ id: "1" }] }, "Ladesäule, Betreiber unbekannt"],
    ["one that needs no card", { terms: { card: false, free: null, open247: null, public: null } }, "Parkplatz, Betreiber unbekannt"],
    ["members that are there and state nothing", { capacityTruck: null, amenities: { present: [], absent: [] }, occupancy: { state: "unknown", free: null, observedAt: "2026-12-31T10:00:00Z", sourceFamily: "osm" }, openingHours: { alwaysOpen: false, times: [], exceptions: [], text: null, publicHolidays: "not_stated" }, openingState: "unknown", access: "unknown", chargePoints: [] }, "Parkplatz, nähere Angaben unbekannt"],
  ])("%s", (_, row, wanted) => expect(placeName("de", calledOf({ kind: "parking", ...row }))).toBe(wanted));
});
