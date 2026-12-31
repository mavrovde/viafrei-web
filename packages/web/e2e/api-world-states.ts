/**
 * GET /v1/states/{state}/road-conditions as the API answers it for each Land and for Germany (`state=de`), in the
 * contract's shape. The mock holds one recording, North Rhine-Westphalia's (`05`), and answered it for every key, so
 * the index of the sixteen showed NRW's figures under every Land and the News page's national reading held only NRW
 * rows, none with a stated end. Here:
 *
 *   - `05`: the recording, as recorded;
 *   - another Land: nothing reported (green, no road, no situation), as prod 0.11.7's fixture held every Land but the
 *     ones its ten synthetic reports lay in;
 *   - `de`: the national reading with the two long closures of prod 0.11.7's fixture (`real-digest.ts` EVENTS: the
 *     A49's bridge works, a stated end 20 days on, and the A20's carriageway works, three days on), synthetic, of the
 *     Autobahn GmbH; `min_duration_h` keeps the closures whose stated end lies at least that long after the earlier of
 *     their start and now, as the API's filter does.
 */
import { NOW } from "./fixture-world.js";
import type { WorldAnswer } from "./api-world.js";

/** The answer's notes: the Autobahn GmbH states none (the recording predates the field). */
const NO_NOTES = { notesByFamily: {} };

/** The recorded Land. */
export const RECORDED_STATE = "05";

const at = (min: number): string => new Date(NOW.getTime() + min * 60_000).toISOString();
const local = (iso: string): string => {
  // Europe/Berlin in October: CEST (+02:00) until the last Sunday, CET (+01:00) after it
  const d = new Date(iso);
  const lastSunday = new Date(Date.UTC(d.getUTCFullYear(), 9, 31, 1));
  lastSunday.setUTCDate(31 - lastSunday.getUTCDay());
  const summer = d.getUTCMonth() < 9 || (d.getUTCMonth() === 9 && d.getTime() < lastSunday.getTime());
  const off = summer ? 2 : 1;
  const l = new Date(d.getTime() + off * 3_600_000).toISOString().slice(0, 19);
  return `${l}+0${String(off)}:00`;
};

/** One long closure in the contract's `RoadSituation` shape. */
function longClosure(id: string, road: string, state: string, headline: string, lat: number, lon: number, sinceMin: number, untilMin: number): Record<string, unknown> {
  const from = at(-sinceMin);
  const until = at(untilMin);
  return {
    id: `autobahn:${id}`,
    kind: "closure",
    severity: "road_closed",
    road,
    roadType: "motorway",
    direction: "unknown",
    directionText: null,
    location: { lat, lon },
    validity: { from, fromLocal: local(from), until, untilLocal: local(until) },
    lanes: null,
    delayMin: null,
    lengthM: null,
    headline,
    description: null,
    headlineBy: "publisher",
    textLanguage: "de",
    subtitle: null,
    blocked: true,
    closureScope: "carriageway",
    updatedAt: at(-3),
    updatedAtLocal: local(at(-3)),
    position: null,
    sourceFamily: "autobahn",
    eventKey: `autobahn:${id}#${id}`,
    jamEnd: null,
    town: null,
    autobahnList: "closure",
    state,
  };
}

/** The national reading's long closures (prod 0.11.7's fixture: the A49 20 days, the A20 three days). */
export const NATIONAL_LONG_CLOSURES: readonly Record<string, unknown>[] = [
  longClosure("fx-a49", "A49", "06", "Brückenarbeiten (synthetisch)", 51.1, 9.4, 600, 20 * 24 * 60),
  longClosure("fx-a20", "A20", "13", "Fahrbahnerhaltung zwischen AS Beispiel-Nord und AS Beispiel-Süd (km 10,000-20,000), beide FR", 53.9, 11.2, 1320, 3 * 24 * 60),
];

/** Whether a closure's stated end lies at least `h` hours after the earlier of its start and now. */
function lastsAtLeast(s: Record<string, unknown>, h: number): boolean {
  const v = s["validity"] as { from?: string | null; until?: string | null } | undefined;
  const until = Date.parse(v?.until ?? "");
  if (Number.isNaN(until)) return false;
  const from = Math.min(Date.parse(v?.from ?? "") || NOW.getTime(), NOW.getTime());
  return until - from >= h * 3_600_000;
}

/** The answer for `/v1/states/{state}/road-conditions`; the recorded Land's is the mock's recording. */
export function stateRoads(state: string, q: URLSearchParams): WorldAnswer | undefined {
  // each answer is a whole list, the recorded Land's too, whose recording is a first page of twenty
  const page = { limit: Number(q.get("limit") ?? "20"), hasMore: false, nextCursor: null };
  if (state === RECORDED_STATE) return { merge: true, data: {}, page };
  if (state === "de") {
    const h = Number(q.get("min_duration_h") ?? "0");
    const kinds = (q.get("kinds") ?? "").split(",").filter((k) => k !== "");
    const situations = NATIONAL_LONG_CLOSURES.filter((s) => (kinds.length === 0 || kinds.includes(String(s["kind"]))) && (h <= 0 || lastsAtLeast(s, h)));
    // the counts and roads are the kept situations' own (all the Autobahn GmbH's closures)
    const counts = situations.length === 0 ? [] : [{ sourceFamily: "autobahn", situations: situations.length }];
    const roads = [...new Set(situations.map((s) => String(s["road"])))].sort().map((road) => ({ road, closures: situations.filter((s) => s["road"] === road).length, jams: 0, warnings: 0, roadworks: 0 }));
    return { merge: true, data: { state: "de", counts, roads, situations, elsewhere: [] }, page, meta: NO_NOTES };
  }
  return { merge: true, data: { state, lamp: "green", lampReason: null, lampReasons: [], counts: [], roads: [], sight: [], situations: [], elsewhere: [] }, page, meta: NO_NOTES };
}
