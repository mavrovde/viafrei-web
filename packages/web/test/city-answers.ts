/**
 * The answers of `listCityTraffic`, `listRoadContext` and `listCoachDepartures` near three places (viafrei-web#306, #307,
 * #308), written in the shape of the contract's schemas (held by `city-cards.test.ts`). The API's own recorded examples (`fixtures/api-city-examples.json`)
 * hold one case each; these hold the cases the issues name. The places are
 * the issues' (Hamburg, Karlsruhe, Frankfurt); every source, street, figure and time is made up.
 */
export const CITY_NOW = new Date("2026-12-23T09:00:00Z");
export type Answer = { data: Record<string, unknown>; meta: Record<string, unknown>; links: Record<string, unknown> };

const credit = (family: string, shareAlike = false) => ({
  family, domain: shareAlike ? "transit" : "roads", publisher: `Amt ${family}`, text: `Quelle ${family}`, licence: shareAlike ? "ODbL 1.0" : "dl-de/by-2-0",
  licenceUrl: shareAlike ? "https://opendatacommons.org/licenses/odbl/1-0/" : "https://www.govdata.de/dl-de/by-2-0", shareAlike, shareAlikeOffer: shareAlike ? "https://example.org/offer" : null,
  termsUrl: null, sourceUrl: `https://example.org/${family}`,
});
export const answer = (data: Record<string, unknown>, families: readonly string[], shareAlike = false): Answer => ({
  data,
  meta: {
    asOf: "2026-12-23T08:56:00Z", generatedAt: CITY_NOW.toISOString(), requestId: "r", language: "de", warnings: [], notes: { condition: [], purpose: [] }, notesByFamily: {},
    attribution: families.map((f) => credit(f, shareAlike)), freshness: families.map((family) => ({ family, dataAsOf: "2026-12-23T08:30:00Z", ageS: 1800, staleAfterS: 7200, lastCheckedAt: null, stale: false, role: "source" })),
  },
  links: { self: "https://api.example.org/" },
});

const HAMBURG = { lat: 53.55, lon: 9.99 };
const near = (p: { readonly lat: number; readonly lon: number }, k: number) => ({ lat: p.lat + k / 1000, lon: p.lon });
const segment = (k: number, level: string, word: string, own: Record<string, unknown> = {}) => ({ id: `s${String(k)}`, level, word, speed: null, since: null, street: null, streetClass: "Hauptverkehrsstraße", streetClassCode: "main_road", location: near(HAMBURG, k), distanceM: k * 111, ...own });

/** Hamburg: a source that lists only what does not flow and names no street, and two counting sites, one with too short a history. */
export const hamburgTraffic = (): Answer =>
  answer(
    {
      location: HAMBURG, radiusM: 2000, countsTotal: 7,
      states: [{
        sourceFamily: "city_state", measuredUtc: "2026-12-23T08:56:00Z", measuredLocal: "2026-12-23T09:56:00+01:00", listsAll: false, notFlowing: 6,
        counts: [{ level: "heavy", word: "dicht", count: 4 }, { level: "congested", word: "zäh", count: 2 }, { level: "unknown", word: "keine Angabe", count: 3 }],
        segments: [segment(1, "congested", "zäh", { since: "2026-12-23T08:20:00Z" }), segment(2, "heavy", "dicht"), segment(3, "heavy", "dicht"), segment(4, "heavy", "dicht"), segment(5, "congested", "zäh", { streetClass: "Sammelstraße", streetClassCode: null })],
      }],
      counts: [
        {
          id: "c1", sourceFamilies: ["city_sites", "city_counts"], name: "Zählstelle Musterbrücke", street: null, location: near(HAMBURG, 3), distanceM: 333, countedFrom: "2026-12-23T08:30:00Z", countedTo: "2026-12-23T08:45:00Z",
          vehicles: 64, summed: false, heavyVehicles: 5, percentOfUsual: 71, usualMissing: null,
          directions: [{ direction: "Nord nach Süd", directionCode: "south", towards: null, vehicles: 29, heavyVehicles: null, usualVehicles: 45 }, { direction: "stadteinwärts", directionCode: null, towards: null, vehicles: 35, heavyVehicles: null, usualVehicles: null }],
          usual: { vehicles: 90, basis: "recorded_counts", dayKind: "workday", holidays: "land", fromTime: "09:30", toTime: "09:45", days: 20, month: null, firstDay: "2026-11-20", lastDay: "2026-12-22" },
        },
        {
          id: "c2", sourceFamilies: ["city_sites"], name: "Zählstelle Beispielallee", street: "Beispielallee", location: near(HAMBURG, 6), distanceM: 666, countedFrom: "2026-12-23T08:30:00Z", countedTo: "2026-12-23T08:45:00Z",
          vehicles: 12, summed: true, heavyVehicles: null, directions: [], usual: null, usualMissing: "too_little_history", percentOfUsual: null,
        },
      ],
    },
    ["city_state", "city_sites", "city_counts"],
  );

const KARLSRUHE = { lat: 49.01, lon: 8.4 };
const item = (p: { readonly lat: number; readonly lon: number }, k: number, variant: string | null, name: string | null, own: Record<string, unknown> = {}) => ({
  id: `i${String(k)}`, sourceFamily: "city_roads", variant, name, ref: null, detail: null, detourState: null, validFrom: null, validTo: null, facts: null, location: near(p, k), distanceM: k * 111, publishedSeenAt: "2026-12-23T05:00:00Z", lastReadAt: "2026-12-23T05:00:00Z", providerUpdatedAt: null, ...own,
});
const kind = (kindName: string, total: number, items: readonly unknown[], variants: Record<string, number> | null = null) => ({ kind: kindName, name: null, nameLanguage: null, radiusM: 500, total, variants, items });
const noCameras = { radiusM: 2000, total: 0, items: [] };

/** Karlsruhe: winter service and a detour route published for works, with its days, and one signed for a closed motorway. */
export const karlsruheContext = (): Answer =>
  answer(
    {
      location: KARLSRUHE, cameras: noCameras,
      kinds: [
        kind("detour", 3, [item(KARLSRUHE, 1, "motor_vehicles", "Ortsdurchfahrt Musterdorf", { detourState: "dated", validFrom: "2026-12-01", validTo: "2027-01-31", facts: { extra_km: 9.1, extra_min: 9, max_height_m: 3.8 } })]),
        kind("motorway_detour", 2, [item(KARLSRUHE, 2, null, "Musterstraße", { ref: "U 21", detourState: "standby" })]),
        kind("winter_service", 5, [item(KARLSRUHE, 1, "priority_1", "Hauptstraße"), item(KARLSRUHE, 2, "priority_2", "Brückenweg")], { priority_1: 3, priority_2: 2 }),
      ],
    },
    ["city_roads"],
  );
/** Hamburg: traffic lights, installations, loading bays and the public cameras. */
export const hamburgContext = (): Answer =>
  answer(
    {
      location: HAMBURG,
      kinds: [
        kind("loading_zone", 2, [item(HAMBURG, 1, "load_deliver", null, { detail: "Mo-Fr 7-18 h", facts: { sensor: true } }), item(HAMBURG, 2, "load_deliver_work", null, { facts: { sensor: true, sensor_state: "free", sensor_read_at: "2026-12-23T08:40:00Z" } })]),
        kind("traffic_signal", 4, [item(HAMBURG, 1, "acoustic", "Musterstraße / Beispielallee"), item(HAMBURG, 2, "plain", "Hafenweg")], { acoustic: 1, plain: 3 }),
        kind("signal_installation", 5, [item(HAMBURG, 3, "junction", "Knoten 12")], { junction: 3, pedestrian_crossing: 2 }),
      ],
      cameras: { radiusM: 2000, total: 9, items: [1, 2, 3].map((k) => ({ id: `k${String(k)}`, label: `Kamera Musterplatz ${String(k)}`, location: near(HAMBURG, k), distanceM: k * 111, publishedSeenAt: "2026-12-23T06:00:00Z", lastReadAt: "2026-12-23T06:00:00Z", providerUpdatedAt: null, sourceFamily: "city_cameras" })) },
    },
    ["city_roads", "city_cameras"],
  );
/** Frankfurt: entrances of the pedestrian zone and a crossing of the border, with a kind the site does not know yet. */
export const frankfurtContext = (): Answer => {
  const p = { lat: 50.11, lon: 8.68 };
  return answer(
    {
      location: p, cameras: noCameras,
      kinds: [
        kind("pedestrian_zone_access", 1, [item(p, 1, "pedestrian_zone", "Kapellenstraße", { detail: "Ladezeiten werktags 6-12", facts: { signs: "242", loading_days: "workdays", loading_windows: "06:00-12:00,18:30-21:00" } })]),
        kind("border_crossing", 1, [item(p, 2, "road", "Musterstadt", { ref: "B 10", facts: { country: "FR", far_side: "Exempleville" } })]),
      ],
    },
    ["city_roads"],
  );
};

const stop = (name: string, distanceM: number) => ({ id: name, name, location: near(HAMBURG, 4), distanceM });
const departure = (line: string, vehicle: string, planned: string, own: Record<string, unknown> = {}) => ({
  line, vehicle, operator: "Reisebetrieb Muster", destination: "Musterhafen", planned: `2026-12-23T${planned}:00Z`, plannedLocal: `2026-12-23T${planned}:00+01:00`, expected: null, delayMinutes: null, predictedAt: null, cancelled: false, stop: stop("Musterstadt ZOB", 420), sourceFamily: "coach_times", ...own,
});
/** A coach predicted late, one cancelled, one of the timetable alone, and two private trains. */
export const coaches = (): Answer =>
  answer(
    {
      location: HAMBURG, radiusM: 5000, window: { from: "2026-12-23T09:00:00Z", until: "2026-12-23T13:00:00Z" },
      departures: [
        departure("N05", "coach", "09:20", { expected: "2026-12-23T09:25:00Z", delayMinutes: 5, predictedAt: "2026-12-23T08:58:00Z" }),
        departure("N07", "coach", "09:50", { cancelled: true, predictedAt: "2026-12-23T08:59:00Z" }),
        departure("N09", "coach", "10:10"),
        departure("XY10", "train", "10:20", { expected: "2026-12-23T10:20:00Z", delayMinutes: 0, predictedAt: "2026-12-23T08:59:00Z", stop: stop("Musterstadt Hbf", 900) }),
        departure("XY20", "train", "10:40", { stop: stop("Musterstadt Hbf", 900) }),
      ],
    },
    ["coach_times"],
    true,
  );
