/**
 * The home's national fuel tile reads GET /v1/fuel/national as viafrei-api states it (`FuelNationalGrade`): the
 * stations a grade's figures were taken over are `stations`, the cheapest station's town is the API's `FuelBoardTown`
 * object or null. web 0.16.0 read a `sample` the API never sent and printed "NaN Tankstellen" on every grade and in the
 * window line (prod, 2026-12-19); the mock's answer carried the site's proposal's shape, so no test saw it. The answer
 * here is held to the released document's schema first, then read and rendered.
 */
import { afterEach, describe, expect, it } from "vitest";
import { fuelNationalGradeOf, fuelNationalOf } from "../src/home/from-api.js";
import { fuelNationalTile } from "../src/home/tiles-render.js";
import { setLogSink } from "../src/lib/log.js";
import { RELEASED, UNRECORDED } from "./api-mock.js";

type Schema = { readonly required?: readonly string[]; readonly properties?: Readonly<Record<string, Schema>> };
type Grade = Record<string, unknown> & { cheapest: Record<string, unknown> & { town: Record<string, unknown> | null } };
type Answer = { data: { grades: Grade[]; windowSeconds: number }; meta: Record<string, unknown> };

const schema = (name: string): Schema => RELEASED.components?.schemas?.[name] as Schema;
/** The mock's answer of GET /v1/fuel/national, deep-copied. */
const answer = (): Answer => structuredClone(UNRECORDED.answers["getFuelNational"]?.["example"]?.value) as Answer;
const text = (html: string): string => html.replace(/<[^>]+>/gu, " ").replace(/\s+/gu, " ");

let restore: (() => void) | null = null;
afterEach(() => {
  restore?.();
  restore = null;
});

describe("GET /v1/fuel/national: the mock's answer is the released contract's shape", () => {
  it("each grade, its cheapest station and its town carry exactly the released schema's fields", () => {
    const a = answer();
    expect(a.data.grades.length).toBeGreaterThan(0);
    expect(Object.keys(a.data).sort()).toEqual([...(schema("FuelNationalData").required ?? [])].sort());
    const town = schema("FuelNationalCheapest").properties?.["town"];
    for (const g of a.data.grades) {
      expect(Object.keys(g).sort()).toEqual([...(schema("FuelNationalGrade").required ?? [])].sort());
      expect(Object.keys(g.cheapest).sort()).toEqual([...(schema("FuelNationalCheapest").required ?? [])].sort());
      expect(g.cheapest.town === null ? [] : Object.keys(g.cheapest.town).sort()).toEqual(g.cheapest.town === null ? [] : [...(town?.required ?? [])].sort());
      expect(Number.isInteger(g["stations"])).toBe(true);
    }
  });
});

describe("the national fuel tile reads `stations` and the town object", () => {
  it("prints each grade's station count and the window line's, never NaN", () => {
    const a = answer();
    const n = fuelNationalOf(a);
    expect(n?.grades.map((g) => g.stations)).toEqual(a.data.grades.map((g) => g["stations"]));
    for (const lang of ["de", "en", "tr"] as const) {
      const html = fuelNationalTile(lang, n).html;
      expect(html, lang).not.toMatch(/NaN/u);
      const counts = [...html.matchAll(/<span class="fuel-nat__sample">([^<]*)<\/span>/gu)].map((m) => (m[1] ?? "").replace(/\D/gu, ""));
      // the tile's grade order: e5, e10, diesel
      const byGrade = new Map(a.data.grades.map((g) => [g["grade"], String(g["stations"])]));
      expect(counts, lang).toEqual(["e5", "e10", "diesel"].map((g) => byGrade.get(g)));
      expect((/<p class="fuel-nat__window">([^<]*)<\/p>/u.exec(html)?.[1] ?? "").replace(/\D/gu, ""), lang).toContain(byGrade.get("e5"));
    }
  });

  it("names the cheapest station's Gemeinde by the town's name, else its published city", () => {
    const a = answer();
    const e5 = a.data.grades.find((g) => g["grade"] === "e5")!;
    e5.cheapest.town = { ags: "05358044", name: "Niederzier", slug: "niederzier" };
    e5.cheapest.city = "Niederzier-Huchem-Stammeln";
    expect(text(fuelNationalTile("de", fuelNationalOf(a)).html)).toMatch(/\(\s*Belnan\s*,\s*Niederzier\s*\)/u);
    e5.cheapest.town = null;
    expect(text(fuelNationalTile("de", fuelNationalOf(a)).html)).toMatch(/\(\s*Belnan\s*,\s*Niederzier-Huchem-Stammeln\s*\)/u);
  });

  it("refuses a grade whose figures are off the contract (web 0.16.0's `sample`, a price not a price) and logs it", () => {
    const lines: string[] = [];
    restore = setLogSink((l) => lines.push(l));
    const old = answer();
    for (const g of old.data.grades) {
      g["sample"] = g["stations"];
      delete g["stations"];
    }
    const n = fuelNationalOf(old);
    expect(n?.grades).toEqual([]);
    const html = fuelNationalTile("de", n).html;
    expect(html).not.toMatch(/NaN/u);
    expect(html).not.toMatch(/\d,\d{3} €\/l/u);
    expect(lines.map((l) => JSON.parse(l) as Record<string, unknown>)).toEqual([expect.objectContaining({ kind: "api_answer_off_contract", key: "/v1/fuel/national", count: 3, level: 40 })]);

    const base = answer().data.grades[0]!;
    const off = (f: (g: Grade) => void): unknown => {
      const g = structuredClone(base);
      f(g);
      return fuelNationalGradeOf(g);
    };
    expect(fuelNationalGradeOf(base)).not.toBeNull();
    expect(off((g) => (g["stations"] = 0))).toBeNull();
    expect(off((g) => (g["stations"] = "13010"))).toBeNull();
    expect(off((g) => (g["medianEur"] = "abc"))).toBeNull();
    expect(off((g) => (g["observedTo"] = "yesterday"))).toBeNull();
    // a station word or a town off the contract is read as absent, the grade kept (web 0.12.13)
    expect((off((g) => ((g.cheapest["brand"] = 7), ((g.cheapest as Record<string, unknown>)["town"] = "Kiel"))) as { cheapest: unknown }).cheapest).toMatchObject({ brand: null, town: null });
    // a slug the site has no page for is dropped, the town's name kept
    expect((off((g) => (g.cheapest.town = { ags: "01002000", name: "Kiel", slug: "Kiel 24103" })) as { cheapest: { town: unknown } }).cheapest.town).toEqual({ ags: "01002000", name: "Kiel", slug: null });
  });
});
