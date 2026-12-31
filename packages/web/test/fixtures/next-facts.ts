/** Rows of the coming contract, every member stated (`reader-contract.test.ts` holds them against its schemas). SYNTHETIC. */
type Row = Record<string, unknown>;

export const HOURS = {
  alwaysOpen: false,
  times: [
    { weekdays: ["monday", "tuesday", "wednesday", "thursday", "friday"], publicHolidays: false, from: "06:00", to: "20:00" },
    { weekdays: ["saturday"], publicHolidays: true, from: "08:00", to: "18:00" },
  ],
  publicHolidays: "stated",
  exceptions: [{ from: "2026-12-31T11:00:00Z", to: "2027-01-01T23:00:00Z", open: false, text: "Silvester zu" }],
  text: "Mo-Fr 06:00-20:00",
};
export const AT = { lat: 50.87, lon: 6.16 };
export const SITE: Row = {
  id: "s1", kind: "garage", name: "Parkhaus Mitte", distanceM: 300, location: AT, sourceFamily: "parken_dd", termsRequired: false, alsoSourceFamilies: [], amenities: { present: [], absent: [] },
  operator: "Stadtwerke", road: "B 57", capacityTruck: 4, capacityTotal: 120, capacityDisabled: 3, nearbyAmenities: [], occupancy: { state: "free", free: 20, total: 120, observedAt: "2026-12-30T11:58:00Z" },
  openingState: "open", openUntil: "2026-12-30T19:00:00Z", opensAt: null, openingHours: HOURS, fee: { charged: true, text: "1 Euro je Stunde", hours: null, condition: null }, maxStay: { minutes: 120, unlimited: false, text: "2 Std." },
  note: "Einfahrt hinten", address: { street: "Bahnhofstraße", number: "37", postcode: "52477", place: "Alsdorf" }, addressText: null, factsUpdatedAt: "2026-05-04T10:00:00Z", factsReadAt: "2026-12-30T04:00:00Z",
};
export const MAPPED: Row = { id: "way/1", name: "Kaufland", distanceM: 930, location: AT, operator: "Kaufland", street: "Bahnhofstraße", houseNo: "37", zip: "52477", town: "Alsdorf", whoMayPark: ["customers"], forVehicles: ["car"], ruleStatedBy: ["access"] };
export const JUNCTION_PARK: Row = { id: "way/2", name: "Am Kreuz", distanceM: 400, location: AT, junction: { id: "1", number: "5", name: "Aachen" }, street: "Ring", houseNumber: "2", extractDate: "2026-12-29", whoMayPark: ["permit"], forVehicles: ["lorry"], ruleStatedBy: ["name"] };
export const FUEL: Row = {
  id: "f1", name: "Tanke", brand: "Marke", distanceM: 100, location: AT, prices: [], sourceFamily: "tankerkoenig", slug: null, address: { street: "Ring", number: "1", postcode: "52477", place: "Alsdorf" },
  openingState: "open", openUntil: "2026-12-30T21:00:00Z", opensAt: null, openingHours: HOURS, openingHoursAsOf: "2026-12-30T04:00:00Z", openingObservedAt: null,
};
export const STAFF: Row = { service: "mobility_service", onSite: true, meetingPoint: "Haupteingang", openingState: "open", openUntil: "2026-12-30T17:00:00Z", opensAt: null, openingHours: HOURS };
export const FACILITIES: Row = { flags: ["parking", "wifi"], location: AT, facilities: [{ facility: "parking", present: true }, { facility: "wifi", present: true }, { facility: "taxiRank", present: false }], servicePhone: "030 5550100", mobilityService: "Anmeldung nötig", staff: [STAFF] };

/** What every place may state, all of it stated. */
const FACTS: Row = {
  openingState: "open", openUntil: "2026-12-30T19:00:00Z", opensAt: null, openingHours: { ...HOURS, exceptions: [] }, fee: null, maxStay: null, capacityTotal: null, capacityDisabled: null, cuisine: null, maxHeight: null,
  phone: "+49 4103 5550100", website: "https://www.markt.example/filiale", wheelchair: "yes", payment: { accepted: ["cash", "girocard", "contactless"], refused: ["credit_cards"] }, moreFacts: null, factsStatedOn: "2024-05-11",
};
export const NEED: Row = { ...FACTS, name: "Markt am Tor", kind: "shop=supermarket", distanceM: 320, location: AT, sourceFamily: "osm", street: "Feldstraße", houseNo: "4", brand: "Kette", operator: "Markt GmbH", moreFacts: { organic: "yes", self_service: "only" } };
export const FOOD: Row = { ...FACTS, name: "Zum Anker", kind: "amenity=restaurant", distanceM: 150, location: AT, sourceFamily: "osm", street: "Hafen", houseNo: "1", brand: null, operator: null, payment: null, cuisine: ["asian", "sushi", "vietnamese", "pizza"], moreFacts: { outdoor_seating: "yes", takeaway: "only", vegetarian: "yes", smoking: "outside", kitchen_hours: "Mo-Su 12:00-21:00" } };
/** A car park without a name. */
export const UNNAMED: Row = {
  ...FACTS, id: "way/9", name: null, nearStreet: "Bahnhofstraße", distanceM: 210, location: AT, operator: null, street: null, houseNo: null, zip: null, town: null, whoMayPark: ["public"], forVehicles: null, ruleStatedBy: ["access"],
  openingState: "unknown", openUntil: null, openingHours: null, phone: null, website: null, wheelchair: null, payment: null, fee: { charged: null, text: null, hours: null, condition: "no; yes @ (Mo-Fr 08:00-18:00); no @ (stay < 2 hours)" }, maxStay: { minutes: 180, unlimited: false, text: "180 min" }, maxHeight: { centimetres: 210, unlimited: false },
  capacityTotal: 10, capacityDisabled: 2, moreFacts: { parking: "multi-storey", surface: "asphalt", supervised: "no", hgv: "no", motorhome: "customers" }, factsStatedOn: "2015-03-01",
};
export const POI: Row = {
  ...FACTS, id: 4711, name: "Haus der Kunst", category: "tourism", kind: "museum", distanceM: null, location: AT, number: "1", street: "Ring", postcode: "52477", place: "Alsdorf", town: "Alsdorf", operator: "Stadt", brand: null, sourceFamily: "osm", dataAsOf: "2026-12-29",
  nearStreet: null, whoMayPark: null, forVehicles: null, ruleStatedBy: null, fee: { charged: false, text: null, hours: null, condition: null }, wheelchair: "limited", moreFacts: { toilets: "yes" },
};
export const OSM_FUEL: Row = { ...FACTS, name: "Tank am Ring", brand: null, operator: "Ring KG", distanceM: 900, location: AT, sourceFamily: "osm", address: { street: "Ring", number: "9", postcode: "52477", place: "Alsdorf" }, moreFacts: { shop: "convenience", compressed_air: "yes", car_wash: "no", fuels: "diesel;e10;lpg" } };
export const CHARGE: Row = {
  id: "c1", name: "Ladepark", operator: "Strom AG", operatorKey: "strom", location: AT, distanceM: 90, access: "public", chargePoints: [], sourceFamily: "strom", alsoFamilies: [], slug: "ladepark", address: { street: "Ring", number: "3", postcode: "52477", city: "Alsdorf" }, sourceEnded: null, bay: null,
  sourceVersion: null, fromRegister: false, openingState: "open", openUntil: "2026-12-30T19:00:00Z", opensAt: null, openingHours: { ...HOURS, exceptions: [] }, website: "https://strom.example", phone: "+49 30 5550111", wheelchair: "designated", payment: { accepted: ["app"], refused: [] }, maxHeight: { centimetres: null, unlimited: true },
  moreFacts: { covered: "yes" }, factsStatedOn: null,
};
