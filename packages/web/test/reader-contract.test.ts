/**
 * The readers of the facts and of the station page read what the API states: every member a reader names is a property of
 * one of its own schemas, in the pinned contract (`fixtures/api-openapi.json`) or, listed as such, in the coming one
 * (`fixtures/api-next-schemas.json`); the values of each list the site has words for are the contract's; and the rows the
 * tests hold are ones the contract allows. A name the API never sends (2026-12-30: `has_parking` for `parking`) showed
 * nothing on the page and failed no test.
 */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { WEEK } from "../src/features/facts/facts.js";
import { WORLD_REQUESTS } from "../e2e/api-world.js";
import { CHARGE, FACILITIES, FUEL, JUNCTION_PARK, MAPPED, NEED, OSM_FUEL, POI, SITE, UNNAMED } from "./fixtures/next-facts.js";
import { type Schema, violationsOf } from "./schema-violations.js";

type Schemas = Readonly<Record<string, Schema>>;
const json = (name: string): unknown => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8"));
const PINNED = (json("api-openapi.json") as { readonly components: { readonly schemas: Schemas } }).components.schemas;
const NEXT = (json("api-next-schemas.json") as { readonly schemas: Schemas }).schemas;

/** The properties of a schema and of the objects written out inside it; a schema it refers to is named by the reader itself. */
function propertiesOf(s: unknown): readonly string[] {
  if (typeof s !== "object" || s === null) return [];
  if (Array.isArray(s)) return s.flatMap(propertiesOf);
  const own = (s as Schema)["properties"];
  return [...(typeof own === "object" && own !== null ? Object.keys(own) : []), ...Object.values(s).flatMap(propertiesOf)];
}

/** What each reader is given. `own`: the names it reads of the site's own data (a date's parts, the reads, a request), never the API's. `unsent`: read, and in no contract: a line of a card that is never shown until the API states it. */
const READERS: Readonly<Record<string, { readonly of: readonly string[]; readonly own?: readonly string[]; readonly unsent?: readonly string[] }>> = {
  "facts/facts.ts": { of: ["ParkingSite", "OSMCarPark", "MotorwayCarPark", "NeedPlace", "Poi", "ChargingSite", "OSMFuelStation", "FuelStation", "StationStaff", "OpeningTimes", "OpeningException"] },
  "facts/html.ts": { of: [], own: ["free", "paid"] },
  "facts/kind.ts": { of: [], own: ["amenity", "de", "group", "kind", "needs", "words"] },
  "facts/name.ts": { of: ["ParkingSite", "OSMCarPark", "MotorwayCarPark", "NeedPlace", "Poi", "PoiPicked", "OSMFuelStation"], own: ["operator_withheld", "operator_private"] },
  "facts/rule.ts": { of: ["OSMCarPark", "MotorwayCarPark", "Poi", "PoiPicked"] },
  "facts/table.ts": { of: [], own: ["charging_station", "fuel", "open", "parking", "payment", "supermarket", "toilets", "wheelchair"] },
  "station/alerts.ts": { of: ["PageSection", "PageAlert"], own: ["service_alerts"] },
  "station/around.ts": { of: ["NearbyData", "NeedBlock", "NeedPlace", "Position"], own: ["osm"] },
  "station/board-choices.ts": { of: ["Board", "BoardWindow", "TravelChoice", "PlaceChoice", "DestinationChoice"] },
  "station/board-filter.ts": { of: [], own: ["day", "hour", "minute", "month", "second", "year"] },
  "station/board-form.ts": { of: ["Board", "BoardWindow"], own: ["board", "f", "live"] },
  "station/board-more.ts": { of: ["Departure"] },
  "station/board-view.ts": { of: ["Board", "BoardWindow", "BoardStation", "Departure"] },
  "station/board-words.ts": { of: ["Board", "BoardWindow"], own: ["live"] },
  "station/card-parts.ts": { of: ["PageSection"] },
  "station/connections.ts": { of: ["NearbyData", "NearbyJunction", "Station"] },
  "station/departures.ts": { of: ["Departure"] },
  "station/facilities.ts": { of: ["PageFacilities", "RegisterFacility", "StationStaff", "PageSection"], own: ["parking_charging"] },
  "station/figures.ts": { of: ["PageSection", "PageRailAmpel", "PageRailLine", "PageStepFree", "PageRailReason", "PlatformAccess", "PlatformFacts"], own: ["rail_ampel", "service_alerts", "step_free_now"] },
  "station/first.ts": { of: ["PageRailAmpel", "PageRailLine", "PageRailReason"] },
  "station/lead.ts": { of: ["PageStepFreePlatform"] },
  "station/lift-view.ts": { of: ["StationFacility", "PageLift"] },
  "station/lifts.ts": { of: ["StationFacilitiesData", "StationFacility", "FacilityCounts"], own: ["other"] },
  "station/line-badge.ts": { of: [], own: ["Bus"] },
  "station/lines-here.ts": { of: ["TrainBoardData", "Station", "StopLine"] },
  "station/live-head.ts": { of: ["Station", "PageHeader"] },
  "station/near-slot.ts": { of: [], own: ["at", "lang"] },
  "station/near.ts": { of: ["Station", "LocationData", "StationPageEnvelope"] },
  "station/osm-notice.ts": { of: ["StationPageEnvelope", "CatalogueData", "CatalogueEntry"] },
  "station/page.ts": { of: ["Board", "BoardStation"] },
  "station/parking-charging.ts": { of: ["ParkingSite", "ChargingSite"] },
  "station/platforms.ts": { of: ["PageSection", "PageStepFree", "PageStepFreePlatform", "PlatformFacts", "PlatformAccess"] },
  "station/roads.ts": { of: ["RoadConditionsData", "RoadSituation"] },
  "station/sections.ts": { of: ["StationPageEnvelope", "PageSection", "PageHeader", "PageFacilities", "PageStepFree", "Platforms", "PlatformsStation", "Position"], own: ["parking_charging", "step_free_now"] },
  "station/sources.ts": { of: ["PageSection"] },
  "station/stops.ts": { of: ["StopBoardsData", "StopBoard", "StopLine", "StopAlert", "Departure", "Station", "Position"] },
  "station/top.ts": { of: ["AffectedStation", "CatalogueData"], own: ["stationTop"] },
};
/** The members only the coming contract states. The line goes with the release that is pinned. */
const COMING: readonly string[] = [
  "accepted", "address", "addressText", "alwaysOpen", "capacityDisabled", "capacityTotal", "centimetres", "charged", "condition", "cuisine", "exceptions", "facility", "factsReadAt", "factsStatedOn", "factsUpdatedAt", "fee", "forVehicles", "from", "hours", "maxHeight", "maxStay", "meetingPoint",
  "minutes", "mobilityService", "moreFacts", "nearStreet", "note", "onSite", "open", "openUntil", "openingHours", "opensAt", "payment", "phone", "place", "placeTranslation", "present", "publicHolidays", "refused", "ruleStatedBy", "service", "servicePhone", "side", "staff", "text", "times", "to", "unlimited", "website", "weekdays", "wheelchair", "whoMayPark",
];

const SRC = new URL("../src/features/", import.meta.url);
/** The members a file names, but for a type's (`PlaceFacts["now"]`): `x["name"]`, `x[a ? "b" : "c"]` and the fields read by a reader's name (`field(x, "name", …)`). */
const readBy = (file: string): readonly string[] => {
  const text = readFileSync(new URL(file, SRC), "utf8").replace(/^\s*(?:\/\*[\s\S]*?\*\/|\*.*|\/\/.*)$/gmu, "");
  const keys = [...text.matchAll(/(?<!\b[A-Z]\w*)\[([^\][\n]*)\]/gu)].flatMap(([, inside]) => (/^(?:[\w.!]+ \? )?"\w+"(?: : "\w+")?$/u.test(inside!) ? [...inside!.matchAll(/"(\w+)"/gu)].map((m) => m[1]!) : []));
  return [...new Set([...keys, ...[...text.matchAll(/\bfield\(x, "(\w+)"/gu)].map((m) => m[1]!)])];
};
const FILES = ["facts", "station"].flatMap((dir) => readdirSync(new URL(`${dir}/`, SRC)).filter((f) => f.endsWith(".ts")).map((f) => `${dir}/${f}`));

describe("a reader names what its answer has", () => {
  it("every file that reads by name is listed with what it reads", () => {
    expect(FILES.filter((f) => readBy(f).length > 0).sort()).toEqual(Object.keys(READERS).sort());
  });
  it.each(Object.entries(READERS))("%s", (file, { of, own = [], unsent = [] }) => {
    for (const name of of) expect(name in PINNED || name in NEXT, `the contract has a schema ${name}`).toBe(true);
    const held = new Set(of.flatMap((name) => propertiesOf(PINNED[name])));
    const coming = new Set(of.flatMap((name) => propertiesOf(NEXT[name])).filter((x) => COMING.includes(x)));
    expect(readBy(file).filter((x) => !held.has(x) && !coming.has(x) && !own.includes(x))).toEqual([...unsent]);
    expect(own.filter((x) => !readBy(file).includes(x)), "names no longer read").toEqual([]);
  });
  it("what is said to be coming is not there yet, and is read", () => {
    const all = new Set(FILES.flatMap(readBy));
    expect(COMING.filter((x) => !all.has(x))).toEqual([]);
  });
});

/** The declarations of a file: each one's name and text, up to the next. */
function declarationsOf(file: string): readonly (readonly [string, string])[] {
  const text = readFileSync(new URL(file, SRC), "utf8");
  const heads = [...text.matchAll(/^(?:export )?(?:async )?(?:function|const) (\w+)/gmu)];
  return heads.map((h, i) => [h[1]!, text.slice(h.index, heads[i + 1]?.index)]);
}
/** The functions that take rows of several kinds, whose members no one schema has all of. */
const OF_SEVERAL: readonly string[] = [
  // an address in its parts, or beside the row's other fields, whose names differ by the kind
  "facts/facts.ts addressOf: x address,street,houseNo,houseNumber,number,zip,postcode,town,place,addressText",
  // a street in its parts, as `addressOf`
  "facts/name.ts streetOf: a street,number,houseNo,houseNumber",
  // the three kinds of choice, a stop's lines by their group, a catalogue's rows beside its own members
  "station/board-choices.ts boardChoicesOf: x n,mode,value,kind,key,name",
  "station/lines-here.ts lineGroupsOf: g modes,lines",
  "station/near.ts rowsOf: x slug,name,distanceM,odblDatabases,sourceFamily",
];
describe("what a function reads of one value is of one schema", () => {
  /** The objects of a schema, itself and those written out inside it, each with its own members. */
  const objectsOf = (s: unknown): readonly (readonly string[])[] => {
    if (typeof s !== "object" || s === null) return [];
    if (Array.isArray(s)) return s.flatMap(objectsOf);
    const own = (s as Schema)["properties"];
    return [...(typeof own === "object" && own !== null ? [Object.keys(own)] : []), ...Object.values(s).flatMap(objectsOf)];
  };
  const wrong = Object.entries(READERS).flatMap(([file, { of, own = [] }]) => {
    const objects = of.flatMap((n) => [...objectsOf(PINNED[n]), ...objectsOf(NEXT[n])]);
    return declarationsOf(file).flatMap(([name, text]) => {
      const reads = new Map<string, Set<string>>();
      for (const [, value, member] of text.matchAll(/(?<![\w.\]])([a-z]\w*)\["(\w+)"\]/gu)) if (!own.includes(member!)) reads.set(value!, (reads.get(value!) ?? new Set()).add(member!));
      return [...reads].flatMap(([value, members]) => (objects.some((o) => [...members].every((m) => o.includes(m))) ? [] : [`${file} ${name}: ${value} ${[...members].join()}`]));
    });
  });
  it("but for the readers of several kinds", () => {
    expect(wrong).toEqual(OF_SEVERAL);
  });
});

/** The values of the member of a schema, whether it holds one or a list. */
function valuesOf(schema: string, member: string): readonly string[] {
  const find = (s: unknown): unknown => {
    if (typeof s !== "object" || s === null) return undefined;
    const p = (s as Schema)["properties"] as Schemas | undefined;
    return p !== undefined && Object.hasOwn(p, member) ? p[member] : Object.values(s).map(find).find((x) => x !== undefined);
  };
  const m = find(NEXT[schema]) as Schema;
  return ((m["enum"] ?? (m["items"] as Schema | undefined)?.["enum"]) as readonly string[] | undefined) ?? [];
}
const sorted = (x: readonly string[]): string[] => [...x].sort();

describe("the site's words are for the contract's values", () => {
  const { rule } = BLOCKS_COPY.de.facts;
  const { flags, desks } = BLOCKS_COPY.de.station.facilities;
  it("who may park, and with which vehicle", () => {
    for (const s of ["OSMCarPark", "MotorwayCarPark", "Poi", "PoiPicked"]) {
      expect(sorted([...Object.keys(rule.groups), "public", "private", "not_public", "other"]), s).toEqual(sorted(valuesOf(s, "whoMayPark")));
      expect(sorted(Object.keys(rule.vehicles)), s).toEqual(sorted(valuesOf(s, "forVehicles")));
      expect(sorted(valuesOf(s, "ruleStatedBy")), s).toEqual(["access", "name"]);
    }
  });
  it("the station's facilities and its staffed services", () => {
    expect(sorted(Object.keys(flags))).toEqual(sorted(valuesOf("PageFacilities", "flags")));
    expect(sorted(Object.keys(flags))).toEqual(sorted(valuesOf("RegisterFacility", "facility")));
    expect(sorted(Object.keys(desks))).toEqual(sorted(valuesOf("StationStaff", "service")));
  });
  it("the opening, its days and what it says of holidays", () => {
    expect(sorted(valuesOf("ParkingSite", "openingState"))).toEqual(["closed", "open", "unknown"]);
    expect(sorted(valuesOf("StationStaff", "openingState"))).toEqual(["closed", "open", "unknown"]);
    expect(sorted(valuesOf("OpeningTimes", "weekdays"))).toEqual(sorted(WEEK));
    expect(sorted(valuesOf("ParkingSite", "publicHolidays"))).toEqual(["closed", "not_stated", "stated"]);
  });
});

describe("the rows the tests hold are the contract's", () => {
  /** A member the schema has not, a value it does not list, another type; a row that states less than an answer does is no fault. */
  const broken = (row: unknown, schema: string): readonly string[] => violationsOf(row, NEXT[schema]!, NEXT).filter((x) => !x.endsWith(": required, absent"));
  it.each([["ParkingSite", SITE], ["OSMCarPark", MAPPED], ["MotorwayCarPark", JUNCTION_PARK], ["FuelStation", FUEL], ["PageFacilities", FACILITIES], ["NeedPlace", NEED], ["OSMCarPark", UNNAMED], ["Poi", Object.fromEntries(Object.entries(POI).filter(([k]) => k !== "town"))], ["PoiPicked", POI], ["OSMFuelStation", OSM_FUEL], ["ChargingSite", CHARGE]])("%s", (schema, row) => {
    expect(broken(row, schema)).toEqual([]);
    expect(broken({ ...row, has_parking: true }, schema)).not.toEqual([]);
  });
  it("the station of the examples and those of the browser suites' world", async () => {
    const example = (json("api-unrecorded.json") as { readonly keys: Readonly<Record<string, { readonly "x-example"?: { readonly flags?: unknown } }>> }).keys["getStationPage.stationId"]?.["x-example"];
    expect(broken({ flags: example?.flags }, "PageFacilities")).toEqual([]);
    const { startApiStandIn } = await import("../e2e/api-stand-in.js");
    const api = await startApiStandIn();
    try {
      const pages = WORLD_REQUESTS.filter((r) => r.template === "/v1/stations/{stationId}/page");
      expect(pages.length).toBeGreaterThan(0);
      let flags = 0;
      for (const r of pages) {
        const { data } = (await (await fetch(api.url + r.url)).json()) as { readonly data: { readonly sections: readonly { readonly facilities?: { readonly flags: readonly string[] } }[] } };
        for (const s of data.sections.flatMap((x) => x.facilities ?? [])) {
          flags += s.flags.length;
          expect(broken(s, "PageFacilities"), r.url).toEqual([]);
        }
      }
      expect(flags).toBeGreaterThan(0);
    } finally {
      await api.close();
    }
  });
});
