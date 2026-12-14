/**
 * The home's national answer in the browser suites' world (`api-world.ts`): GET /v1/germany/now as the contract's
 * synthetic example answers it, with the jams tile answered (the example leaves it unavailable). The ten cities and
 * one jam near Köln on the A3, in the contract's shape. Each tile names the families production credits for it, never
 * the example's placeholder family (`roads_alpha`, whose credit is "Synthetic data from family alpha"): the reports
 * the Autobahn GmbH's and the BASt's (the contract's recorded example), the jam the NRW police messages
 * (`nms_events`), each credited by its recorded line (`germanyNowCredits`).
 */
import { exampleOf } from "../test/api-mock.js";
import { attributionOf } from "./api-world-station.js";

type NowExample = { data: { topics: Record<string, Record<string, unknown>> } };

/** The ten cities of the jams tile (`NowJamCity.key`) and their places. */
const CITIES = ["berlin", "hamburg", "muenchen", "koeln", "frankfurt", "duesseldorf", "stuttgart", "leipzig", "dortmund", "essen"] as const;

/** GET /v1/germany/now's topics: the example's, the jams tile ok. */
export function germanyNowTopics(): Record<string, unknown> {
  const topics = exampleOf<NowExample>("getGermanyNow").data.topics;
  const seen = (topics["reports"]?.["seen"] ?? { at: null, ageS: null, staleAfterS: 1800, stale: true }) as Record<string, unknown>;
  const jam = { city: "koeln", origin: "police", sourceFamily: JAM_FAMILY, alsoSourceFamilies: [], roads: ["A3"], where: "A3 Frankfurt → Oberhausen · zwischen Köln-Mülheim und Leverkusen", text: "A3 Frankfurt Richtung Oberhausen zwischen Köln-Mülheim und Leverkusen 5 km Stau", since: seen["at"], distanceM: 8000, direction: "Oberhausen", queueKm: 5, delaySeconds: 900, jamType: null };
  const jams = { outcome: "ok", cadenceSeconds: 60, seen: { ...seen, staleAfterS: 1800 }, sources: [JAM_FAMILY], missingSources: [], figures: { current: true, radiusKm: 25, rvwd: false, cities: CITIES.map((key) => ({ key, placeId: key === "koeln" ? "koeln" : null, count: key === "koeln" ? 1 : 0 })), longest: [jam] } };
  return { ...topics, reports: { ...topics["reports"], sources: REPORT_FAMILIES }, jams };
}

/** The families of the reports tile (the contract's recorded example: the Autobahn GmbH's messages over the BASt's locations). */
const REPORT_FAMILIES = ["autobahn", "bast_lcl"];
/** The jam's family: the NRW police messages (VIZ.NRW), which report the Köln A3 jam. */
const JAM_FAMILY = "nms_events";

/** The answer's credits: the recorded line of every family its tiles name. */
export const germanyNowCredits = (topics: Record<string, unknown>): readonly unknown[] => attributionOf(topics);
