/**
 * The world's regional punctuality (`listTransitDisruptions`, `data.punctuality`): each Land's 30-minute figure as web
 * 0.11.7's fixture recorded it, so the stations card's region lead reads as it did there. A Kreis or city key is left
 * to the mock: its recorded answer (Köln's city row, 796 trips) speaks for Köln, as a city row with enough trips did in
 * 0.11.7's ladder; a place whose Kreis row is thinner falls back to its Land here.
 */
import { landNameOf } from "@viafrei/design";
import { attributionOf } from "./api-world-station.js";

/** [Land key, trips observed, % late, trips skipping a stop, median worst delay (s), untimed trips]: 0.11.7's fixture. */
const LANDS: readonly (readonly [string, number, number, number, number, number])[] = [
  ["01", 1360, 8, 96, 30, 0], ["02", 2247, 5, 134, 28, 0], ["03", 1799, 10, 234, 62, 0], ["04", 153, 6, 4, 30, 579],
  ["05", 7864, 9, 232, 64, 0], ["06", 3998, 5, 51, 26, 0], ["07", 2038, 10, 74, 61, 0], ["08", 5882, 10, 248, 66, 0],
  ["09", 5989, 7, 88, 27, 0], ["10", 73, 11, 1, 29, 0], ["11", 466, 3, 16, 22, 0], ["12", 492, 4, 8, 24, 0],
  ["13", 664, 5, 5, 25, 0], ["14", 2744, 5, 59, 26, 0], ["15", 868, 6, 12, 60, 0], ["16", 1192, 4, 1, 21, 0],
];

/** The window the figures count over, minutes (0.11.7's lead says "letzte 30 Minuten"). */
const WINDOW_MIN = 30;
/** The live family the figures are drawn from, and the timetable they are matched against. */
const FAMILIES = ["delfi_rt_tu", "delfi_static"];

/** The Land's punctuality in the contract's shape (`DisruptionPunctuality`), or null for a key the fixture lacks. */
export function landPunctuality(area: string, now: Date): Record<string, unknown> | null {
  const row = LANDS.find((l) => l[0] === area);
  if (row === undefined) return null;
  const [code, observed, pct, skipped, medianS, untimed] = row;
  return {
    level: "land",
    code,
    name: landNameOf("de", code) ?? null,
    windowMin: WINDOW_MIN,
    observed,
    late: Math.round((observed * pct) / 100),
    lateOverMin: 5,
    tripsSkippingStops: skipped,
    untimed,
    medianWorstDelaySeconds: medianS,
    stopsReporting: Math.round(observed / 4),
    observedAt: new Date(now.getTime() - 60_000).toISOString(),
    sourceFamily: FAMILIES[0],
    previous: null,
  };
}

/** GET /v1/transit-disruptions for a Land key: the mock's answer with the Land's figure and its credits; else undefined. */
export function transitDisruptions(q: URLSearchParams, now: Date = new Date()): { readonly merge: true; readonly data: Record<string, unknown>; readonly meta: Readonly<Record<string, unknown>> } | undefined {
  const area = q.get("area") ?? "";
  if (!/^\d{2}$/u.test(area) || q.get("line") !== null) return undefined;
  const punctuality = landPunctuality(area, now);
  if (punctuality === null) return undefined;
  return { merge: true, data: { punctuality, windowMin: WINDOW_MIN, alerts: [], alertsTotal: 0 }, meta: { attribution: attributionOf({ sources: FAMILIES }) } };
}
