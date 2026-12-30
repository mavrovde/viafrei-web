/**
 * The e2e world's place reads, converted from the old digest fixture's rows (`POI_ROWS`: the everyday needs around
 * Köln Hbf, #693/#1117). Every fixture page answered with Köln's rows there, so `listNearby` answers every point that
 * asks needs: the mock's recorded answer (`test/fixtures/api-snapshots/listNearby.json`) with the needs the fixture
 * named merged in, credited from the recorded attribution rows.
 */
import { readFileSync } from "node:fs";
import { berlinCarParks } from "./api-world-berlin.js";
import { nearbyMotorwaysAt } from "./api-world-motorway.js";

/** The OSM extract the fixture's needs were read from. */
const OSM_FAMILY = "osm";

/** What two of the places state besides (viafrei-api's coming facts of a place, SYNTHETIC): they lie farther than a station's page reads, whose picture is a golden. */
const FACTS: Readonly<Record<string, Readonly<Record<string, unknown>>>> = {
  "Rewe City": {
    brand: "REWE", operator: "REWE Markt GmbH", openingState: "unknown", openUntil: null, opensAt: null, phone: "0221 5550100;0221 5550101", website: "https://markt.example/koeln;https://liefern.example", wheelchair: "yes",
    openingHours: { alwaysOpen: false, times: [{ weekdays: ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"], publicHolidays: false, from: "07:00", to: "22:00" }], publicHolidays: "closed", exceptions: [], text: "Mo-Sa 07:00-22:00; PH off" },
    fee: null, maxStay: null, capacityTotal: null, capacityDisabled: null, cuisine: null, maxHeight: null, payment: { accepted: ["cash", "girocard", "contactless", "apple_pay"], refused: ["fuel_cards"] }, moreFacts: { organic: "yes", self_service: "limited", internet_access: "wlan", hgv: "no" }, factsStatedOn: "2026-05-04",
  },
  "St. Marien-Hospital": {
    brand: null, operator: "Hospitalvereinigung St. Marien", openingState: "open", openUntil: null, opensAt: null, phone: "+49 (0)221 5550200", website: "https://klinik.example", wheelchair: "designated",
    openingHours: { alwaysOpen: true, times: null, publicHolidays: "stated", exceptions: [], text: "24/7" },
    fee: { charged: null, text: null, hours: null, condition: "no; yes @ (Mo-Fr 08:00-18:00)" }, maxStay: null, capacityTotal: null, capacityDisabled: null, cuisine: null, maxHeight: null, payment: null, moreFacts: { speciality: "general;surgery", emergency: "yes", level: "0;1" }, factsStatedOn: "2015-03-01",
  },
};

type Poi = { readonly need: string; readonly kind: string | null; readonly name: string | null; readonly metres: number | null; readonly street: string | null; readonly no: string | null };
const poi = (need: string, kind: string | null, name: string | null, metres: number | null, street: string | null = null, no: string | null = null): Poi => ({ need, kind, name, metres, street, no });
/** The old fixture's `POI_ROWS`: food, lodging and car service with nothing near. */
const POI: readonly Poi[] = [
  poi("groceries", "shop=supermarket", "Rewe City", 310, "Marzellenstraße", "5"),
  poi("health", "amenity=pharmacy", "Dom-Apotheke", 240, "Domkloster", "2"),
  poi("health", "amenity=hospital", "St. Marien-Hospital", 820, "Kunibertskloster", "11"),
  poi("money", "amenity=atm", "Sparkasse KölnBonn", 90),
  poi("food", null, null, null),
  poi("lodging", null, null, null),
  poi("garage", null, null, null),
  poi("toilets", "amenity=toilets", "Öffentliche Toilette Domplatte", 180),
  poi("police", "amenity=police", "Polizeiwache Innenstadt", 1500, "Waidmarkt", "1"),
];
/** The radius each need was read in (the fixture's rows lie within it; none widened). */
const NEED_RADIUS_M = 2000;

/** One need's block (`NeedBlock`): its places nearest first, at the fixture's own points (2.0.10, the map links). */
function needBlock(need: string): Record<string, unknown> {
  const places = POI.filter((p) => p.need === need && p.name !== null && p.kind !== null && p.metres !== null)
    .sort((a, b) => (a.metres ?? 0) - (b.metres ?? 0))
    .map((p) => ({
      name: p.name,
      kind: p.kind,
      street: p.street,
      houseNo: p.no,
      location: { lat: Number((50.943 - (p.metres ?? 0) / 160_000).toFixed(6)), lon: Number((6.9583 + (p.metres ?? 0) / 120_000).toFixed(6)) },
      distanceM: p.metres,
      sourceFamily: OSM_FAMILY,
      ...FACTS[p.name ?? ""],
    }));
  return { need, radiusM: NEED_RADIUS_M, widened: false, places: places.slice(0, 5), total: places.length };
}

type Meta = { readonly attribution: readonly Record<string, unknown>[]; readonly freshness: readonly Record<string, unknown>[]; readonly notes: { readonly condition: readonly string[]; readonly purpose: readonly string[] }; readonly parts: readonly Record<string, unknown>[] };
const RECORDED = JSON.parse(readFileSync(new URL("../test/fixtures/api-snapshots/listNearby.json", import.meta.url), "utf8")) as { readonly data: Readonly<Record<string, unknown>>; readonly meta: Meta };

/** The fields of `NearbyData` each category states; the default categories when none is named (the contract's). */
const FIELDS: Readonly<Record<string, readonly string[]>> = {
  fuel: ["fuel", "osmFuel"],
  charging: ["charging", "chargingRegister"],
  parking: ["parking", "osmParking"],
  station: ["stations"],
  junction: ["junctions", "junctionsFrom"],
  motorways: ["motorways"],
};
const DEFAULT_CATEGORIES = ["fuel", "charging", "parking", "station", "junction"];
/** The MTS-K purpose note belongs to the fuel prices' family alone. */
const FUEL_FAMILY = "tankerkoenig";

const familiesOf = (v: unknown, out: Set<string>): Set<string> => {
  if (Array.isArray(v)) for (const x of v) familiesOf(x, out);
  else if (typeof v === "object" && v !== null) for (const [k, x] of Object.entries(v)) if (k === "sourceFamily" && typeof x === "string") out.add(x);
  else familiesOf(x, out);
  return out;
};

/**
 * GET /v1/nearby, as the API answers the categories asked: the mock's recorded rows of those categories only (its
 * recording holds every default category, whatever was asked), the fixture's needs in the order asked, and the credit,
 * freshness, notes and parts of the families those rows name (a page that asks no fuel carries no MTS-K note).
 */
export function nearby(q: URLSearchParams): { readonly data: Record<string, unknown>; readonly meta: Record<string, unknown> } {
  const asked = (q.get("categories") ?? "").split(",").filter((c) => c !== "");
  const cats = asked.length === 0 ? DEFAULT_CATEGORIES : asked.flatMap((c) => (c === "safety" ? ["police", "toilets"] : [c]));
  const data: Record<string, unknown> = {};
  for (const [cat, fields] of Object.entries(FIELDS)) for (const f of fields) data[f] = cats.includes(cat) ? RECORDED.data[f] : undefined;
  if (cats.includes("motorways")) {
    const [lat, lon] = (q.get("at") ?? "").split(",").map(Number);
    // the recording predates the motorways: the world's register answers them, at the asked point
    data["motorways"] = lat === undefined || lon === undefined || Number.isNaN(lat) || Number.isNaN(lon) ? [] : nearbyMotorwaysAt({ lat, lon });
  }
  const needs = cats.filter((c) => POI.some((p) => p.need === c));
  data["needs"] = needs.length === 0 ? undefined : needs.map(needBlock);
  const fams = familiesOf(data, new Set());
  const m = RECORDED.meta;
  const partOf: Readonly<Record<string, string>> = { station: "station", junction: "junction", fuel: "fuel", charging: "charging", parking: "parking" };
  return {
    data,
    meta: {
      attribution: m.attribution.filter((a) => fams.has(String(a["family"]))),
      freshness: m.freshness.filter((a) => fams.has(String(a["family"]))),
      notes: { condition: m.notes.condition, purpose: fams.has(FUEL_FAMILY) ? m.notes.purpose : [] },
      parts: m.parts.filter((p) => cats.some((c) => partOf[c] === p["part"])),
    },
  };
}

/** The old fixture's car parks (`parkingNearSql`): Köln's own table, no occupancy published (#864), Weiden West stating amenities (#891). */
type CarPark = { readonly id: string; readonly name: string; readonly kind: "garage" | "park_and_ride"; readonly lat: number; readonly lon: number; readonly metres: number; readonly present: readonly string[]; readonly absent: readonly string[]; readonly charger?: Readonly<Record<string, unknown>> };
const CAR_PARKS: readonly CarPark[] = [
  { id: "p:fx-dom", name: "Parkhaus Dom", kind: "garage", lat: 50.9418, lon: 6.9571, metres: 600, present: [], absent: [] },
  { id: "p:fx-messe", name: "P+R Köln-Messe", kind: "park_and_ride", lat: 50.9466, lon: 6.9822, metres: 2500, present: [], absent: [], charger: { name: "Ladepark Messe", operator: "RheinEnergie", maxPowerKw: 150, distanceM: 110, sourceFamily: "afir_chargecloud_stat", location: { lat: 50.9475, lon: 6.9822 } } },
  { id: "p:fx-weiden", name: "P+R Weiden West", kind: "park_and_ride", lat: 50.9563, lon: 6.8562, metres: 4300, present: ["toilet", "accessible_toilet"], absent: ["shower"] },
];
export const CAR_PARK_FAMILY = "park_koeln_static";
/** OpenStreetMap's amenities the fixture plants beside them (`NEARBY_POIS`), read 500 m around a car park. */
const NEAR_POIS: readonly { readonly kind: string; readonly name: string; readonly lat: number; readonly lon: number }[] = [
  { kind: "toilet", name: "WC", lat: 50.9563 + 0.00081, lon: 6.8562 },
  { kind: "restaurant", name: "Gasthaus Weiden", lat: 50.9563 + 0.00162, lon: 6.8562 },
  { kind: "toilet", name: "WC Messe", lat: 50.9466 + 0.00072, lon: 6.9822 },
];
const NEAR_AMENITY_M = 500;
const OSM_AS_OF = "2026-10-01";
const metresApart = (aLat: number, aLon: number, bLat: number, bLon: number): number => {
  const rad = Math.PI / 180;
  const x = (bLon - aLon) * rad * Math.cos(((aLat + bLat) / 2) * rad);
  return Math.sqrt(x * x + ((bLat - aLat) * rad) ** 2) * 6_371_008.8;
};

/** A car park's `nearbyAmenities`: the nearest of each kind its publisher does not state, nearest first. */
function nearAmenities(p: CarPark): readonly Record<string, unknown>[] {
  const near = NEAR_POIS.filter((a) => !p.present.includes(a.kind) && !p.absent.includes(a.kind))
    .map((a) => ({ a, m: Math.round(metresApart(p.lat, p.lon, a.lat, a.lon)) }))
    .filter((x) => x.m <= NEAR_AMENITY_M)
    .sort((x, y) => x.m - y.m);
  const kinds = [...new Set(near.map((x) => x.a.kind))];
  return kinds.map((k) => near.find((x) => x.a.kind === k)!).map(({ a, m }) => ({ kind: a.kind, name: a.name, distanceM: m, location: { lat: a.lat, lon: a.lon }, osmDataAsOf: OSM_AS_OF }));
}

/**
 * GET /v1/parking-options for car parks (no `kind`, or `car_park`): the fixture's three, every point (its parking read answered every
 * page with them), inside the radius asked, none for a free-spaces read; undefined for a lorry or rest-area read (the mock's).
 */
export function parkingOptions(q: URLSearchParams): readonly Record<string, unknown>[] | undefined {
  const kind = q.get("kind");
  if (kind !== null && kind !== "car_park") return undefined;
  // a free-spaces read (`free_min`): the fixture publishes no occupancy, so no car park says it has a space free
  if (q.get("free_min") !== null) return [];
  const radius = Number(q.get("radius_m") ?? "2000");
  const limit = Number(q.get("limit") ?? "20");
  const charging = (q.get("include") ?? "").split(",").includes("nearest_charging");
  // #1085 AC 2: at Berlin's point, its own car park first (`api-world-berlin.ts`)
  const berlin = berlinCarParks(q.get("at"), CAR_PARK_FAMILY).filter((p) => Number(p["distanceM"]) <= radius);
  return [...berlin, ...CAR_PARKS.filter((p) => p.metres <= radius)
    .sort((a, b) => a.metres - b.metres)
    .map((p) => ({
      id: p.id,
      name: p.name,
      operator: null,
      kind: p.kind,
      location: { lat: p.lat, lon: p.lon },
      distanceM: p.metres,
      occupancy: null,
      termsRequired: false,
      sourceFamily: CAR_PARK_FAMILY,
      amenities: { present: p.present, absent: p.absent },
      nearbyAmenities: nearAmenities(p),
      alsoSourceFamilies: [],
      road: null,
      capacityTruck: null,
      // Release B (`include=nearest_charging`): the charging site nearest the site; absent when none is in reach
      ...(charging && p.charger !== undefined ? { nearestCharging: p.charger } : {}),
    }))].slice(0, limit);
}

/** The point the road card's lorry networks answer around: Köln, inside SEVAS's NRW (any other point: the mock's). */
const LORRY_AT = { lat: 50.9413, lon: 6.9583 };
/** SEVAS's register row family, credited inside its block (ODbL, K7.1). */
const SEVAS = "lorry_sevas_nrw";
const sevasRestriction = (id: string, kind: string, value: number, unit: string, sign: string, street: string, m: number, lat: number, lon: number) => ({
  id, kind, group: "dimensions", value, unit, sign, publishedText: null, additionalSigns: [], street, municipality: "Köln", direction: null, days: null, times: null,
  distanceM: m, location: { lat, lon }, sourceFamily: SEVAS, sourceFamilies: [SEVAS],
});

/**
 * Release B: `listRoadConditions` include=lorry around Köln (`RoadLorry`): SEVAS's network covers the point with two
 * named height and weight limits and one restriction naming no street, and its priority routes' streets; the other
 * networks cover nothing here. Undefined elsewhere (the recorded answer stands).
 */
export function roadLorry(at: string | null) {
  const [lat, lon] = (at ?? "").split(",").map(Number);
  if (lat === undefined || lon === undefined || Math.abs(lat - LORRY_AT.lat) > 0.1 || Math.abs(lon - LORRY_AT.lon) > 0.15) return undefined;
  const idle = (network: string) => ({ network, covered: false, coveredFamilies: [], creditedFamilies: [], groups: [], kinds: [], odblDatabases: [], priority: [], readDates: [], restrictions: [] });
  return {
    networks: [
      {
        network: "sevas", covered: true, coveredFamilies: [], creditedFamilies: [SEVAS],
        groups: [{ group: "dimensions", count: 3, sourceFamilies: [SEVAS], unnamed: 1 }],
        kinds: [{ kind: "max_height", count: 2, nearestM: 820 }, { kind: "max_weight", count: 1, nearestM: 1900 }],
        odblDatabases: ["SEVAS (NRW.Mobidrom)"],
        priority: [{ category: "priority", nearestM: 1400, routes: 2, segments: 5, sourceFamily: SEVAS, streets: ["Rheinuferstraße", "Severinsbrücke"], versionDate: "2026-11-28" }],
        readDates: [{ sourceFamily: SEVAS, readAt: "2026-12-10T04:00:00Z" }],
        restrictions: [
          sevasRestriction("sevas:fx-1", "max_height", 3.8, "m", "265", "Trankgasse", 820, 50.9436, 6.9566),
          sevasRestriction("sevas:fx-2", "max_weight", 7.5, "t", "262", "Severinstraße", 1900, 50.9262, 6.9601),
        ],
      },
      idle("ivm"),
      idle("hb"),
      idle("city"),
    ],
    longLorryRoads: [],
    longCreditedFamilies: [],
    note: "Die Angaben dienen der Information; verbindlich ist die Beschilderung vor Ort. Nicht zur Routenführung.",
    odblOffer: null,
  };
}

/** Every place request the world answers, for the contract test. */
export const PLACE_REQUESTS: readonly { readonly template: string; readonly url: string; readonly only?: string }[] = [
  // the world states the needs alone (the rest is the mock's recorded answer): those are what it answers for
  { template: "/v1/parking-options", url: "/v1/parking-options?at=50.9413,6.9583&radius_m=5000&limit=20" },
  { template: "/v1/parking-options", url: "/v1/parking-options?at=48.137,11.576&radius_m=2000&limit=1&kind=car_park&free_min=1" },
  { template: "/v1/nearby", only: "needs", url: "/v1/nearby?at=50.94303,6.958729&radius_m=15000&categories=junction,groceries,health,money,food,lodging,garage,police,toilets" },
];
