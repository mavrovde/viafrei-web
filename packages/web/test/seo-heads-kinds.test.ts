/**
 * Owner 2026-12-21 ("improve page descriptions to make them more attractive for indexing"; GSC: most station, road,
 * state and exit pages "URL is unknown" or "Discovered - not indexed"): a sample of every page kind's head, in German
 * and English, built the way its layout builds it — no two pages of one kind share a title or a description, a title
 * is at most 60 characters, a description 120–160. And a quiet motorway or exit keeps its search title (#1175's station
 * rule), never "nichts gemeldet".
 */
import { describe, expect, it } from "vitest";
import { landNameOf, pageDescription, PAGE_HEAD_COPY } from "@viafrei/design";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { evergreenTitle, motorwayDescription } from "../src/blocks/motorway-page.js";
import type { RoadJunction } from "../src/blocks/motorway-first.js";
import { roadPageTitle } from "../src/blocks/road-page.js";
import { fitDescription, fitTitle, motorwayMeta, pageMeta, placeMeta, stationMeta, stopMeta, type PageMeta } from "../src/site/meta.js";
import { LIVE_LANGS } from "../src/site/pages.js";

const LANGS = ["de", "en"] as const;
type L = (typeof LANGS)[number];

const PLACES: readonly [string, string][] = [["Köln", "05"], ["München", "09"], ["Frankfurt am Main", "06"], ["Halle (Saale)", "15"], ["Neustadt an der Weinstraße", "07"], ["Berlin", "11"], ["Garmisch-Partenkirchen", "09"]];
const STATIONS: readonly [string, string | null, string][] = [["Aachen Hbf", "Aachen", "05"], ["Herne Lessingstr.", "Herne", "05"], ["Waltershausen", "Waltershausen", "16"], ["Kleinhalt", "Görlitz", "14"], ["Frankfurt (Main) Hbf", "Frankfurt am Main", "06"], ["Berlin Hauptbahnhof", "Berlin", "11"]];
const ROADS = ["A1", "A7", "A9", "A100", "A661", "A3"];
const exit = (name: string, state: string | null, id: string): RoadJunction => ({ id, number: null, name, kind: "exit", state, lat: 50, lon: 8 });
const EXITS: readonly [string, RoadJunction][] = [
  ["A1", exit("Heiligenhafen-Mitte", "SH", "1")],
  ["A14", exit("Parthenaue", "SN", "2")],
  ["A14", exit("Wismar", "MV", "3")],
  ["A3", exit("Frankfurter Kreuz", "HE", "4")],
  ["A9", exit("Dessau-Ost", "ST", "5")],
  ["A7", exit("Hamburg-Bahrenfeld", "HH", "6")],
  ["A8", exit("Garmisch-Partenkirchen/Murnau/Oberammergau", "BY", "7")],
];
const ROAD_PAGES: readonly { road: string; land: string | null; place: string | null }[] = [
  { road: "B 96", land: null, place: "Berlin" },
  { road: "B 1", land: null, place: "Dortmund" },
  { road: "L 3047", land: "HE", place: "Hohenahr" },
  { road: "B 51", land: null, place: "Köln" },
  { road: "K 12", land: "BY", place: null },
];

/** Every kind's heads in one language, each built as its layout builds it (`fitTitle`/`fitDescription` where the layout fits). */
function heads(lang: L): Readonly<Record<string, readonly PageMeta[]>> {
  const mw = BLOCKS_COPY[lang].mw;
  return {
    place: PLACES.map(([n, k]) => placeMeta(n, lang, null, landNameOf(lang, k))),
    station: STATIONS.map(([n, c, k]) => stationMeta(n, lang, c, null, landNameOf(lang, k))),
    motorway: ROADS.map((r) => ({ title: fitTitle(evergreenTitle(lang, r, null, mw)), description: fitDescription(motorwayDescription(lang, r, null, null)) })),
    motorwayFallback: ROADS.map((r) => motorwayMeta(r, lang)),
    exit: EXITS.map(([r, j]) => ({ title: fitTitle(evergreenTitle(lang, r, j, mw)), description: fitDescription(motorwayDescription(lang, r, j, [j])) })),
    road: ROAD_PAGES.map((m) => ({
      title: fitTitle(roadPageTitle(lang, { road: m.road, land: m.land, mainPlace: m.place === null ? null : { ags: "00000000", name: m.place, slug: m.place.toLowerCase() } })),
      description: fitDescription(pageDescription(lang, { kind: "road", name: m.road })),
    })),
    state: ["01", "02", "05", "09", "11", "16"].map((k) => {
      const land = landNameOf(lang, k) ?? k;
      return { title: fitTitle(`${BLOCKS_COPY[lang].state.title.replace("{land}", land)} – ViaFrei`), description: fitDescription(pageDescription(lang, { kind: "state", name: land })) };
    }),
    // a unique head per stop (the page is indexable and listed in the stop sitemaps since the owner's order of 2026-12-22) — the stop with its station, the same stop name at two stations apart
    stop: [["Markt", "Aachen Hbf"], ["Bushof", "Aachen Hbf"], ["Markt", "Köln Hbf"], ["Aachen Hbf", "Aachen Hbf"], ["Hauptbahnhof/Willy-Brandt-Platz", "Frankfurt (Main) Hbf"], ["Kurt-Schumacher-Platz", "Berlin Hauptbahnhof"]].map(([s, st]) => stopMeta(s ?? "", st ?? "", lang)),
  };
}

describe("every page kind's head: unique within its kind, within the lengths a result shows", () => {
  for (const lang of LANGS) {
    for (const [kind, list] of Object.entries(heads(lang))) {
      it(`${lang} ${kind}: titles ≤ 60, descriptions 120–160, none shared`, () => {
        for (const m of list) {
          expect(m.title.length, m.title).toBeLessThanOrEqual(60);
          expect(m.description.length, m.description).toBeGreaterThanOrEqual(120);
          expect(m.description.length, m.description).toBeLessThanOrEqual(160);
        }
        expect(new Set(list.map((m) => m.title)).size, list.map((m) => m.title).join(" | ")).toBe(list.length);
        expect(new Set(list.map((m) => m.description)).size).toBe(list.length);
      });
    }
  }

  it("a quiet motorway or exit keeps its search title, never the quiet status (#1175's station rule)", () => {
    for (const lang of LANGS) {
      const mw = BLOCKS_COPY[lang].mw;
      const quiet = PAGE_HEAD_COPY[lang].now.nothing;
      expect(evergreenTitle(lang, "A1", exit("Heiligenhafen-Mitte", "SH", "1"), mw)).not.toContain(quiet);
      expect(evergreenTitle(lang, "A9", null, mw)).not.toContain(quiet);
    }
    expect(evergreenTitle("de", "A1", exit("Heiligenhafen-Mitte", "SH", "1"), BLOCKS_COPY.de.mw)).toBe("A1 Heiligenhafen-Mitte: Stau, Baustelle, Sperrung aktuell");
    expect(evergreenTitle("de", "A7", null, BLOCKS_COPY.de.mw)).toBe("A7 Stau aktuell: Baustellen, Sperrung, Karte – ViaFrei");
  });

  it("a motorway whose page draws no map promises none in its title (#716): the site's motorway title, in every language", () => {
    // the map's word in a language: the last of the search words of its title with the map ("…, Karte – ViaFrei")
    const mapWordOf = (title: string): string => /,\s([^,]+)\s–\sViaFrei$/u.exec(title)?.[1] ?? "";
    for (const lang of LIVE_LANGS) {
      const mw = BLOCKS_COPY[lang].mw;
      for (const kind of [null, "nothing"] as const) {
        const none = evergreenTitle(lang, "A34", null, mw, kind, false);
        expect(none, lang).toBe(motorwayMeta("A34", lang).title);
        expect(mapWordOf(mw.seo.title), lang).not.toBe("");
        expect(none.toLowerCase(), lang).not.toContain(mapWordOf(mw.seo.title).toLowerCase());
        expect(none, lang).not.toMatch(/Karte|\bmap\b|карт|hart|harita/iu);
        expect(none.length, lang).toBeLessThanOrEqual(60);
        expect(none, lang).not.toContain(PAGE_HEAD_COPY[lang].now.nothing);
      }
      // the guard is not vacuous: the title of a road with its map names it
      expect(evergreenTitle(lang, "A34", null, mw, null, true), lang).toContain(mapWordOf(mw.seo.title));
    }
  });

  it("an exit whose name leaves no room for the search words: its quiet title only on a fresh 'nothing', else its name; never cut", () => {
    const long = exit("Garmisch-Partenkirchen/Murnau/Oberammergau-Süd", "BY", "8");
    expect(evergreenTitle("de", "A95", long, BLOCKS_COPY.de.mw, "nothing")).toBe(`A95 Garmisch-Partenkirchen/Murnau/Oberammergau-Süd: ${PAGE_HEAD_COPY.de.now.nothing}`);
    // a stale or missing read (nowKind null) claims nothing
    for (const kind of [null, undefined] as const) {
      const t = evergreenTitle("de", "A95", long, BLOCKS_COPY.de.mw, kind ?? null);
      expect(t).toBe("A95 Garmisch-Partenkirchen/Murnau/Oberammergau-Süd – ViaFrei");
      expect(t).not.toContain(PAGE_HEAD_COPY.de.now.nothing);
    }
  });

  // owner 2026-12-21 (#1310 B2): no figure in a German or English description — "Alle 16", "300 m" and the motorway
  // index's live sums are gone; a name's own digits (A7, B 51, E10) are names, not figures
  it("the hub pages' German and English descriptions hold no figure", () => {
    for (const lang of ["de", "en"] as const) for (const page of ["motorways", "stations", "states", "start", "news"] as const) expect(pageMeta(page, lang).description, `${lang} ${page}`).not.toMatch(/\d/u);
  });

  it("a stop's head names it with its station, once when they are the same, and holds no walk distance", () => {
    expect(stopMeta("Markt", "Aachen Hbf", "de")).toEqual({
      title: "Markt (Aachen Hbf): Abfahrten jetzt – ViaFrei",
      description: "Markt (Aachen Hbf): die Abfahrten der nächsten Stunde mit Linie und Ziel, Störungsmeldungen und der Fußweg zum Bahnhof – jetzt live prüfen, mit Quelle.",
    });
    expect(stopMeta("Aachen Hbf", "Aachen Hbf", "en").title).toBe("Aachen Hbf: departures now – ViaFrei");
    for (const lang of LANGS) expect(stopMeta("Markt", "Aachen Hbf", lang).description).not.toMatch(/\d/u);
  });

  it("the German and English descriptions end in a call to check live, with the source", () => {
    expect(pageDescription("de", { kind: "place", name: "Köln", land: null })).toMatch(/ – jetzt live prüfen, mit Quelle\.$/u);
    expect(pageDescription("en", { kind: "place", name: "Cologne", land: null })).toMatch(/ – check it live now, with sources\.$/u);
  });
});
