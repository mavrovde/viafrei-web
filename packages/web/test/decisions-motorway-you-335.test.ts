/** The visitor's place on a motorway page: which rows its radius keeps, how far each lies and on which side, and what the divider and the map say. */
import { all } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import type { Around, AroundJunction } from "../src/features/motorway/around.js";
import { aheadBehind, alongByRule, betweenOf, eventAlong, keptOf, pageYouOf, youListHtml, youMapLegendHtml, youMapSvg, type PageYou } from "../src/blocks/motorway-you.js";
import { metresBetween } from "../src/shared/geo.js";
import { each, words } from "./fixtures/motorway-decisions.js";

type LL = { readonly lat: number; readonly lon: number };
const p = (lat: number, lon = 9): LL => ({ lat, lon });
const junction = (name: string, at: LL, no: string | null = null): AroundJunction => ({ id: name, type: "AS", no, name, ...at });
const SUED = junction("Süd", p(50));
const NORD = junction("AS Nord", p(50.2), "7");

/** A visitor at 50.1 on a road that runs north along the ninth meridian; 0.01 of a degree is 1112 m. */
const you = (o: Partial<PageYou> = {}): PageYou => ({
  at: p(50.1), how: "browser", picked: false, place: null, radiusM: 10_000, anchor: p(50.1), onRoad: true, entry: null,
  between: { a: null, b: null }, first: SUED, last: NORD, along: new Map(), events: new Map(), dir: null, line: [[p(50), p(50.1), p(50.2)]], ...o,
});
const ENTRY = { onRoad: false, entry: { j: NORD, metres: 4_000 } };

describe("how far along the road a row lies", () => {
  /** In hundreds of metres, so that a case can be read off its degrees. */
  const along = (o: Partial<PageYou>, at: LL): number | null => {
    const d = alongByRule(you(o), at);
    return d === null ? null : Math.round(d / 100);
  };
  const BEND = [[p(50.1), p(50.13), p(50.1, 9.02)]];
  const SLANT = [[p(50.1), p(50.12, 9.04)]];
  it.each<[string, Partial<PageYou>, LL, number | null]>([
    ["towards the road's end", {}, p(50.15), 56],
    ["towards its start", {}, p(50.05), -56],
    ["beside the road: from the spot nearest to it", {}, p(50.15, 9.01), 56],
    ["before the road's start: from the start", { radiusM: 20_000 }, p(49.98), -111],
    ["after its end: from the end", { radiusM: 20_000 }, p(50.22), 111],
    ["farther than the radius as the crow flies", {}, p(50.1, 9.2), null],
    ["round a bend farther than the radius, though near as the crow flies", { radiusM: 4_000, line: BEND }, p(50.1, 9.02), null],
    ["along the bend", { line: BEND }, p(50.1, 9.02), 70],
    ["on a slanting stretch", { line: SLANT }, p(50.11, 9.02), 18],
    ["beside a slanting stretch", { line: SLANT }, p(50.12, 9.02), 25],
    ["over a gap the straight way, ahead", { line: [[p(50.05), p(50.1)], [p(50.13), p(50.2)]] }, p(50.15), 56],
    ["over a gap the straight way, behind", { line: [[p(50.02), p(50.07)], [p(50.1), p(50.2)]] }, p(50.05), -56],
    ["a road whose line has no point", { line: [] }, p(50.1), null],
    ["a part of a single point beside the road's line", { line: [[p(50.19)], [p(50.05), p(50.2)]] }, p(50.15), 56],
  ])("%s", (_, o, at, d) => expect(along(o, at)).toBe(d));

  it("the nearer of two lines: a degree of longitude is shorter than one of latitude", () => {
    // 0.010 of longitude is 715 m, 0.008 of latitude 890 m: the row stands at the second line, not at the first one's end
    expect(along({ line: [[p(50), p(50.142)], [p(50.13, 9.01), p(50.2, 9.01)]] }, p(50.15))).toBe(56);
  });

  it("a row exactly at the radius is within it, by the road and as the crow flies", () => {
    const row = p(50.15);
    expect(alongByRule(you({ radiusM: metresBetween(p(50.1), row), line: [[p(50.1), row]] }), row)).not.toBeNull();
    const far = alongByRule(you({ line: BEND }), p(50.1, 9.02))!;
    expect(alongByRule(you({ line: BEND, radiusM: far }), p(50.1, 9.02))).toBe(far);
    expect(alongByRule(you({ line: BEND, radiusM: far - 1 }), p(50.1, 9.02))).toBeNull();
  });
});

describe("the junctions the visitor stands between", () => {
  const [a, b, c, d] = [junction("a", p(50.02)), junction("b", p(50.08)), junction("c", p(50.12)), junction("d", p(50.18))] as const;
  const STRAIGHT = [[p(50), p(50.1), p(50.2)]];
  it.each<[string, readonly AroundJunction[], LL, readonly (readonly LL[])[], (string | undefined)[]]>([
    ["the nearest on either side, in whatever order they are listed", [d, a, c, b], p(50.1), STRAIGHT, ["b", "c"]],
    ["none before the first", [a, b], p(50.01), STRAIGHT, [undefined, "a"]],
    ["none after the last", [a, b], p(50.1), STRAIGHT, ["b", undefined]],
    ["at a junction: it and the next", [a, b, c], p(50.08), STRAIGHT, ["b", "c"]],
    ["not one across a gap in the line", [a, d], p(50.04), [[p(50), p(50.05)], [p(50.1), p(50.2)]], ["a", undefined]],
    ["one where two parts meet belongs to the first", [junction("meet", p(50.1))], p(50.05), [[p(50), p(50.1)], [p(50.1), p(50.1, 9.1)]], [undefined, "meet"]],
    ["none without a line", [a, b], p(50.1), [], [undefined, undefined]],
  ])("%s", (_, js, at, line, said) => {
    const x = betweenOf(line, js, at);
    expect([x.a?.name, x.b?.name]).toEqual(said);
  });
});

describe("the list around the visitor", () => {
  const row = (id: string, d: number | null, attrs = "") => ({ li: `<li${attrs}>${id}</li>`, d });
  const ROWS = [row("far", 4_000), row("near", 301), row("at", 300), row("at2", -300), row("back", -301), row("back2", -4_000), row("lost", null)];
  const flat = (html: string): string => html.replace(/<ul class="mwk__herelist">([\s\S]*?)<\/ul>/gu, (_m, x: string) => x.replace(/<\/?li>/gu, " "));
  const list = (o: Partial<PageYou> = {}, rows = ROWS): string[] => each(flat(youListHtml("de", you(o), rows)), "li");
  const folded = (o: Partial<PageYou>): string => words(/<summary[\s\S]*?<\/details>/u.exec(youListHtml("de", you(o), ROWS))?.[0] ?? "");

  it("no direction asked: the road's own order, each distance towards the road's end it lies to", () => {
    expect(list()).toEqual(["↑ 4,0 km Richtung Süd back2", "↑ 300 m Richtung Süd back", "Sie sind hier hier bei Ihnen at2 hier bei Ihnen at", "↓ 300 m Richtung Nord near", "↓ 4,0 km Richtung Nord far", "lost"]);
    expect(folded({})).toBe("");
    expect(youListHtml("de", you(), ROWS)).not.toContain("mwk__behind");
  });
  it.each<["pos" | "neg", string, string[]]>([
    ["pos", "2 hinter Ihnen ↑ 4,0 km hinter Ihnen back2 ↑ 300 m hinter Ihnen back", ["Sie sind hier hier bei Ihnen at2 hier bei Ihnen at", "↓ 300 m vor Ihnen near", "↓ 4,0 km vor Ihnen far", "lost"]],
    ["neg", "2 hinter Ihnen ↑ 4,0 km hinter Ihnen far ↑ 300 m hinter Ihnen near", ["Sie sind hier hier bei Ihnen at hier bei Ihnen at2", "↓ 300 m vor Ihnen back", "↓ 4,0 km vor Ihnen back2", "lost"]],
  ])("the direction %s: ahead in the travel order, what lies behind folded above", (dir, behind, road) => {
    expect(folded({ dir })).toBe(behind);
    expect(list({ dir }).slice(2)).toEqual(road);
  });
  it("nothing behind, nothing folded; no list at the visitor's place without a row there", () => {
    expect(all(youListHtml("de", you({ dir: "pos" }), [row("a", 4_000)]), "details")).toEqual([]);
    expect(youListHtml("de", you(), [])).not.toContain("herelist");
  });
  it("off the road every distance counts from the entry", () => {
    const own = list(ENTRY);
    expect([own[0], own[1], own[3], own[4]]).toEqual(["↑ 4,0 km ab der Auffahrt Richtung Süd back2", "↑ 300 m ab der Auffahrt Richtung Süd back", "↓ 300 m ab der Auffahrt Richtung Nord near", "↓ 4,0 km ab der Auffahrt Richtung Nord far"]);
    expect(own[2]).toMatch(/an der Auffahrt at2 an der Auffahrt at$/u);
    expect(list({ ...ENTRY, dir: "pos" }).filter((x) => /back$|near$/u.test(x))).toEqual(["↑ 300 m ab der Auffahrt, hinter Ihnen back", "↓ 300 m ab der Auffahrt, vor Ihnen near"]);
  });
  it("a road without a named end says the distance alone", () => {
    expect(list({ last: null, first: null }, [row("a", 4_000), row("b", -4_000)]).filter((x) => x.includes("km"))).toEqual(["↑ 4,0 km Richtung b", "↓ 4,0 km Richtung a"]);
  });
  it("a row behind is marked beside its own class, a row ahead keeps its own", () => {
    const html = youListHtml("de", you({ dir: "pos" }), [row("a", -4_000, ' id="1" class="x"'), row("b", -5_000, ' id="2"'), row("c", 4_000, ' class="x"')]);
    expect([...html.matchAll(/<li([^>]*)>/gu)].map((m) => m[1])).toEqual([' id="2" class="mwk__behind"', ' id="1" class="mwk__behind x"', ' class="mwk__you"', ' class="x"']);
  });

  const joinFrom = (from: string): string => `Wenn Sie an der nächsten Auffahrt AS Nord (7) auffahren (4,0 km von ${from}), sind Sie hier`;
  it.each<[string, Partial<PageYou>, string]>([
    ["between two junctions", { between: { a: SUED, b: NORD } }, "Sie sind hier – zwischen AS Süd und AS Nord (7)"],
    ["in the travel order", { between: { a: SUED, b: NORD }, dir: "neg" }, "Sie sind hier – zwischen AS Nord (7) und AS Süd"],
    ["the one before", { between: { a: SUED, b: null } }, "Sie sind hier – bei AS Süd"],
    ["the one after", { between: { a: null, b: NORD } }, "Sie sind hier – bei AS Nord (7)"],
    ["none", {}, "Sie sind hier"],
    ["off the road: the entry", ENTRY, joinFrom("Ihrem Standort")],
    ["a picked place by its name", { ...ENTRY, picked: true, place: "Kassel" }, joinFrom("Kassel")],
    ["a picked place with an empty name", { ...ENTRY, picked: true, place: "" }, joinFrom("Ihrem Standort")],
    ["a picked place without one", { ...ENTRY, picked: true }, joinFrom("Ihrem Standort")],
    ["the visitor's own place, never by a name", { ...ENTRY, place: "Kassel" }, joinFrom("Ihrem Standort")],
  ])("the divider: %s", (_, o, said) => expect(list(o, [])[0]?.split(" · ")[0]).toBe(said));
});

describe("the rows and reports a radius keeps", () => {
  const along = new Map([["parking" as const, new Map([["p1", 2_000], ["p2", -500]])]]);
  const rows = [{ id: "p1", at: null }, { id: "x", at: p(50.15) }, { id: null, at: p(50.1) }, { id: "p2", at: null }, { id: null, at: null }, { id: "y", at: p(51) }];
  it("those the answer names, by their ids; of a kind it names none of, none", () => {
    expect(keptOf(you({ along }), "parking", rows)).toEqual([{ i: 0, d: 2_000 }, { i: 3, d: -500 }]);
    expect(keptOf(you({ along }), "charging", rows)).toEqual([]);
  });
  it("those of a list the answer has no kind for, by their place", () => {
    expect(keptOf(you(), null, rows).map((x) => [x.i, Math.round((x.d ?? Number.NaN) / 100)])).toEqual([[1, 56], [2, 0]]);
  });
  it("a report's distance: the answer's own, else by its place, else none", () => {
    const events = new Map([["r", 7]]);
    expect([eventAlong(you({ events }), "r", p(50.15)), Math.round(eventAlong(you({ events }), "s", p(50.15))! / 100), eventAlong(you({ events }), "s", null)]).toEqual([7, 56, null]);
  });
});

describe("the road ahead and behind on the map", () => {
  type XY = { readonly x: number; readonly y: number };
  const xy = (x: number, y = 0): XY => ({ x, y });
  const LINE = [[xy(0), xy(1), xy(2)], [xy(4), xy(5)], [xy(7), xy(8)]];
  const cut = (at: XY, dir: "pos" | "neg" | null = "pos", line: readonly (readonly XY[])[] = LINE): string | null => {
    const r = aheadBehind(line, at, dir);
    const said = (runs: readonly (readonly XY[])[]): string => runs.map((c) => c.map((q) => q.x).join("")).join(" ");
    return r === null ? null : `${said(r.behind)} | ${said(r.ahead)}`;
  };
  it.each<[string, XY, "pos" | "neg" | null, string | null]>([
    ["cut at the nearest point, which both sides share", xy(1.2, 0.5), "pos", "01 | 12 45 78"],
    ["in a later part", xy(4.2), "pos", "012 | 45 78"],
    ["at a part's end", xy(5.4), "pos", "012 45 | 78"],
    ["the other way round", xy(1.2), "neg", "12 45 78 | 01"],
    ["between two points alike: the first", xy(4.5), "pos", "012 | 45 78"],
    ["no direction, no sides", xy(1), null, null],
  ])("%s", (_, at, dir, said) => expect(cut(at, dir)).toBe(said));
  it("the nearest across the road, not along it alone; none without a line", () => {
    expect(cut(xy(0.9, 3), "pos", [[xy(0, 3), xy(1, 0), xy(2, 3)]])).toBe(" | 012");
    expect(cut(xy(1), "pos", [])).toBeNull();
  });
});

describe("the map's marks and legend", () => {
  const marks = (o: Partial<PageYou>): string[] => [...youMapSvg(you(o), 1, (lat, lon) => ({ x: lon, y: lat }), String).matchAll(/class="(mwa-(?:way|entry|pin|area))"/gu)].map((m) => m[1]!);
  it("the entry and the way to it only off the road", () => {
    expect([marks({}), marks(ENTRY), marks({ how: "ip" })]).toEqual([["mwa-pin"], ["mwa-way", "mwa-entry", "mwa-pin"], ["mwa-area"]]);
  });
  it.each<[string, Partial<PageYou>, string]>([
    ["on the road: the place alone", {}, ""],
    ["the visitor's position", ENTRY, "Nächste Auffahrt AS Nord – gestrichelt mit Ihrer Position verbunden"],
    ["one guessed from the address of the connection", { ...ENTRY, how: "ip" }, "Nächste Auffahrt AS Nord – gestrichelt mit Ihrem ungefähren Standort verbunden"],
    ["a picked place", { ...ENTRY, how: "ip", picked: true }, "Nächste Auffahrt AS Nord – gestrichelt mit dem gewählten Ort verbunden"],
  ])("the legend: %s", (_, o, said) => expect(each(youMapLegendHtml("de", you(o)), "p")[1] ?? "").toBe(said));
});

describe("the visitor's place read from the around answer", () => {
  const item = (kind: string, id: string | null, along: number | null, situation: string | null = null) => ({ kind, id, along, situation: situation === null ? null : { id: situation } });
  const around = (o: Readonly<Record<string, unknown>> = {}): Around =>
    ({ at: p(50.1), anchor: p(50.1), picked: false, radiusKm: 25, onRoad: true, entry: null, line: [[p(50), p(50.2)]], junctions: [SUED, NORD], items: [], ...o }) as unknown as Around;
  it("its radius in metres, the road's ends and the junctions beside it", () => {
    const y = pageYouOf(around(), "browser", "Kassel", "neg");
    expect([y.radiusM, y.first?.name, y.last?.name, y.between.a?.name, y.between.b?.name, y.place, y.dir, y.entry]).toEqual([25_000, "Süd", "AS Nord", "Süd", "AS Nord", "Kassel", "neg", null]);
    const none = pageYouOf(around({ junctions: [] }), "browser", null);
    expect([none.first, none.last, none.dir]).toEqual([null, null, null]);
  });
  it("the entry only off the road, and only one the road's list holds", () => {
    const entry = (o: Readonly<Record<string, unknown>>) => pageYouOf(around(o), "browser", null).entry;
    expect(entry({ onRoad: false, entry: { j: 1, metres: 900 } })).toEqual({ j: NORD, metres: 900 });
    expect([entry({ onRoad: true, entry: { j: 1, metres: 900 } }), entry({ onRoad: false, entry: { j: 5, metres: 900 } }), entry({ onRoad: false })]).toEqual([null, null, null]);
  });
  it("its rows by kind and id, its reports by their own id and their situation's", () => {
    const items = [item("parking", "p1", 10), item("parking", null, 11), item("parking", "p2", null), item("charging", "c1", 0), item("jam", "j1", 12, "s1"), item("closure", null, 13, "s2"), item("roadworks", "w", null, "s3"), item("camera", "k", 14, "s4"), item("warning", "x", 15)];
    const y = pageYouOf(around({ items }), "browser", null);
    expect([[...y.along.get("parking")!], [...y.along.get("charging")!]]).toEqual([[["p1", 10]], [["c1", 0]]]);
    expect([...y.events]).toEqual([["j1", 12], ["s1", 12], ["s2", 13], ["x", 15]]);
  });
});
