/**
 * `equalData` (owner 2026-12-11): the stand-in's Köln with the card data web 0.11.7's desktop cap suites measured.
 * At v0.11.7 `desktop-home-1180`, `desktop-place-1180` and `desktop-station-1180` ran on the digest harness
 * (`e2e/real-digest.ts` at v0.11.7, `startRealDigest({})`), whose fixture answered every Köln read with the rows cited
 * below; the rich world (`api-world.ts`) answers the same reads with production's recorded Köln (20 road messages,
 * 20 speed sites, no warning). Only those three suites ask for this: every other suite keeps the rich world.
 *
 * What is equal, each value from the v0.11.7 fixture (line numbers of that file at the tag):
 *   roads     the place's messages `ROAD_NOW_ROWS` (769–775): 1 closure and 3 roadworks on the A1/A3/A4, the Köln
 *             lane management on the Dürener Straße; around the station `KOELN_ROADS` (1394–1398)
 *   warnings  `WARNINGS_AT_SQL` (1626): one DWD warning, STURMBÖEN level 2, in force; checked 4 min ago (1627)
 *   speed     none: `SPEED_AT_PLACE_SQL` and `OSM_SPEED_AT_PLACE_SQL` answer no rows (`PLACE_EMPTY`, 1817, 1844)
 *   stations  the place's stops `STOP_ROWS` (594–606, eight stops) with their plan `PLAN_ROWS` (657–672), the SIRI ET
 *             calls `CALL_ROWS` (622–631) and the Trip Updates `TU_ROWS` (700–703); the station's board inside its
 *             hour (`planAnswer`, 678–695: the window `[$4, $5)`)
 *   motorways the motorway list's credits: the Autobahn GmbH and the BASt (`MOTORWAY_SUMMARY`, 866; `motorwayPoints`,
 *             882–892), its rows the world's
 *   freshness the road and warning reads stamped at the fixture's offsets (`last_seen_at: ago(4)`, `checked_at:
 *             ago(4)`) from the read's own instant, as the v0.11.7 place page printed them current ("Stand 10:00");
 *             the station family keeps the world's clock (`fixture-world.ts` NOW, the fixture's own), its reads
 *             stamped a minute before it (the v0.11.7 station page's "Stand 09:59")
 *
 * Every other part of an answer stays the rich world's (the lorry networks, the road forecast, the sight lines): the
 * owner's list names these counts, the live answers and their freshness, and nothing here is tuned toward a cap.
 */
import { NOW } from "./fixture-world.js";
import { attributionOf, departure, plan, stationDepartures, stationFacilities, type Plan } from "./api-world-station.js";

type Envelope = { data?: unknown; meta?: Record<string, unknown> };
type Point = { readonly lat: number; readonly lon: number };

/** Köln Hbf's point (the station record `KOELN_RECORD`, v0.11.7 line 1276): the equal world answers within reach of it. */
const KOELN_HBF: Point = { lat: 50.94303, lon: 6.958729 };
/** The reach of the equal world around Köln Hbf: the fixture's place and station pages lie inside it, nothing else does. */
const KOELN_REACH_M = 5_000;
/** The station's own traffic read stays inside this (`ROAD_NOW_POINT_SQL` near the station, 600 m, v0.11.7 line 1394). */
const STATION_ROADS_M = 600;
/** The place's stop read asks this ring or more (`PLACE_CARD_QUERIES.stops`); the station's walk asks less. */
const PLACE_STOPS_M = 5_000;

const MIN_MS = 60_000;
const iso = (d: Date): string => d.toISOString();
/** The instant in Europe/Berlin with its offset, as the contract's `…Local` fields carry it. */
function berlin(d: Date): string {
  const wall = d.toLocaleString("sv-SE", { timeZone: "Europe/Berlin" }).replace(" ", "T");
  const off = Math.round((Date.parse(`${wall}Z`) - d.getTime()) / 3_600_000);
  return `${wall}${off >= 0 ? "+" : "-"}${String(Math.abs(off)).padStart(2, "0")}:00`;
}
const metres = (a: Point, b: Point): number => {
  const rad = Math.PI / 180;
  const x = (b.lon - a.lon) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  return Math.round(Math.sqrt(x * x + ((b.lat - a.lat) * rad) ** 2) * 6_371_008.8);
};
function pointOf(at: string | null): Point | null {
  const [lat, lon] = (at ?? "").split(",").map(Number);
  return lat === undefined || lon === undefined || Number.isNaN(lat) || Number.isNaN(lon) ? null : { lat, lon };
}

// ------------------------------------------------------------------------------------------------- roads

/** One v0.11.7 road row (`roadRow`, lines 755–768): since 300 min ago (`ago(300)`), until in four days (`inMin(4 * 1440)`), last seen 4 min ago. */
/**
 * A row's kind and severity as the API classes the publisher's record type (viafrei-api's traffic relation,
 * `relTrafficEvent`): Autobahn GmbH's closure is a closure, road closed; its roadworks and a DATEX `constructionWorks`
 * are roadworks, lane closed; a DATEX `roadOrCarriagewayOrLaneManagement` is a restriction, minor.
 */
type Kind = "closure" | "roadworks" | "restriction";
const SEVERITY: Readonly<Record<Kind, string>> = { closure: "road_closed", roadworks: "lane_closed", restriction: "minor" };
type RoadRow = { readonly key: string; readonly family: string; readonly kind: Kind; readonly headline: string; readonly subtitle: string | null; readonly road: string | null; readonly lat: number; readonly lon: number };
const SINCE_MIN = 300;
const UNTIL_MIN = 4 * 1440;
const SEEN_MIN = 4;
/**
 * `ROAD_NOW_ROWS` (v0.11.7 lines 769–775): the A3 closure and roadworks (Autobahn GmbH, `closure`, `roadworks`), the A4
 * roadworks between Köln-Poll and Köln-Gremberg (BAB messages, `constructionWorks`), the roadworks the NMS names "A1
 * Köln-Niehl" (no road number, `constructionWorks`), and the Köln lane management on the Dürener Straße
 * (`roadOrCarriagewayOrLaneManagement`): a restriction as the API classes it, which the digest's roads card of v0.11.7
 * counted among its roadworks.
 */
const PLACE_ROADS: readonly RoadRow[] = [
  { key: "fx-r1", family: "autobahn", kind: "closure", headline: "A3 | Musterau - Musterfeld", subtitle: "Musterstadt -> Beispielstadt", road: "A3", lat: 50.955, lon: 7.0 },
  { key: "fx-r2", family: "autobahn", kind: "roadworks", headline: "A3", subtitle: "Oberhausen -> Frankfurt", road: "A3", lat: 50.945, lon: 6.975 },
  { key: "fx-r3", family: "bab_messages", kind: "roadworks", headline: "A4 Köln-Poll – Köln-Gremberg", subtitle: null, road: "A4", lat: 50.9221, lon: 7.0024 },
  { key: "fx-r4", family: "nms_events", kind: "roadworks", headline: "A1 Köln-Niehl", subtitle: null, road: null, lat: 50.962, lon: 6.985 },
  { key: "fx-r5", family: "traffic_koeln_events", kind: "restriction", headline: "Sperrung Dürener Straße", subtitle: null, road: null, lat: 50.9289, lon: 6.9101 },
];
/** `KOELN_ROADS` (v0.11.7 lines 1395–1398): the Trankgasse 150 m north of the station, a narrowing 450 m south, both `roadOrCarriagewayOrLaneManagement`. */
const STATION_ROADS: readonly RoadRow[] = [
  { key: "fx-st1", family: "traffic_koeln_events", kind: "restriction", headline: "Sperrung Trankgasse", subtitle: null, road: null, lat: KOELN_HBF.lat + 150 / 110_540, lon: KOELN_HBF.lon },
  { key: "fx-st2", family: "traffic_koeln_events", kind: "restriction", headline: "Fahrbahnverengung", subtitle: null, road: null, lat: KOELN_HBF.lat - 450 / 110_540, lon: KOELN_HBF.lon },
];

function situation(r: RoadRow, at: Point, now: Date): Record<string, unknown> {
  const from = new Date(now.getTime() - SINCE_MIN * MIN_MS);
  const until = new Date(now.getTime() + UNTIL_MIN * MIN_MS);
  const seen = new Date(now.getTime() - SEEN_MIN * MIN_MS);
  return {
    id: `fx:${r.key}`, kind: r.kind, severity: SEVERITY[r.kind], road: r.road, roadType: r.road === null ? "other" : "motorway",
    direction: "unknown", directionText: null, location: { lat: r.lat, lon: r.lon }, validity: { from: iso(from), fromLocal: berlin(from), until: iso(until), untilLocal: berlin(until) },
    lanes: null, delayMin: null, lengthM: null, headline: r.headline, headlineBy: "publisher", description: null, textLanguage: "de", subtitle: r.subtitle, blocked: false, closureScope: null,
    updatedAt: iso(seen), updatedAtLocal: berlin(seen), position: null, distanceM: metres(at, r), sourceFamily: r.family,
  };
}

/** A read's freshness for its families, checked `SEEN_MIN` ago, none stale (the v0.11.7 fixture's feeds were all current). */
function freshness(families: readonly string[], now: Date): Record<string, unknown> {
  const seen = iso(new Date(now.getTime() - SEEN_MIN * MIN_MS));
  return { asOf: seen, generatedAt: iso(now), freshness: families.map((family) => ({ family, dataAsOf: seen, ageS: SEEN_MIN * 60, staleAfterS: 900, stale: false, lastCheckedAt: seen })) };
}

/** The credits of `families` beside an answer's own, minus the families `replaced` (the rich world's rows no longer listed). */
function recredit(meta: Record<string, unknown> | undefined, families: readonly string[], replaced: ReadonlySet<string>): unknown[] {
  const had = ((meta?.["attribution"] ?? []) as readonly Record<string, unknown>[]).filter((a) => !replaced.has(String(a["family"])) && !families.includes(String(a["family"])));
  return [...(attributionOf({ sources: families }) as unknown[]), ...had];
}

function roads(body: Envelope, q: URLSearchParams, at: Point, now: Date): Envelope {
  const rows = Number(q.get("radius_m") ?? "0") <= STATION_ROADS_M ? STATION_ROADS : PLACE_ROADS;
  const situations = rows.map((r) => situation(r, at, now)).sort((a, b) => Number(a["distanceM"]) - Number(b["distanceM"]));
  const families = [...new Set(rows.map((r) => r.family))];
  const closures = rows.filter((r) => r.kind === "closure").length;
  const works = rows.length - closures;
  const seen = iso(new Date(now.getTime() - SEEN_MIN * MIN_MS));
  const data = body.data as Record<string, unknown>;
  const was = ((data["situations"] ?? []) as readonly Record<string, unknown>[]).map((s) => String(s["sourceFamily"]));
  return {
    ...body,
    data: {
      ...data,
      situations,
      counts: families.map((f) => ({ sourceFamily: f, situations: rows.filter((r) => r.family === f).length })),
      sourceStamps: families.map((family) => ({ family, lastCheckedAt: seen, unchangedSince: seen, possiblyStale: false })),
      lamp: closures > 0 ? "red" : "amber",
      lampReason: closures > 0 ? "road_closed" : "narrowing",
      lampReasons: [...(closures > 0 ? [{ reason: "road_closed", lamp: "red", count: closures }] : []), ...(works > 0 ? [{ reason: "narrowing", lamp: "amber", count: works }] : [])],
    },
    meta: { ...body.meta, ...freshness(families, now), attribution: recredit(body.meta, families, new Set(was)) },
  };
}

// ------------------------------------------------------------------------------------------------- warnings and speed

/** `WARNINGS_AT_SQL` (v0.11.7 line 1626): STURMBÖEN, level 2 as published, from 40 min ago for four hours. */
function weather(body: Envelope, now: Date): Envelope {
  const from = new Date(now.getTime() - 40 * MIN_MS);
  const until = new Date(now.getTime() + 4 * 60 * MIN_MS);
  const warning = {
    id: "dwd:fx-w1", identifier: "fx-w1", hazard: "wind", level: 2, levelName: "Stufe 2", levelSource: "published", issuer: "Deutscher Wetterdienst",
    headline: "Amtliche WARNUNG vor STURMBÖEN", event: "STURMBÖEN", textLanguage: "de", validity: { from: iso(from), fromLocal: berlin(from), until: iso(until), untilLocal: berlin(until) },
    inForce: true, published: iso(from), publishedLocal: berlin(from), area: { name: "Stadt Köln", cellId: null, geometry: null }, sourceFamily: "dwd_warnings",
    description: null, instruction: null, unaltered: false, urgency: null, certainty: null, english: null,
  };
  const meta = body.meta ?? {};
  const kept = ((meta["freshness"] ?? []) as readonly Record<string, unknown>[]).filter((f) => f["family"] !== "dwd_warnings");
  const own = freshness(["dwd_warnings"], now);
  return {
    ...body,
    data: { ...(body.data as object), warnings: [warning], truncated: false, lamp: "amber" },
    meta: { ...meta, freshness: [...(own["freshness"] as unknown[]), ...kept], attribution: recredit(meta, ["dwd_warnings"], new Set()) },
  };
}

/** No speed site near Köln (`PLACE_EMPTY`: `SPEED_AT_PLACE_SQL`, `OSM_SPEED_AT_PLACE_SQL`, v0.11.7 lines 1817, 1844). */
const speed = (body: Envelope): Envelope => ({ ...body, data: { ...(body.data as object), official: [], officialTotal: 0, osm: [], osmTotal: 0 } });

// ------------------------------------------------------------------------------------------------- stations

/** One v0.11.7 stop (`stopRow`, lines 575–591; its families merged by root): placed `metres` north-east of 50.943, 6.9583. */
type Stop = { readonly id: string; readonly name: string; readonly metres: number; readonly slug: string | null; readonly lines: readonly (readonly [string, string])[] };
const HBF = "de:05315:11201";
const DEUTZ = "de:05315:11210";
const HANSARING = "de:05315:11220";
const DOM = "de:05315:11111";
const BRESLAUER = "de:05315:12001";
/** `STOP_ROWS` (v0.11.7 lines 594–606): eight stops, every Köln page answered with them at these distances. */
const STOPS: readonly Stop[] = [
  { id: HBF, name: "Köln Hbf", metres: 650, slug: "koeln-hbf", lines: [["RE1", "rail"], ["RE5", "rail"], ["RE7", "rail"], ["S11", "sbahn"], ["S12", "sbahn"], ["16", "tram"], ["18", "tram"]] },
  { id: DEUTZ, name: "Köln Messe/Deutz", metres: 1400, slug: "koeln-messe-deutz", lines: [["RE7", "rail"], ["RE9", "rail"], ["S12", "sbahn"], ["S19", "sbahn"]] },
  { id: HANSARING, name: "Köln Hansaring", metres: 1100, slug: "koeln-hansaring", lines: [["S6", "sbahn"], ["S11", "sbahn"], ["S12", "sbahn"]] },
  { id: DOM, name: "Dom/Hbf", metres: 520, slug: null, lines: [["5", "subway"], ["16", "tram"], ["18", "tram"]] },
  { id: BRESLAUER, name: "Breslauer Platz/Hbf", metres: 700, slug: null, lines: [["132", "bus"], ["133", "bus"], ["250", "bus"], ["260", "bus"]] },
  { id: "de:05315:12002", name: "Heumarkt", metres: 900, slug: null, lines: [["132", "bus"], ["133", "bus"], ["1", "tram"], ["7", "tram"], ["9", "tram"]] },
  { id: "de:05315:12003", name: "Köln Rathaus", metres: 1300, slug: "koeln-rathaus", lines: [["5", "subway"], ["132", "bus"], ["133", "bus"]] },
  { id: "de:05315:12004", name: "Appellhofplatz", metres: 1700, slug: null, lines: [["3", "subway"], ["4", "subway"], ["5", "subway"], ["16", "subway"], ["18", "subway"]] },
];
const stopPoint = (s: Stop): Point => ({ lat: Number((50.943 + s.metres / 160_000).toFixed(6)), lon: Number((6.9583 + s.metres / 160_000).toFixed(6)) });
/** `PLAN_ROWS` (v0.11.7 lines 657–672): each stop's plan; Heumarkt, Köln Rathaus and Appellhofplatz have none in the hour. */
const PLANS: readonly Plan[] = [
  plan(HBF, "fx-re5", "RE5", "Koblenz Hbf", 4, 106, "4", "010517"),
  plan(HBF, "fx-s11", "S11", "Bergisch Gladbach", 7, 109, "4", "031123"),
  plan(HBF, "fx-re7", "RE7", "Rheine", 12, 106, "4"),
  plan(DEUTZ, "fx-re9", "RE9", "Siegen Hbf", 6, 106, "4"),
  plan(DEUTZ, "fx-s12", "S12", "Au (Sieg)", 9, 109, "4"),
  plan(DEUTZ, "fx-s19", "S19", "Hennef (Sieg)", 15, 109, "4"),
  plan(HANSARING, "fx-s6", "S6", "Essen Hbf", 3, 109, "1"),
  // v0.11.7 named Dom/Hbf's stop a U-Bahn and tram stop (`STOP_ROWS` modes ["subway", "tram"]); the API's stop takes its
  // modes from its rows, so the U-Bahn 5 runs as one (route type 400) and the 16 keeps the tram
  plan(DOM, "fx-u5", "5", "Sparkasse Am Butzweilerhof", 2, 400),
  plan(DOM, "fx-u16", "16", "Niehl Sebastianstr.", 6, 900),
  plan(BRESLAUER, "fx-b132", "132", "Meschenich Kirche", 3, 3, "B", "132017"),
  plan(BRESLAUER, "fx-b133", "133", "Zollstock Südfriedhof", 8, 3, "C"),
  // v0.11.7's Köln Hbf was a rail, S-Bahn and tram stop (`STOP_ROWS` modes); the API's stop takes its modes from the rows
  // it answers (five by default), so its tram level's 16 stands among them at v0.11.7's minute (`KOELN_URBAN`, track 11)
  plan(HBF, "fx-t16", "16", "Bonn-Bad Godesberg", 6, 900, "11"),
  ...Array.from({ length: 22 }, (_, i) => plan(HBF, `fx-m${String(i + 1).padStart(2, "0")}`, i % 2 === 0 ? "RB25" : "S12", `Ziel ${String(i + 1)}`, 16 + i * 3, i % 2 === 0 ? 106 : 109, String(1 + (i % 9)))),
];
/** `CALL_ROWS` (v0.11.7 lines 622–631): the SIRI ET calls on the rail rows, by trip — minutes late, or cancelled. */
const SIRI: Readonly<Record<string, { readonly delayMin: number | null; readonly cancelled: boolean }>> = {
  "fx-re5": { delayMin: 2, cancelled: false },
  "fx-s11": { delayMin: 0, cancelled: false },
  "fx-re7": { delayMin: null, cancelled: true },
  "fx-re9": { delayMin: 11, cancelled: false },
  "fx-s12": { delayMin: 1, cancelled: false },
  "fx-s19": { delayMin: 0, cancelled: false },
  "fx-s6": { delayMin: 4, cancelled: false },
};
/**
 * A planned call with its SIRI ET figure, credited as the API credits DELFI's national SIRI ET feed (`delfi_siri_et`,
 * the family production's Köln stop boards carry: `api-snapshots/listStopBoards.json`); the Trip Updates of the bus
 * trips are `departure`'s own (`TU_ROWS`).
 */
function call(p: Plan): Record<string, unknown> {
  const d = departure(p);
  const s = SIRI[p.trip];
  if (s === undefined) return d;
  const at = Date.parse(String(d["plannedAt"]));
  return { ...d, realtime: true, realtimeSource: "delfi_siri_et", cancelled: s.cancelled, delayMin: s.delayMin, expectedAt: s.delayMin === null ? null : new Date(at + s.delayMin * MIN_MS).toISOString().replace(".000Z", "Z") };
}

/** The railway modes: a stop serving one of them is a railway or S-Bahn station (v0.11.7's `RAIL_MODES`). */
const RAIL_MODES: ReadonlySet<string> = new Set(["rail", "sbahn"]);

/**
 * The stops in the contract's order (`StopBoardsData.stops`: "the nearest railway or S-Bahn station first wherever it
 * lies in the radius, then the nearest stops by distance", v0.11.7's `pickFamilies`), at most `limit` (the API's
 * default 8): the nearest stop serving rail or S-Bahn first, the rest by walking distance, a tie by name.
 */
export function stopOrder<T extends Pick<Stop, "name" | "metres" | "lines">>(stops: readonly T[], limit = 8): readonly T[] {
  const all = [...stops].sort((a, b) => a.metres - b.metres || a.name.localeCompare(b.name, "de"));
  const station = all.find((s) => s.lines.some(([, mode]) => RAIL_MODES.has(mode)));
  return station === undefined ? all.slice(0, limit) : [station, ...all.filter((s) => s !== station).slice(0, limit - 1)];
}

/**
 * The shared bikes of the v0.11.7 fixture (`SHARING_STATIONS_SQL`, `SHARING_VEHICLES_SQL`, lines 1698–1720): four KVB-Rad
 * stations of nextbike's feed (three with a bike, one empty) and two Donkey Republic bikes of the current snapshot, in
 * the shape `listSharingOptions` answers and the stops card's `include=sharing` carries (owner 2026-12-14, option A).
 * The fixture's rows were seen two minutes before its NOW (`status_seen_at: ago(2)`), when each count was read.
 */
/** The ring the stops card's sharing part is read in: the API's default, 0.11.7's `SHARING_CARD_RADIUS_M`. */
const SHARING_RING_M = 1_000;

export function sharingPart(now: Date = NOW): Record<string, unknown> {
  const seen = iso(new Date(now.getTime() - 2 * MIN_MS));
  const reported = iso(new Date(now.getTime() - 21 * MIN_MS));
  const rows = [
    { name: "Neumarkt", metres: 180, bikes: 4, electric: 1 },
    { name: "Dom/Hbf", metres: 260, bikes: 7, electric: 0 },
    { name: "Rudolfplatz", metres: 520, bikes: 0, electric: 0 },
    { name: "Appellhofplatz", metres: 610, bikes: 2, electric: 2 },
  ];
  const stations = rows.map((x, i) => ({
    id: `nextbike_kg:kvb-${String(i)}`, system: "nextbike_kg", systemLabel: "KVB-Rad", name: x.name, capacity: 12, virtual: false,
    location: { lat: 50.936 + i * 0.002, lon: 6.948 }, distanceM: x.metres, current: true, available: x.bikes > 0, bikes: x.bikes, electricBikes: x.electric,
    freeDocks: 12 - x.bikes, renting: true, takesReturns: true, countedAt: seen, reportedAt: reported, sourceFamily: "gbfs_nextbike",
  }));
  // every free bike the ring counts (the fixture's two), nearest first; the answer's counts and families are these rows'
  const bikes = [
    { distanceM: 340, vehicleType: "bicycle", propulsion: "human", rangeLeftM: null, sourceFamily: "gbfs_donkey" },
    { distanceM: 780, vehicleType: "bicycle", propulsion: "electric_assist", rangeLeftM: 31_000, sourceFamily: "gbfs_donkey" },
  ];
  const familiesOf = (xs: readonly { readonly sourceFamily: string }[]): string[] => [...new Set(xs.map((x) => x.sourceFamily))].sort();
  return {
    radiusM: SHARING_RING_M,
    stations,
    stationsInRadius: stations.length,
    stationsSourceFamilies: familiesOf(stations),
    vehicles: { count: bikes.length, electric: bikes.filter((x) => x.propulsion !== "human").length, atLeast: false, nearest: bikes, sourceFamilies: familiesOf(bikes) },
  };
}

/**
 * `ALERT_ROWS` (v0.11.7 lines 696–736): the three service alerts the place's stops card listed ("Alle Meldungen (3)"),
 * headlines past `ALERT_FULL`, one carried by both alert feeds. In the API's shape each rides on the stops it was chosen
 * for: by its lines (the S11's, the RE9's stops) or by the stop it names (fx-a2, Köln Hbf); `namesStop` only there.
 */
const ALERT_LONG = " Fahrgäste nutzen bitte die Ersatzhaltestellen, die vor Ort ausgeschildert sind; Fahrräder können in den Ersatzbussen nicht mitgenommen werden, Fahrgäste mit Rollstuhl wenden sich bitte an das Servicepersonal, das an den Bahnsteigen und an den Ersatzhaltestellen bereitsteht.";
const PLACE_ALERTS: readonly { readonly header: string; readonly lines: readonly string[]; readonly untilMin: number | null; readonly families: readonly string[]; readonly on: readonly string[]; readonly names: readonly string[] }[] = [
  { header: `S11: Bauarbeiten zwischen Köln Hbf und Köln-Dellbrück, Ersatzverkehr mit Bussen.${ALERT_LONG}`, lines: ["S11"], untilMin: 5 * 1440, families: ["service_alerts_gtfsrt", "service_alerts_siri_sx"], on: [HBF, HANSARING], names: [] },
  { header: `Köln Hbf: Aufzug zu Gleis 4/5 außer Betrieb, bitte nutzen Sie den Aufzug zu Gleis 6/7 und den Übergang im Untergeschoss.${ALERT_LONG}`, lines: [], untilMin: 2 * 1440, families: ["service_alerts_gtfsrt"], on: [HBF], names: [HBF] },
  { header: `RE9: Zugausfälle zwischen Köln Messe/Deutz und Siegen Hbf wegen einer Signalstörung, Ersatzverkehr wird eingerichtet.${ALERT_LONG}`, lines: ["RE9"], untilMin: null, families: ["service_alerts_gtfsrt"], on: [DEUTZ], names: [] },
];

/** The place's stop boards (`listStopBoards` at a 5 km ring): the v0.11.7 stops inside the rich world's window, each stop's Release B parts kept. */
function stops(body: Envelope, q: URLSearchParams, now: Date): Envelope {
  const data = body.data as { readonly window?: { readonly from: string; readonly until: string }; readonly stops?: readonly Record<string, unknown>[] };
  if (data.window === undefined) return body;
  const window = data.window;
  const from = Date.parse(window.from);
  const until = Date.parse(window.until);
  const per = Number(q.get("per_stop") ?? "5");
  const radius = Number(q.get("radius_m") ?? "1000");
  const rich = new Map((data.stops ?? []).map((s) => [String(s["stopId"]), s]));
  const facilities = (q.get("include") ?? "").split(",").includes("facilities");
  const out = stopOrder(STOPS.filter((s) => s.metres <= radius), Number(q.get("limit") ?? "8"))
    .map((s) => {
      const extra = rich.get(`${s.id}:1:1`);
      const departures = PLANS.filter((p) => p.grp === s.id)
        .map(call)
        .filter((d) => {
          const t = Date.parse(String(d["plannedAt"]));
          return t >= from && t <= until;
        })
        .sort((a, b) => Date.parse(String(a["plannedAt"])) - Date.parse(String(b["plannedAt"])))
        .slice(0, per);
      return {
        id: `1:${s.id}:1:1`, name: s.name, stopId: `${s.id}:1:1`, distanceM: s.metres, slug: s.slug, location: stopPoint(s), departures,
        lines: s.lines.map(([line, mode]) => ({ line, mode })),
        alerts: PLACE_ALERTS.filter((x) => x.on.includes(s.id)).map((x) => ({ header: x.header, lines: x.lines, until: x.untilMin === null ? null : iso(new Date(now.getTime() + x.untilMin * MIN_MS)), sourceFamilies: x.families, namesStop: x.names.includes(s.id) })),
        ...(extra?.["survey"] === undefined ? {} : { survey: extra["survey"] }),
        // v0.11.7's place card told Köln Hbf's lifts (the station's DB units, one lift out of service) and no other stop's
        ...(facilities && s.id === HBF ? { facilities: stationFacilities("koeln-hbf", new URLSearchParams()) } : {}),
      };
    });
  const sharing = (q.get("include") ?? "").split(",").includes("sharing");
  const families = ["delfi_static", "delfi_siri_et", "tripupdates", ...(facilities ? ["db_fasta"] : []), ...(sharing ? ["gbfs_donkey", "gbfs_nextbike"] : [])];
  const alerted = [...new Set(PLACE_ALERTS.flatMap((x) => x.families))];
  return { ...body, data: { ...data, stops: out, alertsTotal: PLACE_ALERTS.length, ...(sharing ? { sharing: sharingPart() } : {}) }, meta: { ...stationStamps(body.meta), attribution: recredit(body.meta, [...families, ...alerted], new Set()) } };
}

/**
 * The station family's stamps as the v0.11.7 fixture's: its station reads a minute before its NOW (the station page's
 * "Stand 09:59", `ago(1)`), every family current; the recorded answers' own stamps are production's of 2026-12-01.
 */
function stationStamps(meta: Record<string, unknown> | undefined): Record<string, unknown> {
  const at = iso(new Date(NOW.getTime() - MIN_MS));
  const rows = ((meta?.["freshness"] ?? []) as readonly Record<string, unknown>[]).map((f) => ({ ...f, dataAsOf: at, lastCheckedAt: at, ageS: 60, stale: false }));
  return { ...meta, asOf: at, generatedAt: at, freshness: rows };
}

/** The station page's reads stand at Köln Hbf's own point; a read within this of it is the station's (the place's lies 600 m off). */
const STATION_POINT_M = 50;
/** The places around a station (`STATION_AROUND_M` of the station page, 300 m). */
const STATION_AROUND_M = 300;

/**
 * The nearby answer at Köln Hbf's point (owner 2026-12-11, option a): no place within 300 m and no junction, as the
 * v0.11.7 fixture answered the station page's around and junction statements (`STATION_EMPTY`, lines 1420–1421:
 * `STATION_AROUND_SQL`, `STATION_JUNCTIONS_SQL`). The API states both in this one answer, which also fills the station
 * page's needs and motorways cards: their rows within the ring and their junctions go with them, by the owner's choice.
 * The town (`/v1/location`) stays, so the connections card keeps its place line.
 */
function stationNearby(body: Envelope): Envelope {
  if (typeof body.data !== "object" || body.data === null) return body;
  const data = body.data as Record<string, unknown>;
  const needs = Array.isArray(data["needs"])
    ? (data["needs"] as readonly Record<string, unknown>[]).map((n) => {
        const places = Array.isArray(n["places"]) ? (n["places"] as readonly Record<string, unknown>[]).filter((x) => !(typeof x["distanceM"] === "number" && x["distanceM"] <= STATION_AROUND_M)) : n["places"];
        return { ...n, places, ...(typeof n["total"] === "number" && Array.isArray(places) && Array.isArray(n["places"]) ? { total: n["total"] - ((n["places"] as unknown[]).length - places.length) } : {}) };
      })
    : data["needs"];
  return { ...body, data: { ...data, needs, ...(Array.isArray(data["junctions"]) ? { junctions: [] } : {}) } };
}

// ------------------------------------------------------------------------------------------------- the switch

/**
 * The equal world over the rich world's answer to `path?q` (a 200's body): the reads named above, inside Köln's
 * reach, replaced in the parts the owner listed; every other answer as it came. `now` is the read's own instant.
 */
export function equalOver(body: Envelope, path: string, q: URLSearchParams, now: Date): Envelope {
  if (typeof body.data !== "object" || body.data === null) return body;
  // the motorway list credits the two families that fed it at v0.11.7: the Autobahn GmbH's counts
  // (`MOTORWAY_SUMMARY`, line 866) on the BASt location code list's roads (`motorwayPoints`, 882–892), its footer
  // "Daten: Autobahn GmbH des Bundes, Bundesanstalt für Straßenwesen"; its rows stay the world's
  if (path === "/v1/motorways") return { ...body, meta: { ...body.meta, attribution: attributionOf({ sources: ["autobahn", "bast_lcl"] }) } };
  const st = /^\/v1\/stations\/([^/]+)\/departures$/u.exec(path);
  if (st !== null) {
    const data = stationDepartures(decodeURIComponent(st[1]!), q, { windowed: true });
    return data === null ? body : { ...body, data, meta: stationStamps(body.meta) };
  }
  const at = pointOf(q.get("at"));
  if (at === null || metres(at, KOELN_HBF) > KOELN_REACH_M) return body;
  if (path === "/v1/road-conditions") return roads(body, q, at, now);
  if (path === "/v1/weather-risk") return weather(body, now);
  if (path === "/v1/speed-cameras") return speed(body);
  if (path === "/v1/stop-boards" && Number(q.get("radius_m") ?? "0") >= PLACE_STOPS_M) return stops(body, q, now);
  if (path === "/v1/nearby" && metres(at, KOELN_HBF) <= STATION_POINT_M) return stationNearby(body);
  // the stations near Köln Hbf: none, as the v0.11.7 fixture answered the station page's neighbour statement
  // (`STATION_EMPTY`, line 1422: `STATION_NEIGHBOURS_SQL`); its connections card listed no station
  if (path === "/v1/stations" && Array.isArray(body.data)) return { ...body, data: [] };
  return body;
}
