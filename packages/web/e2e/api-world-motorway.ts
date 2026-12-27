/**
 * The motorway family of the browser suites' world (`api-world.ts`): the digest fixture's motorway rows (`real-digest.ts`
 * in git until 7bd6726 — `motorwayPoints`, `MOTORWAY_SUMMARY`, `motorwayListing`, `motorwayEvents`, `motorwayPlanned`,
 * `MOTORWAY_DETOURS`, `motorwayInterchanges`), at the e2e scale the browser suites ran at, and one converter per
 * operation that turns those rows into the contract's shape. The rows are the fixture's own; the converters add
 * nothing but what the contract derives from them (a junction's kind and kilometre, a road's lamp and counts).
 */
import { readFileSync } from "node:fs";
import { NOW } from "./fixture-world.js";
import { POPULAR_PLACES } from "../src/site/places.js";
import { MAP_TOWNS } from "./real-towns.js";
import { clipPolyline, type Pt } from "../src/features/map/geometry.js";

const ago = (m: number): string => new Date(NOW.getTime() - m * 60_000).toISOString();

/** The fixture's motorway register (`MOTORWAY_REGISTER`), by number. */
export const MOTORWAY_REGISTER = ["A1", "A2", "A3", "A4", "A5", "A6", "A7", "A8", "A9", "A10", "A34", "A57", "A59", "A61"] as const;
/**
 * The A59: a short quiet road the recorded Köln answers name (its neighbours' motorways), so the link they make has its
 * page; it meets no road of the fixture, so the other roads' crossings stay as they were.
 */
const A59 = "A59";
const A10 = "A10";
/** The fixture's roads with nothing reported (an empty listing, no event, zero counts). */
const QUIET_ROADS: readonly string[] = ["A34", A59, "A61"];
/** Whether a road is one of the quiet ones: nothing reported on it, and nothing along it (no detour, message, bridge, border crossing or town). */
export const quietRoad = (road: string): boolean => QUIET_ROADS.includes(road);
/**
 * Production scale (#1061, #1064): the A1 is heavy as well, as production's heaviest motorway page carried it — the
 * scale the card pager's page-wide sweep was written against (`startRealDigest({ scale: "production" })` until the
 * browser suites moved to the stand-in, b4f680c). Set by `startApiStandIn({ scale })`, once per suite's process.
 */
let PRODUCTION_SCALE = false;
export function setMotorwayScale(production: boolean): void {
  PRODUCTION_SCALE = production;
}
/** Whether the world answers at production scale (`setMotorwayScale`): the motorway pages and the national fuel board. */
export const productionScale = (): boolean => PRODUCTION_SCALE;
/** The fixture's heavy motorways: the A7 always, the A1 too at production scale. */
export const heavy = (road: string): boolean => road === "A7" || (PRODUCTION_SCALE && road === "A1");
/**
 * #1064: production's per-card entry counts on its heaviest motorway pages (`test/fixtures/motorway-profile.json`, the
 * page budget's floor): at production scale a heavy road's generated rows are this many per card, read there, never typed.
 */
export const MOTORWAY_PROFILE_CARDS: Readonly<Record<string, number>> = (JSON.parse(readFileSync(new URL("../test/fixtures/motorway-profile.json", import.meta.url), "utf8")) as { readonly cards: Record<string, number> }).cards;
/**
 * The parking card's caps when production's profile was measured (50 listed sites, 24 OpenStreetMap car parks): the
 * profile's parking count held those rows, so the world sizes its share-alike sites from them. The site has listed every
 * row since 2026-12-15; the caps are the profile's, not the site's.
 */
export const PARKING_CARD_CAPS = { listed: 50, osm: 24 } as const;
/** A road's count of a card: production's (the profile's) for a heavy road at production scale, else the e2e scale's `e2e`. */
export const scaledCount = (road: string, card: string, e2e: number): number => (PRODUCTION_SCALE && heavy(road) ? (MOTORWAY_PROFILE_CARDS[card] ?? e2e) : e2e);

// ---------------------------------------------------------------------------------------------------------------
// The fixture's rows (verbatim at the e2e scale: `PRODUCTION_SCALE` false)
// ---------------------------------------------------------------------------------------------------------------

/** An LCL point of a fixture road (`MotorwayPointRow`). */
export type PointRow = {
  readonly lcd: number;
  readonly tcd: number;
  readonly stcd: number;
  readonly junction_no: string | null;
  readonly name: string;
  readonly neg_off_lcd: number | null;
  readonly pos_off_lcd: number | null;
  readonly lat: number;
  readonly lon: number;
  readonly gemeinde_ags: string | null;
  readonly town_ags: string | null;
  readonly town_name: string | null;
};

/** #901 D13: the A4 between Aachen and Köln as planted data, west to east. */
const A4_POINTS: readonly { readonly name: string; readonly no: string | null; readonly kind: "junction" | "service" | "other"; readonly ak?: boolean; readonly lat: number; readonly lon: number }[] = [
  { name: "Aachen-Laurensberg", no: "1", kind: "junction", lat: 50.8, lon: 6.06 },
  { name: "Aachen", no: "2", kind: "junction", ak: true, lat: 50.8, lon: 6.13 },
  { name: "Eschweiler-West", no: "3", kind: "junction", lat: 50.82, lon: 6.22 },
  { name: "Aachener Land", no: null, kind: "service", lat: 50.83, lon: 6.28 },
  { name: "Weisweiler", no: "4", kind: "junction", lat: 50.83, lon: 6.32 },
  { name: "Düren", no: "5", kind: "junction", lat: 50.84, lon: 6.47 },
  { name: "Kerpen", no: "6", kind: "junction", lat: 50.88, lon: 6.69 },
  { name: "Frechen-Nord", no: null, kind: "other", lat: 50.9, lon: 6.75 },
  { name: "Frechen", no: "7", kind: "junction", lat: 50.92, lon: 6.8 },
  { name: "Köln-Lövenich", no: "8", kind: "junction", lat: 50.94, lon: 6.86 },
];
const pointCount = (road: string): number => (heavy(road) ? 320 : road === "A34" ? 0 : road === "A4" ? A4_POINTS.length : road === A59 ? 9 : 36);
/** A fixture road's i-th of n points: one north–south course for every road. */
const courseAt = (i: number, n: number): { readonly lat: number; readonly lon: number } => ({ lat: 54.8 - (i * 7.2) / n, lon: 9.4 + (i % 9) * 0.05 });
const townOf = (i: number): { readonly ags: string; readonly name: string } => POPULAR_PLACES[Math.floor(i / 12) % POPULAR_PLACES.length]!;

/** `motorwayPoints`: the road's LCL chain; the A7's and the A61's broken once (M3). */
export function motorwayPoints(road: string): readonly PointRow[] {
  if (road === "A4")
    return A4_POINTS.map((x, i) => ({
      lcd: 30000 + i, tcd: x.kind === "junction" ? 1 : 3, stcd: x.kind === "service" ? 3 : x.kind === "other" ? 8 : x.ak === true ? 2 : 3, junction_no: x.no,
      name: x.kind === "service" ? `Rastanlage ${x.name}` : x.name,
      neg_off_lcd: i === 0 ? null : 30000 + i - 1, pos_off_lcd: i === A4_POINTS.length - 1 ? null : 30000 + i + 1, lat: x.lat, lon: x.lon,
      gemeinde_ags: null, town_ags: null, town_name: null,
    }));
  const n = pointCount(road);
  const gap = road === "A7" ? 160 : road === "A61" ? 18 : -1;
  // at production scale a heavy road meets other motorways as often as production's does (its crossings card, #1061)
  const dense = PRODUCTION_SCALE && heavy(road);
  const kindOf = (i: number): "junction" | "service" | "other" => ([0, 2, 4, 6].includes(i % 9) ? "junction" : i % 13 === 1 || i % 13 === 5 ? "service" : "other");
  return Array.from({ length: n }, (_, i) => ({
    lcd: 20000 + i, tcd: kindOf(i) === "junction" ? 1 : 3, stcd: kindOf(i) === "service" ? 3 : kindOf(i) === "other" ? 8 : i % 7 === 0 || (dense && i % 5 === 0) ? 2 : 3, junction_no: kindOf(i) === "junction" ? String(i + 1) : null,
    name: kindOf(i) === "service" ? `Rastanlage Beispielwald ${String(i + 1)}` : kindOf(i) === "other" ? `Beispielfeld ${String(i + 1)}` : `${road === "A7" ? "Musterstadt" : "Beispielort"}-${["Nord", "Süd", "Ost", "West", "Mitte"][i % 5]!} ${String(i + 1)}`,
    neg_off_lcd: i === 0 || i === gap + 1 ? null : 20000 + i - 1, pos_off_lcd: i === n - 1 || i === gap ? null : 20000 + i + 1, ...courseAt(i, n),
    gemeinde_ags: i % 6 === 0 ? `0${String(1001000 + i)}` : null, town_ags: i % 12 === 0 ? townOf(i).ags : null, town_name: i % 12 === 0 ? townOf(i).name : null,
  }));
}

/** `MotorwaySummaryRow`, the parts the contract reads. */
type SummaryRow = { readonly road: string; readonly refreshed_at: string; readonly closures: number; readonly jams: number; readonly warnings: number; readonly roadworks: number };
const summaryRow = (road: string, closures: number, jams: number, warnings: number, roadworks: number): SummaryRow => ({ road, refreshed_at: ago(3), closures, jams, warnings, roadworks });
const MOTORWAY_SUMMARY: readonly SummaryRow[] = MOTORWAY_REGISTER.map((r, i) => (r === "A7" ? summaryRow(r, 6, 8, 2, 40) : r === "A4" ? summaryRow(r, 1, 0, 0, 2) : r === A10 ? summaryRow(r, 0, 2, 0, 1) : QUIET_ROADS.includes(r) ? summaryRow(r, 0, 0, 0, 0) : summaryRow(r, i % 3, i % 4, 0, 5 + i)));

/** `RoadStatusAutobahnRow`: one closure or roadworks site of the Autobahn GmbH's listing. */
type ListingRow = { readonly road: string; readonly kind: "closure" | "roadworks"; readonly ext_id: string; readonly title: string; readonly subtitle: string; readonly lat: number; readonly lon: number; readonly is_blocked: "true" | "false"; readonly start_ts: string; readonly segments: number };
const onLine = (road: string, k: number): { lat: number; lon: number } => {
  const n = pointCount(road);
  const c = courseAt(k % n, n);
  return { lat: c.lat + 0.001, lon: c.lon + 0.001 };
};
/** `motorwayListing`: the road's closures and roadworks in force. */
export function motorwayListing(road: string): readonly ListingRow[] {
  if (QUIET_ROADS.includes(road)) return [];
  if (road === "A4") {
    const row = (kind: "closure" | "roadworks", k: number, title: string, i: number): ListingRow => ({
      road, kind, ext_id: `A4-d13-${String(i)}`, title, subtitle: " Aachen -> Köln", lat: A4_POINTS[k]!.lat + 0.001, lon: A4_POINTS[k]!.lon + 0.001,
      is_blocked: kind === "closure" ? "true" : "false", start_ts: ago(900 + i * 60), segments: 1,
    });
    return [row("closure", 8, "A4 | AS Frechen - AS Beispiel-Ost", 0), row("roadworks", 4, "A4 | AS Weisweiler - AS Beispiel-West", 1), row("roadworks", 7, "A4 | AS Kerpen - AS Frechen", 2)];
  }
  if (road === A10) return [{ road, kind: "roadworks", ext_id: "A10-w0", title: "A10 | AS Beispielort-West 12 - AS Beispielort-Ost 13", subtitle: " Berliner Ring", ...onLine(A10, 12), is_blocked: "false", start_ts: ago(20_000), segments: 1 }];
  const big = heavy(road);
  const rows: ListingRow[] = [];
  const at0 = road === "A1" ? motorwayPoints("A1")[0]! : null;
  // at production scale a heavy road's sites lie ON its line, as the API's rows do (each at the point it is reported
  // at), so the page places every one at its junction (#1061); the e2e scale keeps the fixture's own positions
  const placed = (k: number, at: { readonly lat: number; readonly lon: number }): { readonly lat: number; readonly lon: number } => (PRODUCTION_SCALE && big ? onLine(road, k) : at);
  const closures = big ? scaledCount(road, "closures", 6) : 1;
  const works = big ? scaledCount(road, "roadworks", 40) : 4;
  for (let i = 0; i < closures; i++) rows.push({ road, kind: "closure", ext_id: `${road}-c${String(i)}`, title: `${road} | AS Musterstadt-Nord ${String(i * 3)} - AS Musterstadt-Süd ${String(i * 3 + 1)}`, subtitle: i % 2 === 0 ? " Flensburg -> Füssen" : " Füssen -> Flensburg", ...(at0 !== null && i === 0 ? { lat: at0.lat, lon: at0.lon } : placed(i * 11 + 5, { lat: 53 - i * 0.3, lon: 9.8 })), is_blocked: "true", start_ts: ago(600 + i * 30), segments: 1 });
  for (let i = 0; i < works; i++) rows.push({ road, kind: "roadworks", ext_id: `${road}-w${String(i)}`, title: `${road} | AS Beispielort-West ${String(i)} - AS Beispielort-Ost ${String(i + 1)}`, subtitle: i % 2 === 0 ? " Flensburg -> Füssen" : " Füssen -> Flensburg", ...placed(i * 7 + 3, { lat: 54 - i * 0.15, lon: 9.6 }), is_blocked: "false", start_ts: ago(20_000 + i * 60), segments: 1 });
  return rows;
}

/** `AutobahnEventRow`: a jam (warning) or a closure of the Autobahn GmbH's events. */
type EventRow = { readonly road: string; readonly kind: "warning" | "closure"; readonly ext_id: string; readonly title: string; readonly subtitle: string; readonly abnormal_traffic_type: string | null; readonly delay_s: number | null; readonly lat: number; readonly lon: number; readonly avg_speed: string | null; readonly segments: number };
/** `motorwayEvents`. */
export function motorwayEvents(road: string): readonly EventRow[] {
  if (QUIET_ROADS.includes(road) || road === "A4") return [];
  if (road === A10)
    return [0, 1].map((i) => ({ road, kind: "warning", ext_id: `A10-e${String(i)}`, title: `A10 | AS Beispielort-Nord ${String(5 + i * 10)} - AS Beispielort-Süd ${String(6 + i * 10)}`, subtitle: " Berliner Ring", abnormal_traffic_type: i === 0 ? "STATIONARY_TRAFFIC" : "QUEUING_TRAFFIC", delay_s: 600 + i * 300, ...onLine(road, 5 + i * 10), avg_speed: "20", segments: 1 }));
  const jams = scaledCount(road, "jams", 2);
  const n = heavy(road) ? jams + 8 : 2;
  // the A1 closed at the interchange it shares with the A7 (an event of the Autobahn GmbH, not its closure list, so
  // the road-wide summary keeps the A1 at no closure): the A7's crossings card and the A1's page there both judge it red
  const atA7 = road === "A1" ? interchangesOf("A7").find((x) => x.meets === "A1" && x.other !== undefined)?.other : undefined;
  const closedAtA7: readonly EventRow[] =
    atA7 === undefined
      ? []
      : [{ road, kind: "closure", ext_id: "A1-eA7", title: "A1 | AK A1/A7 - Vollsperrung", subtitle: " Flensburg -> Füssen", abnormal_traffic_type: null, delay_s: null, lat: atA7.lat + 0.001, lon: atA7.lon + 0.001, avg_speed: null, segments: 1 }];
  return [...closedAtA7, ...Array.from({ length: n }, (_, i): EventRow => ({ road, kind: i < jams ? "warning" : "closure", ext_id: `${road}-e${String(i)}`, title: `${road} | AS Musterstadt-Mitte ${String(i)} - AS Musterstadt-Süd ${String(i + 1)}`, subtitle: " Flensburg -> Füssen", abnormal_traffic_type: i < jams ? (i % 2 === 0 ? "STATIONARY_TRAFFIC" : "QUEUING_TRAFFIC") : null, delay_s: i < jams ? 900 + i * 300 : null, ...onLine(road, 30 + i * 9), avg_speed: i < jams ? "15" : null, segments: 1 }))];
}

/** `motorwayPlanned`: the A7's six closures announced over the next days; every other road none. */
export function motorwayPlanned(road: string): readonly ListingRow[] {
  if (!heavy(road)) return [];
  return Array.from({ length: scaledCount(road, "planned", 6) }, (_, i) => ({
    road, kind: "closure", ext_id: `${road}-p${String(i)}`, title: `${road} | AS Musterstadt-Nord ${String(40 + i * 7)} - AS Musterstadt-Süd ${String(41 + i * 7)}`,
    subtitle: i % 2 === 0 ? " Flensburg -> Füssen" : " Füssen -> Flensburg", lat: 52 - (i % 6) * 0.4, lon: 9.7, is_blocked: "false",
    start_ts: new Date(NOW.getTime() + (i + 1) * 20 * 3_600_000).toISOString(), segments: 1,
  }));
}

/** `MOTORWAY_DETOURS`: the signed BW detour the first planned closure names. */
const MOTORWAY_DETOURS = [{ autobahn: "A7", u_number: "U 12", direction: "Füssen", from_junction: "Musterstadt-Nord 40", to_junction: "Musterstadt-Süd 41", route: "über die B 27 und die L 1080", version_date: "2026-09-30" }];

/** Meetings beyond the register neighbours that a journey test walks (`WORLD_MEETS`): each pair meets both ways. */
const WORLD_MEETS: readonly (readonly [string, string])[] = [["A1", "A7"]];
/** `meetsOf`: the register neighbours, then the named meetings. */
const meetsOf = (road: string): readonly string[] => {
  const meeting = MOTORWAY_REGISTER.filter((r) => r !== A59);
  const i = meeting.indexOf(road as (typeof meeting)[number]);
  const neighbours = i < 0 ? [] : [meeting[i - 1], meeting[i + 1]].filter((x): x is (typeof meeting)[number] => x !== undefined);
  const named = WORLD_MEETS.flatMap(([a, b]) => (a === road ? [b] : b === road ? [a] : []));
  return [...neighbours, ...named.filter((x) => !(neighbours as readonly string[]).includes(x))];
};
/** `motorwayInterchanges`: every interchange point (tcd 1, stcd 2) of a road meets the roads `meetsOf` names, at the other road's point of the same code. */
function interchangesOf(road: string): readonly { readonly p: PointRow; readonly meets: string; readonly other: PointRow | undefined }[] {
  return motorwayPoints(road)
    .filter((p) => p.tcd === 1 && p.stcd === 2)
    .flatMap((p) => meetsOf(road).map((meets) => ({ p, meets, other: road === "A4" || meets === "A4" ? undefined : motorwayPoints(meets).find((q) => q.lcd === p.lcd && q.tcd === 1) })));
}

// ---------------------------------------------------------------------------------------------------------------
// Converters: the rows in the contract's shape
// ---------------------------------------------------------------------------------------------------------------

const R = 6_371_008.8;
const metres = (a: { lat: number; lon: number }, b: { lat: number; lon: number }): number => {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
/** The chain's runs: points joined while each names the next (`pos_off_lcd`); a break starts a new run (M3). */
const runsOf = (points: readonly PointRow[]): readonly (readonly PointRow[])[] => {
  const runs: PointRow[][] = [];
  for (const p of points) {
    const last = runs[runs.length - 1];
    if (last !== undefined && last[last.length - 1]!.pos_off_lcd === p.lcd) last.push(p);
    else runs.push([p]);
  }
  return runs;
};
/** Each point's kilometre walked along the chain's runs from the first, the gap between two runs not counted, one decimal. */
const kmOf = (points: readonly PointRow[]): ReadonlyMap<number, number> => {
  const out = new Map<number, number>();
  let km = 0;
  for (const run of runsOf(points))
    run.forEach((p, i) => {
      if (i > 0) km += metres(run[i - 1]!, p) / 1000;
      out.set(p.lcd, Math.round(km * 10) / 10);
    });
  return out;
};
/** A junction's kind as the LCL types it: an Autobahnkreuz (stcd 2) an interchange, every other junction a junction. */
const kindOf = (p: PointRow): "interchange" | "junction" => (p.stcd === 2 ? "interchange" : "junction");
/** Its name as the register signs it: the AK/AS prefix and the LCL name. */
/** A junction's name as the API answers it: the bare LCL name, its type a separate `kind` (the contract's examples: "Falkensee"). */
const signed = (p: PointRow): string => p.name;
/** The Land of a point: its Gemeinde key's first two digits, where the LCL names one. */
const stateOf = (p: PointRow): string | null => p.gemeinde_ags?.slice(0, 2) ?? null;

/** MotorwayJunction of a junction point. */
const junctionOf = (p: PointRow) => ({ id: `lcl:${String(p.lcd)}`, number: p.junction_no, name: signed(p), kind: kindOf(p), state: stateOf(p), lat: p.lat, lon: p.lon });
/** MotorwayExit: the junction with its kilometre and its order among the road's junctions. */
export const exitsOf = (road: string) => {
  const points = motorwayPoints(road);
  const km = kmOf(points);
  return points.filter((p) => p.tcd === 1).map((p, i) => ({ ...junctionOf(p), km: km.get(p.lcd) ?? null, order: i + 1 }));
};

/**
 * #1000's world: the towns the fixture's motorways pass, by the roads they lie along (the journey's Köln, and its
 * neighbour Leverkusen along the roads its neighbours row names).
 */
const ALONG: Readonly<Record<string, readonly string[]>> = { Köln: ["A1", "A3"], Leverkusen: ["A3", "A1", "A59"] };

/**
 * Release B's `NearbyData.motorways`: the register's roads at their junction nearest the point (the location code
 * list's, as the exit pages are), nearest first, three at most, with no radius, each with its catalogue row (its lamp).
 * Within 15 km of a town the fixture's roads pass, the nearest such town's roads it lies along (#1000's journey).
 */
export function nearbyMotorwaysAt(at: { readonly lat: number; readonly lon: number }): readonly Record<string, unknown>[] {
  const town = MAP_TOWNS.filter((t) => ALONG[t.name] !== undefined && metres(t, at) <= 15_000).sort((a, b) => metres(a, at) - metres(b, at))[0];
  const catalogue = listMotorways(new URLSearchParams()) as readonly Record<string, unknown>[];
  return (town === undefined ? MOTORWAY_REGISTER : (ALONG[town.name] ?? []))
    .flatMap((road) => {
      const x = exitsOf(road).reduce<ReturnType<typeof exitsOf>[number] | undefined>((b, e) => (b === undefined || metres(e, at) < metres(b, at) ? e : b), undefined);
      if (x === undefined) return [];
      const row = catalogue.find((m) => m["road"] === road);
      const junction = { code: Number(x.id.slice("lcl:".length)), number: x.number, name: x.name, location: { lat: x.lat, lon: x.lon }, distanceM: Math.round(metres(x, at)) };
      return [{ road, junction, ...(row === undefined ? {} : { motorway: row }), sourceFamily: "bast_lcl" }];
    })
    .sort((a, b) => a.junction.distanceM - b.junction.distanceM)
    .slice(0, 3);
}

/** The junctions of a road at the fixture's e2e scale, as the exit pages slug them (number and LCL name). */
export const fixtureJunctions = (road: string): readonly { readonly no: string; readonly name: string }[] =>
  motorwayPoints(road).flatMap((p) => (p.tcd === 1 && p.junction_no !== null ? [{ no: p.junction_no, name: p.name }] : []));

/**
 * The junctions the API's exit catalogue lists (`GET /v1/catalogue/exits`): those with a parking facility of a family
 * that is not share-alike, or a closure or roadworks site begun, placed at them (each site at its nearest junction).
 */
export function catalogueJunctions(road: string): readonly { readonly no: string; readonly name: string }[] {
  const js = motorwayPoints(road).filter((p) => p.tcd === 1 && p.junction_no !== null);
  const near = (at: { readonly lat: number; readonly lon: number }): PointRow | undefined => js.reduce<PointRow | undefined>((b, x) => (b === undefined || metres(x, at) < metres(b, at) ? x : b), undefined);
  const SHARE_ALIKE = new Set(["park_trucklounge_static", "park_nrw_pr"]);
  const sites = [
    ...motorwayParking(road).flatMap((x) => {
      const o = x as { readonly location: { readonly lat: number; readonly lon: number }; readonly sourceFamily: string };
      return SHARE_ALIKE.has(o.sourceFamily) ? [] : [o.location];
    }),
    ...motorwayListing(road).filter((r) => r.kind === "closure" || r.kind === "roadworks"),
  ];
  const at = new Set(sites.map((s) => near(s)?.lcd));
  return js.filter((p) => at.has(p.lcd)).map((p) => ({ no: p.junction_no!, name: p.name }));
}

/** A road's summary; at production scale a heavy road's counts are its generated rows' (the listing's, the events' jams). */
const summaryOf = (road: string): SummaryRow => {
  const row = MOTORWAY_SUMMARY.find((s) => s.road === road) ?? summaryRow(road, 0, 0, 0, 0);
  if (!(PRODUCTION_SCALE && heavy(road))) return row;
  const listing = motorwayListing(road);
  return { ...row, closures: listing.filter((r) => r.kind === "closure").length, jams: motorwayEvents(road).filter((e) => e.kind === "warning").length, roadworks: listing.filter((r) => r.kind === "roadworks").length };
};
/** A road's Ampel from its summary: red with a closure, amber with a jam or warning, green otherwise. */
const lampOf = (s: SummaryRow): "red" | "amber" | "green" => (s.closures > 0 ? "red" : s.jams + s.warnings > 0 ? "amber" : "green");
const situationsOf = (s: SummaryRow): number => s.closures + s.jams + s.warnings + s.roadworks;
/** A road's reports in force (its events and its listing's sites) with the junction of the road each lies nearest. */
const reportsNear = (road: string) => {
  const exits = exitsOf(road);
  return [...motorwayEvents(road), ...motorwayListing(road)].flatMap((r) => {
    let best = -1;
    let bestM = Infinity;
    exits.forEach((x, i) => {
      const m = metres(x, r);
      if (m < bestM) [best, bestM] = [i, m];
    });
    return best < 0 ? [] : [{ r, at: best, m: bestM }];
  });
};
/** The contract's reach of a junction's lamp: the reports lying nearest it within 15 km. */
const LAMP_REACH_M = 15_000;
/** The lamp and its reasons over some reports, by listRoadConditions' rules: a closure red, a jam amber, else green. */
const lampOver = (rows: readonly (EventRow | ListingRow)[]) => {
  const closures = rows.filter((r) => r.kind === "closure").length;
  const jams = rows.filter((r) => r.kind === "warning").length;
  const lamp: "red" | "amber" | "green" = closures > 0 ? "red" : jams > 0 ? "amber" : "green";
  const reasons = [...(closures > 0 ? [{ reason: "road_closed", lamp: "red", count: closures }] : []), ...(jams > 0 ? [{ reason: "jam", lamp: "amber", count: jams }] : [])];
  return { lamp, reasons };
};
/** The road's junctions from `lo` to `hi` (indexes of exitsOf): the reports lying nearest one of them, within the reach. */
const reportsBetween = (road: string, lo: number, hi: number): readonly (EventRow | ListingRow)[] =>
  reportsNear(road).filter((x) => x.at >= lo && x.at <= hi && x.m <= LAMP_REACH_M).map((x) => x.r);
/** A road's lamp at the junction nearest a point (the contract's crossing lamp), or green without a junction. */
const lampAt = (road: string, at: { readonly lat: number; readonly lon: number }): "red" | "amber" | "green" => {
  const exits = exitsOf(road);
  let k = -1;
  let km = Infinity;
  exits.forEach((x, i) => {
    const m = metres(x, at);
    if (m < km) [k, km] = [i, m];
  });
  return k < 0 ? "green" : lampOver(reportsBetween(road, k, k)).lamp;
};
/**
 * GET /v1/motorways/{road}/places (AlongPlace[]): the A1 passes Köln (prod 0.11.7's journey of #1000 went from the A1's
 * cities card to Köln's page), the Großstadt with its nearest junction of the road and its lamp there, along every
 * fixture road that reaches Köln; every other road keeps the contract's example (undefined).
 */
export function motorwayPlaces(road: string): readonly unknown[] | undefined {
  if (road !== "A1") return undefined;
  const town = MAP_TOWNS.find((t) => t.name === "Köln")!;
  const at = { lat: town.lat, lon: town.lon };
  const nearest = (r: string) => exitsOf(r).reduce<ReturnType<typeof exitsOf>[number] | undefined>((b, x) => (b === undefined || metres(x, at) < metres(b, at) ? x : b), undefined);
  const exit = nearest(road)!;
  const motorways = ["A1", "A4"].map((r) => ({ road: r, lamp: lampAt(r, at) }));
  const rank = { red: 2, amber: 1, green: 0 } as const;
  const lamp = motorways.reduce<"red" | "amber" | "green">((w, m) => (rank[m.lamp] > rank[w] ? m.lamp : w), "green");
  return [
    {
      id: "05315000", name: "Köln", slug: "koeln", kind: "municipality", location: at, sourceFamily: "bkg_gvisys", districtCode: "05315", ags: "05315000", class: "big",
      exit: { id: exit.id, number: exit.number, name: exit.name, kind: exit.kind, state: exit.state, lat: exit.lat, lon: exit.lon, km: exit.km, order: exit.order },
      exitM: Math.round(metres(exit, at)), website: null, motorways, lamp,
    },
  ];
}
/** The longest delay a jam of the road states now (`delay_s`), or null. */
const worstDelayOf = (road: string): number | null => motorwayEvents(road).reduce<number | null>((m, e) => (e.delay_s === null ? m : Math.max(m ?? 0, e.delay_s)), null);

/** GET /v1/motorways (MotorwayRow[]): every register road; with `road`, that road alone with its junctions. */
export function listMotorways(q: URLSearchParams): unknown {
  const want = q.get("road");
  if (q.has("q") || q.has("at")) return undefined;
  const roads = want === null ? [...MOTORWAY_REGISTER] : MOTORWAY_REGISTER.filter((r) => r === want);
  return roads.map((road) => {
    const s = summaryOf(road);
    const exits = exitsOf(road);
    const named = exits.filter((x) => x.name !== "");
    // the route's ends by their places, as the recorded answer names them ("Füssen – Flensburg/Harrislee"), never a junction's type word
    const town = (n: string): string => n.replace(/^(?:AS|AK|AD)\.?\s+/u, "");
    const ends = named.length < 2 || named[0]!.name === named[named.length - 1]!.name ? null : { from: town(named[0]!.name), to: town(named[named.length - 1]!.name) };
    const states = [...new Set(exits.flatMap((x) => (x.state === null ? [] : [x.state])))];
    const points = motorwayPoints(road);
    const km = kmOf(points);
    const kilometres = points.length === 0 ? null : (km.get(points[points.length - 1]!.lcd) ?? null);
    return {
      road, name: road, kilometres, states, junctions: exits.length, situations: situationsOf(s), sourceFamily: "autobahn", lamp: lampOf(s), ends,
      meets: [...new Set(interchangesOf(road).map((x) => x.meets))],
      counts: { closures: s.closures, jams: s.jams, warnings: s.warnings, roadworks: s.roadworks }, worstDelayS: worstDelayOf(road),
      ...(want === null && q.get("with_exits") !== "true" ? {} : { exits }),
    };
  });
}

/** The Berlin clock's hour of an instant. */
const berlinHour = (d: Date): number =>
  Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Berlin", hour: "2-digit", hourCycle: "h23" }).format(d));
/** The A1's sweep at 08:00 of the fixture's day (prod 0.11.7's browser fixture's past hour: the A1 closed then). */
const A1_AT_EIGHT = summaryRow("A1", 1, 0, 0, 5);
/**
 * GET /v1/map/motorway-states[?hour]: every road of the map layer in its order with its state (a closure over a jam
 * over roadworks, else free). Now, by the summary's counts; at a past full hour of NOW's Berlin day (`hours`), by the
 * sweeps of that hour: the fixture swept the A1 alone each hour (closed at 08:00, its roadworks alone at the other
 * hours), the other roads then free. Null for an hour not offered (the API's 404).
 */
export function motorwayStates(hour: number | null): unknown {
  const nowHour = berlinHour(NOW);
  const top = new Date(Math.floor(NOW.getTime() / 3_600_000) * 3_600_000);
  const hours = Array.from({ length: nowHour }, (_, h) => ({ hour: h, at: new Date(top.getTime() - (nowHour - h) * 3_600_000).toISOString() }));
  const stateOf = (s: SummaryRow | null) => {
    if (s === null) return { state: null, works: false, counts: null };
    const counts = { closures: s.closures, jams: s.jams, warnings: s.warnings, roadworks: s.roadworks };
    return { state: s.closures > 0 ? "closure" : s.jams > 0 ? "jam" : s.roadworks > 0 ? "roadworks" : "free", works: s.roadworks > 0, counts };
  };
  if (hour === null) return { at: null, hours, roads: MOTORWAY_REGISTER.map((road) => ({ road, ...stateOf(summaryOf(road)) })) };
  const at = hours.find((h) => h.hour === hour);
  if (at === undefined) return null;
  const a1 = hour === 8 ? A1_AT_EIGHT : summaryRow("A1", 0, 0, 0, A1_AT_EIGHT.roadworks);
  return { at: at.at, hours, roads: MOTORWAY_REGISTER.map((road) => ({ road, ...stateOf(road === "A1" ? a1 : summaryRow(road, 0, 0, 0, 0)) })) };
}

/** GET /v1/map/layers/motorways: each register road's chain as a MultiLineString of its runs ([lon, lat]). */
export function mapMotorways(): unknown {
  return {
    type: "FeatureCollection",
    features: MOTORWAY_REGISTER.flatMap((road) => {
      const runs = runsOf(motorwayPoints(road)).filter((r) => r.length > 1);
      return runs.length === 0 ? [] : [{ type: "Feature", properties: { road }, geometry: { type: "MultiLineString", coordinates: runs.map((r) => r.map((p) => [p.lon, p.lat])) } }];
    }),
  };
}

type CrossingJunction = ReturnType<typeof junctionOf>;
type CrossingRow = { readonly junction: CrossingJunction; readonly roads: readonly { readonly road: string; readonly junction: CrossingJunction; readonly lamp: "red" | "amber" | "green" }[] };

/** GET /v1/motorways/{road}/crossings: each interchange of the road with the roads it meets there. */
/**
 * `meta.related` of GET /v1/motorways/{road}/crossings (AroundRelated[], Release B): the fixture's roads all begin at
 * the A7's first point, where the A7 leaves their line, so the A7 begins on each of them ("joins", on the A7's page)
 * and each has the A7 branching off it there ("spur", on that road's page): the junction of this road nearest the
 * contact, the other road's junction there, and the other road's lamp at it, judged as a crossing's. The A59 meets
 * nothing; a road without a course (the A34) has no contact.
 */
export function relatedOf(road: string): readonly unknown[] {
  const startOf = (r: string): PointRow | undefined => motorwayPoints(r)[0];
  const a7 = startOf("A7");
  if (a7 === undefined || road === A59) return [];
  const exitAt = (r: string, at: { readonly lat: number; readonly lon: number }) => exitsOf(r).reduce<ReturnType<typeof exitsOf>[number] | undefined>((b, x) => (b === undefined || metres(x, at) < metres(b, at) ? x : b), undefined);
  const contact = (other: string, kind: "spur" | "joins"): unknown[] => {
    const here = exitAt(road, a7);
    const there = exitAt(other, a7);
    if (here === undefined || there === undefined) return [];
    return [{ kind, road: other, exitId: here.id, lamp: lampAt(other, there), location: { lat: here.lat, lon: here.lon }, otherExit: { exitId: there.id, number: there.number, name: there.name }, lampStale: false, gap: null }];
  };
  const shares = (r: string): boolean => {
    const p = startOf(r);
    return r !== A59 && p !== undefined && metres(p, a7) < 100;
  };
  if (road === "A7") return MOTORWAY_REGISTER.filter((r) => r !== "A7" && shares(r)).flatMap((r) => contact(r, "joins"));
  return shares(road) ? contact("A7", "spur") : [];
}

export function crossings(road: string): readonly unknown[] {
  const points = motorwayPoints(road);
  const km = kmOf(points);
  const at = new Map<number, { p: PointRow; roads: { road: string; junction: ReturnType<typeof junctionOf>; lamp: "red" | "amber" | "green" }[] }>();
  for (const x of interchangesOf(road)) {
    const entry = at.get(x.p.lcd) ?? { p: x.p, roads: [] };
    // a road whose own point of it the chain does not hold: the list names it not (the contract's empty name), never
    // this road's junction under the other road's name
    entry.roads.push({ road: x.meets, junction: x.other === undefined ? { ...junctionOf(x.p), number: null, name: "" } : junctionOf(x.other), lamp: lampAt(x.meets, x.other ?? x.p) });
    at.set(x.p.lcd, entry);
  }
  return [...at.values()].map(({ p, roads }) => ({ junction: junctionOf(p), km: km.get(p.lcd) ?? null, roads }));
}

const trim = (s: string): string => s.trim();
/** MotorwayEntryView of an event row or a listing row. */
const entryOf = (r: EventRow | ListingRow, since: string | null) => ({
  id: r.ext_id,
  kind: r.kind,
  title: r.title,
  subtitle: trim(r.subtitle),
  congestion: "abnormal_traffic_type" in r ? r.abnormal_traffic_type : null,
  delayMinutes: "delay_s" in r && r.delay_s !== null ? Math.round(r.delay_s / 60) : null,
  averageSpeedKmh: "avg_speed" in r && r.avg_speed !== null ? Number(r.avg_speed) : null,
  blocked: r.kind === "closure",
  lat: r.lat,
  lon: r.lon,
  extent: null,
  since,
  segments: r.segments,
  siteIds: [r.ext_id],
  description: [],
  phase: { start: since, end: null, measureEnd: null },
  jam: null,
});
/** A UTC instant in Europe/Berlin time with its offset ("2026-10-03T10:00:00+02:00"). */
const berlin = (iso: string): string => {
  const d = new Date(iso);
  const f = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  const local = Date.UTC(Number(p["year"]), Number(p["month"]) - 1, Number(p["day"]), Number(p["hour"]), Number(p["minute"]), Number(p["second"]));
  const off = Math.round((local - Math.floor(d.getTime() / 1000) * 1000) / 60_000);
  const hm = `${String(Math.floor(Math.abs(off) / 60)).padStart(2, "0")}:${String(Math.abs(off) % 60).padStart(2, "0")}`;
  return `${p["year"]!}-${p["month"]!}-${p["day"]!}T${p["hour"]!}:${p["minute"]!}:${p["second"]!}${off < 0 ? "-" : "+"}${hm}`;
};
/**
 * Where a report lies along its road (the contract's `position`): the kilometre of the chain's point nearest it and the
 * junctions before and after that point in the road's order, when it lies within 2 km of the chain; null otherwise.
 */
const positionOf = (road: string, at: { lat: number; lon: number }) => {
  const points = motorwayPoints(road);
  if (points.length === 0) return null;
  const k = points.reduce((best, p, i) => (metres(p, at) < metres(points[best]!, at) ? i : best), 0);
  if (metres(points[k]!, at) > 2_000) return null;
  const j = (p: PointRow | undefined) => (p === undefined ? { name: null, number: null, kind: null } : { name: p.name, number: p.junction_no, kind: kindOf(p) });
  const a = j(points.slice(0, k + 1).filter((p) => p.tcd === 1).at(-1));
  const b = j(points.slice(k + 1).find((p) => p.tcd === 1));
  return { fromKm: kmOf(points).get(points[k]!.lcd) ?? null, toKm: null, junctionFrom: a.name, junctionFromNumber: a.number, junctionFromKind: a.kind, junctionTo: b.name, junctionToNumber: b.number, junctionToKind: b.kind };
};
/**
 * RoadSituation of an event or listing row, as the platform states the Autobahn GmbH's records: a warning (it carries a
 * congestion type) a jam, a closure a road closed, roadworks a closed lane; the record's title its headline. Release B:
 * the Autobahn GmbH list it comes from (`autobahnList`): a listing row its own list (closure or roadworks), an event
 * the warning list's.
 */
const situationOf = (r: EventRow | ListingRow, from: string, from_: "listing" | "event") => {
  const autobahnList = from_ === "event" ? "warning" : r.kind;
  const jam = r.kind === "warning";
  const updated = summaryOf(r.road).refreshed_at;
  return {
    id: `autobahn:${r.ext_id}`, kind: jam ? "jam" : r.kind, severity: r.kind === "closure" ? "road_closed" : jam ? "major" : "lane_closed", road: r.road, roadType: "motorway",
    direction: "unknown", directionText: null, location: { lat: r.lat, lon: r.lon }, validity: { from, fromLocal: berlin(from), until: null, untilLocal: null }, lanes: null,
    delayMin: "delay_s" in r && r.delay_s !== null ? Math.round(r.delay_s / 60) : null, lengthM: null, headline: r.title, headlineBy: r.title === "" ? null : "publisher", description: "", textLanguage: "de", subtitle: trim(r.subtitle),
    blocked: r.kind === "closure", closureScope: r.kind === "closure" ? "carriageway" : null, updatedAt: updated, updatedAtLocal: berlin(updated), position: positionOf(r.road, r),
    sourceFamily: "autobahn", autobahnList, eventKey: `autobahn:${r.ext_id}`, jamEnd: null, town: null, state: null,
  };
};
/** RoadStatusItem of a listing row: a closure closed, roadworks current, an announced closure planned. */
const statusItemOf = (r: ListingRow, status: "closed" | "current" | "planned") => ({
  status, term: r.kind === "closure" ? "closure" : "roadworks", sourceFamily: "autobahn", road: r.road, id: r.ext_id, kind: r.kind, title: r.title, subtitle: trim(r.subtitle),
  extent: null, description: [], segments: r.segments, eventType: null, publisher: null, publicationId: null, place: null, detail: null, siteName: null, sectionName: null, cause: null,
  referentFrom: null, referentTo: null, detour: false, detourVia: null, detourForSomeVehicles: false, windowStarts: [], windowEnds: [], windowCount: 0, closureFrom: null, closureTo: null,
  from: r.start_ts, to: null, measureTo: null, lat: r.lat, lon: r.lon,
});

/** GET /v1/motorways/{road}/conditions (MotorwayData): the summary's lamp and counts, the events and listing as entries, the announced closures and the signed detour. */
export function conditions(road: string, q: URLSearchParams = new URLSearchParams()): unknown {
  const s = summaryOf(road);
  const exits = exitsOf(road);
  // a stretch (from_exit, to_exit, either alone to the road's end): the reports lying nearest its junctions, judged
  // there (the contract's stretch, and the lamp of one junction a crossing states)
  const ix = (k: string): number | null => {
    const v = q.get(k);
    if (v === null) return null;
    const i = exits.findIndex((x) => x.id === v);
    return i < 0 ? null : i;
  };
  const [a, b] = [ix("from_exit"), ix("to_exit")];
  const stretch = a === null && b === null ? null : { lo: Math.min(a ?? b!, b ?? exits.length - 1), hi: Math.max(a ?? b!, b ?? exits.length - 1) };
  const near = stretch === null ? null : reportsBetween(road, stretch.lo, stretch.hi);
  const kept = near === null ? null : new Set(near.map((r) => r.ext_id));
  const events = motorwayEvents(road).filter((r) => kept === null || kept.has(r.ext_id));
  const listing = motorwayListing(road).filter((r) => kept === null || kept.has(r.ext_id));
  const planned = motorwayPlanned(road);
  const asOf = s.refreshed_at;
  const local = near === null ? null : lampOver(near);
  const lamp = local === null ? lampOf(s) : local.lamp;
  const reasons = local !== null ? local.reasons : [
    ...(s.closures > 0 ? [{ reason: "road_closed", lamp: "red", count: s.closures }] : []),
    ...(s.jams > 0 ? [{ reason: "jam", lamp: "amber", count: s.jams }] : []),
    ...(s.warnings > 0 ? [{ reason: "warning", lamp: "amber", count: s.warnings }] : []),
  ];
  const roadWide = { jams: s.jams, warnings: s.warnings, closures: s.closures, roadworks: s.roadworks, announced: { closures: planned.length, roadworks: 0, reports: 0, from: planned.length === 0 ? null : planned[0]!.start_ts } };
  const items = [...listing.map((r) => statusItemOf(r, r.kind === "closure" ? "closed" : "current")), ...planned.map((r) => statusItemOf(r, "planned"))];
  const count = (st: string): number => items.filter((i) => i.status === st).length;
  return {
    corridor: { road, roadType: "motorway", direction: "both", states: [...new Set(exits.flatMap((x) => (x.state === null ? [] : [x.state])))] },
    lamp,
    lampReason: reasons[0]?.reason ?? null,
    lampReasons: reasons,
    sight: [],
    counts: situationsOf(s) === 0 ? [] : [{ sourceFamily: "autobahn", situations: situationsOf(s) }],
    sourceStamps: [{ family: "autobahn", lastCheckedAt: asOf, unchangedSince: asOf, possiblyStale: false }],
    coverage: null,
    situations: [...events.map((e) => situationOf(e, asOf, "event")), ...listing.map((r) => situationOf(r, r.start_ts, "listing"))],
    // the fixture had no police or Land message and no counting site on any motorway
    roadWide: { asOf, ...roadWide, police: { jams: 0, closures: 0, restrictions: 0, roadworks: 0, reports: 0 }, measured: null },
    motorway: {
      asOf,
      roadWide,
      measured: null,
      lampReasonsTotal: reasons.reduce((a, r) => a + r.count, 0),
      plannedNow: [],
      events: [...events.map((e) => entryOf(e, null)), ...listing.map((r) => entryOf(r, r.start_ts))],
    },
    roadStatus: {
      windowEnd: new Date(NOW.getTime() + 3 * 86_400_000).toISOString(),
      counts: { closed: count("closed"), restricted: 0, planned: count("planned"), programme: 0, current: count("current"), total: items.length, currentFamilies: count("current") === 0 ? [] : ["autobahn"] },
      hidden: 0,
      hiddenClosures: 0,
      canRaise: false,
      sourcesAnswered: [{ sourceFamily: "autobahn", asOf }],
      guidanceNotCurrent: [],
      plannedWorksHaveNoCoordinates: false,
      items,
      guidance: MOTORWAY_DETOURS.filter((d) => d.autobahn === road).map((d) => ({
        id: `bw:${d.u_number}`, kind: "detour", road, sourceFamily: "bw_bedarfsumleitungen", title: d.u_number, titleEnglish: d.u_number, from: d.from_junction, to: d.to_junction,
        via: d.route, words: null, wordsEnglish: null, since: `${d.version_date}T00:00:00Z`, until: null,
      })),
    },
  };
}

/** The frame's km of a point (`AroundFrameOut`): the maps' frame, km east and south of its origin. */
type Frame = { readonly x: number; readonly y: number; readonly w: number; readonly h: number };

/** What OpenStreetMap names near a planted site (`NearbyAmenity`): a WC, then a café, within the motorway radius (300 m). */
const nearSite = (lat: number, lon: number, i: number): readonly unknown[] => [
  { kind: "toilet", name: `WC Rastanlage ${String(i)}`, distanceM: 90, location: { lat: lat + 0.0008, lon }, osmDataAsOf: "2026-10-01" },
  { kind: "cafe", name: `Café Beispielhain ${String(i)}`, distanceM: 170, location: { lat: lat + 0.0015, lon }, osmDataAsOf: "2026-10-01" },
];

/**
 * The fixture's parking sites along a road (`real-motorway.ts`'s `parking` until 7bd6726, at its e2e scale: 450 on a
 * road of more than 150 points, else 12), as `listMotorwayParking` answers them. A family no recorded answer credits
 * (the fixture's `truckpark_static`) is the Autobahn GmbH's here, so every row has its credit row.
 */
export function motorwayParking(road: string): readonly unknown[] {
  const pts = motorwayPoints(road);
  if (pts.length === 0) return [];
  const n = pts.length > 150 ? 450 : 12;
  // M11: the two share-alike databases' sites the fixture planted a third along the road, credited as share-alike
  const q = pts[Math.floor(pts.length / 3)]!;
  const sa = (id: string, name: string, kind: string, family: string, occupancy: unknown, truck: number | null) => ({
    id, name, operator: null, kind, location: { lat: q.lat + 0.002, lon: q.lon - 0.002 }, distanceM: null, occupancy, termsRequired: false, sourceFamily: family,
    amenities: { present: [], absent: [] }, nearbyAmenities: [], alsoSourceFamilies: [], road: null, capacityTruck: truck,
  });
  // at production scale a heavy road carries as many share-alike sites as production's parking card counts beside its
  // listed rows and OpenStreetMap's car parks (`MOTORWAY_PROFILE_CARDS.parking`); the e2e scale keeps the fixture's two
  const saN = PRODUCTION_SCALE && heavy(road) ? Math.max(2, (MOTORWAY_PROFILE_CARDS["parking"] ?? 0) - PARKING_CARD_CAPS.listed - PARKING_CARD_CAPS.osm) : 2;
  const shareAlike = Array.from({ length: saN }, (_, k) =>
    k % 2 === 0
      ? sa(`p:${String(8001 + k)}`, k === 0 ? "Truckpark Beispielfeld" : `Truckpark Beispielfeld ${String(k)}`, "truck_parking", "park_trucklounge_static", { free: 14 - (k % 9), total: 120, percent: null, state: "free", observedAt: ago(6) }, 110)
      : sa(`p:${String(8001 + k)}`, k === 1 ? "P+R Bahnhof Musterstadt" : `P+R Bahnhof Musterstadt ${String(k)}`, "park_and_ride", "park_nrw_pr", null, null),
  );
  return [...Array.from({ length: n }, (_, i) => {
    const p = pts[(i * 7) % pts.length]!;
    const car = i % 15 === 0;
    const family = car ? "hh_parkhaeuser" : i % 40 === 1 ? "park_bosch_static" : i % 97 === 2 ? "park_christophorus_static" : "autobahn";
    const live = family === "park_bosch_static" || family === "park_christophorus_static";
    const name = i % 23 === 0 ? `Autohof Musterfeld ${String(i)}` : car ? `Parkhaus Musterstraße ${String(i)}` : `Rastplatz Beispielhain ${String(i)}`;
    const shower = !car && i % 2 === 0;
    const wc = !car && !shower && i % 3 === 0;
    // #891 K1–K6: every sixth such site's publisher states a WC, a restaurant and its fuel station (a ring on the map)
    const full = wc && i % 6 === 3 && i % 4 === 3;
    return {
      id: `p:${String(9000 + i)}`, name, operator: null, kind: car ? (i % 2 === 0 ? "garage" : "park_and_ride") : "truck_parking",
      location: { lat: p.lat + 0.004, lon: p.lon + 0.003 }, distanceM: 300 + (i % 900),
      occupancy: live ? { free: 4 + (i % 9), total: 40, percent: null, state: "free", observedAt: ago(4) } : null,
      termsRequired: false, sourceFamily: family,
      amenities: { present: shower ? ["shower"] : full ? ["toilet", "restaurant", "fuel"] : wc ? ["charging", "toilet"] : [], absent: shower ? ["toilet"] : [] },
      // #901 D7: OpenStreetMap names a WC and a café near every fourth site (each a site stating "kein WC"), nearest first;
      // #891 O8/O9: the same near every fourth of the sites whose publisher states a WC, the API leaving OpenStreetMap's WC out there
      nearbyAmenities: car || (i % 4 !== 0 && !(wc && i % 4 === 3)) ? [] : nearSite(p.lat + 0.004, p.lon + 0.003, i).filter((o) => !(wc && (o as { kind: string }).kind === "toilet")),
      alsoSourceFamilies: [], road: family === "autobahn" ? road : null, capacityTruck: car ? null : 10 + (i % 30),
    };
  }), ...shareAlike];
}

/** The fixture's chargers along a road (`real-motorway.ts`'s `charging` until 7bd6726: 190 on a long road, else 6), as `listMotorwayCharging` answers them. */
export function motorwayCharging(road: string): readonly unknown[] {
  const pts = motorwayPoints(road);
  if (pts.length === 0) return [];
  const exits = exitsOf(road);
  const n = pts.length > 150 ? 190 : 6;
  const feeds = ["afir_chargecloud_stat", "bnetza_lsr", "afir_enbw_stat"] as const;
  return Array.from({ length: n }, (_, i) => {
    const p = pts[(i * 3) % pts.length]!;
    const at = { lat: p.lat + 0.002, lon: p.lon + 0.002 };
    const family = feeds[i % feeds.length]!;
    const lsr = family === "bnetza_lsr";
    const j = exits.reduce<(typeof exits)[number] | undefined>((b, x) => (b === undefined || metres(x, at) < metres(b, at) ? x : b), undefined);
    return {
      siteId: `s${String(i)}`, name: `Ladepark Beispiel ${String(i)}`, operator: "Muster Energie",
      address: { street: "Raststätte", number: String(i), postcode: null, city: "Musterstadt" }, location: at, distanceM: 250 + i,
      points: lsr ? 2 : 3, maxPowerKw: lsr ? 22 : 300, plugs: lsr ? ["type2"] : ["ccs2", "type2"],
      status: lsr ? null : { free: i % 4 === 0 ? 1 : 2, occupied: i % 4 === 0 ? 1 : 0, outOfOrder: 0, total: 3, observedAt: ago(3), stale: false },
      sourceEnded: false, lastPublishedAt: null, sourceFamily: family, alsoFamilies: [],
      junction: j === undefined || metres(j, at) > 15_000 ? null : { id: j.id, number: j.number, name: j.name, kind: j.kind, state: j.state, lat: j.lat, lon: j.lon },
    };
  });
}

/** A point's distance from the road's line (its nearest segment, on a local plane), in metres. */
function offLineM(points: readonly { readonly lat: number; readonly lon: number }[], p: { readonly lat: number; readonly lon: number }): number {
  const k = Math.cos((p.lat * Math.PI) / 180);
  const xy = (q: { readonly lat: number; readonly lon: number }): [number, number] => [((q.lon - p.lon) * k * Math.PI * 6371000) / 180, ((q.lat - p.lat) * Math.PI * 6371000) / 180];
  let best = Infinity;
  for (let i = 0; i < points.length; i++) {
    const [ax, ay] = xy(points[i]!);
    const [bx, by] = xy(points[Math.min(i + 1, points.length - 1)]!);
    const dx = bx - ax;
    const dy = by - ay;
    const t = dx === 0 && dy === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

/** The compass a fixture row's publisher direction (" Flensburg -> Füssen") runs to, as the API's rows carry it; null unknown. */
function towardsOf(subtitle: string): string | null {
  const to = /->\s*(.+)$/u.exec(subtitle)?.[1]?.trim();
  const COMPASS: Readonly<Record<string, string>> = { Füssen: "south", Flensburg: "north", Köln: "east", Aachen: "west" };
  return to === undefined ? null : (COMPASS[to] ?? null);
}

/**
 * The sense of a compass word on a road (the API's `SenseOfCompass`): `pos` towards its last junction is the compass of
 * the line from its first junction to its last, by the larger difference; its opposite `neg`; any other word null.
 */
function senseOfCompass(js: readonly { readonly lat: number; readonly lon: number }[], compass: string): "pos" | "neg" | null {
  const a = js[0];
  const b = js[js.length - 1];
  if (js.length < 2 || a === undefined || b === undefined) return null;
  const dLat = b.lat - a.lat;
  const dLon = (b.lon - a.lon) * Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
  const pos = Math.abs(dLat) >= Math.abs(dLon) ? (dLat >= 0 ? "north" : "south") : dLon < 0 ? "west" : "east";
  const opposite: Readonly<Record<string, string>> = { north: "south", south: "north", east: "west", west: "east" };
  return compass === pos ? "pos" : compass === opposite[pos] ? "neg" : null;
}

/** The Gemeinden an address may name for the around read (`?at=ags:…`), at their centroid (rounded): the world's few. */
const GEMEINDE_CENTROIDS: Readonly<Record<string, { readonly name: string; readonly lat: number; readonly lon: number }>> = {
  "06611000": { name: "Kassel", lat: 51.315, lon: 9.4875 },
  "14612000": { name: "Dresden", lat: 51.05, lon: 13.74 },
  // the header's chosen place on a motorway page (#1153: "Köln" picked on the A7), at the world's Köln point
  "05315000": { name: "Köln", lat: 50.96, lon: 6.98 },
};

/**
 * GET /v1/motorways/{road}/around for a cell (`at=lat,lon`): the API's answer computed from the fixture's chain, as
 * the API reads its own (#890): the anchor on the line within 2 km (else the junction to join), the radius as the
 * stretch of the junctions within it, the road's closures, roadworks, jams, parking sites and chargers by the API's rule (along the road from the anchor and
 * as the crow flies from the position, each at most the radius),
 * the junction nearest within 15 km (off the road the nearest Anschlussstelle, as the API joins it), the place named by
 * its town, else its name, and a frame of the radius plus a tenth. undefined for a key it does not model.
 */
export function motorwayAround(road: string, q: URLSearchParams, frameOf: (lat: number, lon: number) => { readonly x: number; readonly y: number }): unknown {
  const m = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(q.get("at") ?? "");
  // a chosen Gemeinde by its AGS (`ags:<8 digits>`) is answered around its centroid, picked, named by it
  const chosen = /^ags:(\d{8})$/u.exec(q.get("at") ?? "")?.[1];
  const centroid = chosen === undefined ? undefined : GEMEINDE_CENTROIDS[chosen];
  const points = motorwayPoints(road);
  if ((m === null && centroid === undefined) || points.length === 0) return undefined;
  const at = centroid !== undefined ? { lat: centroid.lat, lon: centroid.lon } : { lat: Number(m![1]), lon: Number(m![2]) };
  const radiusM = Number(q.get("radius_m") ?? "25000");
  const km = kmOf(points);
  const exits = exitsOf(road);
  const byDist = <T extends { lat: number; lon: number }>(xs: readonly T[], p: { lat: number; lon: number }): T | undefined =>
    xs.reduce<T | undefined>((b, x) => (b === undefined || metres(x, p) < metres(b, p) ? x : b), undefined);
  const nearestP = byDist(points, at)!;
  // the distance from the LINE (its nearest segment), as the API spots a position on it, not from its nearest point
  const offM = Math.round(offLineM(points, at));
  const onRoad = offM <= 2000;
  // off the road the API joins at the nearest Anschlussstelle, never a Kreuz or Dreieck (its `NearestEntry`), and
  // names the block by it; a road with none to join at has no answer
  const nearestJ = byDist(exits.filter((x) => x.kind === "junction"), at);
  if (!onRoad && nearestJ === undefined) return undefined;
  const anchorP = onRoad ? nearestP : points.find((p) => `lcl:${String(p.lcd)}` === nearestJ!.id)!;
  const anchor = { lat: anchorP.lat, lon: anchorP.lon };
  const kmA = km.get(anchorP.lcd) ?? 0;
  const kmAt = (p: { lat: number; lon: number }): number => km.get(byDist(points, p)!.lcd) ?? 0;
  // the radius is the position's: 17 km off at r = 10 holds no junction (#901 review 2)
  const within = exits.filter((x) => metres(x, at) <= radiusM);
  const exitNear = (p: { lat: number; lon: number }): string | null => {
    const j = byDist(exits, p);
    return j !== undefined && metres(j, p) <= 15_000 ? j.id : null;
  };
  const site = (kind: "parking" | "charging", key: string) => (x: unknown) => {
    const o = x as Record<string, unknown>;
    const at = o["location"] as { lat: number; lon: number };
    return { kind, id: String(o[key]), lat: at.lat, lon: at.lon };
  };
  const rows = [
    ...motorwayEvents(road).filter((e) => e.kind === "warning").map((e) => ({ kind: "jam" as const, id: e.ext_id, lat: e.lat, lon: e.lon })),
    ...motorwayListing(road).map((r) => ({ kind: r.kind, id: r.ext_id, lat: r.lat, lon: r.lon, towards: towardsOf(r.subtitle) })),
    // the parking sites and chargers of the road's own reads, by their ids (the API's `AroundStops`)
    ...motorwayParking(road).map(site("parking", "id")),
    ...motorwayCharging(road).map(site("charging", "siteId")),
  ];
  const items = rows
    .map((r) => {
      const along = Math.round((kmAt(r) - kmA) * 1000);
      // the API's `distanceM` is the item's distance ALONG the road from the anchor (its `Metres`), not as the crow flies
      return { kind: r.kind, id: r.id, name: null, along, distanceM: Math.abs(along), crowM: Math.round(metres(at, r)), side: along === 0 ? null : along > 0 ? "pos" : "neg", exitId: exitNear(r), location: { lat: r.lat, lon: r.lon }, jam: null, situation: null };
    })
    // the API's rule (viafrei-api `roads/around.go`): a row placed on the line (at most roads.around_reach_m, 5 km, off
    // it), along the road from the anchor at most r, and as the crow flies at most r
    .filter((i) => offLineM(points, i.location) <= 5000 && Math.abs(i.along) <= radiusM && i.crowM <= radiusM)
    // its order: jams first (the fixture's jams carry no place of their own), then by the distance along, then by `along`
    .sort((a, b) => (a.kind === "jam" ? 0 : 1) - (b.kind === "jam" ? 0 : 1) || a.distanceM - b.distanceM || a.along - b.along)
    .map(({ crowM: _crow, ...i }) => i);
  const counts: Record<string, number> = {};
  for (const i of items) counts[i.kind] = (counts[i.kind] ?? 0) + 1;
  // the lamp counts the items ahead in the asked carriageway (the API's `AheadOf`): with a direction, a row on the
  // other side of the anchor is behind and gives no colour; a perpendicular word, both or none counts both sides
  const sense = senseOfCompass(exits, q.get("direction") ?? "");
  const lit: Record<string, number> = {};
  // a closure's or roadworks' publisher direction that runs the other way gives no colour either (its row's directions)
  const towards = new Map(rows.map((r) => [r.id, "towards" in r ? r.towards : null]));
  const runs = (i: (typeof items)[number]): boolean => {
    const t = towards.get(i.id) ?? null;
    return t === null || senseOfCompass(exits, t) === null || senseOfCompass(exits, t) === sense;
  };
  for (const i of items) if (sense === null || ((i.side === null || i.side === sense) && runs(i))) lit[i.kind] = (lit[i.kind] ?? 0) + 1;
  const reasons = [
    ...(lit["closure"] !== undefined ? [{ reason: "road_closed", lamp: "red", count: lit["closure"] }] : []),
    ...(lit["jam"] !== undefined ? [{ reason: "jam", lamp: "amber", count: lit["jam"] }] : []),
  ];
  const lamp = lit["closure"] !== undefined ? "red" : lit["jam"] !== undefined ? "amber" : "green";
  // the frame: the radius around the anchor plus a tenth, grown off the road to hold the position plus a tenth
  const half = (radiusM / 1000) * 1.1;
  const a = frameOf(anchor.lat, anchor.lon);
  const p = frameOf(at.lat, at.lon);
  const x0 = Math.min(a.x - half, p.x - half / 11);
  const y0 = Math.min(a.y - half, p.y - half / 11);
  const x1 = Math.max(a.x + half, p.x + half / 11);
  const y1 = Math.max(a.y + half, p.y + half / 11);
  const frame: Frame = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  const near15 = (pt: { lat: number; lon: number }): boolean => {
    const f = frameOf(pt.lat, pt.lon);
    return f.x >= x0 - 15 && f.x <= x1 + 15 && f.y >= y0 - 15 && f.y <= y1 + 15;
  };
  const line = runsOf(points)
    .map((run) => run.filter(near15).map((pt) => ({ lat: pt.lat, lon: pt.lon, junction: pt.tcd === 1 })))
    .filter((run) => run.length > 0);
  const named = onRoad ? exitNear(at) : nearestJ!.id;
  const nj = exits.find((x) => x.id === named);
  const town = nj === undefined ? null : (points.find((pt) => `lcl:${String(pt.lcd)}` === nj.id)?.town_name ?? null);
  const nextJ = byDist(exits, anchor)!;
  return {
    place: centroid !== undefined ? { name: centroid.name, picked: true, outside: false } : { name: town ?? nj?.name ?? "", picked: false, outside: false },
    at,
    radiusM,
    onRoad,
    nearest: { lat: nearestP.lat, lon: nearestP.lon, offM },
    anchor,
    entry: onRoad ? null : { exitId: nearestJ!.id, metres: Math.round(metres(nearestJ!, at)) },
    near: named === null ? null : { exitId: named },
    next: onRoad ? { exitId: nextJ.id, metres: Math.round(metres(nextJ, anchor)) } : null,
    piece: null,
    other: null,
    stretch: within.length === 0 ? null : { fromExit: within[0]!.id, toExit: within[within.length - 1]!.id },
    trip: null,
    lamp: { lamp, reasons },
    // at most the list's cap (roads.around_list_max, 30 by default); the counts count every one
    items: items.slice(0, 30),
    counts,
    // the API's `AroundCrossingOut`: each interchange of the road inside the radius, one per motorway met there
    crossings: (crossings(road) as readonly CrossingRow[])
      .filter((c) => metres(anchor, c.junction) <= radiusM)
      .flatMap((c) => c.roads.map((o) => ({ road: o.road, exitId: c.junction.id, lamp: o.lamp, lampStale: false, location: { lat: c.junction.lat, lon: c.junction.lon }, otherExit: { exitId: o.junction.id, number: o.junction.number, name: o.junction.name } }))),
    related: [],
    map: { frame, line, context: aroundContext(road, frame, frameOf), vg250: [] },
  };
}

/**
 * The around map's context as the API reads it (viafrei-api `aroundContext`, `roads.AroundNetwork`): the fixture's
 * Gemeinden whose point lies in the frame, largest first, each ranked by the count from it to the last (never its
 * population), and every other motorway's chains cut to the frame, by road name. No street layer: the world holds
 * none (`streets: null`, a key that may read no street).
 */
export function aroundContext(road: string, frame: Frame, frameOf: (lat: number, lon: number) => Pt): { readonly towns: readonly { readonly name: string; readonly x: number; readonly y: number; readonly pop: number }[]; readonly network: readonly { readonly road: string; readonly chains: readonly (readonly Pt[])[] }[]; readonly streets: null } {
  const r = { x0: frame.x, y0: frame.y, x1: frame.x + frame.w, y1: frame.y + frame.h };
  const inFrame = (q: Pt): boolean => q.x >= r.x0 && q.x <= r.x1 && q.y >= r.y0 && q.y <= r.y1;
  const placed = [...MAP_TOWNS]
    .sort((a, b) => b.population - a.population)
    .flatMap((t) => {
      const q = frameOf(t.lat, t.lon);
      return inFrame(q) ? [{ name: t.name, x: q.x, y: q.y }] : [];
    });
  const towns = placed.map((t, i) => ({ ...t, pop: placed.length - i }));
  const network = MOTORWAY_REGISTER.filter((x) => x !== road)
    .map((x) => ({ road: x, chains: runsOf(motorwayPoints(x)).flatMap((run) => clipPolyline(run.map((p) => frameOf(p.lat, p.lon)), r)) }))
    .filter((n) => n.chains.length > 0)
    // Go's cmp.Compare of two strings: byte order ("A1" < "A10" < "A2")
    .sort((a, b) => (a.road < b.road ? -1 : a.road > b.road ? 1 : 0));
  return { towns, network, streets: null };
}
