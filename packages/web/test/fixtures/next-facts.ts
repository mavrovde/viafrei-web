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
  openingState: "open", openUntil: "2026-12-30T19:00:00Z", opensAt: null, openingHours: HOURS, fee: { charged: true, text: "1 Euro je Stunde", hours: null }, maxStay: { minutes: 120, unlimited: false, text: "2 Std." },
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
