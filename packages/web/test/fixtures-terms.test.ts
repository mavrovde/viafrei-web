/**
 * The recorded API answers (fixtures/api-snapshots/) sit in a public repository under the data steward's ruling of
 * 2026-12-02: their NOTICE carries every source's attribution line and the licence terms, every source family the
 * recordings name has its line, no truck-parking occupancy outside the Bosch parking families is kept, and the
 * OpenStreetMap features stay under 100 in all.
 */
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const DIR = new URL("./fixtures/api-snapshots/", import.meta.url);
const FILES = readdirSync(DIR)
  .filter((f) => f.endsWith(".json") && f !== "RECORDED.json")
  .sort();
type Json = unknown;
const BODIES: [string, Json][] = FILES.map((f) => [f, JSON.parse(readFileSync(new URL(f, DIR), "utf8")) as Json]);

/** The day of the recording, as RECORDED.json names it (the recorder writes both). */
const FRAME = JSON.parse(readFileSync(new URL("RECORDED.json", DIR), "utf8")) as { recordedAt: string; operations?: Record<string, { recordedAt: string }> };
const RECORDED_ON = FRAME.recordedAt.slice(0, 10);
/** The answers recorded again later, each with its day (RECORDED.json operations), as the NOTICE says them. */
const LATER = Object.entries(FRAME.operations ?? {})
  .sort(([a], [b]) => (a < b ? -1 : 1))
  .map(([id, f]) => `${id} on ${f.recordedAt.slice(0, 10)}`);
const RECORDED_LATER = LATER.length === 0 ? "" : `, and recorded again later: ${LATER.join(", ")}`;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
/** Every object of a body, with the key it sits under (an array's items take the array's key). */
function* objects(v: unknown, key = ""): Generator<{ o: Obj; key: string }> {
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

/** The union of the recordings' attribution lines, by family. */
const ATTRIBUTION = new Map<string, Set<string>>();
for (const [, body] of BODIES) {
  const meta = isObj(body) ? body["meta"] : undefined;
  const rows = isObj(meta) && Array.isArray(meta["attribution"]) ? (meta["attribution"] as unknown[]) : [];
  for (const r of rows) {
    if (!isObj(r) || typeof r["family"] !== "string" || typeof r["text"] !== "string") continue;
    const set = ATTRIBUTION.get(r["family"]) ?? new Set<string>();
    set.add(r["text"]);
    ATTRIBUTION.set(r["family"], set);
  }
}

const ODBL = "OpenStreetMap data (the families osm and osm_*): © OpenStreetMap contributors, available under the Open Database Licence (ODbL) 1.0, https://www.openstreetmap.org/copyright. Any rights in individual contents of the database are licensed under the Database Contents Licence. The OpenStreetMap rows in these files are extracted from that database and remain under the ODbL.";
const BY_SA = "These files are adaptations licensed CC BY-SA 4.0 (Adapter's License). They are not under the repository licence.";

/** The NOTICE as the recordings make it: the terms, then one line per family and attribution text, sorted. */
const notice = (): string =>
  [
    "NOTICE for test/fixtures/api-snapshots/",
    "",
    `These files are answers of the ViaFrei API, recorded on ${RECORDED_ON}${RECORDED_LATER} (see RECORDED.json), with the rows RECORDED.json names made synthetic or cut.`,
    BY_SA,
    ODBL,
    "",
    "Sources, by source family (the union of the files' meta.attribution lines):",
    ...[...ATTRIBUTION]
      .sort(([a], [b]) => a.localeCompare(b, "en"))
      .flatMap(([family, texts]) => [...texts].sort().map((t) => `${family}: ${t}`)),
    "",
  ].join("\n");

/** A Tankerkönig (MTS-K) row is synthetic: the invented id, name, brand and address, a round point, whole-cent prices. */
const TK_ID = /^00000000-0000-4000-8000-\d{12}$/u;
function tankerkoenigBreaches(bodies: readonly [string, Json][]): string[] {
  const bad: string[] = [];
  const round = (x: unknown) => typeof x === "number" && Math.abs(x * 1000 - Math.round(x * 1000)) < 1e-6;
  for (const [file, body] of bodies)
    for (const { o } of objects(body)) {
      if (!/tankerk(?:oe|ö)nig/u.test(familyOf(o) ?? "") || !("id" in o)) continue;
      const at = `${file} ${String(o["id"])}`;
      if (typeof o["id"] !== "string" || !TK_ID.test(o["id"])) bad.push(`${at}: id`);
      if (!/^Beispiel-Tankstelle \d+$/u.test(String(o["name"]))) bad.push(`${at}: name`);
      if ("brand" in o && o["brand"] !== "Beispiel") bad.push(`${at}: brand`);
      for (const k of ["address", "street", "place", "city", "postCode"])
        if (k in o && o[k] !== null && !/Beispiel|^50000$/u.test(JSON.stringify(o[k]))) bad.push(`${at}: ${k}`);
      const loc = o["location"];
      if (isObj(loc) && !(round(loc["lat"]) && round(loc["lon"]))) bad.push(`${at}: point`);
      for (const pr of Array.isArray(o["prices"]) ? (o["prices"] as unknown[]) : [])
        if (isObj(pr) && typeof pr["priceEur"] === "number" && Math.abs(pr["priceEur"] * 100 - Math.round(pr["priceEur"] * 100)) > 1e-6) bad.push(`${at}: price`);
    }
  return bad;
}

/** The restricted road classes: the Autobahn GmbH open API (family autobahn, and the motorway's live events, which name no
 * family), ald_14d, roadworks_akd and routing_bab. Their words are Beispiel/Muster/synthetic, a road name, an enumerated value or a DATEX code;
 * their ids beispiel-NNN. */
const RESTRICTED = /^(?:autobahn|ald_14d|roadworks_akd|routing_bab)$/u;
const TEXT_KEYS = ["headline", "description", "subtitle", "title", "name", "place", "places", "from", "to", "direction", "directionText", "location", "text"];
const SYNTHETIC_WORDS = /Beispiel|Muster|Synthetisch/u;
const DATEX_CODE = /^[a-z]+(?:[A-Z][a-z]*)+$/u;
const ROAD = /^[ABL]\d+[a-z]?$/u;
const TIME = /^\d{4}-\d{2}-\d{2}T/u;
/** An enumerated value, not words: "unknown", "both". */
const ENUM = /^[a-z_]+$/u;
const RESTRICTED_ID = /^(?:[\w:/-]+:)?beispiel-\d{3}$/u;
function restrictedBreaches(bodies: readonly [string, Json][]): { bad: string[]; rows: number } {
  const bad: string[] = [];
  let rows = 0;
  const words = (v: unknown): string[] => (typeof v === "string" ? [v] : Array.isArray(v) ? v.flatMap(words) : []);
  const visit = (file: string, o: Obj, family: string): void => {
    rows += 1;
    const at = `${file} ${family} ${JSON.stringify(o["id"] ?? "")}`;
    for (const k of ["id", "siteIds"])
      for (const id of words(o[k])) if (!RESTRICTED_ID.test(id)) bad.push(`${at}: ${k} ${id}`);
    for (const k of TEXT_KEYS)
      for (const w of words(o[k])) if (!(SYNTHETIC_WORDS.test(w) || DATEX_CODE.test(w) || ENUM.test(w) || ROAD.test(w) || TIME.test(w))) bad.push(`${at}: ${k} ${w}`);
  };
  for (const [file, body] of bodies)
    for (const { o, key } of objects(body)) {
      const f = familyOf(o);
      // a row, not an attribution or freshness line: it carries an id or a headline
      const row = "id" in o || "headline" in o || "title" in o;
      if (f !== undefined && RESTRICTED.test(f) && row && !("text" in o && "licence" in o)) visit(file, o, f);
      else if (f === undefined && key === "events" && file === "getMotorwayConditions.json") visit(file, o, "events");
    }
  return { bad, rows };
}

/** Every live field of a departure is synthetic: the delays in the fixed pattern, the expected time from the planned one. */
const DELAYS = [0, 6, 2, 1, 7, 3];
function departureBreaches(bodies: readonly [string, Json][]): { bad: string[]; rows: number } {
  const bad: string[] = [];
  let rows = 0;
  for (const [file, body] of bodies)
    for (const { o } of objects(body))
      for (const [k, list] of Object.entries(o)) {
        if (k !== "departures" || !Array.isArray(list)) continue;
        let i = 0;
        for (const d of list) {
          if (!isObj(d)) continue;
          rows += 1;
          const at = `${file} ${String(d["plannedAt"])}`;
          if (d["delayMin"] === null || d["delayMin"] === undefined) {
            if (d["expectedAt"] !== null && d["expectedAt"] !== undefined) bad.push(`${at}: an expected time without a delay`);
            continue;
          }
          if (d["delayMin"] !== DELAYS[i % DELAYS.length]) bad.push(`${at}: delay ${JSON.stringify(d["delayMin"])} off the pattern`);
          i += 1;
          const planned = Date.parse(String(d["plannedAt"]));
          if (Date.parse(String(d["expectedAt"])) !== planned + Number(d["delayMin"]) * 60_000) bad.push(`${at}: expected time not planned + delay`);
        }
      }
  return { bad, rows };
}

const clone = (v: Json): Json => JSON.parse(JSON.stringify(v)) as Json;
const bodyOf = (file: string): Json => clone(BODIES.find(([f]) => f === file)?.[1] ?? null);

describe("the recorded fixtures' terms", () => {
  it("keep every Tankerkönig row synthetic: the invented id, name, brand, a round point and whole-cent prices", () => {
    const n = BODIES.flatMap(([, b]) => [...objects(b)]).filter(({ o }) => familyOf(o) === "tankerkoenig" && "id" in o).length;
    expect(n).toBeGreaterThanOrEqual(9);
    expect(tankerkoenigBreaches(BODIES)).toEqual([]);
  });

  it("the Tankerkönig check can say no: a real-looking id, name and price are each caught (mutants, run inline)", () => {
    const fuel = bodyOf("listFuelOptions.json") as { data: Obj[] };
    const row = fuel.data[0] ?? {};
    Object.assign(row, { id: "51d4b5e1-a095-1aa0-e100-80009459e03a", name: "Aral Tankstelle", brand: "ARAL", location: { lat: 50.94127, lon: 6.95833 } });
    (row["prices"] as Obj[])[0] = { fuel: "diesel", priceEur: 1.719 };
    expect(tankerkoenigBreaches([["listFuelOptions.json", fuel]]).map((x) => x.split(": ")[1])).toEqual(["id", "name", "brand", "point", "price"]);
  });

  it("keep the restricted road classes' words synthetic, a road name or a DATEX code, and their ids beispiel-NNN", () => {
    const { bad, rows } = restrictedBreaches(BODIES);
    expect(rows).toBeGreaterThan(100);
    expect(bad).toEqual([]);
  });

  it("the road check can say no: a place name, a provider id and an event without synthetic words are caught (invented values, none recorded) (mutants, run inline)", () => {
    const m = bodyOf("getMotorwayConditions.json") as { data: { situations: Obj[]; motorway: { events: Obj[] } } };
    const sit = m.data.situations.find((x) => familyOf(x) === "autobahn") ?? {};
    sit["subtitle"] = "Altenfeld-Ost - Kleinheim/Oberdorf";
    const ev = m.data.motorway.events[0] ?? {};
    ev["id"] = "INRIX--vi-avl.2000-01-01_00-00-00-000_001.de0";
    ev["description"] = ["Zwischen Rotenbach und Kleinheim/Oberdorf Stau"];
    const { bad } = restrictedBreaches([["getMotorwayConditions.json", m]]);
    expect(bad.some((x) => x.includes("Altenfeld-Ost"))).toBe(true);
    expect(bad.some((x) => x.includes("INRIX"))).toBe(true);
    expect(bad.some((x) => x.includes("Rotenbach"))).toBe(true);
  });

  it("keep every departure's live fields synthetic: delays 0, 6, 2, 1, 7, 3 in turn, the expected time planned plus the delay", () => {
    const { bad, rows } = departureBreaches(BODIES);
    expect(rows).toBeGreaterThan(50);
    expect(bad).toEqual([]);
  });

  it("the departure check can say no: a recorded delay and a drifted expected time are caught (mutants, run inline)", () => {
    const b = bodyOf("getTrainBoard.json") as Json;
    const rows = [...objects(b)].flatMap(({ o }) => (Array.isArray(o["departures"]) ? (o["departures"] as Obj[]) : []));
    const live = rows.filter((d) => typeof d["delayMin"] === "number");
    const [a, c] = [live[1] ?? {}, live[2] ?? {}];
    a["delayMin"] = 4;
    c["expectedAt"] = "2026-12-01T19:30:00Z";
    expect(departureBreaches([["getTrainBoard.json", b]]).bad.map((x) => x.split(": ")[1])).toEqual(["delay 4 off the pattern", "expected time not planned + delay", "expected time not planned + delay"]);
  });

  it("carry a NOTICE made from the recordings' attribution lines, with the ODbL notice and the BY-SA marking", async () => {
    const text = notice();
    expect(text).toContain(BY_SA);
    expect(text).toContain("Open Database Licence");
    await expect(text).toMatchFileSnapshot("./fixtures/api-snapshots/NOTICE");
  });

  it("give every source family the recordings name an attribution line", () => {
    const named = new Set<string>();
    for (const [, body] of BODIES)
      for (const { o } of objects(body)) {
        const f = familyOf(o);
        if (f !== undefined) named.add(f);
        for (const k of ["sourceFamilies", "families"]) {
          const list = o[k];
          if (Array.isArray(list)) for (const x of list) if (typeof x === "string") named.add(x);
        }
      }
    expect(named.size).toBeGreaterThan(20);
    expect([...named].filter((f) => !ATTRIBUTION.has(f)).sort()).toEqual([]);
  });

  it("keep no truck-parking occupancy outside the Bosch parking families", () => {
    const bad: string[] = [];
    for (const [file, body] of BODIES)
      for (const { o } of objects(body)) {
        const f = familyOf(o);
        if (f !== undefined && /truckpark_occ/u.test(f)) bad.push(`${file}: family ${f}`);
        if (!("occupancy" in o) || o["occupancy"] === null) continue;
        const lorry = file === "listMotorwayParking.json" || /truckpark|lorry/u.test(f ?? "");
        if (lorry && !(f ?? "").startsWith("park_bosch")) bad.push(`${file}: occupancy of ${f ?? "a row without family"}`);
      }
    for (const [family] of ATTRIBUTION) if (/truckpark_occ/u.test(family)) bad.push(`attribution: ${family}`);
    expect(bad).toEqual([]);
  });

  it("keep under 100 OpenStreetMap features in all", () => {
    const isOsm = (f: string | undefined) => f !== undefined && /^osm(_|$)/u.test(f);
    const hasPoint = (o: Obj) => isObj(o["location"]) && typeof o["location"]["lat"] === "number";
    let n = 0;
    const walk = (v: unknown, key: string, inherited: boolean): void => {
      if (Array.isArray(v)) {
        for (const x of v) walk(x, key, inherited);
        return;
      }
      if (!isObj(v)) return;
      const f = familyOf(v);
      // a feature names its family, or sits under an OpenStreetMap family, or in an OpenStreetMap list
      const osm = isOsm(f) || (f === undefined && (inherited || "osmDataAsOf" in v || /^osm|nearbyAmenities/u.test(key)));
      if (osm && hasPoint(v)) n += 1;
      for (const [k, x] of Object.entries(v)) walk(x, k, f === undefined ? inherited : isOsm(f));
    };
    for (const [, body] of BODIES) walk(body, "", false);
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThan(100);
  });
});
