/**
 * The home's national answer in the browser suites' world (`api-world.ts`): GET /v1/germany/now as the contract's
 * synthetic example answers it, with the jams tile answered (the example leaves it unavailable). The ten cities and
 * one jam near Köln on the A3, in the contract's shape; the jam is the example's roads family, which its frame credits.
 */
import { exampleOf } from "../test/api-mock.js";

type NowExample = { data: { topics: Record<string, Record<string, unknown>> } };

/** The ten cities of the jams tile (`NowJamCity.key`) and their places. */
const CITIES = ["berlin", "hamburg", "muenchen", "koeln", "frankfurt", "duesseldorf", "stuttgart", "leipzig", "dortmund", "essen"] as const;

/** GET /v1/germany/now's topics: the example's, the jams tile ok. */
export function germanyNowTopics(): Record<string, unknown> {
  const topics = exampleOf<NowExample>("getGermanyNow").data.topics;
  const seen = (topics["reports"]?.["seen"] ?? { at: null, ageS: null, staleAfterS: 1800, stale: true }) as Record<string, unknown>;
  const jam = { city: "koeln", origin: "police", sourceFamily: "roads_alpha", alsoSourceFamilies: [], roads: ["A3"], where: "A3 Frankfurt → Oberhausen · zwischen Köln-Mülheim und Leverkusen", text: "A3 Frankfurt Richtung Oberhausen zwischen Köln-Mülheim und Leverkusen 5 km Stau", since: seen["at"], distanceM: 8000, direction: "Oberhausen", queueKm: 5, delaySeconds: 900, jamType: null };
  const jams = { outcome: "ok", cadenceSeconds: 60, seen: { ...seen, staleAfterS: 1800 }, sources: ["roads_alpha"], missingSources: [], figures: { current: true, radiusKm: 25, rvwd: false, cities: CITIES.map((key) => ({ key, placeId: key === "koeln" ? "koeln" : null, count: key === "koeln" ? 1 : 0 })), longest: [jam] } };
  return { ...topics, jams };
}
