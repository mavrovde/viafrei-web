/**
 * The around block against today's page (the digest's place cards), three parts of it: the weather card's DWD
 * road-surface forecast on every day (six hours of the nearest station, a warning in force or none), the OpenStreetMap
 * car parks' compass word and today's twin rules (a listed site within 75 m, or within 200 m under its name; two
 * same-named OpenStreetMap car parks within 150 m are one), and P+R NRW's share-alike rows in a block of their own,
 * never counted or compared with the main list. The rows are SYNTHETIC, shaped as the recorded answers.
 */
import { describe, expect, it } from "vitest";
import { all, text } from "@viafrei/design/testing";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { BAY_RADIUS_M, BAY_ROWS, PLACE_SHOWN, PR_FAMILY, ROAD_WEATHER_HOURS, readPlaceCards, renderPlaceCards, type PlaceCardReads } from "../src/blocks/place-cards.js";
import { sameParkingName } from "../src/lib/parking-names.js";
import { createApiCache } from "../src/api/cache.js";
import { API_BASE, createApiMock, exampleOf, snapshotOf } from "./api-mock.js";

const NOW = new Date("2026-12-01T18:45:00Z");
const DOM = { lat: 50.9413, lon: 6.9583 };
type Env = { data: unknown; meta: BlockRead["meta"] };
const envOf = (id: string): Env => snapshotOf<Env>(id) ?? exampleOf<Env>(id);
const read = (id: string, data: unknown, meta: Partial<BlockRead["meta"]> = {}): BlockRead => ({ data, meta: { ...envOf(id).meta, notesByFamily: {}, ...meta }, heldMs: 0, stale: false });
const none: PlaceCardReads = { roads: null, weather: null, parking: null, lorry: null, charging: null, nearby: null, stops: null, speed: null };
const pageOf = (reads: Partial<PlaceCardReads>) => renderPlaceCards("de", { ...none, ...reads }, { label: "Köln", slug: "koeln", now: NOW });
const cardIn = (html: string, id: string): string => {
  const i = html.indexOf(`id="pcard-${id}"`);
  return i < 0 ? "" : html.slice(html.lastIndexOf("<article", i), html.indexOf("</article>", i));
};
/** A point `n` metres north and `e` metres east of the Dom. */
const at = (n: number, e = 0) => ({ lat: DOM.lat + n / 111_195, lon: DOM.lon + e / (111_195 * Math.cos((DOM.lat * Math.PI) / 180)) });
const rw = BLOCKS_COPY.de.mw.roadWeather;
/** A row's words without its map links. */
const MAP_WORDS = new Set(["Karte", "Google Maps", "Apple Karten"]);
const core = (li: Parameters<typeof text>[0]): string => text(li).split(" · ").filter((x) => !MAP_WORDS.has(x.trim())).join(" · ");
/** The road forecast's part of the weather card: from its head on. */
const rwOf = (card: string): string => card.slice(card.indexOf('<p class="pcard__subhead">'));

describe("the weather card: today's DWD road-surface forecast on every day", () => {
  const weather = (data: Record<string, unknown>) => read("getWeatherRisk", { ...(envOf("getWeatherRisk").data as object), ...data });
  const hour = (h: number, o: Record<string, unknown> = {}) => ({ validAt: new Date(Date.UTC(2026, 11, 1, h)).toISOString(), runAt: "2026-12-01T17:00:00Z", roadCondition: 1, surfaceTempC: 3.5, ...o });

  it("no warning in force: the card says the all-clear, then the nearest station's six next hours, the none-until and the point sentences, one DWD line", () => {
    const html = pageOf({ weather: weather({ warnings: [] }) });
    const card = cardIn(html, "warnings");
    expect(text(all(card, ".pcard__lead")[0]!)).toBe(BLOCKS_COPY.de.place.warnings.clear);
    expect(card).toContain("Modellvorhersage (Lauf 18:00)");
    expect(card).toContain("Die nächsten Stunden an Koeln-Ost AK");
    // the recorded run from 18:00 UTC on; 18:00 is over at 18:45, so 19:00 UTC (20:00 in Berlin) is the first
    const rows = all(card, "ul.pcard__deps li").map(text);
    expect(rows).toHaveLength(ROAD_WEATHER_HOURS);
    expect(rows[0]).toBe("20:00 Fahrbahn 3,5 °C, trocken");
    expect(rows[5]).toBe("2. Dez., 01:00 Fahrbahn 2,3 °C, trocken");
    expect(card).toContain("Bis 2. Dez., 19:45 keine Glätte-Klasse prognostiziert.");
    expect(card).toContain(rw.point);
    // no slippery hour: the stations are not listed, the hours say it
    expect(all(rwOf(card), "ul.pcard__list")).toHaveLength(0);
    expect(card.split("Datenquelle: BMVBS").length - 1).toBe(1);
    // a card is shown or quiet, never both
    expect(html).not.toContain("place__clearlist");
  });

  it("a warning in force and a slippery hour: the warnings, then the stale run first, the hours with air, the stations with their first slippery hour", () => {
    const stations = [
      { id: "A", name: "Nah", segmentType: 2, distanceM: 900, hours: [hour(20, { roadCondition: null, surfaceTempC: null, airTempC: -1.26, runAt: "2026-12-01T12:00:00Z" }), hour(19, { roadCondition: 2, runAt: "2026-12-01T12:00:00Z" }), hour(18), { runAt: "x" }] },
      { id: "B", name: "Fern", segmentType: 1, hours: [hour(21, { roadCondition: 9, surfaceTempC: -0.4 }), hour(22, { roadCondition: 6 })] },
      { id: "C", name: "Dritte", hours: [hour(20, { roadCondition: 6 })] },
    ];
    const warning = { headline: "Amtliche WARNUNG vor GLÄTTE", level: 2, validity: { until: "2026-12-02T08:00:00Z" }, sourceFamily: "dwd_warnings" };
    const card = cardIn(pageOf({ weather: weather({ warnings: [warning], roadForecast: stations }) }), "warnings");
    expect(text(all(card, ".pcard__lead")[0]!)).toBe(BLOCKS_COPY.de.place.warnings.countOne);
    expect(card).toContain("Amtliche WARNUNG vor GLÄTTE");
    expect(text(all(card, ".pcard__subhead")[0]!).startsWith(rw.stale)).toBe(true);
    // the hour that is over is left out, the rest in time order; a class the DWD does not name, and no class or temperature, are said so
    expect(all(card, "ul.pcard__deps li").map(text)).toEqual([`20:00 Fahrbahn 3,5 °C, ${rw.cls[2]}`, `21:00 Luft −1,3 °C · ${rw.tempNone}, ${rw.clsNone}`]);
    // two stations read (today's ROAD_FORECAST_READ), each with its first slippery hour (a class from 3 on, as today, a class the DWD does not name included), the third not read
    const lines = all(rwOf(card), "ul.pcard__list li").map(text);
    expect(lines).toEqual(["Nah (Brücke, 900 m) · bis 2. Dez., 19:45 keine Glätte-Klasse prognostiziert", `Fern (freie Strecke) · Glätte-Klasse prognostiziert ab 22:00: ${rw.clsNone}, Fahrbahn −0,4 °C`]);
    expect(card).toContain(rw.slipNote);
    expect(card).toContain("Quelle: Deutscher Wetterdienst</");
  });

  it("no forecast to show: no hour to come, a run older than a day, or none read — the card stands only for a warning", () => {
    const old = [{ name: "Alt", hours: [hour(20, { runAt: "2026-11-30T12:00:00Z" })] }];
    const noRun = [{ name: "Ohne Lauf", hours: [hour(20, { runAt: null })] }];
    for (const roadForecast of [[], [{ name: "Leer", hours: [] }], old, undefined]) {
      const html = pageOf({ weather: weather({ warnings: [], roadForecast }) });
      expect(cardIn(html, "warnings")).toBe("");
      expect(html).toContain("place__clearlist");
    }
    // a station without a name or a run time: no name said, dated by its first hour
    const nameless = cardIn(pageOf({ weather: weather({ warnings: [], roadForecast: [{ hours: [hour(20, { roadCondition: 4 })] }] }) }), "warnings");
    expect(text(all(rwOf(nameless), ".pcard__note")[0]!)).toBe("Die nächsten Stunden an ");
    expect(text(all(rwOf(nameless), "ul.pcard__list li")[0]!)).toMatch(/^\s*\(freie Strecke\) · Glätte-Klasse/u);
    expect(cardIn(pageOf({ weather: weather({ warnings: [], roadForecast: noRun }) }), "warnings")).toContain("(Lauf 21:00)");
  });
});

describe("OpenStreetMap's car parks: today's compass word and twin rules", () => {
  const base = (snapshotOf<Env>("listParkingOptions")?.data as Record<string, unknown>[])[0] ?? {};
  const site = (name: string, n: number, e = 0) => ({ ...base, name, distanceM: Math.round(Math.hypot(n, e)), location: at(n, e) });
  const osmRow = (name: string | null, n: number, e = 0, located = true) => ({ id: `way/${String(n)}`, ...(name === null ? {} : { name }), distanceM: Math.round(Math.hypot(n, e)), ...(located ? { location: at(n, e) } : {}) });
  const card = (sites: unknown[], osm: unknown[], from: PlaceCardReads["at"] | null = DOM) => {
    const nearby = read("listNearby", { ...(snapshotOf<Env>("listNearby")?.data as object), osmParking: osm });
    return cardIn(pageOf({ parking: read("listParkingOptions", sites), nearby, ...(from === null || from === undefined ? {} : { at: from }) }), "parking");
  };
  const osmLines = (html: string) => all(html.slice(html.indexOf("pcard__osm")), "li").map(text);

  it("each row's compass word from the point, as today's card writes it; none without the point or at the point itself", () => {
    const html = card([], [osmRow("Parkhaus Wolfsstraße", -318, -318), osmRow("Ostgarage", 0, 700), osmRow("Am Punkt", 0)]);
    const lines = osmLines(html).map((l) => l.split(" · ").slice(0, 2).join(" · "));
    expect(lines.slice(0, 2)).toEqual(["Parkhaus Wolfsstraße · 450 m südwestlich", "Ostgarage · 700 m östlich"]);
    expect(lines[2]).toMatch(/^Am Punkt · \d+ m$/u);
    expect(osmLines(card([], [osmRow("Ostgarage", 0, 700)], null))[0]?.split(" · ")[1]).toBe("700 m");
  });

  it("a listed site's twin (75 m, or 200 m under its name) and a same-named car park within 150 m are left out", () => {
    const html = card(
      [site("Parkhaus Am Dom", 100)],
      [
        osmRow("Tiefgarage Am Dom", 280), // 180 m from the listed site, same name: that site
        osmRow("Kaufhof", 290), // 190 m, another name: kept
        osmRow("Kaufhof Parkhaus", 390), // 100 m from Kaufhof, same name: one car park
        osmRow("Kaufhof", 600), // 310 m from Kaufhof: another
        osmRow("Kaufhof 2", 650), // a mark of its own: another
        osmRow(null, 700, 0, false), // no point: kept by its distance
      ],
    );
    expect(osmLines(html).map((l) => l.split(" · ")[0])).toEqual(["Kaufhof", "Kaufhof", "Kaufhof 2", ""]);
  });

  it("today's name rule: the words that say which car park, and their marks", () => {
    expect(sameParkingName("P+R Parkhaus Nord 01", "Parkplatz Nord 1")).toBe(false);
    expect(sameParkingName("Wolfsstraße Parkhaus", "Parkhaus Wolfsstr.")).toBe(true);
    expect(sameParkingName("Marktgarage Nord 01", "Markt Nord 1")).toBe(true);
    expect(sameParkingName("Markt Nord", "Markt Süd")).toBe(false);
    expect(sameParkingName("Markt II", "Markt Nord")).toBe(false);
    expect(sameParkingName("Markt", "Bahnhof Markt Ost")).toBe(false);
    expect(sameParkingName("Markt Ost", "Rathaus Ost")).toBe(false);
    expect(sameParkingName("Parkhaus", "Parkhaus")).toBe(false);
    expect(sameParkingName(null, "Markt")).toBe(false);
    expect(sameParkingName("Markt", null)).toBe(false);
    expect(sameParkingName("Am Dom", "Domgarage")).toBe(false);
    expect(sameParkingName("Markt", "Parkhaus")).toBe(false);
    expect(sameParkingName("Xy Markt", "Markt")).toBe(true);
  });
});

describe("P+R NRW's share-alike rows: a block of their own, never counted or compared with the main list", () => {
  const base = (snapshotOf<Env>("listParkingOptions")?.data as Record<string, unknown>[])[0] ?? {};
  const meta = envOf("listParkingOptions").meta;
  const prLine = { ...meta.attribution[0]!, family: PR_FAMILY, text: "P+R NRW: NRW.Mobidrom via Mobilithek", licence: "CC BY-SA 4.0", shareAlike: true };
  const parking = (rows: unknown[]) => read("listParkingOptions", rows, { attribution: [...meta.attribution, prLine] });
  const row = (name: string, n: number, family: string) => ({ ...base, id: name, name, kind: "park_and_ride", termsRequired: false, sourceFamily: family, distanceM: n, location: at(n) });
  const blockOf = (card: string) => {
    const i = card.indexOf("P+R-Anlagen aus");
    return i < 0 ? "" : card.slice(card.lastIndexOf('<div class="pcard__osm">', i), card.indexOf("</div>", i) + 6);
  };
  const ADAPTER = "https://creativecommons.org/licenses/by-sa/4.0/";

  it("the main list holds the operators' rows; the P+R rows inside its ring stand apart with their own head and credit, none a site already listed", () => {
    const card = cardIn(pageOf({ parking: parking([row("P+R Messe", 400, PR_FAMILY), row("Parkhaus Messe", 300, "park_nrw_parken"), row("Am Dom", 900, "park_nrw_parken"), { ...row("Ohne Ort", 1000, "park_nrw_parken"), location: null }, row("P+R Deutz", 1200, PR_FAMILY), row("P+R Fern", 7000, PR_FAMILY), row("P+R Ohne", Number.NaN, PR_FAMILY)]) }), "parking");
    const [main] = all(card, "ul.pcard__list");
    expect(all(main!, "li")).toHaveLength(PLACE_SHOWN);
    expect(text(main!)).not.toContain("P+R");
    const block = blockOf(card);
    expect(text(all(block, "strong")[0]!)).toBe("P+R-Anlagen aus P+R NRW (CC BY-SA), separat geführt — nicht mit den Angaben oben abgeglichen");
    // today's adapter sentence after the credit, with the CC BY-SA 4.0 link
    const licence = all(block, "p.tile__licence")[0]!;
    expect(text(licence)).toBe(`${BLOCKS_COPY.de.place.sa.adapter.replace("{db}", "P+R NRW").replace("{lic}", "CC BY-SA")} CC BY-SA 4.0`);
    expect(all(licence, "a")[0]!.attrs["href"]).toBe(ADAPTER);
    expect(block.indexOf("P+R NRW: NRW.Mobidrom")).toBeLessThan(block.indexOf("tile__licence"));
    expect(all(block, "li").map((li) => text(li).split(" · ")[1])).toEqual(["P+R Deutz"]);
    expect(block).toContain("P+R NRW: NRW.Mobidrom via Mobilithek");
    // the card's own credits never name the share-alike database
    expect(card.replace(block, "")).not.toContain("P+R NRW: NRW.Mobidrom");
  });

  it("no operator's row: the nearest P+R row's ring; none inside any ring: no block", () => {
    const card = cardIn(pageOf({ parking: parking([row("P+R Weit", 9000, PR_FAMILY), row("P+R Weiter", 14_000, PR_FAMILY), row("P+R Zu weit", 20_000, PR_FAMILY)]) }), "parking");
    expect(all(blockOf(card), "li").map((li) => text(li).split(" · ")[1])).toEqual(["P+R Weit", "P+R Weiter"]);
    const far = cardIn(pageOf({ parking: parking([row("P+R Jenseits", 80_000, PR_FAMILY)]) }), "parking");
    expect(far).not.toContain("P+R-Anlagen");
    expect(far).not.toContain(BLOCKS_COPY.de.place.sa.adapter.slice(0, 16));
  });

  it("today's share-alike row: the kind in bold, the name, the spaces, never the occupancy (P+R NRW's is not carried), the distance", () => {
    const rows = [
      { ...row("P+R Nord", 600, PR_FAMILY), occupancy: { free: 12, total: 80, state: "free", observedAt: "2026-12-01T18:40:00Z" } },
      { ...row("P+R Süd", 700, PR_FAMILY), occupancy: null, kind: "unheard" },
      { ...row("", 800, PR_FAMILY), name: null, kind: null, occupancy: { free: null, total: null, state: "unknown" } },
    ];
    const items = all(blockOf(cardIn(pageOf({ parking: parking(rows) }), "parking")), "li");
    const notCarried = BLOCKS_COPY.de.place.sa.notCarried;
    expect(items.map((li) => core(li).split(" · "))).toEqual([
      ["Park and Ride", "P+R Nord", "80 Plätze", notCarried, "600 m"],
      ["Parkplatz", "P+R Süd", notCarried, "700 m"],
      ["Parkplatz", notCarried, "800 m"],
    ]);
    expect(all(items[0]!, "strong").map(text)).toEqual(["Park and Ride"]);
    // a figure the publisher sent for the database whose occupancy is not carried is never shown
    expect(text(items[0]!)).not.toMatch(/12|frei/u);
  });

  it("where OpenStreetMap maps a car park inside 5 km, no site beyond 5 km is listed, nor P+R NRW's (the Alsdorf shape)", () => {
    const nearby = (osm: unknown[]) => read("listNearby", { ...(snapshotOf<Env>("listNearby")?.data as object), osmParking: osm });
    const far = [row("Parkhaus Weit", 33_000, "park_nrw_parken"), row("P+R Ferne", 33_500, PR_FAMILY), { ...row("Ohne Abstand", 0, "park_nrw_parken"), distanceM: null }];
    const card = cardIn(pageOf({ parking: parking(far), nearby: nearby([null, { id: "way/0", name: "Ohne Abstand" }, { id: "way/1", name: "Am Markt", distanceM: 300, location: at(300) }]) }), "parking");
    expect(card).not.toContain("Parkhaus Weit");
    expect(blockOf(card)).toBe("");
    expect(all(card, ".pcard__lead")).toHaveLength(0);
    expect(all(card, "ul.pcard__list li").map((li) => text(li).split(" · ")[0])).toEqual(["Am Markt"]);
    // OpenStreetMap only beyond 5 km: today's rings as before
    const wide = cardIn(pageOf({ parking: parking(far), nearby: nearby([{ id: "way/2", name: "Weit weg", distanceM: 6000, location: at(6000) }]) }), "parking");
    expect(wide).toContain("Parkhaus Weit");
    expect(blockOf(wide)).not.toBe("");
  });
});

describe("the disabled-badge bays: today's block of the city parking card", () => {
  const meta = envOf("listParkingBays").meta;
  const bayLine = { ...envOf("listParkingOptions").meta.attribution[0]!, family: "koeln_bays", text: "Stadt Köln: Behindertenparkplätze" };
  const bays = (list: unknown[], counts: Record<string, number>, data: unknown = undefined) =>
    read("listParkingBays", data ?? { kind: "disabled", bays: list, counts: { total: 0, sensors: 0, free: 0, occupied: 0, unknown: 0, staticSites: 0, staticSpaces: 0, ...counts } }, { attribution: [...meta.attribution, bayLine] });
  const bay = (o: Record<string, unknown>) => ({ id: "b", kind: "disabled", sourceFamily: "koeln_bays", sensor: true, state: null, messageAt: null, street: null, houseNumber: null, postcode: null, city: null, spaces: null, reservedWhen: null, publisherKind: null, lat: at(100).lat, lon: at(100).lon, distanceM: 100, ...o });
  const blockOf = (card: string) => {
    const i = card.indexOf("Behindertenparkplätze am Straßenrand");
    return i < 0 ? "" : card.slice(card.lastIndexOf('<div class="pcard__osm">', i), card.indexOf("</div>", i) + 6);
  };
  const w = BLOCKS_COPY.de.place.bays;

  it("sensor bays: free, occupied, no current message, none at all; the counts, the permit sentence and the bays' own credit", () => {
    const list = [
      bay({ state: "free", messageAt: "2026-12-01T18:30:00Z", street: "Domkloster", houseNumber: "4", postcode: "50667", city: "Köln" }),
      bay({ state: "occupied", messageAt: "2026-12-01T18:00:00Z", street: "Am Hof 7", houseNumber: "7", distanceM: 200 }),
      bay({ messageAt: "2026-12-01T12:00:00Z", distanceM: 300 }),
      bay({ distanceM: 400, lat: null, lon: null }),
      bay({ state: "free", distanceM: null }),
    ];
    const card = cardIn(pageOf({ parking: read("listParkingOptions", []), bays: bays(list, { sensors: 6, free: 2, occupied: 3 }) }), "parking");
    const block = blockOf(card);
    expect(text(all(block, "strong")[0]!)).toBe(w.head);
    expect(all(block, "li").map(core)).toEqual([
      "Domkloster 4, 50667 Köln · frei (Sensor, 19:30) · 100 m",
      "Am Hof 7 · belegt (Sensor, 19:00) · 200 m",
      "keine aktuelle Sensormeldung (zuletzt 13:00) · 300 m",
      `${w.none} · 400 m`,
      "frei (Sensor, ?)",
    ]);
    expect(text(all(block, "p.pcard__note")[1]!)).toBe(`Im Umkreis von 1,0 km: 6 Behindertenparkplätze mit Sensor, davon 2 frei und 3 belegt gemeldet; die übrigen ohne aktuelle Meldung. ${w.permit}`);
    expect(block).toContain("Stadt Köln: Behindertenparkplätze");
  });

  it("sensor-less sites: their reserved spaces and times, never free; the plain head and the permit alone", () => {
    const list = [bay({ sensor: false, spaces: 2, reservedWhen: "Mo-Fr 8-18 Uhr", street: "Roncalliplatz" }), bay({ sensor: false, distanceM: 150 })];
    const block = blockOf(cardIn(pageOf({ parking: read("listParkingOptions", []), bays: bays(list, { staticSites: 2, staticSpaces: 3 }) }), "parking"));
    expect(text(all(block, "strong")[0]!)).toBe(w.headStatic);
    expect(all(block, "li").map(core)).toEqual([
      "Roncalliplatz · reservierte Plätze: 2, reserviert: Mo-Fr 8-18 Uhr (kein Sensor, keine Belegung veröffentlicht) · 100 m",
      "reservierte Plätze: 1 (kein Sensor, keine Belegung veröffentlicht) · 150 m",
    ]);
    expect(text(all(block, "p.pcard__note")[1]!)).toBe(`Ohne Sensor im Umkreis von 1,0 km: 2 Standort(e) mit zusammen 3 reservierten Plätzen — ob ein Platz frei ist, wird nicht veröffentlicht. ${w.permitOnly}`);
  });

  it("no bay near, no counts, a failed read: no block; the lorry card never carries one", () => {
    for (const r of [bays([], {}), bays([], {}, { bays: [bay({})] }), bays([], {}, [1]), null]) {
      const card = cardIn(pageOf({ parking: read("listParkingOptions", []), bays: r }), "parking");
      expect(blockOf(card) === "").toBe(r === null || !Array.isArray((r.data as { bays?: unknown }).bays) || (r.data as { bays: unknown[] }).bays.length === 0);
    }
    expect(cardIn(pageOf({ lorry: read("listParkingOptions", []), bays: bays([bay({})], { sensors: 1 }) }), "lorry")).not.toContain(w.head);
  });
});

describe("the cards' reads carry the point they were read at", () => {
  it("a point as `lat,lon`; anything else none", async () => {
    const m = createApiMock({});
    const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} });
    expect((await readPlaceCards(cache, "de", "50.9413,6.9583")).at).toEqual(DOM);
    expect((await readPlaceCards(cache, "de", "Köln")).at).toBeUndefined();
    expect((await readPlaceCards(cache, "de", "50.9")).at).toBeUndefined();
    // the disabled-badge bays are read once per place, at the point, in today's radius and rows
    const q = m.calls.filter((c) => c.operationId === "listParkingBays").map((c) => Object.fromEntries(c.url.searchParams));
    expect(q[0]).toEqual({ at: "50.9413,6.9583", kind: "disabled", radius_m: String(BAY_RADIUS_M), limit: String(BAY_ROWS), lang: "de" });
    m.assertClean();
  });
});
