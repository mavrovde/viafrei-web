/**
 * Which exit pages name themselves, and which name another (viafrei-web#358): decided by the motorway register alone,
 * so that the exit sitemap and the exit pages' robots never disagree and never follow the traffic. The rule on SYNTHETIC
 * junctions, then over the published location codes (`fixtures/lcl/lcl-points.tsv`, BASt, CC BY 4.0).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type ExitAddress, exitRegisterOf } from "../src/features/motorway/exit-register.js";
import { exitSlug } from "../src/site/slug.js";

type Row = Readonly<Record<string, unknown>>;
const at = (metresNorth: number) => ({ lat: 50 + metresNorth / 111_195, lon: 9 });
const exit = (id: number, name: string, o: Row = {}): Row => ({ id: `58:1:${String(id)}`, kind: "junction", number: null, name, ...at(0), ...o });
const cross = (id: number, name: string, o: Row = {}): Row => exit(id, name, { kind: "interchange", ...o });
const roads = (x: Readonly<Record<string, readonly Row[]>>): readonly Row[] => Object.entries(x).map(([road, exits]) => ({ road, exits }));
const short = (a: ExitAddress | null): string | null => (a === null ? null : `${a.road} ${a.slug}`);
const listed = (x: Readonly<Record<string, readonly Row[]>>): readonly (string | null)[] => (exitRegisterOf(roads(x))?.listed ?? []).map((a) => short(a));

describe("an exit page", () => {
  it("names itself for every named junction, with its number or without, whatever its road is written like", () => {
    const r = exitRegisterOf(roads({ A7: [exit(1, "Nesselwang", { number: "138" }), exit(2, "AS Oy-Mittelberg")] }))!;
    expect(r.listed).toEqual([{ road: "A7", slug: "exit-138-nesselwang" }, { road: "A7", slug: "exit-oy-mittelberg" }]);
    expect([short(r.canonicalOf("A7", "exit-138-nesselwang")), short(r.canonicalOf("a7", "exit-oy-mittelberg")), r.canonicalOf("A8", "exit-138-nesselwang")]).toEqual(["A7 exit-138-nesselwang", "A7 exit-oy-mittelberg", null]);
  });
  it("is none for a junction without a name or a point, nor on what is no motorway", () => {
    expect(listed({ A7: [exit(1, " "), exit(2, "Ohne Punkt", { lat: null }), exit(3, "Auch ohne", { lon: null }), exit(4, "Mit Punkt")], B51: [exit(5, "Trier")] })).toEqual(["A7 exit-mit-punkt"]);
  });
  it("is not said to be gone when the answer holds no junction: no list at all", () => {
    expect([exitRegisterOf([]), exitRegisterOf(null), exitRegisterOf(roads({ A7: [] }))]).toEqual([null, null, null]);
  });
});

describe("an interchange", () => {
  const pair = (metres: number, other = "Hilden"): readonly (string | null)[] => listed({ A46: [cross(2, other, { number: "28", ...at(metres) })], A3: [cross(9, "Hilden", { number: "19" })] });

  it("is one page, at its lowest-numbered motorway: the other points name it", () => {
    const r = exitRegisterOf(roads({ A46: [cross(2, "Hilden", { number: "28", ...at(900) })], A3: [cross(9, "Hilden", { number: "19" })] }))!;
    expect(r.listed).toEqual([{ road: "A3", slug: "exit-19-hilden" }]);
    expect(short(r.canonicalOf("A46", "exit-28-hilden"))).toBe("A3 exit-19-hilden");
  });
  it("of one name within three kilometres, of two names within 200 metres; farther apart they are two", () => {
    expect([pair(2_990), pair(3_010), pair(190, "Hilden Süd"), pair(210, "Hilden Süd")].map((x) => x.length)).toEqual([1, 2, 1, 2]);
  });
  it("joins a point over another one, and takes the lower code of its first motorway", () => {
    const points = { A2: [cross(8, "West", at(350)), cross(3, "Mitte", at(150))], A5: [cross(5, "Ost", at(300))], A9: [cross(1, "Nord", at(450)), cross(4, "Fern", at(9_000))] };
    expect(listed(points)).toEqual(["A2 exit-mitte", "A9 exit-fern"]);
  });
  it("is not made of two points of one motorway, nor of a plain exit beside it", () => {
    expect(listed({ A3: [cross(1, "Hilden", { number: "19" }), cross(2, "Hilden", { number: "20" })] })).toHaveLength(2);
    expect(listed({ A3: [cross(1, "Hilden")], A46: [exit(2, "Hilden")] })).toHaveLength(2);
  });
  it("leaves a page its own that also holds a plain exit of its motorway, in either order", () => {
    const first = cross(1, "Hilden", { number: "19" });
    const [crossing, plain] = [cross(2, "Hilden", { number: "28" }), exit(3, "Hilden", { number: "28" })];
    for (const own of [[crossing, plain], [plain, crossing]]) expect(listed({ A3: [first], A46: own })).toEqual(["A3 exit-19-hilden", "A46 exit-28-hilden"]);
  });
});

describe("the published register", () => {
  const KINDS: Readonly<Record<string, string>> = { "1": "interchange", "2": "triangle" };
  const byRoad = new Map<string, Row[]>();
  for (const line of readFileSync(new URL("./fixtures/lcl/lcl-points.tsv", import.meta.url), "utf8").split("\n")) {
    const [road = "", lcd = "", tcd, stcd = "", no = "", name = "", , , lat, lon] = line.split("\t");
    if (line.startsWith("#") || tcd !== "1" || name.trim() === "") continue;
    byRoad.set(road, [...(byRoad.get(road) ?? []), { id: `58:1:${lcd}`, kind: KINDS[stcd] ?? "junction", number: no === "" ? null : no, name, lat: Number(lat), lon: Number(lon) }]);
  }
  const register = exitRegisterOf([...byRoad].map(([road, exits]) => ({ road, exits })))!;
  const pages = [...byRoad].flatMap(([road, exits]) => [...new Set(exits.map((e) => exitSlug({ no: e["number"] as string | null, name: String(e["name"]) })))].map((slug) => ({ road, slug })));
  const inFile = new Set(register.listed.map((a) => short(a)));

  it("has an address for every exit page, and that address is always in the sitemap", () => {
    expect(pages.length).toBeGreaterThan(2_500);
    expect(pages.filter((p) => !inFile.has(short(register.canonicalOf(p.road, p.slug))))).toEqual([]);
  });
  it("lists each page once, and exactly the pages that name themselves", () => {
    expect(inFile.size).toBe(register.listed.length);
    expect(pages.filter((p) => short(register.canonicalOf(p.road, p.slug)) === short(p)).map((p) => short(p)).sort()).toEqual([...inFile].sort());
    // most pages are their own; a crossing's other points are the rest
    expect(pages.length - inFile.size).toBeGreaterThan(200);
    expect(inFile.size).toBeGreaterThan(2_500);
  });
  it("knows a real crossing and a real exit beside one", () => {
    expect(short(register.canonicalOf("A524", "exit-5-breitscheid"))).toBe("A3 exit-16-breitscheid");
    expect(short(register.canonicalOf("A46", "exit-28-hilden"))).toBe("A46 exit-28-hilden");
  });
});
