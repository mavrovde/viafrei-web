/**
 * The browser suites' world over the API stand-in (`api-stand-in.ts`): the answers the unit mock (`test/api-mock.ts`)
 * gives once per operation, keyed here by the operation's parameters, so a suite finds the world it was written for.
 * Every value is the digest fixture's (the browser harness before the site read viafrei-api alone, `real-digest.ts`
 * in git until 7bd6726), turned into the contract's shape: nothing here is invented, and nothing is production's.
 * A keyed answer replaces the mock's `data` (and `meta.page` where the operation pages); the mock's `meta` stays, so
 * the answer keeps the contract's frame. `test/api-world.test.ts` holds every keyed answer to `api-openapi.json`.
 */
import { LANDS, landName } from "../src/shared/lands.js";
import { roadFacts } from "./api-world-road-facts.js";
import { readFileSync } from "node:fs";
import { NOW } from "./fixture-world.js";
import { exampleOf } from "../test/api-mock.js";
import { POPULAR_PLACES } from "../src/site/places.js";
import { exitSlug, slugify } from "../src/site/slug.js";
import { conditions, crossings, heavy, listMotorways, mapMotorways, motorwayAround, motorwayStates, motorwayCharging, motorwayParking, motorwayPlaces, MOTORWAY_REGISTER, productionScale, quietRoad, relatedOf } from "./api-world-motorway.js";
import { scaledAlong, scaledBoard, scaledCarParks, scaledPlaces, scaledRoadWeather, scaledWeather } from "./api-world-scale.js";
import { frameOf } from "../src/features/map/projection.js";
import { berlinRoads } from "./api-world-berlin.js";
import { CAR_PARK_FAMILY, nearby, parkingOptions, PLACE_REQUESTS, roadLorry } from "./api-world-place.js";
import { addressesList, locationGemeinde, locationOutside, placeOverview, placesList, poiPicked, poisList, PLACES_REQUESTS } from "./api-world-places.js";
import { AUTOHOF_CHARGING_SLUG, AUTOHOF_FUEL_SLUG } from "./energy-autohof.js";
import { autohofCharging, autohofFuel, CHARGING_REQUESTS, chargingOptions, ENERGY_REQUESTS, plantedCharging } from "./api-world-energy.js";
import { TOWN_COUNTS, townCharging, townFuel } from "./api-world-town.js";
import { germanyNowCredits, germanyNowTopics } from "./api-world-home.js";
import { stateRoads } from "./api-world-states.js";
import { transitDisruptions } from "./api-world-punctuality.js";
import { affectedFamilies, affectedStations, attributionOf, STATION_REQUESTS, stationDepartures, stationFacilities, stationPage, stationsNear, stopBoards } from "./api-world-station.js";


/** A keyed answer: the body's `data`, and its `meta.page` when the operation pages; `status` 404: the API knows no such key. */
export type WorldAnswer = { readonly status?: 404; /** `data`'s fields go over the mock's answer instead of replacing it. */ readonly merge?: true; readonly data: unknown; readonly page?: { readonly limit: number; readonly hasMore?: boolean; readonly nextCursor?: string | null; readonly total?: number }; readonly meta?: Readonly<Record<string, unknown>>; /** Credit rows added beside the answer's own (a merged part's families). */ readonly credit?: readonly unknown[] };

const ago = (m: number): string => new Date(NOW.getTime() - m * 60_000).toISOString();

/** A catalogue entry with every field the kind does not carry at null (CatalogueEntry); besides the stations only places, junctions and Länder have a name. */
const entry = (slug: string, over: Partial<Record<"lastModified" | "name" | "town" | "land" | "municipalityCode" | "sourceFamily", string | null>> & { readonly category?: number | null; readonly chargingSites?: number; readonly fuelStations?: number } = {}) => ({
  slug,
  lastModified: null,
  name: null,
  town: null,
  category: null,
  land: null,
  municipalityCode: null,
  sourceFamily: null,
  odblDatabases: [] as string[],
  ...over,
});

/**
 * The station catalogue: the fixture's five station records (`STATION_PAGE_ROWS`, #1041/#1043/#1087), by slug —
 * Köln Hbf, Bonn Hbf and Aachen Hbf from the station register, U Hermannplatz and Neumarkt from the timetable's.
 */
const STATION_ENTRIES = [
  entry("aachen-hbf", { lastModified: "2026-10-01T03:00:00.000Z", name: "Aachen Hbf", town: "Aachen", category: 2, land: "Nordrhein-Westfalen", municipalityCode: "05334002", sourceFamily: "db_stada" }),
  entry("berlin-u-hermannplatz", { lastModified: "2026-10-01T03:00:00.000Z", name: "U Hermannplatz", town: "Berlin", land: "Berlin", municipalityCode: "11000000", sourceFamily: "delfi_static" }),
  entry("bonn-hbf", { lastModified: "2026-10-01T03:00:00.000Z", name: "Bonn Hbf", town: "Bonn", category: 2, land: "Nordrhein-Westfalen", municipalityCode: "05314000", sourceFamily: "db_stada" }),
  entry("koeln-hbf", { lastModified: "2026-10-01T03:00:00.000Z", name: "Köln Hbf", town: "Köln", category: 1, land: "Nordrhein-Westfalen", municipalityCode: "05315000", sourceFamily: "db_stada" }),
  entry("koeln-neumarkt", { lastModified: "2026-10-01T03:00:00.000Z", name: "Neumarkt", town: "Köln", land: "Nordrhein-Westfalen", municipalityCode: "05315000", sourceFamily: "delfi_static" }),
];

/** The place catalogue: the fixture's place pages (`setPlaceSlugs`): the popular places, then Nürnberg, largest first as listed. */
const PLACE_ENTRIES = [...POPULAR_PLACES, { ags: "09564000", name: "Nürnberg" }].map((p) => entry(slugify(p.name), { name: p.name, municipalityCode: p.ags, ...TOWN_COUNTS(p.ags) }));

/** The road catalogue: the fixture's two road pages (`ROAD_ROWS`, #1027), each dated by its newest row's first sighting. */
const ROAD_ENTRIES = ["b51", "nw/l249"].map((slug) => ({ ...entry(slug, { lastModified: ago(3 * 1440 - 5) }), permanent: true }));

/** The Land catalogue: the sixteen, in their official order. */
const STATE_ENTRIES = LANDS.map((l) => entry(l.slug, { name: landName("de", l.code) }));

/** The catalogue's charging, fuel and stop pages (no sitemap lists them): the page slugs only. */
const CHARGING_ENTRIES = [entry(AUTOHOF_CHARGING_SLUG, { lastModified: "2026-12-01T00:00:00.000Z" }), entry("rheinenergie-koeln-deutz-muelheimer-str-yddehaviuu", { lastModified: "2026-12-02T00:00:00.000Z" }), entry("tanke-koeln-ludwigstr-6-qwertzuiop")];
const FUEL_ENTRIES = [entry(AUTOHOF_FUEL_SLUG, { lastModified: "2026-12-01T17:20:00.000Z" }), entry("aral-fulda-hauptstrasse-wcmsxofnfs")];
/** Two stops of Köln Hbf's walk the station world serves (`api-world-station.ts`): each listed page answers 200. */
const STOP_ENTRIES = [entry("koeln-hbf/de-05315-12001", { lastModified: "2026-11-30T23:30:00.000Z" }), entry("koeln-hbf/de-05315-11111")];

/** The A7's junctions by the location-code list's own names, and one the list gives a number alone. */
const A7_EXITS = (listMotorways(new URLSearchParams({ road: "A7", with_exits: "true" })) as readonly { readonly exits?: readonly { readonly number: string | null; readonly name: string }[] }[]).flatMap((r) => r.exits ?? []);
const EXIT_ENTRIES = [...A7_EXITS.map((e) => entry(`a7/${exitSlug({ no: e.number, name: e.name })}`, { name: e.name })), entry("a7/exit-999")];

const CATALOGUES: Readonly<Record<string, readonly ReturnType<typeof entry>[]>> = {
  charging: CHARGING_ENTRIES,
  fuel: FUEL_ENTRIES,
  stops: STOP_ENTRIES,
  stations: STATION_ENTRIES,
  places: PLACE_ENTRIES,
  roads: ROAD_ENTRIES,
  states: STATE_ENTRIES,
  exits: EXIT_ENTRIES,
};

/** GET /v1/catalogue/{kind}: the kind's whole list on one page (the fixture's lists are far below any limit), the cursor ended. */
function catalogue(kind: string, q: URLSearchParams): WorldAnswer | undefined {
  const items = CATALOGUES[kind];
  if (items === undefined) return undefined;
  const limit = Number(q.get("limit") ?? "50000");
  // the list credits the families its entries name, as the API's catalogue does (the search drops an uncredited hit)
  const sources = [...new Set(items.flatMap((e) => (e.sourceFamily === null ? [] : [e.sourceFamily])))];
  return { data: { kind, total: items.length, items, odblOffer: null }, page: { limit, hasMore: false, nextCursor: null }, ...(sources.length === 0 ? {} : { meta: { attribution: attributionOf({ sources }) } }) };
}

/** The live map's railway stations: the fixture's Köln Hbf and Kassel Hbf (#1183), at their register points. */
const RAIL_STATIONS = {
  type: "FeatureCollection",
  features: [
    { type: "Feature", geometry: { type: "Point", coordinates: [6.958729, 50.94303] }, properties: { slug: "koeln-hbf", name: "Köln Hbf" } },
    { type: "Feature", geometry: { type: "Point", coordinates: [9.489616, 51.318233] }, properties: { slug: "kassel-hbf", name: "Kassel Hbf" } },
  ],
};

/** The live map's warned Kreis: Köln (05315), storm gusts at level 2 (#1183 LM). */
const KOELN_STORM = { type: "Feature", id: "05315", geometry: null, properties: { level: 2, events: ["STURMBÖEN"] } };

/** The fixture's motorway rows carry no source's note (the Autobahn GmbH's register states none). */
const NO_NOTES = { notesByFamily: {} };
/**
 * The along answer of a quiet road: the messages, bridges, detours and border crossings parts read, each empty. The
 * quiet roads (A34, A59, A61) all run through a Land with a national border (Lower Saxony, North Rhine-Westphalia,
 * Rhineland-Palatinate), so the borders part says so, and the page keeps its card with the register's coverage note.
 */
const QUIET_ALONG = {
  messages: { outcome: "empty", items: [], detours: [], policeSight: [], toldByLand: 0, truncated: false },
  bridges: { outcome: "empty", items: [] },
  detours: { outcome: "empty", standing: [], items: [] },
  borders: { outcome: "empty", items: [], borderLand: true },
};
/** A card's list on one page (CardPage): the limit applied is the entries on it when none was asked. */
const cardPage = (rows: readonly unknown[], q: URLSearchParams): WorldAnswer => ({ data: rows, page: { limit: Number(q.get("limit") ?? String(rows.length)), hasMore: false, nextCursor: null, total: rows.length } });
const wrap = (data: unknown): WorldAnswer | undefined => (data === undefined ? undefined : { data });

/**
 * GET /v1/fuel/board as the site reads it: the unit suites' fixture (`_about` there), each town it names (a Land's
 * stations, the summary's cheapest) one of the world's places (`POPULAR_PLACES`, one per fixture town, the same town
 * the same place), so the board's town link opens a place page this world answers. The fixture's towns ("Beispielstadt
 * 4") are no place here: their links answered 404 in the site crawl.
 */
const FUEL_BOARD = ((): { readonly data: unknown; readonly meta: Record<string, unknown> } => {
  const board = JSON.parse(readFileSync(new URL("../test/fixtures/fuel-board.json", import.meta.url), "utf8")) as { readonly data: unknown; readonly meta: Record<string, unknown> };
  const placed = new Map<string, Record<string, string>>();
  const townOf = (t: Record<string, unknown>): Record<string, string> => {
    const key = String(t["slug"] ?? t["name"]);
    const known = placed.get(key);
    if (known !== undefined) return known;
    const p = POPULAR_PLACES[placed.size % POPULAR_PLACES.length]!;
    const town = { ags: p.ags, name: p.name, slug: slugify(p.name) };
    placed.set(key, town);
    return town;
  };
  const walk = (x: unknown): unknown =>
    Array.isArray(x)
      ? x.map(walk)
      : x !== null && typeof x === "object"
        ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, k === "town" && v !== null && typeof v === "object" ? townOf(v as Record<string, unknown>) : walk(v)]))
        : x;
  return { data: walk(board.data), meta: board.meta };
})();

/** The board at production scale (`scaledBoard`): each added station's town one of the world's places, as `FUEL_BOARD`'s are. */
let fullBoard: { readonly data: unknown; readonly meta: Record<string, unknown> } | undefined;
const FULL_BOARD = (): { readonly data: unknown; readonly meta: Record<string, unknown> } =>
  (fullBoard ??= scaledBoard(FUEL_BOARD as { readonly data: unknown; readonly meta: Record<string, unknown> }, (k) => {
    const p = POPULAR_PLACES[k % POPULAR_PLACES.length]!;
    return { ags: p.ags, name: p.name, slug: slugify(p.name) };
  }));

/**
 * The board as production answers it, for the visual suite (`startApiStandIn({ fuelBoard: "full" })`): every Land as
 * full as the board's fullest (`FULL_BOARD`) and every station placed in its Land, the Gemeinde directory loaded (no
 * "could not be placed" count: the recording's two unplaced stations are the e2e world's, a register not loaded).
 */
export function fullFuelBoard(): { readonly data: unknown; readonly meta: Record<string, unknown> } {
  const b = FULL_BOARD();
  return { data: { ...(b.data as object), unplacedCount: 0 }, meta: b.meta };
}

type Recorded = { readonly meta: { readonly attribution: readonly { readonly family: string }[]; readonly notes: { readonly condition: readonly string[] } } };
const recorded = (op: string): Recorded => JSON.parse(readFileSync(new URL(`../test/fixtures/api-snapshots/${op}.json`, import.meta.url), "utf8")) as Recorded;
/**
 * The family each recorded licence note belongs to (the register's rows: the Hamburg car parks, KVB, the short-duration
 * roadworks, Saxony's closures, Baden-Württemberg's RVWD). The recording (API 2.1.4) predates `meta.notesByFamily`,
 * which the API fills on every data answer; the world gives it, each note beside its own family's credit line.
 */
const NOTE_OWNERS: readonly (readonly [string, string])[] = [
  ["hh_parkhaeuser", "Free spaces of the Hamburg car parks"],
  ["kvb_aufzugsstoerung", "Kölner Verkehrs-Betriebe AG provides"],
  ["roadworks_akd", "Planned short-duration roadworks"],
  ["sperrinfosys_sn", "The connected traffic authorities"],
  ["traffic_bw", "Official traffic-warning-service"],
];
/** `meta.notesByFamily` of a recorded answer: each of its notes under its family, when the answer credits that family. */
export function notesByFamilyOf(r: Recorded): Record<string, { condition: string[]; purpose: string[] }> {
  const credited = new Set(r.meta.attribution.map((a) => a.family));
  const out: Record<string, { condition: string[]; purpose: string[] }> = {};
  for (const n of r.meta.notes.condition) {
    const family = NOTE_OWNERS.find(([, head]) => n.startsWith(head))?.[0];
    if (family === undefined) throw new Error(`the world knows no family of the recorded note "${n.slice(0, 40)}…"`);
    if (credited.has(family)) (out[family] ??= { condition: [], purpose: [] }).condition.push(n);
  }
  return out;
}
const GERMANY_NOTES = { notesByFamily: notesByFamilyOf(recorded("getNationalSummary")) };
/** The register's note of a family (KVB's covers both its fault files), or none. */
const noteOf = (family: string): string | undefined => {
  const owner = family.startsWith("kvb_") ? "kvb_aufzugsstoerung" : family;
  return GERMANY_NOTES.notesByFamily[owner]?.condition[0];
};
/**
 * The notes of an answer the world credits itself (its own `attribution`): each credited family's note under it, and
 * `meta.notes` the same notes, never a recorded answer's notes of families this answer does not credit.
 */
function ownNotes(attribution: readonly unknown[]): { notesByFamily: Record<string, { condition: string[]; purpose: string[] }>; notes: { condition: string[]; purpose: string[] } } {
  const families = attribution.flatMap((a) => (typeof a === "object" && a !== null && typeof (a as { family?: unknown }).family === "string" ? [(a as { family: string }).family] : []));
  const byFamily = Object.fromEntries(families.flatMap((f) => { const n = noteOf(f); return n === undefined ? [] : [[f, { condition: [n], purpose: [] as string[] }]]; }));
  return { notesByFamily: byFamily, notes: { condition: [...new Set(Object.values(byFamily).flatMap((n) => n.condition))], purpose: [] } };
}
const MOTORWAYS_NOTES = { notesByFamily: notesByFamilyOf(recorded("listMotorways")) };

/** The keyed answer for a request, or undefined to leave it to the mock. */
/**
 * The time of a road read the world plants its rows for (parking, charging): read just now, as the conditions' Stand
 * is, never the contract example's recorded day — whose six-month-old time would stand beside a "live" sign.
 */
const readNow = (): { readonly asOf: string; readonly generatedAt: string } => {
  const t = new Date().toISOString();
  return { asOf: t, generatedAt: t };
};

/** One road row in the contract's shape (`listRoadSituations` items), its times `now`-relative as the fixture's were. */
function roadRow(now: Date, o: { readonly id: string; readonly ags: string; readonly name: string; readonly slug: string; readonly lat: number; readonly lon: number; readonly place: string | null; readonly detail: string | null; readonly closes?: boolean; readonly kind?: string; readonly ended?: boolean }): Record<string, unknown> {
  const ago = (min: number): string => new Date(now.getTime() - min * 60_000).toISOString();
  const ended = o.ended === true;
  return {
    publicationId: o.id,
    sourceFamily: "nrw_strassen",
    sourceId: o.id,
    eventType: o.kind === "closure" ? "roadOrCarriagewayOrLaneManagement" : "roadworks",
    kind: o.kind ?? "roadworks",
    closes: o.closes === true,
    closedAt: ended ? ago(2 * 1440) : null,
    start: ended ? ago(9 * 1440) : ago(3 * 1440),
    end: ended ? ago(2 * 1440) : new Date(now.getTime() + 14 * 86_400_000).toISOString(),
    firstSeen: ended ? ago(9 * 1440 - 5) : ago(3 * 1440 - 5),
    lastSeen: ended ? ago(2 * 1440) : ago(4),
    endedAt: ended ? ago(2 * 1440) : null,
    inForce: !ended,
    fresh: !ended,
    group: ended ? "ended" : "now",
    gemeinde: { ags: o.ags, name: o.name, slug: o.slug },
    lat: o.lat,
    lon: o.lon,
    place: o.place,
    detail: o.detail,
    detourVia: null,
  };
}

const KOELN = { ags: "05315000", name: "Köln", slug: "koeln", lat: 50.96, lon: 6.98 } as const;

/** The suites' road rows of a road (prod 0.11.7's browser fixture's road rows). */
function roadRows(road: "B51" | "L249", now: Date): readonly Record<string, unknown>[] {
  if (road === "L249") return [roadRow(now, { id: "nrw-l249-1", ags: "05113000", name: "Essen", slug: "essen", lat: 51.45, lon: 7.01, place: "zwischen Essen-Kettwig und Essen-Werden", detail: "Vollsperrung", closes: true, kind: "closure" })];
  return [
    roadRow(now, { id: "nrw-b51-1", ...KOELN, place: "zwischen Köln-Mülheim und Köln-Dellbrück", detail: "Fahrbahnerneuerung, eine Fahrspur je Richtung" }),
    roadRow(now, { id: "nrw-b51-2", ags: "05913000", name: "Dortmund", slug: "dortmund", lat: 51.51, lon: 7.47, place: "Höhe Dortmund-Brackel", detail: "Leitungsarbeiten" }),
    roadRow(now, { id: "nrw-b51-3", ...KOELN, place: null, detail: null, ended: true }),
  ];
}

export function worldAnswer(path: string, q: URLSearchParams): WorldAnswer | undefined {
  const cat = /^\/v1\/catalogue\/([a-z]+)$/.exec(path);
  if (cat !== null) return catalogue(cat[1]!, q);
  if (path === "/v1/motorways") {
    const rows = listMotorways(q);
    return rows === undefined ? undefined : { data: rows, meta: MOTORWAYS_NOTES };
  }
  if (path === "/v1/map/layers/motorways") return wrap(mapMotorways());
  if (path === "/v1/map/layers/rail-stations") return { data: RAIL_STATIONS, meta: { attribution: attributionOf({ sources: ["db_stada"] }) } };
  if (path === "/v1/map/motorway-states") {
    const h = q.get("hour");
    const data = motorwayStates(h === null ? null : Number(h));
    return data === null ? { status: 404, data: null } : { data, meta: { attribution: attributionOf({ sources: ["bast_lcl", "autobahn"] }) } };
  }
  // the fixture's warned Kreis (Köln, storm gusts, level 2) now; the map replays no warning at a past hour
  if (path === "/v1/map/layers/weather-districts") {
    if (q.get("hour") !== null) return { data: { type: "FeatureCollection", at: null, features: [] }, meta: { attribution: [] } };
    return { data: { type: "FeatureCollection", at: null, features: [KOELN_STORM] }, meta: { attribution: attributionOf({ sources: ["dwd_warnings"] }) } };
  }
  // the fixture's late station: Köln Hbf bad, under its share-alike credits
  if (path === "/v1/map/layers/rail-delays") return { merge: true, data: { items: [{ slug: "koeln-hbf", state: "bad", label: "Köln Hbf" }] }, meta: { attribution: attributionOf({ sources: ["delfi_siri_et", "db_stada"] }) } };
  const st = /^\/v1\/stations\/([^/]+)\/(page|facilities|departures)$/.exec(path);
  if (st !== null) {
    const id = decodeURIComponent(st[1]!);
    const data = st[2] === "page" ? stationPage(id) : st[2] === "facilities" ? stationFacilities(id, q) : stationDepartures(id, q);
    if (data === null) return { status: 404, data: null };
    const attribution = attributionOf(data);
    return { data, meta: { ...ownNotes(attribution), attribution } };
  }
  if (path === "/v1/parking-options") {
    const rows = parkingOptions(q);
    if (rows === undefined) return undefined;
    // an empty answer (a free-spaces read) still credits the car parks' source it searched
    // Release B: a site's nearest charging site is credited by its own family (`include=nearest_charging`)
    const charger = (r: Record<string, unknown>): readonly unknown[] => (typeof r["nearestCharging"] === "object" && r["nearestCharging"] !== null ? [(r["nearestCharging"] as Record<string, unknown>)["sourceFamily"]] : []);
    const fams = new Set(rows.length === 0 ? [CAR_PARK_FAMILY] : rows.flatMap((r) => [r["sourceFamily"], ...((r["nearbyAmenities"] as readonly unknown[]).length > 0 ? ["osm"] : []), ...charger(r)]));
    // OpenStreetMap's car parks and the share-alike blocks are not the fixture's car-park read: none around
    const around = { osmCarParks: [], osmDataAsOf: null, roadContext: [], shareAlike: null };
    return { data: rows, page: { limit: Number(q.get("limit") ?? "20"), hasMore: false }, meta: { ...NO_NOTES, around, attribution: attributionOf({ sources: [...fams] }) } };
  }
  // each Land's punctuality as 0.11.7's fixture recorded it: the stations card's region lead
  if (path === "/v1/transit-disruptions") return transitDisruptions(q);
  if (path === "/v1/nearby") {
    const n = nearby(q);
    const own = new Set((n.meta["attribution"] as readonly Record<string, unknown>[]).map((a) => a["family"]));
    const extra = attributionOf({ needs: n.data["needs"] }).filter((a) => !own.has((a as Record<string, unknown>)["family"]));
    return { merge: true, data: n.data, meta: { ...n.meta, attribution: [...(n.meta["attribution"] as readonly unknown[]), ...extra] } };
  }
  const ov = /^\/v1\/places\/([^/]+)\/overview$/.exec(path);
  if (ov !== null) {
    const o = placeOverview(decodeURIComponent(ov[1]!));
    return o === undefined ? undefined : "status" in o ? { status: 404, data: null } : { merge: true, data: o };
  }
  // the fuel page's per-Land board: the recorded frame of the released answer (`test/fixtures/fuel-board.json`, its rows
  // synthetic), as the API serves it to the site key; the contract's example names no Tankerkönig credit row
  // #1064: at production scale every Land holds its three stations, as production's board does
  if (path === "/v1/fuel/board") return productionScale() ? { data: FULL_BOARD().data, meta: FULL_BOARD().meta } : { data: FUEL_BOARD.data, meta: FUEL_BOARD.meta };
  // the national fuel tile: the mock's prices, credited by the register's Tankerkönig row (its text is the answer's fuel line)
  if (path === "/v1/fuel/national") return { merge: true, data: {}, meta: { credits: attributionOf({ sources: ["tankerkoenig"] }) } };
  // the home's national answer: the example's, its jams tile answered
  if (path === "/v1/germany/now") {
    const topics = germanyNowTopics();
    return { merge: true, data: { topics }, meta: { attribution: germanyNowCredits(topics) } };
  }
  if (path === "/v1/germany") return { merge: true, data: {}, meta: GERMANY_NOTES };
  // #1081: the place reads' charging world (`api-world-energy.ts`), the API's filter kept as it keeps it
  // a whole town (viafrei-web#358): its lists and the figures of all of it
  if (path === "/v1/charging-options" && q.has("ags")) {
    const c = townCharging(q)!;
    return { data: c.rows, page: { limit: c.limit, hasMore: c.rows.length < c.total, nextCursor: null, total: c.total }, meta: { ...NO_NOTES, attribution: attributionOf([c.rows, { sources: c.area["sourceFamilies"] }]), area: c.area } };
  }
  if (path === "/v1/fuel-options" && q.has("ags")) return townFuel(q);
  if (path === "/v1/charging-options") {
    const c = chargingOptions(q);
    if (c !== undefined) return { data: c.rows, page: { limit: c.limit, hasMore: c.rows.length < c.total, total: c.total }, meta: { ...NO_NOTES, attribution: attributionOf(c.rows) } };
  }
  // #1188: the Autohof's charging site and fuel station by their page slugs
  const en = /^\/v1\/(charging|fuel)-options\/([^/]+)$/.exec(path);
  if (en !== null) {
    const id = decodeURIComponent(en[2]!);
    const data = en[1] === "charging" ? autohofCharging(id) : autohofFuel(id);
    if (data !== undefined) return { merge: true, data };
    // #1190: a planted Köln site's own page, the page its place card links
    const site = en[1] === "charging" ? plantedCharging(id, q.get("lang") ?? "de") : undefined;
    if (site !== undefined) return { merge: true, data: site, meta: { attribution: attributionOf([site]) } };
  }
  if (path === "/v1/location") {
    const outside = locationOutside(q.get("at"), q.get("include"));
    if (outside !== undefined) return { merge: true, data: outside };
    const gemeinde = locationGemeinde(q.get("at"));
    return gemeinde === undefined ? undefined : { merge: true, data: { gemeinde } };
  }
  if (path === "/v1/places") {
    const rows = placesList(q);
    // the rows' own sources credited (a search lists no row its read does not credit)
    const fams = [...new Set(rows?.map((r) => r["sourceFamily"]) ?? [])];
    return rows === undefined ? undefined : { data: rows, page: { limit: Number(q.get("limit") ?? "20"), hasMore: false }, meta: { ...NO_NOTES, attribution: attributionOf({ sources: fams }) } };
  }
  if (path === "/v1/pois") {
    const rows = poisList(q);
    return rows === undefined ? undefined : { data: rows, page: { limit: Number(q.get("limit") ?? "20"), nextCursor: null, total: rows.length }, meta: { ...NO_NOTES, attribution: attributionOf({ sources: ["osm"] }) } };
  }
  const poi = /^\/v1\/pois\/(\d+)$/.exec(path);
  if (poi !== null) {
    const p = poiPicked(poi[1]!);
    return p === undefined ? undefined : { data: p, meta: { ...NO_NOTES, attribution: attributionOf({ sources: ["osm"] }) } };
  }
  if (path === "/v1/addresses") {
    const a = addressesList(q);
    return a === undefined ? undefined : { data: a, meta: { ...NO_NOTES, attribution: attributionOf({ sources: ["osm"] }) } };
  }
  if (path === "/v1/affected-stations") {
    const data = affectedStations();
    return { data, meta: { ...NO_NOTES, attribution: attributionOf({ sources: affectedFamilies(data) }) } };
  }
  if (path === "/v1/stations") {
    const data = stationsNear(q);
    if (data !== undefined) {
      const attribution = attributionOf(data);
      return { data, meta: { ...ownNotes(attribution), attribution } };
    }
  }
  if (path === "/v1/stop-boards") {
    const data = stopBoards(q);
    // Release B: a stop's survey is credited by its source family (`include=survey`, `stops[].survey.source`)
    const surveyed = ((data?.["stops"] ?? []) as readonly Record<string, unknown>[]).flatMap((s) => [
      ...(typeof s["survey"] === "object" && s["survey"] !== null ? [(s["survey"] as Record<string, unknown>)["source"]] : []),
      // Release B: a stop's units by their families (`include=facilities`, `stops[].facilities.facilities[].sourceFamily`)
      ...(typeof s["facilities"] === "object" && s["facilities"] !== null ? ((s["facilities"] as { facilities?: readonly Record<string, unknown>[] }).facilities ?? []).map((u) => u["sourceFamily"]) : []),
    ]);
    if (data === undefined) return undefined;
    // each alert is credited by the families that carry it (`stops[].alerts[].sourceFamilies`)
    const alerted = ((data["stops"] ?? []) as readonly Record<string, unknown>[]).flatMap((s) => ((s["alerts"] ?? []) as readonly { sourceFamilies?: readonly string[] }[]).flatMap((a) => a.sourceFamilies ?? []));
    const attribution = attributionOf([data, { sources: [...surveyed, ...alerted] }]);
    return { data, meta: { ...ownNotes(attribution), attribution } };
  }
  // Release B: the road card's lorry networks (`include=lorry`) over the mock's recorded road answer, credited beside it;
  // #1085 AC 2: at Berlin's point its own rows (a city row, an Autobahn GmbH row), credited by their families
  // each Land answers its own roads, and Germany its national reading (`api-world-states.ts`), never the one recording
  const sr = /^\/v1\/states\/([^/]+)\/road-conditions$/.exec(path);
  if (sr !== null) return stateRoads(decodeURIComponent(sr[1]!), q);
  if (path === "/v1/road-conditions") {
    const lorry = (q.get("include") ?? "").split(",").includes("lorry") ? roadLorry(q.get("at")) : undefined;
    const rows = berlinRoads(q.get("at"));
    if (lorry === undefined && rows === undefined) return undefined;
    const families = [...(lorry?.networks.flatMap((n) => n.creditedFamilies) ?? []), ...(rows ?? []).map((r) => r["sourceFamily"])];
    return { merge: true, data: { ...(lorry === undefined ? {} : { lorry }), ...(rows === undefined ? {} : { situations: rows }) }, credit: attributionOf({ sources: families }) };
  }
  // #1027: every road answers its own situations, as the API does for any B, L or S road: the suites' road rows (prod
  // 0.11.7's browser fixture: the B 51 in Köln and Dortmund, one ended two days ago; the L 249 closed in Essen), in the
  // contract's shape, read on the request's clock; a road the rows do not name gets the B 51's, keyed to it
  const lasting = roadFacts(path, q.get("state"));
  if (lasting !== null) return { data: lasting, meta: { ...NO_NOTES, attribution: attributionOf(lasting) } };
  const rd = /^\/v1\/roads\/([^/]+)\/situations$/.exec(path);
  if (rd !== null) {
    const road = decodeURIComponent(rd[1]!);
    const state = q.get("state");
    const items = roadRows(road === "L249" ? "L249" : "B51", new Date()).map((i) => ({ ...i, publicationId: `${road}-${String(i["publicationId"])}` }));
    return { merge: true, data: { road, state, more: false, items } };
  }
  const mw = /^\/v1\/motorways\/(A\d+)\/([a-z-]+)$/.exec(path);
  // a road the register does not hold is the API's 404 (`/v1/motorways/A999/…`), never the mock's recorded A7
  if (mw !== null && !(MOTORWAY_REGISTER as readonly string[]).includes(mw[1]!)) return { status: 404, data: null };
  if (mw !== null && (MOTORWAY_REGISTER as readonly string[]).includes(mw[1]!)) {
    const road = mw[1]!;
    // #1064: at production scale a heavy road's messages, detours, cameras, weather warnings, road-weather stations,
    // OpenStreetMap car parks and towns are as many as production's cards held (`api-world-scale.ts`)
    if (productionScale() && heavy(road)) {
      if (mw[2] === "along") {
        const a = scaledAlong(road, road !== "A7");
        return { merge: true, data: a.data, meta: { attribution: a.attribution } };
      }
      if (mw[2] === "weather") return { merge: true, data: scaledWeather(road) };
      if (mw[2] === "road-weather") return { merge: true, data: scaledRoadWeather(road) };
      if (mw[2] === "car-parks") return { merge: true, data: scaledCarParks(road) };
      if (mw[2] === "places") return { data: scaledPlaces(road, motorwayPlaces(road) ?? []), meta: { ...NO_NOTES, ...readNow(), attribution: attributionOf({ sources: ["bkg_gvisys"] }) } };
    }
    // the read is the half-hourly check's, made just now as prod's is: its Stand is the request's own time, never the
    // contract example's recorded day (the shell renders on the real clock)
    if (mw[2] === "conditions") return { data: conditions(road, q), page: { limit: Number(q.get("limit") ?? "20"), hasMore: false, nextCursor: null }, meta: { ...NO_NOTES, asOf: new Date().toISOString(), generatedAt: new Date().toISOString() } };
    // the A10 (Brandenburg) has no Baden-Württemberg standing detour and no Hamburg one: its detours part answers empty,
    // never the contract example's A101 rows
    if (mw[2] === "along" && road === "A10") return { merge: true, data: { detours: { outcome: "ok", standing: [], items: [] } } };
    if (mw[2] === "crossings") return { ...cardPage(crossings(road), q), meta: { related: relatedOf(road) } };
    // the A7 holds what prod 0.11.7's browser fixture held for it (the world #1180 AC 5's eight screens were set and met
    // on): no town along it, no speed-camera site, no border crossing; the other roads keep the contract's examples
    if (mw[2] === "places" && road === "A7") return cardPage([], q);
    // a quiet road (the A61 of the quiet-line shot, as prod 0.11.7's fixture held it) has nothing along it either: no town,
    // and every part its along answer is asked for read and empty, never the contract example's A101 rows
    if (quietRoad(road) && mw[2] === "places") return cardPage([], q);
    if (quietRoad(road) && mw[2] === "along") return { merge: true, data: QUIET_ALONG };
    // nor a weather warning: a road with one is not said to have nothing reported
    if (quietRoad(road) && mw[2] === "weather") return { merge: true, data: { warnings: [] } };
    if (mw[2] === "places" && motorwayPlaces(road) !== undefined) return { data: motorwayPlaces(road), meta: { ...NO_NOTES, ...readNow(), attribution: attributionOf({ sources: ["bkg_gvisys"] }) } };
    if (mw[2] === "speed-cameras" && road === "A7") return { merge: true, data: { official: [], officialTotal: 0, osm: [], osmTotal: 0 } };
    // the along answer's webcams part, as the API answers it for a road through Hamburg (the A7): the contract's own
    // example cameras, credited to Hamburg's camera list beside the parts the mock's first example credits
    if (mw[2] === "along" && road === "A7") {
      const base = exampleOf<{ data: unknown; meta: { attribution: readonly { family: string }[] } }>("listMotorwayAlong");
      const cams = exampleOf<{ data: { webcams: unknown }; meta: { attribution: readonly { family: string }[] } }>("listMotorwayAlong", "example");
      const borders = exampleOf<{ data: { borders: { items: readonly { sourceFamily: string }[] } } }>("listMotorwayAlong").data.borders.items.map((b) => b.sourceFamily);
      const rows = [...base.meta.attribution, ...cams.meta.attribution].filter((a) => !borders.includes(a.family));
      const attribution = rows.filter((a, k) => rows.findIndex((b) => b.family === a.family) === k);
      return { merge: true, data: { webcams: cams.data.webcams, borders: { outcome: "ok", items: [], borderLand: false } }, meta: { attribution } };
    }
    // the road's parking sites and chargers, so the around answer can name them by id (#901); none for a road with no chain
    // a filtered read stays the mock's: the world models no filter
    const filtered = ["operator", "power_bands", "connector", "only_available", "conditions", "accept_terms", "free_min", "kind", "facilities"].some((k) => q.has(k));
    if (mw[2] === "parking-options" && road !== "A34" && !filtered) {
      const data = motorwayParking(road);
      // OpenStreetMap is credited when a site names something it maps nearby (#891, as on the place read)
      const near = data.some((r) => ((r as { nearbyAmenities: readonly unknown[] }).nearbyAmenities ?? []).length > 0);
      return { data, meta: { ...NO_NOTES, ...readNow(), attribution: attributionOf([data, ...(near ? [{ sourceFamily: "osm" }] : [])]) } };
    }
    if (mw[2] === "charging" && road !== "A34" && !filtered) {
      const data = { road, sites: motorwayCharging(road) };
      return { data, meta: { ...NO_NOTES, ...readNow(), attribution: attributionOf(data) } };
    }
    if (mw[2] === "around") {
      const data = motorwayAround(road, q, frameOf);
      // the contract's example credits the Autobahn GmbH's reports and the BASt LCL's line; the API adds the towns'
      // family when the frame holds a town (`aroundContext`: the town layer's families, only with a town drawn)
      const towns = (data as { map?: { context?: { towns?: readonly unknown[] } } } | undefined)?.map?.context?.towns ?? [];
      return data === undefined ? undefined : { data, meta: { ...NO_NOTES, attribution: attributionOf({ sources: ["autobahn", "bast_lcl", ...(towns.length > 0 ? ["bkg_gvisys"] : [])] }) } };
    }
  }
  return undefined;
}

/** Every keyed request the world answers, for the contract test: its operation's path template and a request. */
export const WORLD_REQUESTS: readonly { readonly template: string; readonly url: string }[] = [
  ...Object.keys(CATALOGUES).map((k) => ({ template: "/v1/catalogue/{kind}", url: `/v1/catalogue/${k}?limit=50000` })),
  { template: "/v1/motorways", url: "/v1/motorways" },
  { template: "/v1/roads/{road}/facts", url: "/v1/roads/B51/facts" },
  { template: "/v1/roads/{road}/facts", url: "/v1/roads/L249/facts?state=05" },
  { template: "/v1/map/layers/motorways", url: "/v1/map/layers/motorways" },
  { template: "/v1/map/layers/rail-stations", url: "/v1/map/layers/rail-stations" },
  ...MOTORWAY_REGISTER.flatMap((r) => [
    { template: "/v1/motorways", url: `/v1/motorways?road=${r}` },
    { template: "/v1/motorways/{road}/conditions", url: `/v1/motorways/${r}/conditions` },
    { template: "/v1/motorways/{road}/crossings", url: `/v1/motorways/${r}/crossings` },
    // the A34 has no chain in the fixture: its around is the mock's
    ...(r === "A34"
      ? []
      : [
          { template: "/v1/motorways/{road}/around", url: `/v1/motorways/${r}/around?at=52.55,9.45&radius_m=25000&how=browser` },
          { template: "/v1/motorways/{road}/parking-options", url: `/v1/motorways/${r}/parking-options` },
          { template: "/v1/motorways/{road}/charging", url: `/v1/motorways/${r}/charging` },
        ]),
  ]),
  ...STATION_REQUESTS,
  ...PLACE_REQUESTS,
  ...PLACES_REQUESTS,
  ...ENERGY_REQUESTS,
  ...CHARGING_REQUESTS,
  { template: "/v1/germany/now", url: "/v1/germany/now?needs=reports,punctuality,jams,station", only: "topics" },
  { template: "/v1/transit-disruptions", url: "/v1/transit-disruptions?area=05&limit=1", only: "punctuality" },
  { template: "/v1/states/{state}/road-conditions", url: "/v1/states/09/road-conditions?road_class=motorway&limit=1" },
  { template: "/v1/states/{state}/road-conditions", url: "/v1/states/de/road-conditions?kinds=closure&min_duration_h=24&limit=50" },
  { template: "/v1/motorways/{road}/along", url: "/v1/motorways/A61/along" },
  { template: "/v1/motorways/{road}/places", url: "/v1/motorways/A61/places" },
];
