/**
 * #1085 AC 2: the rows the stand-in answers at Berlin's point (the place page's `/de/place/berlin`), so its Ampel map
 * has a row of each card it marks inside its frame — the fixture's other rows lie in Köln, outside it: a city
 * roadworks row (the roads card), an Autobahn GmbH row on the A100 (the motorways card, #715) and a car park (the
 * parking card). Their families are the recorded answers' own, so each is credited by its register row.
 */

/** Berlin's point as the places world states it (`/v1/places/berlin/overview`). */
const BERLIN = { lat: 52.52, lon: 13.405 } as const;

/** True when `at` ("lat,lon") is Berlin's point. */
export function atBerlin(at: string | null): boolean {
  const [lat, lon] = (at ?? "").split(",").map(Number);
  return lat !== undefined && lon !== undefined && Math.abs(lat - BERLIN.lat) < 0.005 && Math.abs(lon - BERLIN.lon) < 0.005;
}

const situation = (o: { id: string; kind: string; severity: string; road: string | null; roadType: string; lat: number; lon: number; metres: number; headline: string; description: string; family: string }): Record<string, unknown> => ({
  id: o.id,
  kind: o.kind,
  severity: o.severity,
  road: o.road,
  roadType: o.roadType,
  direction: "unknown",
  directionText: null,
  location: { lat: o.lat, lon: o.lon },
  validity: { from: "2026-11-25T23:00:00Z", fromLocal: "2026-11-26T00:00:00+01:00", until: null, untilLocal: null },
  lanes: null,
  delayMin: null,
  lengthM: null,
  headline: o.headline,
  headlineBy: "publisher",
  description: o.description,
  textLanguage: "de",
  subtitle: null,
  blocked: false,
  closureScope: null,
  updatedAt: "2026-11-25T23:52:39.193Z",
  updatedAtLocal: "2026-11-26T00:52:39+01:00",
  position: null,
  distanceM: o.metres,
  sourceFamily: o.family,
});

/** GET /v1/road-conditions at Berlin's point: a city row and an Autobahn GmbH row; undefined anywhere else. */
export function berlinRoads(at: string | null): readonly Record<string, unknown>[] | undefined {
  if (!atBerlin(at)) return undefined;
  return [
    situation({ id: "fx:berlin:mitte-1", kind: "roadworks", severity: "narrowing", road: null, roadType: "other", lat: 52.5205, lon: 13.4095, metres: 350, headline: "Baustelle", description: "Fahrbahnverengung in der Karl-Liebknecht-Straße", family: "berlin_planb" }),
    situation({ id: "fx:berlin:a100-1", kind: "roadworks", severity: "narrowing", road: "A100", roadType: "motorway", lat: 52.515, lon: 13.36, metres: 3100, headline: "Baustelle", description: "A100 Richtung Neukölln: ein Fahrstreifen gesperrt", family: "autobahn" }),
  ];
}

/** GET /v1/parking-options at Berlin's point: a car park near the centre, before the fixture's own; none anywhere else. */
export function berlinCarParks(at: string | null, family: string): readonly Record<string, unknown>[] {
  if (!atBerlin(at)) return [];
  return [
    { id: "p:fx-berlin-mitte", name: "Parkhaus Mitte", operator: null, kind: "garage", location: { lat: 52.5215, lon: 13.4115 }, distanceM: 450, occupancy: null, termsRequired: false, sourceFamily: family, amenities: { present: [], absent: [] }, nearbyAmenities: [], alsoSourceFamilies: [], road: null, capacityTruck: null },
  ];
}
