/**
 * Owner 2026-12-21 ("improve page descriptions to make them more attractive for indexing"; GSC: most station, road,
 * state and exit pages "URL is unknown" or "Discovered - not indexed"): a sample of every page kind's head, in German
 * and English, built the way its layout builds it — no two pages of one kind share a title or a description, a title
 * is at most 60 characters, a description 70–155 (seo-heads-spec 2026-12-22). And a motorway or exit title is its
 * search phrase, never a status (owner 2026-12-22 09:58: titles stable).
 */
import { describe, expect, it } from "vitest";
import { landNameOf, pageDescription, PAGE_HEAD_COPY } from "@viafrei/design";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { HEAD_DESCRIPTION_MAX, HEAD_DESCRIPTION_MIN, stateHead } from "../src/blocks/heads.js";
import { motorwayPageHead } from "../src/features/motorway/head.js";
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
    motorway: ROADS.map((r) => fit(motorwayPageHead(lang, r, null, null))),
    motorwayFallback: ROADS.map((r) => motorwayMeta(r, lang)),
    exit: EXITS.map(([r, j]) => fit(motorwayPageHead(lang, r, j, [j]))),
    road: ROAD_PAGES.map((m) => fit(roadPageHead(lang, m))),
    state: ["01", "02", "05", "09", "11", "16"].map((k) => fit(stateHead(lang, k, landNameOf(lang, k) ?? k))),
    // a unique head per stop (the stop pages are indexable since the owner's order of 2026-12-22): the same stop name at two stations apart
    stop: STOPS.map(([s, st, town]) => stopMeta(s, st, lang, town)),
  };
}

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
      expect(motorwayPageHead(lang, "A1", exit("Heiligenhafen-Mitte", "01", "1"), null).title).not.toContain(quiet);
      expect(motorwayPageHead(lang, "A9", null, null).title).not.toContain(quiet);
    }
    expect(motorwayPageHead("de", "A1", exit("Heiligenhafen-Mitte", "01", "1"), null).title).toBe("A1 Ausfahrt Heiligenhafen-Mitte: Sperrung, Baustelle aktuell");
    expect(motorwayPageHead("de", "A7", null, null).title).toBe("A7 Stau aktuell: Sperrung, Baustellen – ViaFrei");
  });

  // review of #297: the map word came from the map read and the ends from the junction list, reads that fail while the
  // page answers; a road's head is its name alone, so the A34 (no course) and the A7 (a course) read alike
  it("a motorway's head promises no map and names no ends, the same with or without the junction list (#716, the A34), in every language", () => {
    for (const lang of LIVE_LANGS) {
      const bare = motorwayPageHead(lang, "A34", null, null);
      expect(motorwayPageHead(lang, "A34", null, []), lang).toEqual(bare);
      expect(motorwayPageHead(lang, "A34", null, [{ id: "1", name: "AS Bad Kreuznach", kind: "junction", order: 1 }, { id: "2", name: "AK Kreuztal", kind: "interchange", order: 2 }] as never), lang).toEqual(bare);
      expect(bare.title, lang).not.toMatch(/Karte|\bmap\b|карт|hart|harita|carte|mappa|mapa|kaart|kort|térkép|χάρτ|žemėl|kart/iu);
      expect(bare.title.length, lang).toBeLessThanOrEqual(60);
      expect(bare.description, lang).not.toMatch(/\(/u);
      // the services said "where recorded": a road without a course has none placed
      expect(bare.description, lang).toContain(BLOCKS_COPY[lang].heads.autobahn.more);
      expect(motorwayMeta("A34", lang), lang).toEqual(bare);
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
