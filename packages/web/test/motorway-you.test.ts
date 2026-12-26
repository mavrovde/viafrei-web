/**
 * The position on a motorway page rendered for a radius (`motorway-you.ts`): the cards keep the around answer's own
 * rows by id (#901), a row it cannot name by its rule, the divider and badges (#982), and the map's marks.
 */
import { describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import type { AroundJunction } from "../src/features/motorway/around.js";
import { aheadBehind, alongByRule, betweenOf, eventAlong, HERE_M, keptOf, youListHtml, youMapLegendHtml, youMapSvg, type PageYou } from "../src/blocks/motorway-you.js";
import { youReadsOf } from "../src/features/motorway/layer-rows.js";
import type { BlockRead } from "../src/blocks/common.js";

// a straight north-south line of 0.01° steps (~1.1 km), junctions at every fifth point
const LINE = [Array.from({ length: 61 }, (_, i) => ({ lat: 51 + i * 0.01, lon: 9.5 }))];
const J = (k: number, name: string): AroundJunction => ({ id: `lcl:${String(k)}`, type: "AS", no: String(k), name, lat: 51 + k * 0.01, lon: 9.5 });
const JS = [J(0, "Süd"), J(20, "Mitte-Süd"), J(30, "Mitte"), J(40, "Mitte-Nord"), J(60, "Nord")];

const you = (o: Partial<PageYou> = {}): PageYou => ({
  at: { lat: 51.3, lon: 9.5 },
  how: "browser",
  picked: false,
  place: null,
  radiusM: 10_000,
  anchor: { lat: 51.3, lon: 9.5 },
  onRoad: true,
  entry: null,
  between: betweenOf(LINE, JS, { lat: 51.305, lon: 9.5 }),
  first: JS[0]!,
  last: JS.at(-1)!,
  along: new Map([
    ["parking", new Map([["p:1", 2_000], ["p:2", -4_000]])],
    ["charging", new Map([["s1", 100]])],
  ]),
  line: LINE,
  events: new Map([["sit:1", 3_000]]),
  dir: null,
  ...o,
});

/** A row of the list: its whole text and each badge's classes and words. */
const rowOf = (html: string, sel: string): { readonly words: string; readonly badges: readonly string[] } => {
  const e = first(html, sel);
  return { words: e === null ? "" : text(e), badges: e === null ? [] : all(e, "span.mwk__rel").map((s) => `${s.attrs["class"] ?? ""}: ${text(s)}`) };
};

describe("the rows a radius keeps", () => {
  it("keeps exactly the rows the answer names, by id, with its along metres", () => {
    const rows = [{ id: "p:1", at: null }, { id: "p:3", at: { lat: 51.3, lon: 9.5 } }, { id: "p:2", at: null }, { id: null, at: null }];
    expect(keptOf(you(), "parking", rows)).toEqual([{ i: 0, d: 2_000 }, { i: 2, d: -4_000 }]);
  });

  it("holds a row the answer cannot name by its rule: along at most r from the anchor and crow at most r", () => {
    expect(alongByRule(you(), { lat: 51.35, lon: 9.5 })).toBeCloseTo(5_560, -2);
    expect(alongByRule(you(), { lat: 51.25, lon: 9.5 })).toBeCloseTo(-5_560, -2);
    expect(alongByRule(you(), { lat: 51.42, lon: 9.5 })).toBeNull();
    // within r along but more than r as the crow flies from the position
    expect(alongByRule(you({ at: { lat: 51.3, lon: 9.65 } }), { lat: 51.3, lon: 9.5 })).toBeNull();
  });

  it("filters the parking, car-park and charging reads; with no position they are as read", () => {
    const read = (data: unknown): BlockRead => ({ data, meta: { attribution: [], notesByFamily: {} }, heldMs: 0, stale: false }) as unknown as BlockRead;
    const p = read([{ id: "p:1", location: { lat: 51.3, lon: 9.5 } }, { id: "p:9", location: { lat: 51.3, lon: 9.5 } }]);
    const cp = read({ road: "A7", carParks: [{ id: "way/1", location: { lat: 51.31, lon: 9.5 } }, { id: "way/2", location: { lat: 51.5, lon: 9.5 } }] });
    const ch = read({ road: "A7", sites: [{ siteId: "s1", location: { lat: 51.3, lon: 9.5 } }, { siteId: "s2", location: { lat: 51.3, lon: 9.5 } }] });
    const r = youReadsOf(you(), p, cp, ch);
    expect((r.parking!.data as { id: string }[]).map((x) => x.id)).toEqual(["p:1"]);
    expect((r.carParks!.data as { carParks: { id: string }[] }).carParks.map((x) => x.id)).toEqual(["way/1"]);
    expect((r.charging!.data as { sites: { siteId: string }[] }).sites.map((x) => x.siteId)).toEqual(["s1"]);
    expect(youReadsOf(null, p, cp, ch)).toEqual({ parking: p, carParks: cp, charging: ch });
  });
});

describe("the list around the person", () => {
  const rows = [
    { li: '<li id="a">A</li>', d: 2_000 },
    { li: '<li id="b">B</li>', d: -4_000 },
    { li: '<li id="c">C</li>', d: HERE_M - 1 },
    { li: '<li id="d">D</li>', d: null },
  ];

  it("on the road: road order, 'Sie sind hier' between the two junctions, here-rows under it, loose rows last", () => {
    const html = youListHtml("de", you(), rows);
    expect(html.indexOf('id="b"')).toBeLessThan(html.indexOf("mwk__you"));
    expect(html.indexOf("mwk__you")).toBeLessThan(html.indexOf('id="a"'));
    expect(html.indexOf('id="a"')).toBeLessThan(html.indexOf('id="d"'));
    const here = all(html, "li.mwk__you");
    expect(here.map((e) => e.attrs["class"])).toEqual(["mwk__you"]);
    expect(here.map((e) => all(e, "span.mw-key.mw-key--you").map((k) => [k.attrs["aria-hidden"], text(k)]))).toEqual([[["true", ""]]]);
    expect(here.map((e) => all(e, "strong").map(text))).toEqual([["Sie sind hier"]]);
    expect(here.map(text)[0]).toMatch(/^ Sie sind hier – zwischen /u);
    expect(html).toContain("AS Mitte");
    expect(all(html, "ul.mwk__herelist li").map((e) => e.attrs["id"])).toEqual(["c"]);
    expect(rowOf(html, "ul.mwk__herelist li#c")).toEqual({ words: "hier bei Ihnen C", badges: ["mwk__rel mwk__rel--here: hier bei Ihnen"] });
    expect(rowOf(html, "li#a")).toEqual({ words: "↓ 2,0 km Richtung Nord A", badges: ["mwk__rel mwk__rel--towards: ↓ 2,0 km Richtung Nord"] });
    expect(all(html, 'li#a span[aria-hidden="true"]').map(text)).toEqual(["↓"]);
    expect(rowOf(html, "li#d")).toEqual({ words: "D", badges: [] });
  });

  it("off the road: the entry's divider with its map link, every badge 'ab der Auffahrt'", () => {
    const html = youListHtml("de", you({ onRoad: false, entry: { j: JS[2]!, metres: 17_000 } }), rows);
    expect(all(html, "li.mwk__you.mwk__you--entry")).toHaveLength(1);
    expect(html).toMatch(/Wenn Sie an der nächsten Auffahrt .*AS Mitte.* auffahren \(17 km von Ihrem Standort\), sind Sie hier<\/strong> · <a /u);
    expect(html).not.toContain("Sie sind hier –");
    expect(html).toContain("ab der Auffahrt Richtung Nord");
    expect(html).toContain("an der Auffahrt");
  });

  it("D13 with a direction: ahead and behind badges, the rows behind folded above the list under their count", () => {
    const html = youListHtml("de", you({ dir: "pos" }), rows);
    expect(html.startsWith('<details class="pcard__more mwk__behindbox"><summary class="pcard__moresum">1 hinter Ihnen</summary>')).toBe(true);
    expect(rowOf(html, "li#b.mwk__behind")).toEqual({ words: "↑ 4,0 km hinter Ihnen B", badges: ["mwk__rel mwk__rel--behind: ↑ 4,0 km hinter Ihnen"] });
    expect(rowOf(html, "li#a")).toEqual({ words: "↓ 2,0 km vor Ihnen A", badges: ["mwk__rel mwk__rel--ahead: ↓ 2,0 km vor Ihnen"] });
    expect(first(html, "li#a")?.attrs["class"]).toBeUndefined();
    expect(html).not.toContain("Richtung");
    // the road list itself starts at the divider: nothing behind stands in it
    const road = html.slice(html.indexOf("mwk__road"));
    expect(road).not.toContain('id="b"');
  });

  it("D13 against the road's order: the travel order reverses, the far side is ahead", () => {
    const html = youListHtml("de", you({ dir: "neg" }), rows);
    expect(html).toContain("1 hinter Ihnen");
    expect(all(html, "li#a.mwk__behind")).toHaveLength(1);
    expect(html).toContain("4,0 km vor Ihnen</span> B");
    expect(html.indexOf("mwk__you")).toBeLessThan(html.indexOf('<li id="b"'));
  });

  it("D13 without a direction: nothing folded, every badge towards the road's end", () => {
    const html = youListHtml("de", you(), rows);
    expect(html).not.toContain("mwk__behindbox");
    expect(html).not.toContain("mwk__behind");
    expect(html).toContain("Richtung Süd");
  });

  it("a report's place: the answer's own along by id, else by the rule, else none", () => {
    expect(eventAlong(you(), "sit:1", null)).toBe(3_000);
    expect(eventAlong(you(), "sit:9", { lat: 51.35, lon: 9.5 })).toBeCloseTo(5_560, -2);
    expect(eventAlong(you(), "sit:9", null)).toBeNull();
  });

  it("a picked place names itself on the off-road divider", () => {
    const html = youListHtml("de", you({ onRoad: false, picked: true, place: "Kassel", entry: { j: JS[2]!, metres: 17_000 } }), rows);
    expect(html).toContain("(17 km von Kassel)");
  });
});

describe("the stretch ahead and behind (D13)", () => {
  const CH = [[{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }], [{ x: 4, y: 0 }, { x: 5, y: 0 }]];
  it("cuts the line at the nearest point; the cut point is on both sides", () => {
    expect(aheadBehind(CH, { x: 1.1, y: 0 }, "pos")).toEqual({ ahead: [CH[0]!.slice(1), CH[1]], behind: [CH[0]!.slice(0, 2)] });
    expect(aheadBehind(CH, { x: 1.1, y: 0 }, "neg")).toEqual({ ahead: [CH[0]!.slice(0, 2)], behind: [CH[0]!.slice(1), CH[1]] });
  });
  it("no direction, no line: nothing", () => {
    expect(aheadBehind(CH, { x: 1, y: 0 }, null)).toBeNull();
    expect(aheadBehind([], { x: 1, y: 0 }, "pos")).toBeNull();
  });
});

describe("the map's marks", () => {
  const frame = (lat: number, lon: number): { x: number; y: number } => ({ x: lon * 100, y: -lat * 100 });
  const r1 = (v: number): string => String(Math.round(v * 10) / 10);

  it("on the road: the pin alone, and its legend line", () => {
    const svg = youMapSvg(you(), 1, frame, r1);
    expect(svg).toMatch(/^<g class="mwa-you"><path class="mwa-halo"[^>]*\/><path class="mwa-pin"/u);
    expect(svg).not.toContain("mwa-way");
    expect(youMapLegendHtml("de", you())).toBe('<p class="mwa__legend"><span class="mw-key mw-key--you" aria-hidden="true"></span>Ihr Standort (gerundet, ca. 500 m)</p>');
  });

  it("off the road: the dashed way, the entry mark, then the pin; the entry's legend line", () => {
    const off = you({ onRoad: false, entry: { j: JS[2]!, metres: 17_000 } });
    const svg = youMapSvg(off, 1, frame, r1);
    expect(svg.indexOf("mwa-way")).toBeLessThan(svg.indexOf("mwa-entry"));
    expect(svg.indexOf("mwa-entry")).toBeLessThan(svg.indexOf("mwa-pin"));
    expect(youMapLegendHtml("de", off)).toMatch(/<p class="mwa__legend mwa__legend--entry"><span class="mw-key mw-key--entry" aria-hidden="true"><\/span>Nächste Auffahrt .*AS Mitte.* – gestrichelt mit Ihrer Position verbunden<\/p>$/u);
  });
});
