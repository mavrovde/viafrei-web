/**
 * Owner 2026-12-21 ("improve page descriptions to make them more attractive for indexing"; GSC: most station, road,
 * state and exit pages "URL is unknown" or "Discovered - not indexed"): a sample of every page kind's head, in German
 * and English, built the way its layout builds it — no two pages of one kind share a title or a description, a title
 * is at most 60 characters, a description 70–155 (seo-heads-spec 2026-12-22). And a motorway or exit title is its
 * search phrase, never a status (owner 2026-12-22 09:58: titles stable).
 */
import { describe, expect, it } from "vitest";
import { landNameOf, pageDescription, PAGE_HEAD_COPY } from "@viafrei/design";
import type { BlockRead } from "../src/blocks/common.js";
import { HEAD_DESCRIPTION_MAX, HEAD_DESCRIPTION_MIN, stateHead } from "../src/blocks/heads.js";
import { motorwayPageHead } from "../src/blocks/motorway-page.js";
import type { RoadJunction } from "../src/blocks/motorway-first.js";
import { roadPageHead } from "../src/blocks/road-page.js";
import { fitDescription, fitTitle, motorwayMeta, pageMeta, placeMeta, stationMeta, stopMeta, type PageMeta } from "../src/site/meta.js";
import { LIVE_LANGS } from "../src/site/pages.js";

const LANGS = ["de", "en"] as const;
type L = (typeof LANGS)[number];

const PLACES: readonly string[] = ["Köln", "München", "Frankfurt am Main", "Halle (Saale)", "Neustadt an der Weinstraße", "Berlin", "Garmisch-Partenkirchen"];
const STATIONS: readonly [string, string | null][] = [["Aachen Hbf", "Aachen"], ["Herne Lessingstr.", "Herne"], ["Waltershausen", "Waltershausen"], ["Kleinhalt", "Görlitz"], ["Frankfurt (Main) Hbf", "Frankfurt am Main"], ["Berlin Hauptbahnhof", "Berlin"]];
const ROADS = ["A1", "A7", "A9", "A100", "A661", "A3"];
const exit = (name: string, state: string | null, id: string): RoadJunction => ({ id, number: null, name, kind: "junction", state, lat: 50, lon: 8 });
const EXITS: readonly [string, RoadJunction][] = [
  ["A1", exit("Heiligenhafen-Mitte", "01", "1")],
  ["A14", exit("Parthenaue", "14", "2")],
  ["A14", exit("Wismar", "13", "3")],
  ["A3", exit("Frankfurter Kreuz", "06", "4")],
  ["A9", exit("Dessau-Ost", "15", "5")],
  ["A7", exit("Hamburg-Bahrenfeld", "02", "6")],
  ["A8", exit("Garmisch-Partenkirchen/Murnau/Oberammergau", "09", "7")],
];
const ROAD_PAGES: readonly { road: string; land: string | null }[] = [
  { road: "B 96", land: null },
  { road: "B 1", land: null },
  { road: "L 3047", land: "06" },
  { road: "B 51", land: null },
  { road: "S 177", land: "14" },
];
const STOPS: readonly [string, string, string][] = [
  ["Markt", "Aachen Hbf", "Aachen"],
  ["Bushof", "Aachen Hbf", "Aachen"],
  ["Markt", "Köln Hbf", "Köln"],
  ["Aachen Hbf", "Aachen Hbf", "Aachen"],
  ["Hauptbahnhof/Willy-Brandt-Platz", "Frankfurt (Main) Hbf", "Frankfurt am Main"],
  ["Kurt-Schumacher-Platz", "Berlin Hauptbahnhof", "Berlin"],
];

/** Every kind's heads in one language, each built as its layout builds it (`fitTitle`/`fitDescription` where the layout fits). */
function heads(lang: L): Readonly<Record<string, readonly PageMeta[]>> {
  const fit = (m: PageMeta): PageMeta => ({ title: fitTitle(m.title), description: fitDescription(m.description) });
  return {
    place: PLACES.map((n) => placeMeta(n, lang)),
    station: STATIONS.map(([n, c]) => stationMeta(n, lang, { street: null, zip: null, city: c })),
    motorway: ROADS.map((r) => fit(motorwayPageHead(lang, r, null, null, null))),
    motorwayFallback: ROADS.map((r) => motorwayMeta(r, lang)),
    exit: EXITS.map(([r, j]) => fit(motorwayPageHead(lang, r, j, [j], null))),
    road: ROAD_PAGES.map((m) => fit(roadPageHead(lang, m))),
    state: ["01", "02", "05", "09", "11", "16"].map((k) => fit(stateHead(lang, k, landNameOf(lang, k) ?? k))),
    // a unique head per stop (the stop pages are indexable since the owner's order of 2026-12-22): the same stop name at two stations apart
    stop: STOPS.map(([s, st, town]) => stopMeta(s, st, lang, town)),
  };
}

/** A map read: the roads with a course (a MultiLineString each). */
const lines = (roads: readonly string[]): BlockRead =>
  ({ data: { type: "FeatureCollection", features: roads.map((road) => ({ type: "Feature", properties: { road }, geometry: { type: "MultiLineString", coordinates: [[[8, 50], [9, 51]]] } })) }, meta: {}, heldMs: 0, stale: false }) as unknown as BlockRead;

describe("every page kind's head: unique within its kind, within the lengths a result shows", () => {
  for (const lang of LANGS) {
    for (const [kind, list] of Object.entries(heads(lang))) {
      it(`${lang} ${kind}: titles ≤ 60, descriptions 70–155, none shared`, () => {
        for (const m of list) {
          expect(m.title.length, m.title).toBeLessThanOrEqual(60);
          expect(m.description.length, m.description).toBeGreaterThanOrEqual(HEAD_DESCRIPTION_MIN);
          expect(m.description.length, m.description).toBeLessThanOrEqual(HEAD_DESCRIPTION_MAX);
        }
        expect(new Set(list.map((m) => m.title)).size, list.map((m) => m.title).join(" | ")).toBe(list.length);
        expect(new Set(list.map((m) => m.description)).size).toBe(list.length);
      });
    }
  }

  it("a motorway or exit title is its search phrase, never a status", () => {
    for (const lang of LANGS) {
      const quiet = PAGE_HEAD_COPY[lang].now.nothing;
      expect(motorwayPageHead(lang, "A1", exit("Heiligenhafen-Mitte", "01", "1"), null, null).title).not.toContain(quiet);
      expect(motorwayPageHead(lang, "A9", null, null, null).title).not.toContain(quiet);
    }
    expect(motorwayPageHead("de", "A1", exit("Heiligenhafen-Mitte", "01", "1"), null, null).title).toBe("A1 Ausfahrt Heiligenhafen-Mitte: Sperrung, Baustelle aktuell");
    expect(motorwayPageHead("de", "A7", null, null, null).title).toBe("A7 Stau aktuell: Sperrung, Baustellen, Karte – ViaFrei");
  });

  it("a motorway whose map read answered without its course promises no map (#716), in every language; a failed map read keeps the word", () => {
    for (const lang of LIVE_LANGS) {
      const failed = motorwayPageHead(lang, "A34", null, null, null).title;
      const drawn = motorwayPageHead(lang, "A34", null, null, lines(["A34"])).title;
      const none = motorwayPageHead(lang, "A34", null, null, lines(["A7"])).title;
      expect(drawn, lang).toBe(failed);
      expect(none, lang).not.toBe(drawn);
      expect(none, lang).not.toMatch(/Karte|\bmap\b|карт|hart|harita/iu);
      expect(none.length, lang).toBeLessThanOrEqual(60);
    }
  });

  // owner 2026-12-21 (#1310 B2): no figure in a German or English description — "Alle 16", "300 m" and the motorway
  // index's live sums are gone; a name's own digits (A7, B 51, E10) are names, not figures
  it("the hub pages' German and English descriptions hold no figure", () => {
    for (const lang of ["de", "en"] as const) for (const page of ["motorways", "stations", "states", "start", "news"] as const) expect(pageMeta(page, lang).description, `${lang} ${page}`).not.toMatch(/\d/u);
  });

  it("a stop's head names it with its station, once when they are the same, and holds no walk distance", () => {
    expect(stopMeta("Markt", "Aachen Hbf", "de", "Aachen")).toEqual({
      title: "Markt (Aachen Hbf): Abfahrten, Linien, Störungen – ViaFrei",
      description: "Haltestelle Markt nahe Aachen Hbf: die nächsten Abfahrten mit Linie und Ziel, Störungsmeldungen und der Fußweg zur Station.",
    });
    expect(stopMeta("Aachen Hbf", "Aachen Hbf", "en").title).toBe("Aachen Hbf: departures, lines, alerts – ViaFrei");
    for (const lang of LANGS) expect(stopMeta("Markt", "Aachen Hbf", lang).description).not.toMatch(/\d/u);
  });

  it("the German and English descriptions end in a call to check live, with the source", () => {
    expect(pageDescription("de", { kind: "place", name: "Köln", land: null })).toMatch(/ – jetzt live prüfen, mit Quelle\.$/u);
    expect(pageDescription("en", { kind: "place", name: "Cologne", land: null })).toMatch(/ – check it live now, with sources\.$/u);
  });
});
