/** The map under a place's traffic light: which rows it marks, in what order and colour, where a mark leads, and what the words under it say. */
import { describe, expect, it } from "vitest";
import { placeMapHtml, roadMark, type PlaceMapMark } from "../src/blocks/place-map.js";
import type { BlockRead } from "../src/blocks/common.js";
import { answer, each, hours, NOON, report, words } from "./fixtures/motorway-decisions.js";

type Row = Readonly<Record<string, unknown>>;
const C = { lat: 51.3, lon: 9.5 };
const READ = answer([], ["polizei", "autobahn", "stadt"]);
const mark = (o: Partial<PlaceMapMark> = {}): PlaceMapMark => ({ kind: "road", card: "roads", state: "yellow", at: C, anchor: "a", titleHtml: "Stau", word: "Stau", family: "polizei", read: READ, ...o });
/** So far north of the place. */
const north = (km: number) => ({ lat: 51.3 + km / 111.2, lon: 9.5 });
const map = (marks: readonly PlaceMapMark[], { radiusM = 5_000, asOf = NOON as Date | null } = {}): string => placeMapHtml("de", C, radiusM, marks, asOf, NOON);
const anchors = (html: string): string[] => [...html.matchAll(/<a class="map-link[^"]*" href="#([^"]*)"/gu)].map((m) => m[1]!);
const twin = (html: string): string => each(html, "desc")[0] ?? "";

describe("a road row's mark", () => {
  const ROW = { location: C, road: "B 3" };
  const of = (s: Row): PlaceMapMark | null => roadMark("de", { ...report("jams", { ...ROW, ...s }).s }, "a", "roads", READ, NOON);
  const LATER = { validity: { from: hours(2), until: null } };
  it.each<[string, Row, string]>([
    ["a closure in force", { kind: "closure" }, "red"],
    ["a closure still to come", { kind: "closure", ...LATER }, "yellow"],
    ["works that block the road", { kind: "roadworks", blocked: true }, "red"],
    ["works that do not", { kind: "roadworks" }, "yellow"],
    ["a jam of half an hour", { kind: "jam", delayMin: 30 }, "red"],
    ["a shorter one", { kind: "jam", delayMin: 29 }, "yellow"],
    ["an accident with such a delay", { kind: "accident", delayMin: 45 }, "red"],
    ["a jam without a delay", { kind: "jam" }, "yellow"],
    ["works with a delay", { kind: "roadworks", delayMin: 45 }, "yellow"],
  ])("%s", (_, s, state) => expect(of(s)?.state).toBe(state));
  it("its kind and its road, the road kept as a name; none without a place", () => {
    expect(of({ kind: "jam", road: " B 3 " })?.titleHtml).toBe('Verkehrsmeldung <tspan translate="no">B 3</tspan>');
    expect([of({ kind: "jam", road: " " })?.titleHtml, of({ kind: "jam", road: null })?.titleHtml]).toEqual(["Verkehrsmeldung", "Verkehrsmeldung"]);
    expect(of({ location: null })).toBeNull();
  });
  it("its own source first, then those that state it too", () => {
    const m = of({ sourceFamily: "polizei", alsoFrom: ["autobahn", "stadt"] });
    expect([m?.family, m?.also]).toEqual(["polizei", ["autobahn", "stadt"]]);
  });
});

describe("the marks drawn", () => {
  it("none of the map without the place's point", () => expect(placeMapHtml("de", null, 5_000, [mark()], NOON, NOON)).toBe(""));
  it("red rows first, then yellow ones, then sites; the nearest of each first", () => {
    const marks = [mark({ kind: "parking", state: "neutral", anchor: "p" }), mark({ anchor: "far", at: north(3) }), mark({ anchor: "near", at: north(-1) }), mark({ state: "red", anchor: "red-far", at: north(4) }), mark({ state: "red", anchor: "red", at: north(2) }), mark({ kind: "station", state: "neutral", anchor: "s", at: north(1) })];
    expect(anchors(map(marks))).toEqual(["red", "red-far", "near", "far", "p", "s"]);
  });
  it("two alike keep the cards' order", () => expect(anchors(map([mark({ anchor: "one" }), mark({ anchor: "two" })]))).toEqual(["one", "two"]));
  it("only those inside the frame, which is a little wider than the circle", () => {
    const at = (km: number, side: number) => ({ lat: 51.3, lon: 9.5 + (side * km) / 69.5 });
    const marks = [mark({ anchor: "n", at: north(5.4) }), mark({ anchor: "nn", at: north(6) }), mark({ anchor: "s", at: north(-5.4) }), mark({ anchor: "ss", at: north(-6) }), mark({ anchor: "e", at: at(5.4, 1) }), mark({ anchor: "ee", at: at(6, 1) }), mark({ anchor: "w", at: at(5.4, -1) }), mark({ anchor: "ww", at: at(6, -1) })];
    expect([...anchors(map(marks))].sort()).toEqual(["e", "n", "s", "w"]);
  });
  it("a mark on the frame's very edge is drawn", () => expect(anchors(map([mark()], { radiusM: 0 }))).toEqual(["a"]));
  it("forty at most, the rest counted", () => {
    const many = (n: number): string => map(Array.from({ length: n }, () => mark()));
    expect([anchors(many(43)).length, anchors(many(40)).length]).toEqual([40, 40]);
    expect(twin(many(43))).toContain(" 3 weitere Gründe in den Listen unten.");
    expect(twin(many(40))).not.toContain("weitere");
  });
  it("each links to its row and is named for its card; an address that is no row of ours is drawn without a link", () => {
    const html = map([mark({ kind: "charging", card: "charging", state: "neutral", anchor: "c-1", titleHtml: "Laden" }), mark({ anchor: "https://x.test", titleHtml: "Fremd" })]);
    expect(html).toMatch(/<a class="map-link pam-mark--in-charging" href="#c-1"><title>Laden<\/title>/u);
    expect(html).not.toMatch(/x\.test|Fremd/u);
    expect(html.match(/class="pam-mark /gu)).toHaveLength(2);
  });
  it("a picture without a link is an image, one with links a group", () => {
    const role = (html: string): string => /<svg class="pam__svg"[^>]* role="(\w+)"/u.exec(html)![1]!;
    expect([role(map([])), role(map([mark()]))]).toEqual(["img", "group"]);
  });

  /** The shape's own box around the point (its middle), in the drawing's units. */
  const boxOf = (kind: PlaceMapMark["kind"]): { readonly box: readonly number[]; readonly middle: readonly number[] } => {
    const html = map([mark({ kind, state: "neutral" })]);
    const el = /<(?:circle|rect|path) class="pam-mark [^>]*>/u.exec(html)![0];
    const n = (name: string): number => Number(new RegExp(` ${name}="(-?[\\d.]+)"`, "u").exec(el)![1]);
    const centre = /<circle class="pam-centre" cx="(-?[\d.]+)" cy="(-?[\d.]+)"/u.exec(html)!;
    const middle = [Number(centre[1]), Number(centre[2])];
    if (el.startsWith("<circle")) return { middle, box: [n("cx") - n("r"), n("cy") - n("r"), n("cx") + n("r"), n("cy") + n("r")] };
    if (el.startsWith("<rect")) return { middle, box: [n("x"), n("y"), n("x") + n("width"), n("y") + n("height")] };
    const pts = [...el.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/gu)].map((m) => [Number(m[1]), Number(m[2])] as const);
    const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
    return { middle, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
  };
  it.each(["road", "parking", "charging", "station"] as const)("a %s stands around its own point, as large as every other", (kind) => {
    const { box, middle } = boxOf(kind);
    const [x0, y0, x1, y1] = box as [number, number, number, number];
    expect((x0 + x1) / 2).toBeCloseTo(middle[0]!, 1);
    expect((y0 + y1) / 2).toBeCloseTo(middle[1]!, 1);
    expect([x1 - x0, y1 - y0].map((v) => Math.round(v * 10))).toEqual([3, 3]);
  });
  it("the frame lies around the place, the circle inside it", () => {
    const html = map([]);
    const [x, y, w, h] = /viewBox="([^"]*)"/u.exec(html)![1]!.split(" ").map(Number) as [number, number, number, number];
    const [, cx, cy, r] = /<circle class="pam-radius" cx="([^"]*)" cy="([^"]*)" r="([^"]*)"/u.exec(html)!.map(Number) as [number, number, number, number];
    expect([x + w / 2 - cx, y + h / 2 - cy].map((v) => Math.abs(Math.round(v * 10)))).toEqual([0, 0]);
    expect([r, w, h]).toEqual([5, 11.5, 11.5]);
  });
});

describe("the words under it", () => {
  it("how many marks, how many of each kind, and as of when", () => {
    expect(twin(map([mark(), mark({ word: "Baustelle" }), mark()]))).toBe("Auf der Karte markierte Gründe: 3. Die Liste der Gründe ist die Karte in Worten. 2 × Stau, 1 × Baustelle. Stand 12:00.");
    expect(twin(map([], { asOf: null }))).toBe("Auf der Karte markierte Gründe: 0. Die Liste der Gründe ist die Karte in Worten.");
  });
  it("one blank between its sentences", () => expect(/<desc[^>]*>([^<]*)</u.exec(map([], { asOf: null }))![1]).not.toMatch(/ {2}| $/u));
  it("the caption names the Stand, where one is known", () => {
    const caption = (asOf: Date | null): string => each(map([], { asOf }), "figcaption")[0]!;
    expect([caption(NOON), caption(null)]).toEqual(["Schematische Karte – keine Navigation. Stand 12:00", "Schematische Karte – keine Navigation."]);
  });
  it("in a language whose words begin small, the sentence begins with a capital", () => {
    expect(each(placeMapHtml("en", C, 5_000, [], NOON, NOON), "desc")[0]).toMatch(/ As of 12:00\.$/u);
  });
  it("credits the sources of the marks shown and no other, each from its own answer", () => {
    const other: BlockRead = answer([], ["stadt", "polizei"]);
    const credits = (marks: readonly PlaceMapMark[]): string[] => each(map(marks), "p", 'class="credit[^"]*"').map((x) => x.split(",")[0]!);
    expect(credits([mark(), mark({ also: ["autobahn"] })])).toEqual(["Amt polizei", "Amt autobahn"]);
    expect(credits([mark({ family: "autobahn" }), mark({ family: "stadt", read: other })])).toEqual(["Amt autobahn", "Amt stadt"]);
    expect(credits([])).toEqual([]);
  });
  it("a frame wide enough for the borders' shapes credits them", () => {
    expect(words(map([], { radiusM: 60_000 }))).toContain("BKG");
    expect(words(map([]))).not.toContain("BKG");
  });
});
