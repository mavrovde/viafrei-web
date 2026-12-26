/** What stands around a map's own line, decided before it is drawn (`features/map/view.ts`, `shields.ts`, `names.ts`). SYNTHETIC frame, roads and towns. */
import { describe, expect, it } from "vitest";
import { renderContext } from "../src/features/map/context.js";
import { overlaps, type Pt } from "../src/features/map/geometry.js";
import { contextSources, type MapContext } from "../src/features/map/layers.js";
import { shieldBox } from "../src/features/map/shields.js";
import { STREETS_BYTES_ZOOMED, streetsSvg } from "../src/features/map/streets.js";
import { type ContextAsk, contextOf } from "../src/features/map/view.js";

const vb = { x: 0, y: 0, w: 110, h: 110 };
const across = (y: number, from = 0, to = 110): Pt[] => [{ x: from, y }, { x: to, y }];
const context = (o: Partial<MapContext> = {}): MapContext => ({ towns: [], network: new Map(), ...o });
const base = { outline: "M0 0L110 0L110 110L0 110z", borders: "M0 55L110 55", lands: [{ name: "Nord", x: 50, y: 20 }, { name: "Sued", x: 50, y: 90 }], borderLands: [[0, 1]] as const };
const ask = (o: Partial<ContextAsk> = {}): ContextAsk => ({ vb, u: 1, mode: "zoomed", radiusKm: 50, road: "A1", context: context(), base, ...o });
const roads = (...xs: readonly (readonly [string, Pt[]])[]): MapContext => context({ network: new Map(xs.map(([road, line]) => [road, [line]])) });

describe("the ground of a zoomed map", () => {
  it("is VG2500 from a radius of 25 km on, VG250's lines below it, and the overview's own", () => {
    expect([25, 24.9].map((radiusKm) => contextOf(ask({ radiusKm }), []).ground?.by)).toEqual(["vg2500", "vg250"]);
    expect(contextOf(ask({ mode: "overview" }), []).ground).toBeNull();
  });
  it("owes VG250 only for a line inside the frame", () => {
    const owed = (y: number): string[] => contextSources(renderContext(ask({ radiusKm: 5, vg250: [{ kind: "land", runs: [across(y)] }] })).drawn);
    expect([owed(30), owed(300)]).toEqual([["bkg_vg250"], []]);
  });
});

describe("the shields", () => {
  const link = (road: string, at: Pt) => ({ road, at, href: `/${road}`, label: road, lamp: "red" as const });
  it("stand on no other label and are at most six, the longest road first; the page's own road has none", () => {
    const many = roads(["A1", across(5)], ...Array.from({ length: 9 }, (_, i) => [`A${String(i + 2)}`, across(8 + i * 11, 0, 60 + i)] as const));
    const { shields } = contextOf(ask({ context: many }), []);
    expect(shields.map((s) => s.road)).toEqual(["A10", "A9", "A8", "A7", "A6", "A5"]);
    const boxes = shields.map((s) => shieldBox(s.at, s.w, s.h));
    expect(boxes.some((a, i) => boxes.some((b, k) => k > i && overlaps(a, b)))).toBe(false);
  });
  it("link an interchange inside the frame once, and a road without a page gets none", () => {
    const o = { context: roads(["A2", across(20)], ["A3", across(40)], ["A4", across(80)]), shieldLinks: [link("A2", { x: 50, y: 50 }), link("A9", { x: 500, y: 50 })], roadLink: (road: string) => (road === "A3" ? null : { href: `/r/${road}`, label: road }) };
    expect(contextOf(ask(o), []).shields.map((s) => [s.road, s.lamp, s.to?.href])).toEqual([["A2", "red", "/A2"], ["A4", null, "/r/A4"]]);
    expect(contextOf(ask({ ...o, mode: "overview" }), []).shields).toEqual([]);
  });
});

describe("the names", () => {
  it("put each Land on its own side of a border that crosses the frame", () => {
    const lands = contextOf(ask(), []).lands;
    expect(lands.map((l) => [l.text, l.y < 55])).toEqual([["Nord", true], ["Sued", false]]);
    expect(contextOf(ask({ radiusKm: 5 }), []).lands).toEqual([]);
  });
  it("name at most twelve things on a zoomed map, the largest towns, and on the overview only large ones", () => {
    const towns = Array.from({ length: 30 }, (_, i) => ({ name: `T${String(i)}`, x: 8 + (i % 6) * 18, y: 12 + Math.floor(i / 6) * 20, pop: 200_000 - i * 10_000 }));
    const zoomed = contextOf(ask({ radiusKm: 5, context: context({ towns }) }), []).towns;
    expect(zoomed.map((t) => t.text)).toEqual(towns.slice(0, 12).map((t) => t.name));
    expect(contextOf(ask({ mode: "overview", base: { outline: "", borders: "" }, context: context({ towns }) }), []).towns).toHaveLength(11);
  });
});

describe("the streets", () => {
  const frame = { x0: 0, y0: 0, x1: 110, y1: 110 };
  it("leave out a class over the budget with every class after it, and owe their source only when drawn", () => {
    const d = "M0 10L110 10";
    const classes = [{ cls: 6, d }, { cls: 1, d }, { cls: 3, d: `M0 10${"L110 10L0 11".repeat(4000)}` }];
    expect(streetsSvg({ classes }, frame, 1, STREETS_BYTES_ZOOMED).classes).toEqual([1]);
    const owed = (y: number): string[] => contextSources(renderContext(ask({ radiusKm: 5, context: context({ streets: { classes: [{ cls: 1, d: `M0 ${String(y)}L110 ${String(y)}` }] } }) })).drawn);
    expect([owed(10), owed(900)]).toEqual([["osm_streets"], []]);
  });
});
