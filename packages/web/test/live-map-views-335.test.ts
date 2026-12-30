/** What the live map decides (`src/features/live-map`), apart from the markup. Every row is SYNTHETIC. */
import { describe, expect, it } from "vitest";
import type { BlockRead } from "../src/blocks/common.js";
import { overlayCredits } from "../src/features/live-map/credits.js";
import { saLayerOf } from "../src/features/live-map/delays.js";
import { inListOrder, strokeShare } from "../src/features/live-map/figure.js";
import { liveFrameOf, pathInFrame } from "../src/features/live-map/frame.js";
import { stationsOf } from "../src/features/live-map/geometry.js";
import { isCreditBlock, isGeoLayer, isHomeFigure, isOverlay, isSaLayer } from "../src/features/live-map/guards.js";
import { LAYER_KEYS, layersOf } from "../src/features/live-map/layers.js";
import { pathsOf } from "../src/features/live-map/lines.js";
import { overlayPayload, type OverlayReads } from "../src/features/live-map/overlay.js";
import { hourShown, hoursOf, type MapRoad, roadsOnMap } from "../src/features/live-map/roads.js";
import { LIVE_MAP_FRAME_MARGIN_KM } from "../src/features/live-map/rules.js";
import { VG2500 } from "../src/generated/vg2500.js";
import { VG2500_KREISE } from "../src/generated/vg2500-kreise.js";

const read = (data: unknown, more: Partial<BlockRead> = {}): BlockRead => ({ data, meta: { generatedAt: "2026-12-24T10:30:00Z", asOf: null, attribution: [], notesByFamily: {} }, heldMs: 0, stale: false, ...more }) as unknown as BlockRead;
const road = (name: string, state: MapRoad["state"], works = false): MapRoad => ({ road: name, state, works, label: name });
const lines = (roads: Readonly<Record<string, unknown>>): unknown => ({ features: Object.entries(roads).map(([name, coordinates]) => ({ properties: { road: name }, geometry: { type: "MultiLineString", coordinates } })) });

describe("the frame around points", () => {
  it("is never smaller than the least, never wider than Germany, always in Germany's aspect; none without a point", () => {
    const one = liveFrameOf([{ lat: 50.9, lon: 7 }]);
    const wide = liveFrameOf([{ lat: 47.5, lon: 6 }, { lat: 55, lon: 14.8 }]);
    for (const f of [one, wide]) expect((f?.h ?? 0) / (f?.w ?? 1)).toBeCloseTo(VG2500.height / VG2500.width, 6);
    expect(one?.w).toBeGreaterThanOrEqual(60);
    expect([wide?.w, wide?.h]).toEqual([VG2500.width, VG2500.height]);
    expect(liveFrameOf([{ lat: Number.NaN, lon: 7 }])).toBeNull();
  });

  it("a road is drawn with a point in the frame or its margin", () => {
    const f = { x: 100, y: 100, w: 50, h: 50 };
    const at = (x: number): boolean => pathInFrame(`M0 0L${String(x)} 120`, f);
    expect([at(120), at(150 + LIVE_MAP_FRAME_MARGIN_KM), at(151 + LIVE_MAP_FRAME_MARGIN_KM)]).toEqual([true, true, false]);
  });

  it("the strokes get finer with the crop", () => {
    expect([strokeShare(null), strokeShare({ x: 0, y: 0, w: VG2500.width / 4, h: 1 })]).toEqual([1, 0.5]);
  });
});

describe("the roads", () => {
  it("a motorway is drawn by its chains of two different points or more; another road is not", () => {
    const paths = pathsOf(lines({ A1: [[[7, 50], [7.5, 51]], [[8, 52], [8.5, 53]]], A2: [[[7, 50]]], A3: [[[7, 50], [7.0001, 50.0001]]], B5: [[[7, 50], [8, 51]]], A4: null }));
    expect([...paths.keys()]).toEqual(["A1"]);
    expect(paths.get("A1")).toMatch(/^M\d+ \d+L\d+ \d+M\d+ \d+L\d+ \d+$/u);
    expect(pathsOf(null).size).toBe(0);
  });

  it("a state the map does not know is none, and then no roadworks and no counts are said", () => {
    const states = { roads: [{ road: "A1", state: "burning", works: true, counts: { closures: 1, jams: 1, warnings: 1, roadworks: 1 } }, { road: "A2", state: "free", works: true, counts: null }] };
    expect(roadsOnMap("de", ["A2", "A1"], states)).toEqual([{ road: "A1", state: null, works: false, label: "A1" }, { road: "A2", state: "free", works: true, label: "A2" }]);
  });

  it("the hours offered are whole hours of a day", () => {
    expect(hoursOf({ hours: [{ hour: 0 }, { hour: 9 }, { hour: 24 }, { hour: -1 }, { hour: 1.5 }, {}] })).toEqual([[0, "00:00"], [9, "09:00"]]);
    expect([hourShown(null), hourShown(7)]).toEqual([null, "07:00"]);
  });

  it("they stand as in the list beside the map, one the list lacks after them", () => {
    const roads = ["A1", "A2", "A3", "A4"].map((r) => road(r, "free"));
    expect(inListOrder(roads, ["A3", "A1"]).map((r) => r.road)).toEqual(["A3", "A1", "A2", "A4"]);
    expect(inListOrder(roads, [])).toEqual(roads);
  });
});

describe("the credits of each combination", () => {
  const p = (x: string): string => `<p class="credit" lang="de">${x}</p>`;
  const said = { lines: p("L"), states: p("S"), stations: p("B"), warn: p("W") };
  const of = (roads: readonly MapRoad[], stations: number, kreise: number): Readonly<Record<string, string>> => overlayCredits("de", { roads, stations, kreise, lines: said });
  const tail = (s: string | undefined): string => [...(s ?? "").matchAll(/<p class="credit" lang="de">([A-Z])<\/p>/gu)].map((m) => m[1]).join("");

  it("each source is named exactly while something of it is drawn", () => {
    const all = of([road("A1", "jam", true), road("A2", "free")], 2, 1);
    expect(Object.keys(all).sort()).toEqual([...LAYER_KEYS].sort());
    expect(["1111", "1000", "0100", "0010", "0001", "0000"].map((k) => tail(all[k]))).toEqual(["LSBW", "LS", "LS", "B", "W", ""]);
  });

  it("free roads owe the lines' credit alone; no station and no warned Kreis owe none", () => {
    const quiet = of([road("A2", "free")], 0, 0);
    expect(["1111", "0100", "0011"].map((k) => tail(quiet[k]))).toEqual(["L", "", ""]);
  });

  it("a key says each toggle", () => {
    expect(layersOf("1010")).toEqual({ roads: true, works: false, rail: true, warn: false });
  });
});

describe("the overlay", () => {
  const [kreis] = VG2500_KREISE.kreise;
  const warn = read({ features: [{ id: kreis?.[0], properties: { level: 2, events: ["FROST"] } }] }, { stale: true });
  const x: OverlayReads = { lines: read(lines({ A1: [[[7, 50], [7.5, 51]]] })), states: read({ hours: [{ hour: 7 }], roads: [] }), stations: null, warn, hour: null };

  it("now: the warned Kreise, and the time of a copy past its life; a past hour replays no weather", () => {
    const now = overlayPayload("de", x);
    expect([now.at, now.kreise?.map((k) => [k[0], k[1]]), now.warnAt]).toEqual([null, [[kreis?.[0], 2]], "11:30"]);
    const past = overlayPayload("de", { ...x, hour: 7 });
    expect([past.at, past.kreise, past.warnAt]).toEqual(["07:00", null, null]);
    expect(overlayPayload("de", { ...x, warn: null }).kreise).toEqual([]);
  });

  it("a warning is named by the official German word, with ours beside it in another language", () => {
    const words = (lang: "de" | "en"): string => overlayPayload(lang, x).kreise?.[0]?.[2] ?? "";
    expect(words("en").startsWith(words("de").replace(" · FROST", " ("))).toBe(true);
    expect(words("de")).not.toContain("(");
  });
});

describe("the stations", () => {
  it("one without a point, a page or a name is left out", () => {
    const at = (slug: unknown, name: unknown, coordinates: unknown, type = "Point") => ({ geometry: { type, coordinates }, properties: { slug, name } });
    expect(stationsOf({ features: [at("a-1", "A", [7, 50]), at("B_1", "B", [7, 50]), at("c", null, [7, 50]), at("d", "D", [7]), at("e", "E", [7, 50], "LineString")] })).toEqual([{ slug: "a-1", name: "A", lat: 50, lon: 7 }]);
  });

  it("the delay layer stands only with a share-alike source to credit; without a station it credits nothing", () => {
    const layer = (items: readonly unknown[], shareAlike: boolean, licence = "CC BY-SA 4.0"): string | null => {
      const r = read({ licence, lines: "", items });
      return saLayerOf("de", { ...r, meta: { ...r.meta, notes: { condition: [], purpose: [] }, attribution: [{ family: "x", publisher: "X", text: "X", licence, licenceUrl: null, url: null, shareAlike }] } } as unknown as BlockRead);
    };
    const row = { slug: "a", state: "late", label: "A" };
    expect(layer([row], true)).toContain('"stations":[["a","late","A"]]');
    expect(layer([], false)).toBe('{"license":"CC BY-SA 4.0","stations":[],"credits":""}');
    for (const none of [layer([row], false), layer([row, { ...row, state: "early" }], true), layer([row], true, "CC BY 4.0")]) expect(none).toBeNull();
  });
});

describe("what the script writes into the page is checked before it is sent", () => {
  const credits = Object.fromEntries(LAYER_KEYS.map((k) => [k, "<p>c</p>"]));
  const overlay = (more: object): boolean => isOverlay(JSON.stringify({ at: null, roads: [["A1", "jam", 1, "A1"]], hours: [], kreise: [], credits, warnAt: null, ...more }));
  const BAD = [
    "<script>x</script>", "<SCRIPT>x</SCRIPT>", "<script \n>x</script \n>", '<p ONCLICK="x">', '<A HREF="//x.example">', "<iframe>", "<svg/onload=x>", "<svg/onload>", "<object data=x>", '<img src="https://x.example/x.png">', "<!--", "<",
    '<p onclick="x">', '<p onclick = "x">', '<p class="x"onclick="x">', '<p style="x">', '<a href="http://x.example">', "<a href='http://x.example'>", "<a href=https://x.example>",
    '<a href="//x.example">', '<a href="/\\\\x.example">', '<a href="/\t/x.example">', '<a href="javascript:x">', '<a href=" https://x.example">', '<a href="">',
  ];

  it("an overlay whose credits carry markup that runs is refused, in every combination", () => {
    expect(overlay({})).toBe(true);
    for (const bad of BAD) for (const k of LAYER_KEYS) expect(overlay({ credits: { ...credits, [k]: bad } }), `${k} ${bad}`).toBe(false);
  });

  it("so are the delay layer, a geometry layer and the home's figure", () => {
    const sa = (html: string): boolean => isSaLayer(JSON.stringify({ license: "CC BY-SA 4.0", stations: [], credits: html }));
    const geo = (html: string): boolean => isGeoLayer("rail", `<g class="lmap__rail">${html}</g>`);
    const home = (html: string): boolean => isHomeFigure(`<figure class="motorway__map motorway-overview lmap" id="lmap-home">${html}</figure>`);
    const credited = (html: string): boolean => home(`<div class="motorway__mapsrc">${html}</footer></div>`);
    for (const check of [sa, geo, credited]) expect([check(""), ...BAD.filter(check)]).toEqual([true]);
    for (const bad of ["<script>", "<svg/onload=x>", '<p onclick = "x">', "<object>", '<img src="x">', '<a href="//x.example">', "<a href='http://x.example'>", `<p title='<div class="motorway__mapsrc">' onclick=x ></footer></div>`]) expect(home(`<div class="motorway__mapsrc"></footer></div>${bad}`), bad).toBe(false);
    // a figure without its credits is not sent
    expect(home("<svg></svg>")).toBe(false);
  });

  it("the words and addresses of a credit are no markup: they never hide the home's map", () => {
    const home = (note: string): boolean => isHomeFigure(`<figure class="motorway__map motorway-overview lmap" id="lmap-home"><div class="motorway__mapsrc"><footer class="sources__line"><p>${note}</p></footer></div></figure>`);
    for (const note of ["Stand online = heute", "kein javascript: hier", '<a href="https://x.example/online=1">X</a>', '<a href="https://x.example/?a= online=1">X</a>']) expect(home(note), note).toBe(true);
  });

  it("a geometry layer links this site's pages alone", () => {
    const linked = (href: string): boolean => isGeoLayer("rail", `<g class="lmap__rail"><a href="${href}" aria-label="x"></a></g>`);
    expect(["/de/station/x", "//host", "https://host", "#x", "/\\host"].map(linked)).toEqual([true, false, false, false, false]);
  });

  it("a credit line links its source and licence by https, and its entry on this site", () => {
    const line = '<p class="credit credit--note" lang="de"><a href="https://x.example/a?b=1&amp;c=2" rel="license noopener noreferrer">© X &lt;Y&gt;</a> · <a class="credit__entry" href="/tr/connect#source-x" lang="tr">E</a> <span class="credit__note" lang="de">on x = <span translate="no">„N“</span></span></p>';
    expect(isCreditBlock(line)).toBe(true);
  });
});
