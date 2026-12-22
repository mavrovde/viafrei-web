/**
 * The motorway ends table (`src/blocks/motorway-ends.ts`, review of #297) against its source, the recorded BASt TMC
 * Location Code List points (LCL 22.0, Bundesanstalt für Straßenwesen, CC BY 4.0, `fixtures/lcl/lcl-points.tsv`):
 *   - the whole table is derived again here by the file's five rules from the recording: the same roads with the same
 *     ends, and the same roads left out;
 *   - the heads hold the limits with the ends in all 22 languages, the longest pair included;
 *   - no two of the 119 motorways share a title or a description, in any language.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HEAD_DESCRIPTION_MAX, HEAD_DESCRIPTION_MIN, HEAD_TITLE_MAX, motorwayHead } from "../src/blocks/heads.js";
import { MOTORWAY_ENDS } from "../src/blocks/motorway-ends.js";
import { LIVE_LANGS } from "../src/site/pages.js";

type Point = { readonly road: string; readonly lcd: string; readonly cls: string; readonly no: string; readonly name: string; readonly neg: string; readonly pos: string; readonly lat: number; readonly lon: number };

const POINTS: readonly Point[] = readFileSync(new URL("./fixtures/lcl/lcl-points.tsv", import.meta.url), "utf8")
  .split("\n")
  .filter((l) => l.trim() !== "" && !l.startsWith("#"))
  .map((l) => {
    const [road = "", lcd = "", tcd = "", stcd = "", no = "", name = "", neg = "", pos = "", lat = "", lon = ""] = l.split("\t");
    return { road, lcd, cls: `${tcd}.${stcd}`, no, name, neg, pos, lat: Number(lat), lon: Number(lon) };
  });
const ROADS = [...new Set(POINTS.map((p) => p.road))];

// the rules' figures, as `motorway-ends.ts` states them
const GAP_KM = 30;
const STUB_SHARE = 0.1;
const STEPS = 6;
const NOT_PLACE = /^(?:Anschluss|Ausbauende|Ende|Übergang)\b|\b[AB] ?\d|Bundesgrenze|Grenzwald|Flughafen|\bMesse(?:gelände|damm)?\b|[- ]\p{L}*hafen\b|Autobahnende|\b(?:Kreuz|Dreieck)\b|[- ]\p{L}*ring$|(?:straße|\p{L}str\.|damm|allee|weg|platz|promenade|chaussee|ufer|brücke|kreis)$/iu;
const SUFFIX = /(?:[- ](?:Nord|Süd|Ost|West|Mitte|Zentrum|Nordost|Nordwest|Südost|Südwest|Autobahn))+$/u;

function km(a: Point, b: Point): number {
  const r = (d: number): number => (d * Math.PI) / 180;
  const h = Math.sin((r(b.lat) - r(a.lat)) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin((r(b.lon) - r(a.lon)) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

/** Rule 1: the chains, from each point with no point before it. */
function chainsOf(road: string): Point[][] {
  const pts = new Map(POINTS.filter((p) => p.road === road).map((p) => [p.lcd, p] as const));
  return [...pts.values()]
    .filter((p) => p.neg === "" || !pts.has(p.neg))
    .map((s) => {
      const chain = [s];
      const seen = new Set([s.lcd]);
      for (let p = pts.get(s.pos); p !== undefined && !seen.has(p.lcd); p = pts.get(p.pos)) {
        chain.push(p);
        seen.add(p.lcd);
      }
      return chain;
    });
}

/** Rule 3: a point's place name, or null. */
function placeOf(p: Point): string | null {
  if (p.cls !== "1.3" && p.cls !== "3.14") return null;
  const n = p.name.trim();
  if (n === "" || NOT_PLACE.test(n)) return null;
  const bare = n.replace(SUFFIX, "").trim();
  return bare === "" ? null : bare;
}

type Derived = { readonly ends: readonly [string, string] } | { readonly out: "ring" | "parts" | "no place" | "one place" };

/** Rule 2: the longest chain with the chains joined within the gap; null when the rest holds too many points. */
function pathOf(road: string): Point[] | null {
  const pts = POINTS.filter((p) => p.road === road).length;
  const cs = chainsOf(road).sort((a, b) => b.length - a.length || (a[0]?.lcd ?? "").localeCompare(b[0]?.lcd ?? ""));
  let path = [...(cs[0] ?? [])];
  const rest = cs.slice(1);
  for (let joined = true; joined; ) {
    joined = false;
    for (const [i, c] of rest.entries()) {
      const head = c[0];
      const tail = c.at(-1);
      const pathEnd = path.at(-1);
      const pathStart = path[0];
      if (head === undefined || tail === undefined || pathEnd === undefined || pathStart === undefined) continue;
      if (km(pathEnd, head) <= GAP_KM) path = [...path, ...c];
      else if (km(tail, pathStart) <= GAP_KM) path = [...c, ...path];
      else continue;
      rest.splice(i, 1);
      joined = true;
      break;
    }
  }
  return rest.reduce((n, c) => n + c.length, 0) > STUB_SHARE * pts ? null : path;
}

/** The rules 1–5 over one road's recorded points. */
function derive(road: string): Derived {
  if (chainsOf(road).length === 0) return { out: "ring" };
  const path = pathOf(road);
  if (path === null) return { out: "parts" };
  const endOf = (seq: readonly Point[]): string | null => seq.slice(0, STEPS).map(placeOf).find((n) => n !== null) ?? null;
  let a = endOf(path);
  let b = endOf([...path].reverse());
  if (a === null || b === null) return { out: "no place" };
  if (a === b) return { out: "one place" };
  // rule 5: the lower junction number first
  const nums = path.flatMap((p) => (/^\d+/u.test(p.no) ? [Number.parseInt(p.no, 10)] : []));
  if (nums.length >= 2 && (nums.at(-1) ?? 0) < (nums[0] ?? 0)) [a, b] = [b, a];
  return { ends: [a, b] };
}

const DERIVED: Readonly<Record<string, readonly [string, string]>> = Object.fromEntries(
  ROADS.flatMap((r) => {
    const d = derive(r);
    return "ends" in d ? [[r, d.ends] as const] : [];
  }),
);

describe("the motorway ends table is derived from the recorded LCL points by its rules", () => {
  it("the recording holds every motorway (a fixture that yields none proves nothing)", () => {
    expect(ROADS).toHaveLength(119);
    expect(POINTS.length).toBe(4502);
  });
  it("the same roads with the same ends, and the same roads left out", () => {
    expect(MOTORWAY_ENDS).toEqual(DERIVED);
    expect(Object.keys(MOTORWAY_ENDS)).toHaveLength(87);
  });
  it("the A1 joins its two parts across the Eifel gap; the A4 and the A8 are in parts, the A10 is a ring, the A100 names streets", () => {
    expect(chainsOf("A1")).toHaveLength(2);
    expect(derive("A1")).toHaveProperty("ends");
    expect(derive("A4")).toEqual({ out: "parts" });
    expect(derive("A8")).toEqual({ out: "parts" });
    expect(derive("A10")).toEqual({ out: "ring" });
    expect(derive("A100")).toEqual({ out: "no place" });
  });
  it("the A1 ends at Heiligenhafen: a town whose name ends in hafen or ring is a place, a port or street ring after a hyphen or space is not", () => {
    expect(MOTORWAY_ENDS["A1"]).toEqual(["Heiligenhafen", "Saarbrücken-Von-der-Heydt"]);
    const at = (name: string): string | null => placeOf({ road: "A0", lcd: "0", cls: "1.3", no: "", name, neg: "", pos: "", lat: 0, lon: 0 });
    for (const town of ["Heiligenhafen-Ost", "Ludwigshafen-Nord", "Bremerhaven-Mitte", "Cuxhaven", "Wilhelmshaven", "Friedrichshafen", "Mehring", "Steinau a.d.Str.", "Messel"]) expect(at(town), town).not.toBeNull();
    for (const port of ["Dortmund-Hafen", "Bremen-Neustädter Hafen", "Frankfurt am Main-Westhafen", "Rostock-Überseehafen", "Düsseldorf-Flughafen", "Leipzig-Messegelände", "Düsseldorf-Messe/Arena", "Offenbach-Taunusring", "München-Frankfurter Ring", "Seestraße"]) expect(at(port), port).toBeNull();
  });
  it("a table that disagrees is caught (the check is no tautology)", () => {
    expect({ ...MOTORWAY_ENDS, A7: ["Flensburg", "Füssen"] }).not.toEqual(DERIVED);
    expect({ ...MOTORWAY_ENDS, A4: ["Aachen", "Görlitz"] }).not.toEqual(DERIVED);
  });
});

describe("the heads with the ends", () => {
  for (const lang of LIVE_LANGS) {
    it(`${lang}: within the limits for every road, the longest pair included; no two of the 119 motorways share a title or a description`, () => {
      const heads = ROADS.map((r) => motorwayHead(lang, r));
      for (const h of heads) {
        expect(h.title.length, h.title).toBeLessThanOrEqual(HEAD_TITLE_MAX);
        expect(h.description.length, h.description).toBeGreaterThanOrEqual(HEAD_DESCRIPTION_MIN);
        expect(h.description.length, h.description).toBeLessThanOrEqual(HEAD_DESCRIPTION_MAX);
      }
      expect(new Set(heads.map((h) => h.title)).size, lang).toBe(ROADS.length);
      expect(new Set(heads.map((h) => h.description)).size, lang).toBe(ROADS.length);
      for (const [road, [a, b]] of Object.entries(MOTORWAY_ENDS)) {
        const h = motorwayHead(lang, road);
        expect(`${h.title} ${h.description}`, `${lang} ${road}`).toContain(`${a} – ${b}`);
      }
    });
  }
});
