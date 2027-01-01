/**
 * The station family of the browser suites' world (`api-world.ts`): the digest fixture's station rows (`real-digest.ts`
 * in git until 7bd6726 — the records `KOELN_RECORD`, `BONN_RECORD`, `AACHEN_RECORD`, `HERMANN_RECORD`,
 * `NEUMARKT_RECORD`, the old slug `koeln-alt`, the boards `PLAN_ROWS`/`KOELN_BOARD_EXTRA`/`KOELN_URBAN`/
 * `KOELN_ARRIVALS`/`BONN_BOARD`/`HERMANN_URBAN`/`NEUMARKT_URBAN`, the walk `KOELN_NEARBY` with its Trip Updates
 * `TU_ROWS` and its alert `KOELN_STOP_ALERT`, the units `KOELN_LIFTS`/`NEUMARKT_KVB`, the register `KOELN_REGISTER`),
 * and one converter per operation that turns those rows into the contract's shape. The board is the plan alone, as
 * the fixture's was (its SIRI ET read answered no rows); the walk's bus trips carry their Trip Updates.
 */
import { readdirSync, readFileSync } from "node:fs";
import { NOW } from "./fixture-world.js";

const inMin = (m: number): Date => new Date(NOW.getTime() + m * 60_000);
const ago = (m: number): string => inMin(-m).toISOString();
const iso = (d: Date): string => d.toISOString().replace(".000Z", "Z");
/** The instant in Europe/Berlin with its offset, as the contract's `…Local` fields carry it. */
function berlin(d: Date): string {
  const wall = d.toLocaleString("sv-SE", { timeZone: "Europe/Berlin" }).replace(" ", "T");
  const off = Math.round((Date.parse(`${wall}Z`) - d.getTime()) / 3_600_000);
  return `${wall}${off >= 0 ? "+" : "-"}${String(Math.abs(off)).padStart(2, "0")}:00`;
}

// ---------------------------------------------------------------------------------------------------------------
// The fixture's rows
// ---------------------------------------------------------------------------------------------------------------

/** A station record (`StationRecordRow`), the fields the page's answer carries. */
type StationRecord = {
  readonly station_no: string;
  readonly slug: string;
  readonly name: string;
  readonly eva_nos: readonly string[];
  readonly ds100: string | null;
  readonly ifopt: string | null;
  readonly category: number | null;
  readonly federal_state: string;
  readonly street: string | null;
  readonly zipcode: string | null;
  readonly city: string;
  readonly lat: number;
  readonly lon: number;
  readonly stepless_access: string | null;
  readonly flags: readonly string[];
  /** `source_id` delfi_static: a timetable record (#1043), named and placed by the zHV. */
  readonly timetable: boolean;
};
const KOELN_FLAGS = [
  "parking", "bicycleParking", "localPublicTransport", "publicFacilities", "lockerSystem", "taxiRank", "travelNecessities",
  "wifi", "travelCentre", "railwayMission", "dbLounge", "lostAndFound", "carRental",
];
const KOELN: StationRecord = {
  station_no: "3320", slug: "koeln-hbf", name: "Köln Hbf", eva_nos: ["8000207"], ds100: "KK", ifopt: "de:05315:11201", category: 1, federal_state: "Nordrhein-Westfalen",
  street: "Trankgasse 11", zipcode: "50667", city: "Köln", lat: 50.94303, lon: 6.958729, stepless_access: "yes", flags: KOELN_FLAGS, timetable: false,
};
const HERMANN = "de:11000:900078101";
const NEUMARKT = "de:05315:11001";
const timetableRecord = (o: Pick<StationRecord, "station_no" | "slug" | "name" | "ifopt" | "federal_state" | "city" | "lat" | "lon">): StationRecord =>
  ({ ...KOELN, eva_nos: [], ds100: null, category: null, stepless_access: null, flags: [], street: null, zipcode: null, timetable: true, ...o });
/** The fixture's records by slug; `koeln-alt` is Köln Hbf's first address (a renamed station). */
const RECORDS: Readonly<Record<string, StationRecord>> = {
  "koeln-hbf": KOELN,
  "bonn-hbf": { ...KOELN, station_no: "767", slug: "bonn-hbf", name: "Bonn Hbf", eva_nos: ["8000044"], ds100: "KB", ifopt: null, category: 2, street: "Am Hauptbahnhof 1", zipcode: "53111", city: "Bonn", lat: 50.7322, lon: 7.0971 },
  "aachen-hbf": { ...KOELN, station_no: "1", slug: "aachen-hbf", name: "Aachen Hbf", eva_nos: ["8000001"], ds100: "KA", ifopt: null, category: 2, street: "Bahnhofplatz 2a", zipcode: "52064", city: "Aachen", lat: 50.7678, lon: 6.0911 },
  "berlin-u-hermannplatz": timetableRecord({ station_no: HERMANN, slug: "berlin-u-hermannplatz", name: "U Hermannplatz", ifopt: HERMANN, federal_state: "Berlin", city: "Berlin", lat: 52.48685, lon: 13.42478 }),
  "koeln-neumarkt": timetableRecord({ station_no: NEUMARKT, slug: "koeln-neumarkt", name: "Neumarkt", ifopt: NEUMARKT, federal_state: "Nordrhein-Westfalen", city: "Köln", lat: 50.93594, lon: 6.94738 }),
  // the stations the fixture's answers link by slug: the home's main-station rows (getGermanyNow's Berlin and Hamburg
  // Hbf) and the Köln stop boards' stations (StopBoard.slug); timetable records, named as those answers name them
  ...Object.fromEntries(
    (
      [
        ["berlin-hbf", "de:11000:900003201", "Berlin Hbf", "Berlin", "Berlin", 52.52508, 13.36938],
        ["hamburg-hbf", "de:02000:10950", "Hamburg Hbf", "Hamburg", "Hamburg", 53.55292, 10.00649],
        ["koeln-rathaus", "de:05315:11114", "Köln Rathaus", "Nordrhein-Westfalen", "Köln", 50.93816, 6.95885],
        ["koeln-hansaring", "de:05315:11801", "Köln Hansaring", "Nordrhein-Westfalen", "Köln", 50.94811, 6.94388],
        ["koeln-messe-deutz", "de:05315:11901", "Köln Messe/Deutz Bf", "Nordrhein-Westfalen", "Köln", 50.94087, 6.97466],
        ["koeln-west", "de:05315:11701", "Köln West Bf", "Nordrhein-Westfalen", "Köln", 50.94371, 6.92544],
      ] as const
    ).map(([slug, ifopt, name, land, city, lat, lon]) => [slug, timetableRecord({ station_no: ifopt, slug, name, ifopt, federal_state: land, city, lat, lon })]),
  ),
};
const OLD_SLUGS: Readonly<Record<string, string>> = { "koeln-alt": "koeln-hbf" };

/** A planned call (`ScheduledRow` of the fixture's `plan`): its stop group, trip, line, destination, minutes from now, route type, platform, trip number. */
export type Plan = { readonly grp: string; readonly trip: string; readonly line: string; readonly destination: string; readonly aimed: number; readonly routeType: number; readonly platform: string | null; readonly tripShortName: string | null };
export const plan = (grp: string, trip: string, line: string, destination: string, aimed: number, routeType: number, platform: string | null = null, tripShortName: string | null = null): Plan =>
  ({ grp, trip, line, destination, aimed, routeType, platform, tripShortName });
const HBF = "de:05315:11201";
const BONN_HBF = "de:05314:61101";
const KOELN_BOARD: readonly Plan[] = [
  plan(HBF, "fx-re5", "RE5", "Koblenz Hbf", 4, 106, "4", "010517"),
  plan(HBF, "fx-s11", "S11", "Bergisch Gladbach", 7, 109, "4", "031123"),
  plan(HBF, "fx-re7", "RE7", "Rheine", 12, 106, "4"),
  ...Array.from({ length: 22 }, (_, i) => plan(HBF, `fx-m${String(i + 1).padStart(2, "0")}`, i % 2 === 0 ? "RB25" : "S12", `Ziel ${String(i + 1)}`, 16 + i * 3, i % 2 === 0 ? 106 : 109, String(1 + (i % 9)))),
  // #1092: the replacement bus from stand 85 (route type 714, as the API states a rail replacement bus) and the ICE at track 8 D-G; the KVB tram at its platform 11
  plan(HBF, "fx-re8", "RE8", "Mönchengladbach Hbf", 5, 714, "85"),
  plan(HBF, "fx-ice594", "ICE 594", "Berlin Hbf", 9, 101, "8 D-G"),
  plan(HBF, "fx-t16", "16", "Bonn-Bad Godesberg", 6, 900, "11"),
];
const KOELN_ARRIVALS: readonly Plan[] = Array.from({ length: 22 }, (_, i) =>
  plan(HBF, `fx-a${String(i + 1).padStart(2, "0")}`, i % 2 === 0 ? "RE5" : "S11", `Herkunft ${String(i + 1)}`, 2 + i * 3, i % 2 === 0 ? 106 : 109, String(1 + (i % 9))));
const BOARDS: Readonly<Record<string, { readonly dep: readonly Plan[]; readonly arr: readonly Plan[]; readonly stop: string }>> = {
  "koeln-hbf": { dep: KOELN_BOARD, arr: KOELN_ARRIVALS, stop: HBF },
  "bonn-hbf": { dep: [plan(BONN_HBF, "fx-bn-re5", "RE5", "Wesel", 3, 106, "1"), plan(BONN_HBF, "fx-bn-rb26", "RB26", "Mainz Hbf", 8, 106, "2"), plan(BONN_HBF, "fx-bn-re5b", "RE5", "Koblenz Hbf", 13, 106, "3")], arr: [], stop: BONN_HBF },
  "berlin-u-hermannplatz": { dep: [plan(HERMANN, "fx-u7a", "U7", "Rudow", 3, 400, "1"), plan(HERMANN, "fx-u7b", "U7", "Rathaus Spandau", 5, 400, "2")], arr: [], stop: HERMANN },
  "koeln-neumarkt": { dep: [plan(NEUMARKT, "fx-n16", "16", "Niehl, Sebastianstr.", 4, 900, "1"), plan(NEUMARKT, "fx-n9", "9", "Königsforst", 6, 900, "3")], arr: [], stop: NEUMARKT },
};

/** The Trip Updates on the walk's bus trips (`TU_ROWS`): the 132 three minutes late, the 133 cancelled. */
const TRIP_UPDATES: Readonly<Record<string, { readonly delayMin: number | null; readonly cancelled: boolean }>> = { "fx-b132": { delayMin: 3, cancelled: false }, "fx-b133": { delayMin: null, cancelled: true } };

/** What is around Köln Hbf on foot (`KOELN_NEARBY`): the station's own tram level, Dom/Hbf and Breslauer Platz/Hbf, each with its plan. */
type NearStop = { readonly id: string; readonly name: string; readonly metres: number; readonly north: number; readonly east: number; readonly lines: readonly { readonly line: string; readonly mode: string }[]; readonly plans: readonly Plan[]; readonly slug: string | null };
const KOELN_NEARBY: readonly NearStop[] = [
  { id: HBF, name: "Köln Hbf", metres: 30, north: 0, east: 30, slug: "koeln-hbf", lines: [{ line: "16", mode: "tram" }, { line: "18", mode: "tram" }], plans: KOELN_BOARD.filter((p) => p.routeType === 900) },
  {
    id: "de:05315:11111", name: "Dom/Hbf", metres: 180, north: -120, east: -134, slug: null,
    lines: [{ line: "5", mode: "subway" }, { line: "16", mode: "tram" }, { line: "18", mode: "tram" }],
    plans: [plan("de:05315:11111", "fx-u5", "5", "Sparkasse Am Butzweilerhof", 2, 900), plan("de:05315:11111", "fx-u16", "16", "Niehl Sebastianstr.", 6, 900)],
  },
  {
    id: "de:05315:12001", name: "Breslauer Platz/Hbf", metres: 280, north: 150, east: 236, slug: null,
    lines: [{ line: "132", mode: "bus" }, { line: "133", mode: "bus" }],
    plans: [plan("de:05315:12001", "fx-b132", "132", "Meschenich Kirche", 3, 3, "B", "132017"), plan("de:05315:12001", "fx-b133", "133", "Zollstock Südfriedhof", 8, 3, "C")],
  },
];
/** The alert naming the bus stop by its id (`KOELN_STOP_ALERT`), in force for three days. */
export const BRESLAUER_ALERT = "Breslauer Platz: Haltestelle der Linie 132 verlegt";

/** Köln Hbf's lifts and escalators at production's count (`KOELN_LIFTS`, 20 units, two out of service). */
const KOELN_LIFTS = Array.from({ length: 20 }, (_, i) => ({
  equipment_no: String(10442300 + i), kind: i % 4 === 3 ? "escalator" : "elevator", state: i === 2 || i === 11 ? "inactive" : "active", description: `zu Gleis ${String(1 + (i % 11))}`,
}));
/** KVB's units at Neumarkt (`NEUMARKT_KVB`): a lift in service, an escalator out. */
const NEUMARKT_KVB = [
  { equipment_id: "kvb:011-01", kind: "elevator", description: "Aufzug Neumarkt Zwischenebene", state: "active", family: "kvb_aufzugsstoerung" },
  { equipment_id: "kvb:011-51", kind: "escalator", description: "Fahrtreppe Neumarkt Ausgang Schildergasse", state: "inactive", family: "kvb_fahrtreppenstoerung" },
];

// ---------------------------------------------------------------------------------------------------------------
// The converters
// ---------------------------------------------------------------------------------------------------------------

/** The contract's mode of a GTFS route type (the open enumeration). */
const modeOf = (rt: number): string => (rt === 3 || rt === 700 || rt === 714 ? "bus" : rt === 900 || rt === 0 ? "tram" : rt === 400 || rt === 1 ? "subway" : rt === 109 ? "sbahn" : "rail");
/** The board's travel choice of a route type (`TravelChoice.mode`). */
const travelOf = (rt: number): string => (rt === 714 ? "sev" : rt === 101 || rt === 102 ? "long" : rt === 106 ? "regional" : rt === 109 ? "sbahn" : rt === 400 || rt === 1 ? "subway" : rt === 900 || rt === 0 ? "tram" : "bus");
/** The API's travel modes in the board's order (`TravelModes` of viafrei-api's board filter). */
const TRAVEL_ORDER = ["long", "regional", "sbahn", "subway", "tram", "bus", "sev"] as const;
/** The API's frequent destinations (`BoardChoices.destinations`): most rows first, German order on a tie, at most 5, none when fewer than 3 are distinct. */
export function topDestinations(counts: ReadonlyMap<string, number>): { name: string; n: number }[] {
  const all = [...counts].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, "de"));
  return all.length < 3 ? [] : all.slice(0, 5);
}
/** A platform's kind on the board: a bus's stand, a tram's stop, a train's track. */
const placeKindOf = (rt: number): string => (rt === 3 || rt === 700 || rt === 714 ? "stand" : rt === 900 || rt === 0 ? "stop" : "track");

/**
 * Release B (96a85c80): every departure row carries its route's GTFS colours, "#RRGGBB" upper case or null, the key
 * always present. BVG's U7 states its blue with white text (the VBB timetable's route_color); the world's other routes
 * state none. Every answer the stand-in serves carries them (`withRouteColours`); a row that already states a colour
 * (the world's Köln trams and buses) keeps it, a row whose recording says none (null) is given its route's.
 */
const ROUTE_COLOURS: Readonly<Record<string, { readonly lineColor: string; readonly lineTextColor: string }>> = { U7: { lineColor: "#0065AE", lineTextColor: "#FFFFFF" } };
/** Every departure row of an answer (an object with `plannedAt` and `line`) with Release B's route colours. */
export function withRouteColours(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(withRouteColours);
  if (typeof v !== "object" || v === null) return v;
  const o = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, withRouteColours(x)]));
  if (typeof o["plannedAt"] !== "string" || !("line" in o) || typeof o["lineColor"] === "string") return o;
  const c = typeof o["line"] === "string" ? ROUTE_COLOURS[o["line"]] : undefined;
  return { ...o, lineColor: c?.lineColor ?? null, lineTextColor: c?.lineTextColor ?? null };
}
/** One planned call as a `Departure`: the plan, with the Trip Update its trip has; an arrival names its origin, not a destination. */
/**
 * Release B: a line's colours as its timetable states them (`lineColor`, `lineTextColor`, #RRGGBB upper case); the
 * world's trams and buses state one, its rail lines none (null), as a timetable may.
 */
const LINE_COLOURS: Readonly<Record<string, readonly [string, string]>> = { "5": ["#9A3E97", "#FFFFFF"], "16": ["#00A4E0", "#FFFFFF"], "18": ["#1E5AA8", "#FFFFFF"], "132": ["#C8102E", "#FFFFFF"], "133": ["#F39200", "#000000"] };

export function departure(p: Plan, arrival = false): Record<string, unknown> {
  const at = inMin(p.aimed);
  const tu = TRIP_UPDATES[p.trip];
  const rail = p.routeType >= 100 && p.routeType < 200;
  return {
    id: `${p.trip}/3`, journeyId: p.trip, line: p.line, lineColor: LINE_COLOURS[p.line]?.[0] ?? null, lineTextColor: LINE_COLOURS[p.line]?.[1] ?? null, mode: modeOf(p.routeType), routeType: p.routeType, trainNumber: p.tripShortName,
    category: rail ? p.line.replace(/\s*\d+$/u, "") : null, destination: arrival ? null : p.destination, origin: arrival ? p.destination : null, plannedAt: iso(at), plannedAtLocal: berlin(at),
    platform: p.platform, plannedPlatform: p.platform, platformChanged: false,
    realtime: tu !== undefined, realtimeSource: tu === undefined ? null : "tripupdates", cancelled: tu?.cancelled ?? false, delayMin: tu?.delayMin ?? null,
    expectedAt: tu?.delayMin === null || tu?.delayMin === undefined ? null : iso(inMin(p.aimed + tu.delayMin)), noForecast: false, sourceFamily: "delfi_static",
  };
}

/** A record's slug, following an old one; null for a station the register does not hold. */
const recordOf = (id: string): StationRecord | null => RECORDS[OLD_SLUGS[id] ?? id] ?? null;

/** GET /v1/stations/{stationId}/page: the record's header, its facilities and point, its units; null for no record (the API's 404). */
export function stationPage(id: string): Record<string, unknown> | null {
  const r = recordOf(id);
  if (r === null) return null;
  const at = ago(1);
  const register = r.timetable ? ["delfi_static"] : ["db_stada"];
  const units = r.slug === "koeln-hbf" ? KOELN_LIFTS.map(fastaUnit) : r.slug === "koeln-neumarkt" ? NEUMARKT_KVB.map(kvbUnit) : [];
  const board = (BOARDS[r.slug]?.dep ?? []).slice(0, 1).map((p) => departure(p));
  return {
    pageUrl: null,
    odblOffer: null,
    odblDatabases: [],
    sections: [
      {
        id: "header", asOf: at, sources: register,
        header: { name: r.name, stationNo: r.timetable ? null : r.station_no, eva: r.eva_nos[0] ?? null, evaNumbers: r.eva_nos, ds100: r.ds100, ifopt: r.ifopt, slug: r.slug, street: r.street, zipcode: r.zipcode, city: r.city, land: r.federal_state, category: r.category },
      },
      { id: "step_free_now", asOf: at, sources: register, stepFreeNow: { platforms: [], blocked: [], steplessAccess: r.stepless_access } },
      { id: "lifts", asOf: at, sources: [...new Set(units.map((u) => u.sourceFamily))], lifts: units.map((u) => ({ id: u.id, kind: u.kind, position: u.position, state: u.state, equipmentNo: u.equipmentNo })) },
      platformsSection(r, at),
      { id: "departures", asOf: at, sources: board.length === 0 ? [] : ["delfi_static"], departures: board },
      { id: "service_alerts", asOf: at, sources: r.slug === "koeln-hbf" ? ["service_alerts_gtfsrt"] : [], alerts: r.slug === "koeln-hbf" ? [KOELN_HBF_ALERT] : [] },
      { id: "parking_charging", asOf: at, sources: register, facilities: { flags: r.flags, location: { lat: r.lat, lon: r.lon } } },
      railAmpelSection(r, at),
    ],
  };
}

/**
 * The `rail_ampel` section (`PageRailAmpel`, #988, #1175): each line of the station's board with its lamp. Köln Hbf
 * reports something (its board's first line red: a train of it cancelled, the station red by that line); every other
 * board nothing (green); no board, no lamp (unknown).
 */
function railAmpelSection(r: StationRecord, at: string): Record<string, unknown> {
  const dep = BOARDS[r.slug]?.dep ?? [];
  if (dep.length === 0) return { id: "rail_ampel", asOf: at, sources: [], railAmpel: { lamp: "unknown", trips: 0, reasons: [], lines: [] } };
  const lines = [...new Map(dep.map((p) => [p.line, p])).values()];
  const red = r.slug === "koeln-hbf" ? lines[0]?.line : undefined;
  const isLong = (p: Plan): boolean => p.routeType === 101 || p.routeType === 102;
  const trips = (l: string): number => dep.filter((p) => p.line === l).length;
  return {
    id: "rail_ampel", asOf: at, sources: ["delfi_static"],
    railAmpel: {
      lamp: red === undefined ? "green" : "red",
      trips: dep.length,
      reasons: red === undefined ? [] : [{ kind: "line", lamp: "red", line: red }],
      lines: lines.map((p) => ({
        line: p.line, long: isLong(p), lamp: p.line === red ? "red" : "green", trips: trips(p.line),
        reasons: p.line === red ? [{ kind: "cancelled", lamp: "red", n: 1, of: trips(p.line) }] : [],
      })),
    },
  };
}

/**
 * The `platforms` section from the station's OpenStation register (`KOELN_REGISTER`, #1092): tracks 1–11, 76 cm, track
 * 6 step-free, nothing else assessed; no register for any other station.
 */
/** The station's OpenStation register (`KOELN_REGISTER`): tracks 1–11 at 76 cm, track 6 step-free; null for any other. */
function registerOf(r: StationRecord): readonly { readonly name: null; readonly tracks: readonly string[]; readonly stated: true; readonly facts: Readonly<Record<string, string>>; readonly heightCm: { readonly min: number; readonly max: number } }[] | null {
  if (r.slug !== "koeln-hbf") return null;
  const unknown = { stepFree: "unknown", wheelchair: "unknown", tactileGuidance: "unknown", levelBoarding: "unknown" };
  return Array.from({ length: 11 }, (_, i) => ({ name: null, tracks: [String(i + 1)], stated: true, facts: { ...unknown, stepFree: i + 1 === 6 ? "yes" : "no" }, heightCm: { min: 76, max: 76 } }));
}

function platformsSection(r: StationRecord, at: string): Record<string, unknown> {
  const list = registerOf(r);
  if (list === null) return { id: "platforms", asOf: null, sources: [] };
  return {
    id: "platforms", asOf: at, sources: ["openstation_netex"],
    platforms: { releasedOn: "2026-10-01", stations: [{ name: r.name, station: null, stepFreeCounts: { yes: 1, partial: 0, no: 10, unknown: 0 }, total: list.length, list }] },
  };
}
/** The station's own service alert at Köln Hbf (`KOELN_HBF_ALERT`, #988): the S11's works, in force for three days. */
const KOELN_HBF_ALERT = { header: "S11: Bauarbeiten zwischen Köln Hbf und Köln-Dellbrück, Ersatzverkehr mit Bussen.", lines: ["S11"], atStation: true, until: iso(inMin(3 * 1440)) };

type Unit = { readonly id: string; readonly kind: string; readonly position: string; readonly state: string; readonly sourceFamily: string; readonly equipmentNo: string | null; readonly stateExplanation: null; readonly nameShared: boolean; readonly label: string | null; readonly descriptionShown: boolean };
const fastaUnit = (u: (typeof KOELN_LIFTS)[number]): Unit => ({ id: `equipment:${u.equipment_no}`, kind: u.kind, position: u.description, state: u.state, sourceFamily: "db_fasta", equipmentNo: u.equipment_no, stateExplanation: null, nameShared: false, label: null, descriptionShown: true });
const kvbUnit = (u: (typeof NEUMARKT_KVB)[number]): Unit => ({ id: `equipment:${u.equipment_id}`, kind: u.kind, position: u.description, state: u.state, sourceFamily: u.family, equipmentNo: null, stateExplanation: null, nameShared: false, label: u.equipment_id.replace("kvb:", ""), descriptionShown: false });

/** GET /v1/stations/{stationId}/facilities: the record's units and their counts; null for no record. */
export function stationFacilities(id: string, q: URLSearchParams): Record<string, unknown> | null {
  const r = recordOf(id);
  if (r === null) return null;
  const all = r.slug === "koeln-hbf" ? KOELN_LIFTS.map(fastaUnit) : r.slug === "koeln-neumarkt" ? NEUMARKT_KVB.map(kvbUnit) : [];
  return unitsData(r.name, all, Number(q.get("limit") ?? String(all.length)));
}

/** `StationFacilitiesData`: the units (up to `limit`) and their counts. */
function unitsData(name: string, all: readonly { readonly state: string }[], limit = all.length): Record<string, unknown> {
  const n = (s: string): number => all.filter((u) => u.state === s).length;
  return { station: { name }, facilities: all.slice(0, limit), counts: { active: n("active"), inactive: n("inactive"), unknown: n("unknown") }, platforms: null };
}

/** A platform's number and optional letter, sections dropped ("8 D-G" 8, "10a" 10a; the API's `PlatformKey`); "" for none. */
const platformKey = (p: string | null): string => {
  const m = /(\d{1,3})([a-z](?![a-z]))?/iu.exec(p ?? "");
  return m === null ? "" : m[1]! + (m[2] === undefined || /^\s*[-–—]/u.test((p ?? "").slice(m.index + m[0].length)) ? "" : m[2].toLowerCase());
};

/**
 * The tracks reachable step-free now (the API's `StepFreeTracks`): of the register's platforms called step-free, those
 * whose elevators all work or that no elevator names (`PlatformLift` ok or none); null for a station without a register.
 */
function stepFreeTracks(r: StationRecord): ReadonlySet<string> | null {
  const list = registerOf(r);
  if (list === null) return null;
  const units = r.slug === "koeln-hbf" ? KOELN_LIFTS : [];
  const lift = (tracks: readonly string[]): string => {
    const named = units.filter((u) => u.kind === "elevator" && tracks.includes(/Gleis\s+(\d+)/u.exec(u.description)?.[1] ?? ""));
    return named.length === 0 ? "none" : named.some((u) => u.state === "inactive") ? "out" : named.every((u) => u.state === "active") ? "ok" : "unknown";
  };
  return new Set(list.filter((p) => p.facts.stepFree === "yes" && ["ok", "none"].includes(lift(p.tracks))).flatMap((p) => p.tracks.map(platformKey)).filter((k) => k !== ""));
}

/**
 * GET /v1/stations/{stationId}/departures: the record's board (or its arrivals), its choices, narrowed by the person's
 * choices; null for no record. `windowed`: only the calls inside the asked window (`duration_min`, 60 by default), as
 * the digest's board statement read them (`real-digest.ts` at v0.11.7, `planAnswer`: the window `[$4, $5)`); the rich
 * world lists the whole plan.
 */
export function stationDepartures(id: string, q: URLSearchParams, o: { readonly windowed?: boolean } = {}): Record<string, unknown> | null {
  const r = recordOf(id);
  if (r === null) return null;
  const b = BOARDS[r.slug] ?? { dep: [], arr: [], stop: r.ifopt ?? r.station_no };
  const span = Number(q.get("duration_min") ?? "60");
  const rows = [...(q.get("direction") === "arrivals" ? b.arr : b.dep)].filter((p) => o.windowed !== true || (p.aimed >= 0 && p.aimed < span)).sort((x, y) => x.aimed - y.aimed || x.line.localeCompare(y.line));
  const keep = (p: Plan): boolean =>
    (q.get("platform") === null || p.platform === q.get("platform")) &&
    (q.get("line") === null || p.line === q.get("line")) &&
    (q.get("to") === null || p.destination === q.get("to")) &&
    (q.get("travel") === null || (q.get("travel") ?? "").split(",").includes(travelOf(p.routeType))) &&
    // the plan holds no disruption: the issues filter keeps no row
    q.get("issues") !== "true" &&
    (q.get("step_free") !== "true" || stepFreeAt(p));
  // the API's step-free count (`ChoicesOf`): the rows at a track reachable step-free now; null without a register
  const steps = stepFreeTracks(r);
  const stepFreeAt = (p: Plan): boolean => steps !== null && placeKindOf(p.routeType) === "track" && steps.has(platformKey(p.platform));
  const kept = rows.filter(keep);
  const limit = Number(q.get("limit") ?? "10");
  const count = <K extends string>(xs: readonly Plan[], key: (p: Plan) => K | null): Map<K, number> => {
    const m = new Map<K, number>();
    for (const p of xs) {
      const k = key(p);
      if (k !== null) m.set(k, (m.get(k) ?? 0) + 1);
    }
    return m;
  };
  const kindOf = new Map(rows.flatMap((p) => (p.platform === null ? [] : [[p.platform, placeKindOf(p.routeType)] as const])));
  const choices =
    q.get("choices") === null
      ? null
      : {
          total: rows.length,
          issues: 0,
          stepFree: steps === null ? null : kept.filter(stepFreeAt).length,
          dropped: null,
          // every name the rows run to, in German order, at most 40 (`BoardChoices.names`: the name box's suggestions)
          names: [...new Set(rows.map((p) => p.destination))].sort((x, y) => x.localeCompare(y, "de")).slice(0, 40),
          places: [...count(rows, (p) => p.platform)].map(([value, n]) => ({ value, kind: kindOf.get(value) ?? "plain", key: value, n })),
          // the API's `BoardChoices.destinations`: most rows first (German order on a tie), at most 5, none under 3 distinct
          destinations: topDestinations(count(rows, (p) => p.destination)),
          // the API's `BoardChoices.travel`: each mode present, in the board's order (`TravelModes`), not the rows' order
          travel: TRAVEL_ORDER.flatMap((mode) => {
            const n = count(rows, (p) => travelOf(p.routeType)).get(mode) ?? 0;
            return n > 0 ? [{ mode, n }] : [];
          }),
        };
  const from = NOW;
  const until = inMin(span);
  return {
    station: { id: `1:${b.stop}`, name: r.name, location: { lat: r.lat, lon: r.lon }, stopCode: b.stop, stopIds: [`${b.stop}:1:1`], slug: r.slug },
    window: { from: iso(from), fromLocal: berlin(from), until: iso(until), untilLocal: berlin(until), matched: kept.length, matchedAll: rows.length, dropped: [], timetableUntil: iso(inMin(3 * 1440)), timetableLoadedAt: ago(8 * 60), choices },
    departures: kept.slice(0, limit).map((p) => departure(p, q.get("direction") === "arrivals")),
  };
}

/** Whether a point is Köln Hbf's (the station's own read of its walk), within a metre or so. */
const isKoeln = (at: string | null): boolean => {
  const [lat, lon] = (at ?? "").split(",").map(Number);
  return lat !== undefined && lon !== undefined && Math.abs(lat - KOELN.lat) < 1e-4 && Math.abs(lon - KOELN.lon) < 1e-4;
};

/** The fixture's place pages lie within this of Köln Hbf: a board asked inside it is the walk's (the old fixture's one stop table). */
const WALK_REACH_M = 2_000;
const stopPoint = (s: NearStop): { readonly lat: number; readonly lon: number } => ({ lat: Number((KOELN.lat + s.north / 110_540).toFixed(6)), lon: Number((KOELN.lon + s.east / 70_200).toFixed(6)) });
/** Metres between two points (equirectangular: the walk spans a few hundred metres). */
const metresBetween = (a: { readonly lat: number; readonly lon: number }, b: { readonly lat: number; readonly lon: number }): number => {
  const rad = Math.PI / 180;
  const x = (b.lon - a.lon) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  return Math.round(Math.sqrt(x * x + ((b.lat - a.lat) * rad) ** 2) * 6_371_008.8);
};

/**
 * GET /v1/stop-boards: the walk around Köln Hbf with each stop's plan (the bus trips with their Trip Updates). Asked at
 * the station's own point, each stop stands at its recorded distance; asked elsewhere within `WALK_REACH_M` (Köln's
 * place page, a stop's own point for its next step), each is measured from the point asked, nearest first; undefined
 * farther away (the mock's).
 */
export function stopBoards(q: URLSearchParams): Record<string, unknown> | undefined {
  const at = q.get("at");
  const [lat, lon] = (at ?? "").split(",").map(Number);
  if (lat === undefined || lon === undefined || Number.isNaN(lat) || Number.isNaN(lon)) return undefined;
  const asked = { lat, lon };
  const own = isKoeln(at);
  if (!own && metresBetween(asked, KOELN) > WALK_REACH_M) return undefined;
  const radius = Number(q.get("radius_m") ?? "1000");
  const per = Number(q.get("per_stop") ?? "5");
  const key = q.get("stop_key");
  const survey = (q.get("include") ?? "").split(",").includes("survey");
  const facilities = (q.get("include") ?? "").split(",").includes("facilities");
  // the window: from the asked instant (a step's cursor) for the asked minutes
  const from = q.get("from") === null ? 0 : Math.round((new Date(q.get("from")!).getTime() - NOW.getTime()) / 60_000);
  const duration = Number(q.get("duration_min") ?? "60");
  const until = inMin(from + duration);
  // the station's own walk lists its trams whole (its trains are its own board's); any other read lists Köln Hbf's
  // whole plan, inside the asked window
  const plansOf = (s: NearStop): readonly Plan[] => (!own && s.id === HBF ? KOELN_BOARD : s.plans);
  const placed = KOELN_NEARBY.map((s) => ({ s, m: own ? s.metres : metresBetween(asked, stopPoint(s)) })).filter((x) => x.m <= radius).filter(({ s }) => key === null || s.id.replaceAll(":", "-") === key).sort((x, y) => x.m - y.m);
  return {
    alertsTotal: placed.some(({ s }) => s.id === BRESLAUER) ? 1 : 0,
    location: own ? { lat: KOELN.lat, lon: KOELN.lon } : asked,
    window: { from: iso(inMin(from)), fromLocal: berlin(inMin(from)), until: iso(until), untilLocal: berlin(until) },
    stops: placed.map(({ s, m }) => ({
      id: `1:${s.id}:1:1`, name: s.name, stopId: `${s.id}:1:1`, pageKeys: [s.id.replaceAll(":", "-")], distanceM: m, slug: s.slug,
      location: stopPoint(s),
      departures: plansOf(s).filter((x) => own || (x.aimed >= from && x.aimed <= from + duration)).sort((x, y) => x.aimed - y.aimed).slice(0, per).map((p) => departure(p)),
      lines: s.lines,
      // v0.11.7's KOELN_STOP_ALERT names the bus stop by its id (`stop_ids`): the stop is told it, and named
      alerts: s.id === BRESLAUER ? [BRESLAUER_STOP_ALERT] : [],
      // Release B (`include=survey`): the step-free survey's counts at the stop; absent when not asked or none lists it
      ...(survey && s.id === "de:05315:11111" ? { survey: DOM_SURVEY } : {}),
      // Release B (`include=facilities`): the stop's lifts and escalators as listStationFacilities answers them
      ...(facilities && s.id === "de:05315:11111" ? { facilities: unitsData("Dom/Hbf", DOM_KVB.map(kvbUnit)) } : {}),
    })),
  };
}

const BRESLAUER = "de:05315:12001";
const BRESLAUER_STOP_ALERT = { header: BRESLAUER_ALERT, lines: ["132"], until: iso(inMin(3 * 1440)), namesStop: true, sourceFamilies: ["service_alerts_gtfsrt"] };

/** KVB's units at Dom/Hbf (#1147): a lift out of service, an escalator in service. */
const DOM_KVB = [
  { equipment_id: "kvb:009-01", kind: "elevator", description: "Aufzug Dom/Hbf Bahnsteig", state: "inactive", family: "kvb_aufzugsstoerung" },
  { equipment_id: "kvb:009-51", kind: "escalator", description: "Fahrtreppe Dom/Hbf Ausgang Dom", state: "active", family: "kvb_fahrtreppenstoerung" },
];

/** #1075: the VBB station-entrance row the old fixture rode on a Köln stop: a city survey's lift count, no data status (`StopSurvey`). */
const DOM_SURVEY = { source: "vbb_haltestellenzugaenge", validated: null, lifts: 3, ramps: 0, guidance: 0, stepFree: null };

/**
 * The credit rows (`Attribution`) by family, as the recorded answers carry them (`test/fixtures/api-snapshots`, then
 * the unrecorded examples): the world credits a family with the API's own row for it, never one written here.
 */
const ATTRIBUTION: ReadonlyMap<string, unknown> = (() => {
  const out = new Map<string, unknown>();
  const take = (v: unknown): void => {
    if (Array.isArray(v)) v.forEach(take);
    else if (typeof v === "object" && v !== null) {
      const o = v as Record<string, unknown>;
      if (Array.isArray(o["attribution"])) for (const a of o["attribution"] as Record<string, unknown>[]) if (typeof a["family"] === "string" && !out.has(a["family"])) out.set(a["family"], a);
      Object.values(o).forEach(take);
    }
  };
  const dir = new URL("../test/fixtures/api-snapshots/", import.meta.url);
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json")).sort()) take(JSON.parse(readFileSync(new URL(f, dir), "utf8")));
  take(JSON.parse(readFileSync(new URL("../test/fixtures/api-unrecorded.json", import.meta.url), "utf8")));
  return out;
})();
/** A contract example's stand-in licence address (`https://licences.example/...`), never one the API serves. */
const PLACEHOLDER_LICENCE = /^https:\/\/licences\.example\//u;

/**
 * An answer's credit rows as the API serves them: a row the contract's example writes with its stand-in licence address
 * is the family's recorded row (the API's register: its real licence and terms), when one was recorded; every other row
 * is kept as it came.
 */
export function servedCredits(rows: readonly unknown[]): readonly unknown[] {
  return rows.map((r) => {
    const row = r as Record<string, unknown>;
    if (typeof row["licenceUrl"] !== "string" || !PLACEHOLDER_LICENCE.test(row["licenceUrl"])) return r;
    const own = ATTRIBUTION.get(String(row["family"])) as Record<string, unknown> | undefined;
    return own !== undefined && typeof own["licenceUrl"] === "string" && !PLACEHOLDER_LICENCE.test(own["licenceUrl"]) ? own : r;
  });
}

/** The credit rows of the families an answer's rows name, for its `meta.attribution`. */
/**
 * A credit line as the recorded answers carry it (its family and text the same): the contract's examples pair the
 * register's real lines with a placeholder licence address (`licences.example`), which viafrei-api never answers; the
 * stand-in answers such a line with its recorded licence address. A synthetic line ("Synthetic data …") has no record.
 */
export function recordedLicenceUrl(family: unknown, text: unknown): string | null | undefined {
  const r = typeof family === "string" ? (ATTRIBUTION.get(family) as Record<string, unknown> | undefined) : undefined;
  if (r === undefined || r["text"] !== text) return undefined;
  const u = r["licenceUrl"];
  return typeof u === "string" ? u : null;
}

export const attributionOf = (data: unknown): readonly unknown[] => stationFamilies(data).flatMap((f) => (ATTRIBUTION.has(f) ? [ATTRIBUTION.get(f)] : []));

/** The families an answer of the station family credits, for `meta.attribution` (the families its rows name). */
export function stationFamilies(data: unknown): readonly string[] {
  const out = new Set<string>();
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (typeof v === "object" && v !== null) {
      for (const [k, x] of Object.entries(v)) {
        if ((k === "sourceFamily" || k === "realtimeSource") && typeof x === "string") out.add(x);
        else if ((k === "sources" || k === "alsoFamilies") && Array.isArray(x)) {
          for (const f of x) if (typeof f === "string") out.add(f);
        } else walk(x);
      }
    }
  };
  walk(data);
  return [...out].sort();
}

/** `Station.modes` of the stations whose records name more than trains (#1043): the U-Bahn, the Stadtbahn, the interchange. */
const MODES: Readonly<Record<string, readonly string[]>> = {
  "berlin-u-hermannplatz": ["subway", "bus"],
  "koeln-neumarkt": ["tram"],
  "koeln-hbf": ["rail", "tram", "bus"],
};

/** The realtime family the station board's departure counts read (the world's SIRI ET calls, as the rail-delays layer credits them). */
export const AFFECTED_REALTIME: readonly string[] = ["delfi_siri_et"];
/** The lift families the world's key may read (its stations' DB FaSta units and KVB's), credited whether a lift is out or none. */
export const AFFECTED_LIFT_FAMILIES: readonly string[] = ["db_fasta", "kvb_aufzugsstoerung"];

/**
 * GET /v1/affected-stations (#1087): the fixture's two stations with something to say now — Köln Hbf with cancelled and
 * late departures and a lift out, Aachen Hbf late with an alert — in the API's row shape, most affected first. Each
 * row's `families` are the contract's: the stop's own first, then those of the departures, alerts and lifts counted,
 * then the register's that names it (`slug`, `displayName`).
 */
export function affectedStations(): readonly Record<string, unknown>[] {
  const row = (r: StationRecord, n: { cancelled: number; late: number; alerts: number; liftsOut: number }): Record<string, unknown> => ({
    id: `stada:${r.station_no}`, name: r.name, location: { lat: r.lat, lon: r.lon }, stopCode: r.ifopt, eva: r.eva_nos[0] ?? null, evaNumbers: r.eva_nos,
    districtCode: null, modes: ["rail"], distanceM: null, sourceFamily: "delfi_static", ...n, slug: r.slug, displayName: r.name,
    families: [
      "delfi_static",
      ...(n.cancelled + n.late > 0 ? AFFECTED_REALTIME : []),
      ...(n.alerts > 0 ? ["service_alerts_gtfsrt"] : []),
      ...(n.liftsOut > 0 ? ["db_fasta"] : []),
      "db_stada",
    ],
  });
  return [row(RECORDS["koeln-hbf"]!, { cancelled: 2, late: 5, alerts: 0, liftsOut: 1 }), row(RECORDS["aachen-hbf"]!, { cancelled: 0, late: 3, alerts: 1, liftsOut: 0 })];
}

/**
 * The station board's credits as the API gives them (viafrei-api `AffectedStations`): the lift families the key may
 * read, every realtime family the counts read (a listed station affected by it or not) and every family a row's
 * figures came from.
 */
export function affectedFamilies(rows: readonly Record<string, unknown>[]): readonly string[] {
  return [...new Set([...AFFECTED_LIFT_FAMILIES, ...AFFECTED_REALTIME, ...rows.flatMap((r) => (Array.isArray(r["families"]) ? (r["families"] as unknown[]).filter((f): f is string => typeof f === "string") : []))])].sort();
}

/**
 * GET /v1/stations?at=&radius_m= (#1182): the fixture's stations with a page within the radius of the point, nearest
 * first, each with its distance; undefined for any other ask of the list (the mock's answer stays).
 */
export function stationsNear(q: URLSearchParams): readonly Record<string, unknown>[] | undefined {
  const m = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/u.exec(q.get("at") ?? "");
  if (m === null || q.has("q")) return undefined;
  const [lat, lon] = [Number(m[1]), Number(m[2])];
  const radius = Number(q.get("radius_m") ?? "25000");
  const limit = Number(q.get("limit") ?? "20");
  const metres = (r: StationRecord): number => {
    const k = Math.PI / 180;
    const x = (r.lon - lon) * k * Math.cos(((r.lat + lat) / 2) * k);
    return Math.round(Math.hypot(x, (r.lat - lat) * k) * 6_371_000);
  };
  // railway=true: only the DB register's stations, those with an EVA number (the contract's `railway`)
  const railway = q.get("railway") === "true";
  return Object.values(RECORDS)
    .filter((r) => !railway || r.eva_nos.length > 0)
    .map((r) => ({ r, d: metres(r) }))
    .filter((x) => x.d <= radius)
    .sort((a, b) => a.d - b.d)
    .slice(0, limit)
    .map(({ r, d }) => ({ id: `stada:${r.station_no}`, slug: r.slug, name: r.name, location: { lat: r.lat, lon: r.lon }, stopCode: r.ifopt, eva: r.eva_nos[0] ?? null, evaNumbers: r.eva_nos, districtCode: null, modes: MODES[r.slug] ?? ["rail"], distanceM: d, sourceFamily: r.timetable ? "delfi_static" : "db_stada" }));
}

/** Every station request the world answers, for the contract test. */
export const STATION_REQUESTS: readonly { readonly template: string; readonly url: string }[] = [
  ...Object.keys(RECORDS).flatMap((s) => [
    { template: "/v1/stations/{stationId}/page", url: `/v1/stations/${s}/page?departures=1` },
    { template: "/v1/stations/{stationId}/facilities", url: `/v1/stations/${s}/facilities?limit=50` },
    { template: "/v1/stations/{stationId}/departures", url: `/v1/stations/${s}/departures?limit=15&choices=true` },
    { template: "/v1/stations/{stationId}/departures", url: `/v1/stations/${s}/departures?limit=15&direction=arrivals` },
  ]),
  { template: "/v1/stations/{stationId}/page", url: "/v1/stations/koeln-alt/page?departures=1" },
  { template: "/v1/stop-boards", url: `/v1/stop-boards?at=${String(KOELN.lat)},${String(KOELN.lon)}&radius_m=400&limit=7&per_stop=15` },
  { template: "/v1/stop-boards", url: "/v1/stop-boards?at=50.9413,6.9583&radius_m=5000" },
  { template: "/v1/stop-boards", url: `/v1/stop-boards?at=${String(KOELN.lat)},${String(KOELN.lon)}&radius_m=401&per_stop=15&stop_key=de-05315-12001` },
];
/** The station records' slugs, for the 404 of a station the register does not hold. */
export const STATION_SLUGS: ReadonlySet<string> = new Set([...Object.keys(RECORDS), ...Object.keys(OLD_SLUGS)]);
