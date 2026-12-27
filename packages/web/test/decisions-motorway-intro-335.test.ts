/** The road page's intro and its sources: what the road's course says, where its line breaks, which junctions are named, and whose lines are credited. */
import { describe, expect, it } from "vitest";
import { familiesIn, motorwayIntroHtml, roadGaps, registerAttribution, usedAttributions, type RoadJunction } from "../src/blocks/motorway-first.js";
import type { PlacedReport } from "../src/features/motorway/junctions.js";
import { answer, credit, links, report, words } from "./fixtures/motorway-decisions.js";

/** A junction on the meridian the test roads run along: 0.01 of a degree is about 1.1 km. */
const j = (name: string, lat: number, o: Partial<RoadJunction> = {}): RoadJunction => ({ id: name, number: null, name, kind: "junction", state: null, lat, lon: 7, ...o });
type Points = readonly (readonly [number, number])[];
const run = (...lats: readonly number[]): Points => lats.map((lat) => [7, lat] as const);
const feature = (road: string, ...chains: readonly Points[]) => ({ properties: { road }, geometry: chains.length === 1 ? { type: "LineString", coordinates: chains[0] } : { type: "MultiLineString", coordinates: chains } });
const lines = (...features: readonly unknown[]) => answer({ features });

describe("the breaks of a road's line", () => {
  const [A, B, C, D] = [run(50, 50.01, 50.02), run(50.1, 50.11, 50.12), run(50.2, 50.21, 50.22), run(50.3, 50.31, 50.32)];
  const [a, b, c, d] = [j("a", 50), j("b", 50.02), j("c", 50.1), j("d", 50.2)];
  const breaks = (js: readonly RoadJunction[], ...chains: readonly Points[]): string[] => roadGaps(lines(feature("A7", ...chains)), "A7", js).map((g) => `${g.a.name}-${g.b.name}`);

  it.each<[string, readonly RoadJunction[], readonly Points[], string[]]>([
    ["one line has none", [a, b], [A], []],
    ["between two lines: the last junction before it and the first after it", [a, b, c, j("c2", 50.12)], [A, B], ["b-c"]],
    ["two breaks", [a, b, c, d], [A, B, C], ["b-c", "c-d"]],
    ["no junction after the break", [a, b], [A, B], []],
    ["no junction before the break", [c], [A, B], []],
    ["a part no junction stands on: one break, not two", [a, b, d], [A, B, C], ["b-d"]],
    ["two parts in a row that no junction stands on", [a, b, j("e", 50.3)], [A, B, C, D], ["b-e"]],
    ["a junction more than a kilometre off every line is on none", [a, b, j("far", 51), c], [A, B], ["b-c"]],
    ["a junction where two lines meet stands on the later one", [a, j("meet", 50.02), c], [A, run(50.02, 50.03, 50.04)], ["a-meet"]],
    ["a junction is on the nearest line, not on the last near one", [a, j("x", 50.021), c], [A, run(50.029, 50.04, 50.05)], []],
    ["a stub of two points at the long line is a spur", [a, j("spur", 50.026)], [A, run(50.026, 50.027)], []],
    ["a stub that leaves the long line is one too", [a, j("spur", 50.06)], [A, run(50.026, 50.06)], []],
    ["a stub far from it is a part of the road", [a, b, c], [A, run(50.1, 50.11)], ["b-c"]],
    ["short parts alone are the road, however near each other", [a, j("b", 50.012)], [run(50, 50.005), run(50.012, 50.015)], ["a-b"]],
    ["a long part near another is no spur", [a, j("b", 50.026)], [A, run(50.026, 50.03, 50.04)], ["a-b"]],
    ["a part without a point is no part", [a, b, c], [A, [], B], ["b-c"]],
  ])("%s", (_, js, chains, said) => expect(breaks(js, ...chains)).toEqual(said));

  it("the lines of another road, and what is no line, are not the road's", () => {
    expect(roadGaps(lines(feature("A7", A), feature("A8", B)), "A7", [a, b, c])).toEqual([]);
    expect(roadGaps(lines(feature("A7", A), { properties: { road: "A7" }, geometry: { type: "Polygon", coordinates: [B] } }), "A7", [a, b, c])).toEqual([]);
    for (const none of [null, answer(null), answer({})]) expect(roadGaps(none, "A7", [a, b, c])).toEqual([]);
  });
});

type Intro = Parameters<typeof motorwayIntroHtml>[1];
const OST = j("Ost", 50);
const WEST = j("West", 50.5);
const intro = (o: Partial<Intro> = {}): string => motorwayIntroHtml("de", { road: "A7", junctions: [OST, WEST], lines: null, placed: [], page: "", fallback: "Alles zur A7.", stale: false, slug: (x) => x.name.toLowerCase(), ...o });
const said = (o: Partial<Intro> = {}): string => words(intro(o));

describe("the road's course in one sentence", () => {
  const COURSE = "Die A7 führt von AS Ost bis AS West";
  const three = (...states: readonly (string | null)[]) => states.map((state, i) => j(`n${String(i)}`, 50, { state }));
  it.each<[string, Partial<Intro>, string]>([
    ["its ends and its junctions", {}, `${COURSE}, mit 2 Anschlussstellen, Kreuzen und Dreiecken.`],
    ["its length from a kilometre on", { lines: lines(feature("A7", run(50, 50.02))) }, `${COURSE}, schematisch etwa 2,2 km lang, mit 2 Anschlussstellen, Kreuzen und Dreiecken.`],
    ["no length for less than a kilometre", { lines: lines(feature("A7", run(50, 50.008))) }, `${COURSE}, mit 2 Anschlussstellen, Kreuzen und Dreiecken.`],
    ["its Länder once each, one the site has no name for left out", { junctions: three("09", "09", "06", "99", null) }, "Die A7 führt von AS n0 bis AS n4, durch Bayern und Hessen, mit 5 Anschlussstellen, Kreuzen und Dreiecken."],
    ["how many of them are interchanges", { junctions: [OST, j("Mitte", 50.2, { kind: "interchange" }), j("AD Süd", 50.3, { kind: "other" }), WEST] }, `${COURSE}, mit 4 Anschlussstellen, Kreuzen und Dreiecken (davon 2 Kreuze und Dreiecke).`],
    ["one junction is no course", { junctions: [OST] }, "Alles zur A7."],
    ["none", { junctions: [] }, "Alles zur A7."],
    ["the junctions not read", { junctions: null }, "Alles zur A7."],
    ["a first end without a name", { junctions: [j(" ", 50), WEST] }, "Alles zur A7."],
    ["a last end without a name", { junctions: [OST, j(" ", 50)] }, "Alles zur A7."],
  ])("%s", (_, o, text) => expect(said(o)).toBe(text));

  it("names one break or two by their junctions, and counts more", () => {
    const at = [50, 51, 52, 53].map((lat, i) => j(`n${String(i)}`, lat));
    const upTo = (n: number): string => said({ junctions: at.slice(0, n), lines: lines(feature("A7", ...at.slice(0, n).map((x) => run(x.lat, x.lat + 0.001, x.lat + 0.002)))) }).replace(/^.*?;/u, ";");
    expect(upTo(2)).toBe("; ihr Verlauf ist zwischen AS n0 und AS n1 unterbrochen.");
    expect(upTo(3)).toBe("; ihr Verlauf ist zwischen AS n0 und AS n1 sowie zwischen AS n1 und AS n2 unterbrochen.");
    expect(upTo(4)).toBe("; ihr Verlauf ist an 3 Stellen unterbrochen.");
  });

  it("links a figure and an end to the part of the page that shows it, and to none the page does not have", () => {
    const o = { junctions: [OST, j("Mitte", 50.2, { kind: "interchange", state: "09" }), WEST], lines: lines(feature("A7", run(50, 50.02))) };
    const page = ["mw-j-Ost", "mw-route", "mw-land-09", "mw-junctions", "mwk-crossings"].map((id) => `<p id="${id}"></p>`).join("");
    expect(links(intro({ ...o, page }))).toEqual(["AS Ost -> #mw-j-Ost", "2,2 km -> #mw-route", "Bayern -> #mw-land-09", "3 Anschlussstellen, Kreuzen und Dreiecken -> #mw-junctions", "1 Kreuz oder Dreieck -> #mwk-crossings"]);
    expect(links(intro(o))).toEqual([]);
  });

  it("the small map stands beside it when the page draws its map", () => {
    const map = '<svg class="motorway__svg" viewBox="0 0 9 9">';
    const thumb = (page: string): boolean => intro({ page }).includes("motorway__thumb");
    expect([thumb(`${map}<g id="mw-map-g"></g>`), thumb(map), thumb('<g id="mw-map-g"></g>')]).toEqual([true, false, false]);
  });
});

describe("the junctions where something is reported now", () => {
  const ROAD = ["n0", "n1", "n2", "n3", "n4", "n5", "n6"].map((n, i) => j(n, 50 + i));
  const at = (card: PlacedReport["card"], from: string | null, to: string | null = null) => report(card, { position: { junctionFrom: from, junctionTo: to } });
  const named = (o: Partial<Intro>): string => /Betroffen: (.*?)\./u.exec(said({ junctions: ROAD, ...o }))?.[1] ?? "";
  it.each<[string, readonly PlacedReport[], string]>([
    ["in the road's order, each once", [at("jams", "n4"), at("roadworks", "n1"), at("closures", "n4")], "AS n1, AS n4"],
    ["by the far end when the near one is not the road's", [at("jams", "Fremd", "n2"), at("jams", null, "n3")], "AS n2, AS n3"],
    ["a warning is at no junction, nor is a report without one", [at("warnings", "n1"), report("jams")], ""],
    ["at most five", ROAD.map((x) => at("jams", x.name)), "AS n0, AS n1, AS n2, AS n3, AS n4"],
  ])("%s", (_, placed, names) => expect(named({ placed })).toBe(names));

  it("none for an old answer or without the junctions; a road without a course still names them, linked to their pages", () => {
    const placed = [at("jams", "n0")];
    expect([named({ placed, stale: true }), named({ placed, junctions: null })]).toEqual(["", ""]);
    expect(said({ placed, junctions: [ROAD[0]!] })).toBe("Alles zur A7. Betroffen: AS n0.");
    expect(links(intro({ placed, junctions: ROAD }))).toEqual(["AS n0 -> /de/autobahn/a7/n0"]);
    expect(intro({ junctions: ROAD })).not.toContain("motorway__note");
    expect(intro({ junctions: [ROAD[0]!] })).toMatch(/A7\.<\/p>$/u);
  });
});

describe("whose lines the page's sources list", () => {
  type Used = Parameters<typeof usedAttributions>[0];
  const cond = answer({}, ["autobahn", "stadt", "nrw"]);
  const old = answer({}, ["autobahn", "nrw"], { stale: true });
  const list = answer([], ["bast_lcl", "other"]);
  const used = (o: Partial<Used>): string[] => usedAttributions({ cond, placed: [], list: null, route: false, reads: [], ...o }).map((a) => a.family);
  const row = (family: string) => ({ rows: [{ sourceFamily: family }] });
  it.each<[string, Partial<Used>, string[]]>([
    ["the live sweep's, and those of the reports listed", { placed: [report("jams", { sourceFamily: "stadt" })] }, ["autobahn", "stadt"]],
    ["those of the conditions the page states beside them", { stated: ["nrw"] }, ["autobahn", "nrw"]],
    ["none of an old answer", { cond: old, stated: ["nrw"], placed: [report("jams")] }, []],
    ["the junctions' register and the Länder's under the route", { route: true, list }, ["autobahn", "bast_lcl", "bkg_gvisys"]],
    ["neither without the route or the list", { route: false, list }, ["autobahn"]],
    ["neither without the list", { route: true }, ["autobahn"]],
    ["the register's for the road's ends, though the list was not read", { ends: true }, ["autobahn", "bast_lcl"]],
    ["the register's once", { ends: true, route: true, list }, ["autobahn", "bast_lcl", "bkg_gvisys"]],
    ["of each further read, those its rows name", { reads: [null, undefined, answer(row("a"), ["a", "b"]), answer(row("c"), ["c"], { stale: true })] }, ["autobahn", "a"]],
    ["of a read that holds a row in one of its lists", { reads: [answer({ official: [], ...row("a") }, ["a"])] }, ["autobahn", "a"]],
    ["none of a read without a row", { reads: [answer({ rows: [], of: { n: 0, at: null } }, ["a"])] }, ["autobahn"]],
  ])("%s", (_, o, families) => expect(used(o)).toEqual(families));

  it("a line stands once, two lines of one family and one line of two both stand", () => {
    const [x, x2, y] = [credit("x", "eins"), credit("x", "zwei"), credit("y", "eins")];
    const reads = [answer([{ n: 1 }], [x, x2]), answer([{ n: 1 }], [x, y])];
    expect(usedAttributions({ cond, placed: [], list: null, route: false, reads }).map((a) => a.family + a.text).slice(1)).toEqual(["xeins", "xzwei", "yeins"]);
  });

  it("finds a family under every key that names one, however deep, and nowhere else", () => {
    const data = [{ sourceFamily: "a", forecast: { forecastFamily: "b" } }, { family: "c", alsoFamilies: ["d", 1], alsoFrom: ["e"], alsoSourceFamilies: ["f"], name: "g", family2: "h", near: [{ sourceFamily: null }] }, null];
    expect([...familiesIn(data)]).toEqual(["a", "b", "c", "d", "e", "f"]);
  });

  it("a line of the register under no share-alike licence, and an error for one it does not hold", () => {
    expect(registerAttribution("bast_lcl")).toMatchObject({ family: "bast_lcl", shareAlike: false });
    expect(() => registerAttribution("nobody")).toThrow("nobody");
  });
});
