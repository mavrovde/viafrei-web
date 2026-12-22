/**
 * The data steward's ruling of 2026-12-02 on recorded fixtures in a public repository, as code: what the recorder
 * (`api-snapshots-record.ts`) writes over or cuts before an answer of the production API becomes a file of
 * `test/fixtures/api-snapshots/`. Each rule names its reason, changes the answers (`apply`) and can say whether an
 * answer still breaks it (`breaches`): the recorder refuses to write a corpus with a breach, and
 * `test/api-snapshots-record.test.ts` holds that every rule is needed (without it, its own check finds the breach).
 * `test/fixtures-terms.test.ts` holds the committed files to the same terms with its own, separate checks.
 *
 * Pure: no clock, no network, no randomness. The same read gives the same corpus.
 */
import { createHash } from "node:crypto";

/** Strings by code unit: the same order on every machine, whatever its locale. */
export const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
type Obj = Record<string, unknown>;
export type RuleNote = { readonly rule: string; readonly operationId: string; readonly what: string };
export type Bodies = Readonly<Record<string, unknown>>;

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
/** Every object of a body, with the key it sits under (an array's items take the array's key). */
export function* objects(v: unknown, key = ""): Generator<{ o: Obj; key: string }> {
  if (Array.isArray(v)) for (const x of v) yield* objects(x, key);
  else if (isObj(v)) {
    yield { o: v, key };
    for (const [k, x] of Object.entries(v)) yield* objects(x, k);
  }
}
const familyOf = (o: Obj): string | undefined => {
  const f = o["sourceFamily"] ?? o["family"];
  return typeof f === "string" ? f : undefined;
};
/** An attribution or freshness line names a family too, and is no row. */
const isCreditLine = (o: Obj): boolean => "text" in o && "licence" in o;
const pad = (n: number, w: number): string => String(n).padStart(w, "0");
const cents = (x: number): number => Math.round(x * 100) / 100;

/** The numbers the synthetic ids are given, by the recorded id: the same row has the same id in every file. */
/** `person`: a private person's family key, and the pseudonymous key written in its place. */
export type Ids = { readonly fuel: Map<string, number>; readonly road: Map<string, number>; readonly person: Map<string, string> };
const numberOf = (m: Map<string, number>, id: string): number => {
  let n = m.get(id);
  if (n === undefined) {
    n = m.size + 1;
    m.set(id, n);
  }
  return n;
};
type Note = (what: string) => void;
export type Rule = {
  readonly id: string;
  readonly reason: string;
  /** Changes `body` (the recorder's own copy) in place. */
  readonly apply: (operationId: string, body: Obj, ids: Ids, note: Note) => void;
  /** What in these answers still breaks the rule: empty when it holds. */
  readonly breaches: (bodies: Bodies) => string[];
};

// ---- 1. Tankerkönig (MTS-K) -------------------------------------------------------------------------------------

const TK = /tankerk(?:oe|ö)nig/u;
export const fuelIdOf = (n: number): string => `00000000-0000-4000-8000-${pad(n, 12)}`;
const TK_ID = /^00000000-0000-4000-8000-\d{12}$/u;
/** A made-up price per fuel, in whole cents; station N adds N cents. */
const BASE_EUR: Readonly<Record<string, number>> = { diesel: 1.7, e10: 1.74, e5: 1.8 };
const baseOf = (fuel: unknown): number => BASE_EUR[String(fuel)] ?? 1.9;
const wholeCent = (x: unknown): boolean => typeof x !== "number" || Math.abs(x * 100 - Math.round(x * 100)) < 1e-6;

const fuelRows: Rule = {
  id: "fuel-rows-synthetic",
  reason: "Owner 2026-12-02: no recorded fuel datum in any repository (Tankerkönig, CC BY 4.0, prices are the provider's mass data). Every Tankerkönig row is written over: an invented id, name, brand, address and slug, a round point, made-up prices in whole cents; a Tankerkönig figure without a row (a cheapest or median price) is made up the same way. The frame, the field shapes, the times and the OpenStreetMap fuel rows stand.",
  apply: (_op, body, ids, note) => {
    let rows = 0;
    let figures = 0;
    for (const o of tankerkoenigObjects(body)) {
      if (typeof o["id"] === "string") {
        rows += 1;
        syntheticStation(o, numberOf(ids.fuel, o["id"]));
      }
      figures += syntheticFigures(o);
    }
    if (rows + figures > 0) note(`${rows} row(s) and ${figures} price figure(s) synthetic`);
  },
  breaches: (bodies) => {
    const bad: string[] = [];
    for (const [op, body] of Object.entries(bodies)) {
      for (const { o } of objects(body)) for (const k of Object.keys(o)) if (k.endsWith("Eur") && !wholeCent(o[k])) bad.push(`${op}: ${k} is no whole-cent figure`);
      for (const o of tankerkoenigObjects(body)) if ("id" in o) for (const what of stationBreaches(o)) bad.push(`${op}: a Tankerkönig row's ${what}`);
    }
    return bad;
  },
};

/** The objects of a body that name the Tankerkönig family and are no credit line. */
function* tankerkoenigObjects(body: unknown): Generator<Obj> {
  for (const { o } of objects(body)) if (TK.test(familyOf(o) ?? "") && !isCreditLine(o)) yield o;
}
const ADDRESS_KEYS = ["street", "place", "city", "postCode"] as const;
const roundPoint = (n: number, base: number): number => Math.round((base + n * 0.011) * 1000) / 1000;
/** Station `n` written over a Tankerkönig row: the fields the row has, never one it lacks. */
function syntheticStation(o: Obj, n: number): void {
  o["id"] = fuelIdOf(n);
  o["name"] = `Beispiel-Tankstelle ${n}`;
  if ("brand" in o) o["brand"] = "Beispiel";
  if ("slug" in o) o["slug"] = `beispiel-tankstelle-${n}`;
  if (isObj(o["address"])) o["address"] = { street: "Beispielweg", number: String(n), postcode: "50000", place: "Beispielstadt" };
  for (const k of ADDRESS_KEYS) if (typeof o[k] === "string") o[k] = k === "postCode" ? "50000" : "Beispielstadt";
  if (isObj(o["location"])) o["location"] = { ...o["location"], lat: roundPoint(n, 51.1), lon: roundPoint(n, 7.1) };
  const prices = Array.isArray(o["prices"]) ? (o["prices"] as unknown[]) : [];
  for (const pr of prices) if (isObj(pr) && typeof pr["priceEur"] === "number") pr["priceEur"] = cents(baseOf(pr["fuel"]) + n * 0.01);
}
/** A Tankerkönig object's own price figures (`cheapestEur`, `medianEur`, …) made up; how many were. */
function syntheticFigures(o: Obj): number {
  const keys = Object.keys(o).filter((k) => k.endsWith("Eur") && typeof o[k] === "number");
  for (const k of keys) o[k] = cents(baseOf(o["fuel"]) + (k === "cheapestEur" ? 0.01 : 0.05));
  return keys.length;
}
const isRound = (x: unknown): boolean => typeof x === "number" && Math.abs(x * 1000 - Math.round(x * 1000)) < 1e-6;
/** The fields of a Tankerkönig row that are not synthetic. */
function stationBreaches(o: Obj): string[] {
  const bad: string[] = [];
  if (typeof o["id"] !== "string" || !TK_ID.test(o["id"])) bad.push("id");
  if (typeof o["name"] !== "string" || !/^Beispiel-Tankstelle \d+$/u.test(o["name"])) bad.push("name");
  if ("brand" in o && o["brand"] !== "Beispiel") bad.push("brand");
  if ("slug" in o && !(typeof o["slug"] === "string" && o["slug"].startsWith("beispiel-"))) bad.push("slug");
  for (const k of ["address", ...ADDRESS_KEYS]) if (o[k] !== null && o[k] !== undefined && !/Beispiel|^"50000"$/u.test(JSON.stringify(o[k]))) bad.push(k);
  const point = o["location"];
  if (isObj(point) && !(isRound(point["lat"]) && isRound(point["lon"]))) bad.push("point");
  return bad;
}

// ---- 2. The restricted road classes -----------------------------------------------------------------------------

/** The Autobahn GmbH open API, and the classes ald_14d, roadworks_akd and routing_bab. */
export const RESTRICTED = /^(?:autobahn|ald_14d|roadworks_akd|routing_bab)$/u;
const SYNTHETIC_WORDS = /Beispiel|Muster|Synthetisch/u;
/** A value that is no provider text: an enumerated value, a DATEX code, a road, a time, a number or a list of coordinates. */
const STANDS = [/^[a-z_]+$/u, /^[A-Z_]+$/u, /^[a-z]+(?:[A-Z][a-z]*)+$/u, /^[ABL]\d+[a-z]?$/u, /^\d{4}-\d{2}-\d{2}(?:T|$)/u, /^[\d.,+\s-]+$/u];
const stands = (v: string): boolean => v === "" || STANDS.some((r) => r.test(v));
/** Keys of a restricted row whose value is ViaFrei's own (a family, a language, a Land code), never the provider's words. */
const OWN_KEYS = new Set(["sourceFamily", "family", "textLanguage", "state", "road", "roadType"]);
/** A subtree that is ViaFrei's own: the gazetteer town of the row's point (the point stands under the ruling). */
const OWN_SUBTREES = new Set(["town"]);
const ID_KEYS = new Set(["id", "siteIds", "eventKey"]);
export const roadIdOf = (n: number): string => `beispiel-${pad(n, 3)}`;
const RESTRICTED_ID = /^(?:[\w:/#-]+[:#])?beispiel-\d{3}$/u;

/** The restricted rows of a body: a row of a restricted family, and the motorway's live events (which name no family). */
function* restrictedRows(operationId: string, body: unknown): Generator<{ o: Obj; family: string }> {
  for (const { o, key } of objects(body)) {
    const f = familyOf(o);
    const row = "id" in o || "headline" in o || "title" in o;
    if (f !== undefined && RESTRICTED.test(f) && row && !isCreditLine(o)) yield { o, family: f };
    else if (f === undefined && key === "events" && operationId === "getMotorwayConditions") yield { o, family: "events" };
  }
}
const bareOf = (id: string, family: string): string => (id.startsWith(`${family}:`) ? id.slice(family.length + 1) : id);
function syntheticId(v: string, family: string, ids: Ids): string {
  const bare = bareOf(v, family);
  const known = [...ids.road.keys()].sort((a, b) => b.length - a.length).find((k) => bare === k || v.includes(k));
  if (known !== undefined) return v.replace(known, roadIdOf(ids.road.get(known) ?? 0));
  return v.replace(bare, roadIdOf(numberOf(ids.road, bare)));
}
const syntheticText = (key: string, road: string, n: number): string => {
  const r = road === "" ? "" : `${road} `;
  if (key === "headline") return `${r}Beispielmeldung ${n}`;
  if (key === "title" || key === "name") return `${r}Beispielbaustelle ${n}`;
  if (key === "subtitle") return "Beispielstadt -> Musterstadt";
  if (key === "description" || key === "text") return `Synthetischer Beispieltext ${n}.`;
  return `Beispiel ${n}`;
};

const restrictedText: Rule = {
  id: "restricted-road-text-synthetic",
  reason: "Ruling 2026-12-02: the Autobahn GmbH open API (family autobahn, and the motorway's live events) and the classes ald_14d, roadworks_akd and routing_bab may not be republished as recorded. Every word of such a row is written over (headlines, descriptions, subtitles, titles, names, places, junctions, direction words) and its ids become beispiel-NNN, the same id in every file; the counts, kinds, severities, roads, points, times and a DATEX code stand, and so does the gazetteer town of the row's point.",
  apply: (op, body, ids, note) => {
    let rows = 0;
    for (const { o, family } of restrictedRows(op, body)) {
      rows += 1;
      const fam = family === "events" ? "autobahn" : family;
      const own = typeof o["id"] === "string" ? o["id"] : JSON.stringify(o).slice(0, 200);
      const n = numberOf(ids.road, bareOf(own, fam));
      const road = typeof o["road"] === "string" ? o["road"] : "";
      const over = (v: unknown, key: string): unknown => {
        if (Array.isArray(v)) return v.map((x) => over(x, key));
        if (isObj(v)) {
          if (OWN_SUBTREES.has(key)) return v;
          for (const [k, x] of Object.entries(v)) v[k] = over(x, k);
          return v;
        }
        if (typeof v !== "string") return v;
        if (ID_KEYS.has(key)) return syntheticId(v, fam, ids);
        return OWN_KEYS.has(key) || stands(v) ? v : syntheticText(key, road, n);
      };
      for (const [k, x] of Object.entries(o)) o[k] = over(x, k);
    }
    if (rows > 0) note(`${rows} row(s): words and ids synthetic`);
  },
  breaches: (bodies) => {
    const bad: string[] = [];
    for (const [op, body] of Object.entries(bodies))
      for (const { o, family } of restrictedRows(op, body)) for (const what of recordedIn(o, "")) bad.push(`${op}: a ${family} row's ${what}`);
    return bad;
  },
};

/** What a restricted row still holds as recorded: under `key`, a string that is a recorded id or recorded words. */
function recordedString(v: string, key: string): string[] {
  if (ID_KEYS.has(key)) return RESTRICTED_ID.test(v) ? [] : [`${key} is a recorded id`];
  return OWN_KEYS.has(key) || stands(v) || SYNTHETIC_WORDS.test(v) ? [] : [`${key} holds recorded words`];
}
function recordedIn(v: unknown, key: string): string[] {
  if (typeof v === "string") return recordedString(v, key);
  if (Array.isArray(v)) return v.flatMap((x) => recordedIn(x, key));
  if (!isObj(v) || OWN_SUBTREES.has(key)) return [];
  return Object.entries(v).flatMap(([k, x]) => recordedIn(x, k));
}

// ---- 3. Departures ----------------------------------------------------------------------------------------------

/** The fixed pattern of delays, in minutes, a board's rows with a forecast are given in turn. */
export const DELAYS = [0, 6, 2, 1, 7, 3] as const;
const isoSecond = (ms: number): string => new Date(ms).toISOString().replace(/\.\d{3}Z$/u, "Z");
function* departureLists(body: unknown): Generator<Obj[]> {
  for (const { o } of objects(body)) for (const [k, list] of Object.entries(o)) if (k === "departures" && Array.isArray(list)) yield list.filter(isObj);
}

const departuresLive: Rule = {
  id: "departures-live-synthetic",
  reason: "Ruling 2026-12-02: a departure's live state (DB Timetables, the GTFS-RT and SIRI feeds) is not kept as recorded. Every row with a forecast gets its delay from the fixed pattern 0, 6, 2, 1, 7, 3 minutes and its expected time from the planned time plus that delay; a row without a forecast has no expected time; as many rows are cancelled as were recorded, the last of the board. The timetable fields stand.",
  apply: (_op, body, _ids, note) => {
    let rows = 0;
    for (const list of departureLists(body)) {
      let i = 0;
      const cancelled = list.filter((d) => d["cancelled"] === true).length;
      list.forEach((d, at) => {
        rows += 1;
        if ("cancelled" in d) d["cancelled"] = at >= list.length - cancelled;
        if (d["delayMin"] === null || d["delayMin"] === undefined) {
          if ("expectedAt" in d) d["expectedAt"] = null;
          return;
        }
        const delay = DELAYS[i % DELAYS.length] ?? 0;
        i += 1;
        d["delayMin"] = delay;
        d["expectedAt"] = isoSecond(Date.parse(String(d["plannedAt"])) + delay * 60_000);
      });
    }
    if (rows > 0) note(`${rows} departure(s): delay, expected time and cancellation synthetic`);
  },
  breaches: (bodies) => {
    const bad: string[] = [];
    for (const [op, body] of Object.entries(bodies)) for (const list of departureLists(body)) for (const what of boardBreaches(list)) bad.push(`${op}: ${what}`);
    return bad;
  },
};

const absent = (v: unknown): boolean => v === null || v === undefined;
const timeOf = (v: unknown): number => (typeof v === "string" ? Date.parse(v) : Number.NaN);
/** What one board's rows still hold as recorded. */
function boardBreaches(list: readonly Obj[]): string[] {
  const bad: string[] = [];
  let i = 0;
  for (const d of list) {
    const delay = d["delayMin"];
    if (absent(delay)) {
      if (!absent(d["expectedAt"])) bad.push("an expected time without a delay");
      continue;
    }
    if (delay !== DELAYS[i % DELAYS.length]) bad.push("a delay off the pattern");
    i += 1;
    if (timeOf(d["expectedAt"]) !== timeOf(d["plannedAt"]) + Number(delay) * 60_000) bad.push("an expected time that is not planned plus delay");
  }
  return bad;
}

// ---- 4. Area punctuality ----------------------------------------------------------------------------------------

/** Ten of Nordrhein-Westfalen's kreisfreie Städte: the cities the corpus keeps since 2026-12-02. */
export const PUNCTUALITY_CITIES: readonly string[] = ["05111", "05112", "05113", "05114", "05116", "05122", "05124", "05314", "05315", "05913"];
const punctualityKept = (r: unknown): boolean => isObj(r) && (r["code"] === "de" || PUNCTUALITY_CITIES.includes(String(r["code"])));

const punctualityTrim: Rule = {
  id: "punctuality-national-and-ten-cities",
  reason: "Ruling 2026-12-02: of the area punctuality (derived from the regional GTFS-RT feeds) the corpus keeps the national row and at most ten cities; the Länder and every other area are cut.",
  apply: (op, body, _ids, note) => {
    const data = body["data"];
    if (op !== "getNationalSummary" || !isObj(data) || !Array.isArray(data["punctuality"])) return;
    const all = data["punctuality"] as unknown[];
    data["punctuality"] = all.filter(punctualityKept);
    note(`data.punctuality: ${(data["punctuality"] as unknown[]).length} of ${all.length} rows kept`);
  },
  breaches: (bodies) => {
    const data = (bodies["getNationalSummary"] as Obj | undefined)?.["data"];
    const rows = isObj(data) && Array.isArray(data["punctuality"]) ? (data["punctuality"] as unknown[]) : [];
    return rows.every(punctualityKept) && rows.length <= PUNCTUALITY_CITIES.length + 1 ? [] : ["getNationalSummary: data.punctuality holds more than the national row and the ten cities"];
  },
};

// ---- 5. OpenStreetMap -------------------------------------------------------------------------------------------

/** The most OpenStreetMap features the whole corpus may hold: under the ODbL's "insubstantial" guide of 100. */
export const OSM_MAX_FEATURES = 99;
const AMENITIES_KEPT = 1;
const CAR_PARKS_KEPT = 5;
const isOsm = (f: string | undefined): boolean => f !== undefined && /^osm(?:_|$)/u.test(f);
/** The OpenStreetMap features of a body: a row with a point that names an osm family, sits under one, or in an OpenStreetMap list. */
export function osmFeatures(body: unknown): number {
  let n = 0;
  const walk = (v: unknown, key: string, inherited: boolean): void => {
    if (Array.isArray(v)) {
      for (const x of v) walk(x, key, inherited);
      return;
    }
    if (!isObj(v)) return;
    const f = familyOf(v);
    const osm = isOsm(f) || (f === undefined && (inherited || "osmDataAsOf" in v || key.startsWith("osm") || key === "nearbyAmenities"));
    if (osm && isObj(v["location"]) && typeof v["location"]["lat"] === "number") n += 1;
    for (const [k, x] of Object.entries(v)) walk(x, k, f === undefined ? inherited : isOsm(f));
  };
  walk(body, "", false);
  return n;
}

const osmTrim: Rule = {
  id: "osm-under-100-features",
  reason: `Ruling 2026-12-02: the corpus holds fewer than 100 OpenStreetMap features in all, so it stays an insubstantial extract under the ODbL (the NOTICE still credits OpenStreetMap). Cut: the amenities near a car park to the first ${AMENITIES_KEPT} of each, the OpenStreetMap car parks around a point to the first ${CAR_PARKS_KEPT}.`,
  apply: (_op, body, _ids, note) => {
    let cut = 0;
    for (const { o } of objects(body)) {
      for (const [k, keep] of [["nearbyAmenities", AMENITIES_KEPT], ["osmCarParks", CAR_PARKS_KEPT]] as const) {
        const list = o[k];
        if (!Array.isArray(list) || list.length <= keep) continue;
        cut += list.length - keep;
        o[k] = list.slice(0, keep);
      }
    }
    if (cut > 0) note(`${cut} OpenStreetMap feature(s) cut`);
  },
  breaches: (bodies) => {
    const n = Object.values(bodies).reduce<number>((a, b) => a + osmFeatures(b), 0);
    return n <= OSM_MAX_FEATURES ? [] : [`the corpus holds ${n} OpenStreetMap features, more than ${OSM_MAX_FEATURES}`];
  },
};

// ---- 6. Lorry parking occupancy ---------------------------------------------------------------------------------

const lorryOccupancy: Rule = {
  id: "no-lorry-parking-occupancy",
  reason: "The Toll Collect SID terms (and the owner's decision 11 of 2026-12-01): lorry-parking occupancy is shown only after a person accepts the terms, and is never recorded. The recorder asks without accepting; should an answer carry such a figure all the same, it is removed. The Bosch parking families' own occupancy stands.",
  apply: (op, body, _ids, note) => {
    let cut = 0;
    for (const { o } of objects(body)) {
      const f = familyOf(o) ?? "";
      if (!("occupancy" in o) || o["occupancy"] === null) continue;
      if ((op === "listMotorwayParking" || /truckpark|lorry/u.test(f)) && !f.startsWith("park_bosch")) {
        o["occupancy"] = null;
        cut += 1;
      }
    }
    if (cut > 0) note(`${cut} occupancy figure(s) removed`);
  },
  breaches: (bodies) => {
    const bad: string[] = [];
    for (const [op, body] of Object.entries(bodies))
      for (const { o } of objects(body)) {
        const f = familyOf(o) ?? "";
        if (/truckpark_occ/u.test(f)) bad.push(`${op}: the family ${f}`);
        if ("occupancy" in o && o["occupancy"] !== null && (op === "listMotorwayParking" || /truckpark|lorry/u.test(f)) && !f.startsWith("park_bosch")) bad.push(`${op}: a lorry-parking occupancy figure`);
      }
    return bad;
  },
};

// ---- 7. Nothing personal, no credential ---------------------------------------------------------------------------

/** An at sign between a name character and a host with a dot: one step per character, nothing to backtrack over. */
const EMAIL = /[\w+-]@[a-z\d-]+\.[a-z]/iu;
const IPV4 = /(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])/u;
const CREDENTIAL = /bearer\s+\S|authorization|api[_-]?key\s*[=:]/iu;

const noContact: Rule = {
  id: "no-contact-data-no-credential",
  reason: "A public repository: no e-mail address, no IP address and no credential in a recorded file. The API's answers carry none today; an answer that does is refused, not edited.",
  apply: () => undefined,
  breaches: (bodies) => {
    const bad: string[] = [];
    for (const [op, body] of Object.entries(bodies)) {
      const text = JSON.stringify(body);
      if (EMAIL.test(text)) bad.push(`${op}: an e-mail address`);
      if (IPV4.test(text)) bad.push(`${op}: an IP address`);
      if (CREDENTIAL.test(text)) bad.push(`${op}: a credential`);
    }
    return bad;
  },
};

// ---- 8. A private person's family key ---------------------------------------------------------------------------

/** How the register names a publisher who is a private person (an AFIR feed's operator without a company). */
const PRIVATE_PERSON = /\bPrivatperson\b/u;
const FEED_SUFFIX = /_(?:stat|dyn)$/u;
export const PSEUDONYM = /^afir_privatperson_\d+(?:_stat|_dyn)?$/u;
const isPrivateRow = (o: Obj): boolean => typeof o["publisher"] === "string" && PRIVATE_PERSON.test(o["publisher"]) && familyOf(o) !== undefined;

/** JSON with sorted keys: the same value is the same text. */
const canonical = (v: unknown): string => {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (!isObj(v)) return JSON.stringify(v ?? null);
  return `{${Object.keys(v).sort(byCodeUnit).map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(",")}}`;
};
const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex");

/**
 * The pseudonymous key of every family whose publisher is a private person: `afir_privatperson_N` with the feed's own
 * `_stat` or `_dyn` (a person's two feeds share their N). N does not follow the recorded keys' alphabet, which would
 * say something of the names: the persons are ordered by a hash of what their rows hold besides the key, and two
 * persons whose rows are alike by a hash of the key, which is never written.
 */
export function privateFamilies(bodies: Bodies): Map<string, string> {
  const content = new Map<string, string[]>();
  const keys = new Set<string>();
  for (const body of Object.values(bodies))
    for (const { o } of objects(body)) {
      if (!isPrivateRow(o)) continue;
      const key = familyOf(o) ?? "";
      keys.add(key);
      const base = key.replace(FEED_SUFFIX, "");
      const rest = Object.fromEntries(Object.entries(o).filter(([k]) => k !== "family" && k !== "sourceFamily"));
      content.set(base, [...(content.get(base) ?? []), `${FEED_SUFFIX.exec(key)?.[0] ?? ""}${canonical(rest)}`]);
    }
  const rank = (base: string): string => `${sha256((content.get(base) ?? []).sort(byCodeUnit).join("\n"))}${sha256(base)}`;
  const ranks = new Map([...content.keys()].map((base) => [base, rank(base)]));
  const bases = [...ranks.keys()].sort((x, y) => byCodeUnit(ranks.get(x) ?? "", ranks.get(y) ?? ""));
  const out = new Map<string, string>();
  for (const k of [...keys].sort(byCodeUnit)) out.set(k, `afir_privatperson_${bases.indexOf(k.replace(FEED_SUFFIX, "")) + 1}${FEED_SUFFIX.exec(k)?.[0] ?? ""}`);
  return out;
}

/** Every spelling one recorded key is looked for in: whole and without its feed suffix, plain and URL-encoded. */
function spellingsOf(key: string): string[] {
  const plain = [key, key.replace(FEED_SUFFIX, "")].filter((k) => k !== "");
  const encoded = plain.map((k) => encodeURIComponent(k));
  return [...new Set([...plain, ...encoded, ...encoded.map((k) => k.replace(/%[0-9A-F]{2}/gu, (hex) => hex.toLowerCase()))])];
}
/**
 * The recorded keys of private persons' families that a text to be written still holds: none may, and neither may
 * a key without its `_stat` / `_dyn` suffix (a link or a sentence names the family that way), plain or URL-encoded.
 * `keys` are read from the raw answers at run time and are never written anywhere.
 */
export function privateKeysLeft(texts: Readonly<Record<string, string>>, keys: Iterable<string>): string[] {
  const all = [...new Set([...keys].flatMap(spellingsOf))];
  return Object.entries(texts).filter(([, text]) => all.some((k) => text.includes(k))).map(([file]) => file);
}
const isPseudonymous = (x: unknown): x is Obj => isObj(x) && PSEUDONYM.test(familyOf(x) ?? "");
/**
 * A list with its pseudonymous rows put where their new key sorts among the others (before the first row whose family
 * comes after it, else last): left where the recorded key had sorted, a row's place would still hint at the name.
 */
function placed(list: unknown[]): unknown[] {
  const moved = list.filter(isPseudonymous).sort((a, b) => byCodeUnit(familyOf(a) ?? "", familyOf(b) ?? ""));
  if (moved.length === 0) return list;
  const out = list.filter((x) => !isPseudonymous(x));
  for (const row of moved) {
    const key = familyOf(row) ?? "";
    const at = out.findIndex((x) => isObj(x) && byCodeUnit(familyOf(x) ?? "", key) > 0);
    out.splice(at === -1 ? out.length : at, 0, row);
  }
  return out;
}
/** A value with every private key in it swapped for its pseudonym: a string, an object's keys, and all below. */
function pseudonymous(v: unknown, swap: (s: string) => string): unknown {
  if (typeof v === "string") return swap(v);
  if (Array.isArray(v)) return placed(v.map((x) => pseudonymous(x, swap)));
  if (!isObj(v)) return v;
  for (const [k, x] of Object.entries(v)) {
    delete v[k];
    v[swap(k)] = pseudonymous(x, swap);
  }
  return v;
}
const swapKeys = (pairs: ReadonlyMap<string, string>): ((s: string) => string) => {
  const longestFirst = [...pairs].sort((a, b) => b[0].length - a[0].length);
  return (s) => longestFirst.reduce((acc, [from, to]) => acc.replaceAll(from, to), s);
};

const privatePerson: Rule = {
  id: "private-person-family-pseudonymous",
  reason: "Steward rule P1 and the owner's rule for public repositories: a private person's name never appears on a public surface. A family whose publisher the register gives as a private person carries that person's name in its key; the key is written over with a pseudonymous one (afir_privatperson_N, with the feed's _stat or _dyn) wherever it occurs: a row, a credit or freshness line, an id, an object key, a request. The family is found by its publisher value, never by a list of names.",
  apply: (_op, body, ids, note) => {
    if (ids.person.size === 0) return;
    const before = JSON.stringify(body);
    pseudonymous(body, swapKeys(ids.person));
    if (JSON.stringify(body) !== before) note(`${ids.person.size} private person family key(s) pseudonymous`);
  },
  breaches: (bodies) => {
    const bad: string[] = [];
    for (const [op, body] of Object.entries(bodies)) for (const { o } of objects(body)) if (isPrivateRow(o) && !PSEUDONYM.test(familyOf(o) ?? "")) bad.push(`${op}: a private person's family keeps its recorded key`);
    return bad;
  },
};

export const RULES: readonly Rule[] = [fuelRows, restrictedText, departuresLive, punctualityTrim, osmTrim, lorryOccupancy, noContact, privatePerson];

/**
 * The answers under the rules (all, or all but `without`, which only a test passes): deep copies, the rules applied
 * operation by operation in the operations' name order, then every recorded id a rule replaced taken out of the
 * answers' links and of the requests (`getFuelStation` and `getRoadSituation` are asked by a recorded id).
 */
export function applyRules(bodies: Bodies, requests: Readonly<Record<string, string>>, without?: string): { bodies: Record<string, unknown>; requests: Record<string, string>; notes: RuleNote[] } {
  const notes: RuleNote[] = [];
  const out: Record<string, unknown> = {};
  const ops = Object.keys(bodies).sort(byCodeUnit);
  for (const op of ops) out[op] = structuredClone(bodies[op]);
  const ids: Ids = { fuel: new Map(), road: new Map(), person: without === privatePerson.id ? new Map() : privateFamilies(out) };
  for (const rule of RULES.filter((r) => r.id !== without)) {
    for (const op of ops) {
      const body = out[op];
      if (isObj(body)) rule.apply(op, body, ids, (what) => notes.push({ rule: rule.id, operationId: op, what }));
    }
  }
  const swap = swapOf(ids);
  const reqs: Record<string, string> = {};
  for (const op of ops) {
    reqs[op] = swap(requests[op] ?? "");
    swapLinks(out[op], swap);
  }
  return { bodies: out, requests: reqs, notes };
}

/** A string with every recorded id a rule replaced swapped for its synthetic one, plain or URL-encoded, the longest id first. */
function swapOf(ids: Ids): (s: string) => string {
  const swaps: [string, string][] = [...ids.person, ...[...ids.fuel].map(([k, n]): [string, string] => [k, fuelIdOf(n)]), ...[...ids.road].map(([k, n]): [string, string] => [k, roadIdOf(n)])].sort((a, b) => b[0].length - a[0].length);
  return (s) => swaps.reduce((acc, [from, to]) => acc.replaceAll(from, to).replaceAll(encodeURIComponent(from), to), s);
}
function swapLinks(body: unknown, swap: (s: string) => string): void {
  const links = isObj(body) ? body["links"] : undefined;
  if (!isObj(links)) return;
  for (const [k, v] of Object.entries(links)) if (typeof v === "string") links[k] = swap(v);
}

/** Every breach of every rule in these answers. */
export const breachesOf = (bodies: Bodies): string[] => RULES.flatMap((r) => r.breaches(bodies).map((b) => `${r.id}: ${b}`));

const ODBL = "OpenStreetMap data (the families osm and osm_*): © OpenStreetMap contributors, available under the Open Database Licence (ODbL) 1.0, https://www.openstreetmap.org/copyright. Any rights in individual contents of the database are licensed under the Database Contents Licence. The OpenStreetMap rows in these files are extracted from that database and remain under the ODbL.";
const BY_SA = "These files are adaptations licensed CC BY-SA 4.0 (Adapter's License). They are not under the repository licence.";

/** The answers recorded later than the corpus around them, each with its day, as the NOTICE says it. */
export const laterOf = (later: Readonly<Record<string, string>>): string => {
  const ids = Object.keys(later).sort(byCodeUnit);
  return ids.length === 0 ? "" : `, and recorded again later: ${ids.map((id) => `${id} on ${later[id] ?? ""}`).join(", ")}`;
};

/** The NOTICE of a corpus recorded on `date` (`later`: the answers recorded again since, by operation, with their day): the terms, then one line per source family and attribution text of the answers. */
export function noticeOf(bodies: Bodies, date: string, later: Readonly<Record<string, string>> = {}): string {
  const lines = new Map<string, Set<string>>();
  for (const body of Object.values(bodies)) {
    const meta = isObj(body) ? body["meta"] : undefined;
    for (const r of isObj(meta) && Array.isArray(meta["attribution"]) ? (meta["attribution"] as unknown[]) : []) {
      if (!isObj(r) || typeof r["family"] !== "string" || typeof r["text"] !== "string") continue;
      const set = lines.get(r["family"]) ?? new Set<string>();
      set.add(r["text"]);
      lines.set(r["family"], set);
    }
  }
  return [
    "NOTICE for test/fixtures/api-snapshots/",
    "",
    `These files are answers of the ViaFrei API, recorded on ${date}${laterOf(later)} (see RECORDED.json), with the rows RECORDED.json names made synthetic or cut.`,
    BY_SA,
    ODBL,
    "",
    "Sources, by source family (the union of the files' meta.attribution lines):",
    ...[...lines].sort(([a], [b]) => a.localeCompare(b, "en")).flatMap(([family, texts]) => [...texts].sort(byCodeUnit).map((t) => `${family}: ${t}`)),
    "",
  ].join("\n");
}
