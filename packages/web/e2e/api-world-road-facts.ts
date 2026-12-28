/**
 * What lies on the browser suites' two roads whatever is reported (`GET /v1/roads/{road}/facts`): the B 51 with every
 * part, more towns than a card's first page and more charging sites than the API names; the L 249 known by its stored
 * messages alone, the thinnest road that has a page. SYNTHETIC rows. Any other road answers as the B 51.
 */
type Json = Readonly<Record<string, unknown>>;
const object = (id: string, name: string | null, operator: string | null, town: string | null, distanceM: number, sourceFamily: string): Json => ({ id, name, operator, town, slug: null, lat: 50.96, lon: 6.98, distanceM, sourceFamily });
const TOWNS = [["07211000", "Trier", "trier"], ["05366016", "Euskirchen", "euskirchen"], ["05315000", "Köln", "koeln"], ["05111000", "Düsseldorf", "duesseldorf"], ["05515000", "Münster", "muenster"], ["03404000", "Osnabrück", "osnabrueck"], ["04011000", "Bremen", "bremen"]] as const;

const RICH: Json = {
  permanent: true,
  states: ["07", "05", "03", "04"],
  towns: TOWNS.map(([ags, name, slug]) => ({ ags, name, slug })),
  junctionCount: 41,
  firstJunction: "Trier-Nord",
  lastJunction: "Bremen-Brinkum",
  motorwayJunctions: [{ motorway: "A1", number: "77", name: "Münster-Süd", slug: "a1/exit-77-muenster-sued" }, { motorway: "A30", number: null, name: "Osnabrück-Nahne", slug: "a30/exit-osnabrueck-nahne" }],
  messages: { total: 128, firstSeen: "2026-03-27T10:00:00Z", lastSeen: "2026-11-29T10:00:00Z", kinds: [{ kind: "roadworks", total: 97 }, { kind: "closure", total: 31 }] },
  fuel: { total: 1, nearest: [object("fs-1", "Tankstelle Musterstraße", "Muster", "Köln", 60, "tankerkoenig")] },
  charging: { total: 9, nearest: [object("ch-1", "Parkplatz Mitte", "Musterstrom", "Köln", 40, "bnetza_lsr"), object("ch-2", null, "Musterstrom", "Münster", 90, "bnetza_lsr")] },
  parking: { total: 1, nearest: [object("pk-1", "Musterplatz", null, null, 75, "osm_parking")] },
};
const THIN: Json = {
  permanent: true, states: ["05"], towns: [], junctionCount: 0, firstJunction: null, lastJunction: null, motorwayJunctions: [],
  messages: { total: 2, firstSeen: "2026-11-02T08:00:00Z", lastSeen: "2026-11-03T08:00:00Z", kinds: [{ kind: "closure", total: 2 }] },
  fuel: null, charging: null, parking: null,
};

/** The facts the path asks for; null for any other path. */
export function roadFacts(path: string, state: string | null): Json | null {
  const road = /^\/v1\/roads\/([^/]+)\/facts$/u.exec(path)?.[1];
  return road === undefined ? null : { road: decodeURIComponent(road), state, ...(road === "L249" ? THIN : RICH) };
}
