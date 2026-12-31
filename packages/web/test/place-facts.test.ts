/**
 * The facts of a place (`features/facts`): who may use it beside its name, what holds now, and the rest behind one tap —
 * from today's API, which has none of them, and from the coming one, whose every nullable member may be null. SYNTHETIC rows.
 */
import { first, text as textIn } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import { stationOf } from "../src/blocks/place-fuel.js";
import { motorwayFuelStationOf } from "../src/blocks/motorway-fuel.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import type { BlockRead } from "../src/blocks/common.js";
import { factsOf, weekOf } from "../src/features/facts/facts.js";
import { closedText, factsHtml, nowHtml, ruleHtml } from "../src/features/facts/html.js";
import { isReserved, ruleOf, ruleText } from "../src/features/facts/rule.js";
import { osmParkingHtml, parkingRow as motorwayRow } from "../src/features/motorway/parking-rows.js";
import { mappedItem } from "../src/features/place/parking-osm.js";
import { parkingAskOf, parkingFold } from "../src/features/place/parking-next.js";
import { parkingRow } from "../src/features/place/parking-rows.js";
import { facilitiesHtml } from "../src/features/station/facilities.js";
import { factsOf as stationFacts } from "../src/features/station/sections.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { AT, FACILITIES, FUEL, HOURS, JUNCTION_PARK, MAPPED, SITE, STAFF } from "./fixtures/next-facts.js";

const NOW = new Date("2026-12-30T12:00:00Z");
type Row = Record<string, unknown>;
/** Without the place's name in a fold's line, which is for a screen reader alone (`all-kinds.test.ts`). */
const text = (html: string): string => html.replace(/<span class="visually-hidden">: (?:<span[^>]*>[^<]*<\/span>|[^<])*<\/span>/gu, "").replace(/<[^>]+>/gu, " ").replace(/&amp;/gu, "&").replace(/\s+/gu, " ").trim();

/** The members of the row the answer of the API before has not. */
const NEW = ["whoMayPark", "forVehicles", "ruleStatedBy", "openingState", "openUntil", "opensAt", "openingHours", "fee", "maxStay", "note", "address", "addressText", "capacityTotal", "capacityDisabled", "factsUpdatedAt", "factsReadAt"];
const before = (x: Row): Row => Object.fromEntries(Object.entries(x).filter(([k]) => !NEW.includes(k)));

describe("who may use a place", () => {
  const rule = (who: unknown, vehicles: unknown = null, by: unknown = ["access"]): string | null => ruleText("en", ruleOf({ whoMayPark: who, forVehicles: vehicles, ruleStatedBy: by }));
  it.each([
    [["customers"], null, "only for customers"],
    [["customers", "residents"], null, "only for customers and residents"],
    [["public"], null, "public"],
    [["public", "permit"], null, "public, also for permit holders"],
    [["private"], null, "private, only with the owner's permission"],
    [["private", "customers"], null, "only for customers, on private ground"],
    [["not_public"], ["lorry", "coach"], "not public, only for lorries and coaches"],
    [["other"], null, "only for another group"],
    [null, ["bicycle"], "only for bicycles"],
  ])("%j for %j: %s", (who, vehicles, said) => {
    expect(rule(who, vehicles)).toBe(said);
  });
  it.each([[["members"]], [["public", "members"]], [[7]], ["customers_of_somebody"], [["constructor"]], [[""]]])("a value nobody here knows (%j) is a rule we do not know, never public", (who) => {
    expect(rule(who)).toBe("has a rule we do not know");
  });
  it("beside a known group the unknown one is said too, and an unknown vehicle as such", () => {
    expect(rule(["customers", "members"])).toBe("only for customers, has a rule we do not know");
    expect(rule(["customers"], ["car", "tractor"])).toBe("only for customers, only for cars, for a kind of vehicle we do not know");
  });
  it("says where only the name states it", () => {
    expect(rule(["employees"], null, ["name"])).toBe("only for staff, by its name");
    expect(rule(["employees"], null, ["access", "name"])).toBe("only for staff");
  });
  it("says who has business there where the access alone states it, and visitors where the name has a part in it", () => {
    const { groups, destination } = BLOCKS_COPY.en.facts.rule;
    expect(rule(["visitors"])).toBe(`only for ${destination}`);
    expect(rule(["visitors"], null, ["name"])).toBe(`only for ${groups.visitors}, by its name`);
    expect(rule(["public", "visitors"], null, ["access", "name"])).toBe(`public, also for ${groups.visitors}`);
    expect(rule(["visitors", "customers"], null, ["access", "name"])).toBe(`only for ${groups.visitors} and customers`);
    expect(rule(["visitors"], null, null)).toBe(`only for ${groups.visitors}`);
  });
  it("nothing stated is nothing said, and no rule for the car", () => {
    for (const none of [{}, { whoMayPark: null, forVehicles: null, ruleStatedBy: null }, { whoMayPark: [], forVehicles: [] }]) {
      expect([ruleHtml("de", ruleOf(none)), isReserved(ruleOf(none), "car")]).toEqual(["", false]);
    }
  });
  it("is reserved for all but the public, and for other vehicles", () => {
    const reserved = (who: unknown, vehicles: unknown, asks: "car" | "lorry" = "car"): boolean => isReserved(ruleOf({ whoMayPark: who, forVehicles: vehicles }), asks);
    expect([reserved(["customers"], null), reserved(["public"], null), reserved(["members"], null), reserved(null, ["lorry"]), reserved(null, ["lorry"], "lorry")]).toEqual([true, false, true, true, false]);
  });
  it.each(LIVE_LANGS)("%s names every group and vehicle of the lists", (lang) => {
    const c = BLOCKS_COPY[lang].facts.rule;
    for (const [group, word] of Object.entries(c.groups)) expect(ruleText(lang, ruleOf({ whoMayPark: [group], ruleStatedBy: ["access"] })), group).toBe(c.only.replace("{list}", group === "visitors" ? c.destination : word));
    for (const [kind, word] of Object.entries(c.vehicles)) expect(ruleText(lang, ruleOf({ forVehicles: [kind] })), kind).toBe(c.only.replace("{list}", word));
    expect(ruleText(lang, ruleOf({ whoMayPark: ["members"] }))).toBe(c.unknown);
  });
});

describe("the line of what holds now", () => {
  const now = (x: Row): string => text(nowHtml("en", factsOf(x, NOW, "carPark"), NOW));
  it("says until when it is open and the price, then what helps to choose", () => {
    expect(now(SITE)).toBe("Open until 20:00 · Fee charged Longest stay: 2 hours · 120 spaces · Spaces for disabled people: 3");
    expect(now({ ...SITE, fee: null })).toBe("Open until 20:00 Longest stay: 2 hours · 120 spaces · Spaces for disabled people: 3");
    expect(now({ ...SITE, openingState: "unknown", fee: { charged: false, text: null, hours: null } })).toBe("Free of charge Longest stay: 2 hours · 120 spaces · Spaces for disabled people: 3");
  });
  it("says when a closed one opens, and nothing once that moment has passed", () => {
    const closed = { openingState: "closed", openUntil: null, opensAt: "2026-12-30T17:00:00Z" };
    expect(now(closed)).toBe("Closed, opens 18:00");
    expect(closedText("en", factsOf(closed, NOW, "carPark"), NOW)).toBe("closed, opens 18:00");
    expect(closedText("en", factsOf({ openingState: "closed", opensAt: null }, NOW, "carPark"), NOW)).toBeNull();
    expect(now({ ...closed, opensAt: "2026-12-30T12:00:00Z" })).toBe("");
    expect(closedText("en", factsOf({ ...closed, opensAt: "2026-12-30T11:00:00Z" }, NOW, "carPark"), NOW)).toBeNull();
    expect(closedText("en", factsOf(SITE, NOW, "carPark"), NOW)).toBeNull();
    expect(now({ openingState: "closed", opensAt: null })).toBe("Closed");
  });
  it("an always open one says so, an open one without its hours only that", () => {
    expect(now({ openingState: "open", openUntil: null, openingHours: { ...HOURS, alwaysOpen: true, times: null } })).toBe("Open around the clock");
    expect(now({ openingState: "open", openUntil: null, openingHours: null })).toBe("Open");
  });
  it("dates a statement that is years old, and says no unlimited stay", () => {
    expect(now({ ...SITE, factsUpdatedAt: "2021-01-01T10:00:00Z" })).toBe("Open until 20:00 · Fee charged Longest stay: 2 hours · 120 spaces · Spaces for disabled people: 3 · Details as of: 2021");
    expect(now({ ...SITE, factsUpdatedAt: "2024-06-01T10:00:00Z" })).toBe("Open until 20:00 · Fee charged Longest stay: 2 hours · 120 spaces · Spaces for disabled people: 3");
    expect(now({ maxStay: { minutes: null, unlimited: true, text: null } })).toBe("");
  });
  it("is nothing where the answer has none of the facts", () => {
    expect([now({}), now(before(SITE))]).toEqual(["", ""]);
  });
});

describe("every fact behind one tap", () => {
  const all = (x: Row, lang: "de" | "en" = "en"): string => text(factsHtml(lang, factsOf(x, NOW, "carPark"), NOW));
  it("lists them in their order, with their date", () => {
    expect(all(SITE)).toBe(
      "All details Opening hours Mon–Fri 06:00–20:00 Sat, public holidays 08:00–18:00 Sun closed 31 Dec, 12:00 – 2 Jan 2027, 00:00: closed Price fee charged · 1 Euro je Stunde Longest stay 2 hours Spaces 120 Spaces for disabled people 3 Address Bahnhofstraße 37, 52477 Alsdorf Operator Stadtwerke Note Einfahrt hinten Details as of 4 May 2026",
    );
  });
  it("tells not stated from none, and says nothing of what the answer has not", () => {
    expect(all({ capacityDisabled: 0, fee: null, note: null })).toBe("All details Spaces for disabled people none Not stated: Price");
    expect(all({ whoMayPark: null, operator: "X" })).toBe("All details Operator X Not stated: For whom");
    expect([all({}), all({ openingHours: null, fee: null, factsReadAt: "2026-12-30T04:00:00Z" })]).toEqual(["", ""]);
  });
  it("quotes hours that could not be read, and says what holidays do", () => {
    const quote = first(factsHtml("en", factsOf({ openingHours: { alwaysOpen: null, times: null, publicHolidays: "not_stated", exceptions: [], text: "nach <Absprache>" } }, NOW, "carPark"), NOW), "q")!;
    expect([quote.attrs["lang"], textIn(quote)]).toEqual(["de", "nach <Absprache>"]);
    expect(all({ openingHours: { ...HOURS, publicHolidays: "closed", exceptions: [] } })).toContain("closed on public holidays");
    expect(all({ openingHours: { ...HOURS, publicHolidays: "later value", exceptions: [{ from: null, to: null, open: null, text: "bei Schnee zu" }] } })).toMatch(/public holidays not stated bei Schnee zu$/u);
    expect(all({ openingHours: { alwaysOpen: null, times: [], publicHolidays: "not_stated", exceptions: [], text: null } })).toBe("");
  });
  it("says the address as its publisher writes it too, where that says more than its parts", () => {
    const parts = { street: "Ring", number: "2", postcode: "52477", place: "Alsdorf" };
    expect(all({ address: parts, addressText: "ring 2 / 52477 Alsdorf" })).toBe("All details Address Ring 2, 52477 Alsdorf");
    expect(all({ address: parts, addressText: "Zufahrt über den Markt" })).toBe("All details Address Ring 2, 52477 Alsdorf · Zufahrt über den Markt");
    expect(all({ address: null, addressText: "am Markt" })).toBe("All details Address am Markt");
  });
  it("puts the hours of the same days together", () => {
    const t = (weekdays: string[], from: string, to: string) => ({ days: weekdays, holidays: false, from, to });
    expect(weekOf([t(["sunday"], "10:00", "12:00"), t(["monday"], "08:00", "12:00"), t(["monday"], "14:00", "18:00")])).toEqual({
      open: [{ days: [0], holidays: false, spans: ["08:00–12:00", "14:00–18:00"] }, { days: [6], holidays: false, spans: ["10:00–12:00"] }],
      closed: [1, 2, 3, 4, 5],
    });
  });
});

const READ = (data: unknown): BlockRead => ({ data, meta: { attribution: [], notes: { condition: [], purpose: [] }, notesByFamily: {}, freshness: [], warnings: [] } as unknown as BlockRead["meta"], heldMs: 0, stale: false });
const section = (facilities: Row) => ({ header: { id: "header", header: { name: "Alsdorf", stationNo: "1" } }, parking_charging: { id: "parking_charging", facilities } }) as never;
const card = (facilities: Row, lang: "de" | "en" = "de"): string => text(facilitiesHtml(lang, READ({}), section(facilities), NOW));

/** Each kind of row: how the page writes it, what stays of it whatever is null, and the members the contract allows to be null. */
const KINDS: readonly (readonly [string, Row, (x: Row) => string, readonly string[]])[] = [
  ["a published car park", SITE, (x) => parkingRow("de", "parking", x, NOW), ["address", "addressText", "capacityDisabled", "capacityTotal", "capacityTruck", "factsReadAt", "factsUpdatedAt", "fee", "maxStay", "name", "nearbyAmenities", "note", "occupancy", "openUntil", "openingHours", "opensAt", "operator", "road"]],
  ["one along a motorway", SITE, (x) => motorwayRow("de", x, 0, [], NOW), ["address", "addressText", "capacityDisabled", "capacityTotal", "capacityTruck", "distanceM", "factsReadAt", "factsUpdatedAt", "fee", "maxStay", "name", "nearbyAmenities", "note", "occupancy", "openUntil", "openingHours", "opensAt", "operator", "road"]],
  ["one of OpenStreetMap", MAPPED, (x) => mappedItem("de", x, AT, NOW), ["forVehicles", "houseNo", "name", "operator", "ruleStatedBy", "street", "town", "whoMayPark", "zip"]],
  ["one at a junction", JUNCTION_PARK, (x) => osmParkingHtml("de", READ({}), [x], NOW), ["extractDate", "forVehicles", "houseNumber", "junction", "ruleStatedBy", "street", "whoMayPark"]],
];
describe.each(KINDS)("%s", (_, row, write, nullable) => {
  it.each(nullable)("stays listed with %s null", (member) => {
    const html = write({ ...row, [member]: null });
    expect(html.match(/<li/gu)).toHaveLength(1);
    expect(html).not.toMatch(/null|undefined|NaN/u);
  });
  it("stays listed with all of them null, and as the API before states it", () => {
    for (const x of [{ ...row, ...Object.fromEntries(nullable.map((k) => [k, null])) }, before(row)]) {
      const html = write(x);
      expect(html.match(/<li/gu)).toHaveLength(1);
      expect(html).not.toMatch(/null|undefined|NaN/u);
    }
    expect(write(before(row))).not.toMatch(/pcard__now|pcard__rule/u);
  });
});

describe("a car park's rule", () => {
  it("stands right after its name, wherever the car park is listed", () => {
    expect(text(mappedItem("de", MAPPED, AT, NOW))).toMatch(/^Kaufland · nur für Kunden, nur für Pkw · 950 m/u);
    expect(text(osmParkingHtml("de", READ({}), [JUNCTION_PARK], NOW))).toMatch(/Am Kreuz · nur für Inhaber einer Parkberechtigung, nur für Lkw, dem Namen nach/u);
    expect(text(parkingRow("de", "parking", { ...SITE, whoMayPark: ["later"] }, NOW))).toMatch(/Parkhaus Mitte · mit einer Regel, die wir nicht kennen/u);
    expect(text(motorwayRow("de", { ...SITE, whoMayPark: ["residents"] }, 0, [], NOW))).toMatch(/Parkhaus Mitte · nur für Anwohner/u);
  });
});

describe("the list's next page", () => {
  const params = (html: string): URLSearchParams => new URLSearchParams((/data-more="([^"]+)"/u.exec(html)?.[1] ?? "").replace(/&amp;/gu, "&").replace(/^[^?]*\?/u, ""));
  it("carries what the next step needs, and is read back as it was written", () => {
    const ask = { list: "mapped", at: AT, from: 5, ride: 0, after: "2" } as const;
    expect(parkingAskOf(params(parkingFold("de", ask, null)))).toMatchObject({ ...ask, lang: "de" });
  });
});

describe("a filling station", () => {
  it.each(["address", "brand", "name", "openUntil", "openingHours", "openingHoursAsOf", "openingObservedAt", "opensAt", "slug"])("is read with %s null", (member) => {
    expect(stationOf({ ...FUEL, [member]: null })).not.toBeNull();
    expect(motorwayFuelStationOf({ ...FUEL, junction: null, serviceArea: null, reportedClosed: false, [member]: null })).not.toBeNull();
  });
});

describe("the station's facilities", () => {
  it("names those the register states by the API's names, those it states there are not, and its services with their hours", () => {
    const said = card(FACILITIES);
    expect(said).toContain("Parkplätze");
    expect(said).toContain("WLAN");
    expect(said).toContain("Laut Deutscher Bahn nicht im Bahnhof: Taxistand");
    expect(said).toContain("Servicetelefon 030 5550100");
    expect(said).toContain("Hilfe beim Ein- und Aussteigen „Anmeldung nötig“ · Personal am Bahnhof · Treffpunkt: „Haupteingang“ Offen bis 18:00");
    expect(said.split("Hilfe beim Ein- und Aussteigen")).toHaveLength(2);
    expect(card({ ...FACILITIES, staff: [] })).toContain("Hilfe beim Ein- und Aussteigen „Anmeldung nötig“");
    expect(stationFacts("en", section(FACILITIES)).amenities).toEqual([BLOCKS_COPY.en.station.facilities.flags.parking, BLOCKS_COPY.en.station.facilities.flags.wifi]);
  });
  it("leaves out a facility and a service of a later release, and reads the answer before", () => {
    expect(card({ flags: ["parking", "sauna"], location: null, staff: [{ ...STAFF, service: "porter" }] })).toBe(`Ausstattung 🅿️ Parkplätze`);
    expect(card({ flags: [], location: null })).toContain(BLOCKS_COPY.de.station.facilities.none);
  });
  it.each(["meetingPoint", "onSite", "openUntil", "openingHours", "opensAt"])("keeps a service with %s null", (member) => {
    const said = card({ ...FACILITIES, mobilityService: null, servicePhone: null, staff: [{ ...STAFF, [member]: null }] });
    expect(said).toContain("Hilfe beim Ein- und Aussteigen");
    expect(said).not.toMatch(/null|undefined/u);
  });
  it("says that staff come to the station", () => {
    expect(card({ ...FACILITIES, staff: [{ ...STAFF, onSite: false }] }, "en")).toContain("staff come to the station");
  });
});
