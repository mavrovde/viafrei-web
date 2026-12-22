/**
 * The motorway ends table (`src/blocks/motorway-ends.ts`, review of #297) against its source, the recorded BASt TMC
 * Location Code List points (LCL 22.0, Bundesanstalt für Straßenwesen, CC BY 4.0, `fixtures/lcl/lcl-points.tsv`):
 *   - every road in the table is one unbroken chain in the recording, and its ends are that chain's end points in
 *     junction order, by name (the point's name, or the town it names);
 *   - a road whose ends are not certain from the recording (more than one chain, an end that names no place) is not in
 *     the table;
 *   - no two motorways share a title or a description, in any language.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { motorwayHead } from "../src/blocks/heads.js";
import { MOTORWAY_ENDS } from "../src/blocks/motorway-ends.js";
import { LIVE_LANGS } from "../src/site/pages.js";

type Point = { readonly road: string; readonly lcd: string; readonly no: string; readonly name: string; readonly neg: string; readonly pos: string };

const POINTS: readonly Point[] = readFileSync(new URL("./fixtures/lcl/lcl-points.tsv", import.meta.url), "utf8")
  .split("\n")
  .filter((l) => l !== "" && !l.startsWith("#"))
  .map((l) => {
    const [road = "", lcd = "", , , no = "", name = "", neg = "", pos = ""] = l.split("\t");
    return { road, lcd, no, name, neg, pos };
  });

/** A road's chains: each from a point with no point before it to the point with none after it. */
function chainsOf(road: string): readonly (readonly Point[])[] {
  const pts = new Map(POINTS.filter((p) => p.road === road).map((p) => [p.lcd, p] as const));
  const starts = [...pts.values()].filter((p) => p.neg === "" || !pts.has(p.neg));
  return starts.map((s) => {
    const chain: Point[] = [s];
    for (let p = pts.get(s.pos); p !== undefined && chain.length <= pts.size; p = pts.get(p.pos)) chain.push(p);
    return chain;
  });
}

/** The two ends in junction order (the lower junction number first, as the page's junction list), or null when not certain. */
function endsOf(road: string): readonly [Point, Point] | null {
  const chains = chainsOf(road);
  if (chains.length !== 1) return null;
  const chain = chains[0] ?? [];
  const a = chain[0];
  const b = chain.at(-1);
  if (a === undefined || b === undefined || a === b) return null;
  const num = (p: Point): number => (p.no === "" ? Number.POSITIVE_INFINITY : Number.parseInt(p.no, 10));
  return num(a) <= num(b) ? [a, b] : [b, a];
}

describe("the motorway ends table agrees with the recorded LCL points", () => {
  const recorded = [...new Set(POINTS.map((p) => p.road))];
  it("the recording is read (a fixture that yields no road proves nothing)", () => {
    expect(recorded).toEqual(["A1", "A3", "A7"]);
  });
  for (const road of recorded) {
    it(`${road}: in the table exactly when its ends are certain, and then as the recording names them`, () => {
      const ends = endsOf(road);
      const table = MOTORWAY_ENDS[road];
      if (ends === null) {
        expect(table, road).toBeUndefined();
        return;
      }
      expect(table, road).toBeDefined();
      const [a, b] = table ?? ["", ""];
      expect(ends[0].name, road).toContain(a);
      expect(ends[1].name, road).toContain(b);
    });
  }
  it("the A1 is out (two chains in the recording); every road in the table is in the recording", () => {
    expect(chainsOf("A1").length).toBeGreaterThan(1);
    expect(MOTORWAY_ENDS["A1"]).toBeUndefined();
    for (const road of Object.keys(MOTORWAY_ENDS)) expect(recorded, road).toContain(road);
  });
  it("a table that disagrees is caught (the check is no tautology)", () => {
    const ends = endsOf("A7");
    expect(ends?.[0].name).not.toContain("Füssen");
    expect(ends?.[1].name).not.toContain("Ellund");
  });
});

describe("no two motorways share a head", () => {
  const roads = Object.keys(MOTORWAY_ENDS);
  for (const lang of LIVE_LANGS) {
    it(lang, () => {
      const heads = roads.map((r) => motorwayHead(lang, r));
      expect(new Set(heads.map((h) => h.description)).size, lang).toBe(roads.length);
      expect(new Set(heads.map((h) => h.title)).size, lang).toBe(roads.length);
      for (const [i, road] of roads.entries()) {
        const [a, b] = MOTORWAY_ENDS[road] ?? ["", ""];
        const h = heads[i];
        expect(`${h?.title ?? ""} ${h?.description ?? ""}`, `${lang} ${road}`).toContain(`${a} – ${b}`);
      }
    });
  }
});
