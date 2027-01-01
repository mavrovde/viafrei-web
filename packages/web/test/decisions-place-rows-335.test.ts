/** What a row of a place's cards says of a site: its name, its map links, its amenities, what lies near it and the publisher's forecast. */
import { describe, expect, it } from "vitest";
import { facilityName } from "../src/blocks/facility-name.js";
import { mapLink, mapPart, mapSearchLink, resolveMapApps } from "../src/blocks/map-app.js";
import { nearOf, nearSourceHtml, pointOf } from "../src/blocks/osm-near.js";
import { amenitiesHtml, amenityChipsHtml } from "../src/blocks/parking-amenities.js";
import { forecastFamilies, forecastHtml } from "../src/blocks/parking-forecast.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";
import { answer, credit, each, links, words } from "./fixtures/motorway-decisions.js";

type Row = Readonly<Record<string, unknown>>;

describe("a facility's name", () => {
  it.each<[string | null, string | null, string | null]>([
    [null, null, null],
    [" - ", null, null],
    [" n/a ", null, null],
    ["kein   Name", null, null],
    ["12,5", null, null],
    [" Köln ", "Köln", "Köln"],
    ["DE - Köln (4711)", "Köln", "Köln"],
    ["DE - 4711", "DE - 4711", "DE - 4711"],
    ["Raststätte Köln", "Raststätte Köln", "Köln"],
    ["Rastplatz Ausfahrt", "Rastplatz Ausfahrt", null],
    ["Parkplatz", "Parkplatz", null],
    ["Köln und Bonn", "Köln und Bonn", null],
  ])("%s: on the German page %s, elsewhere %s", (name, de, en) => expect([facilityName("de", name), facilityName("en", name)]).toEqual([de, en]));
});

describe("a row's map links", () => {
  const google = (html: string): string[] => links(resolveMapApps(html, "other"));
  it("its point, or the search for its address, on the map and in the visitor's app", () => {
    expect(google(mapPart("de", 51.3, 9.5)).map((x) => x.split(" -> ")[0])).toEqual(["Karte", "Google Maps"]);
    expect(google(mapSearchLink("de", " Bad-Straße 1 "))).toEqual(google(mapSearchLink("de", "Bad-Straße 1")));
    expect(google(mapSearchLink("de", "Bad-Straße 1"))[1]).toMatch(/Bad-Stra/u);
  });
  it("none without a point or an address", () => {
    expect([mapLink("de", null, 9), mapPart("de", 51, null), mapSearchLink("de", null), mapSearchLink("de", "  ")]).toEqual(["", "", "", ""]);
  });
  it.each<[string, string, string]>([
    ["a language the site does not have", "xx:p:51.30000,9.50000", ""],
    ["a point that is none", "de:p:51.3", ""],
    ["an address that does not decode", "de:q:%E0%A4%A", ""],
    ["an empty address", "de:q:%20", ""],
    ["an address", "de:q:Kassel", " · Google Maps"],
  ])("a mark in the page: %s", (_, mark, text) => expect(resolveMapApps(`a<!--vf-map:${mark}-->b`, "other").replace(/<[^>]*>/gu, "")).toBe(`a${text}b`));
});

describe("what OpenStreetMap maps near a site", () => {
  const LL = { lat: 51.3, lon: 9.5 };
  const near = (o: Row = {}): Row => ({ kind: "cafe", name: " Café Eins ", distanceM: 120, location: LL, ...o });
  it("a point needs both its numbers", () => expect([pointOf(LL), pointOf({ lat: 51 }), pointOf({ lon: 9 }), pointOf(null), pointOf([])]).toEqual([LL, null, null, null, null]));
  it("places of the kinds it may name, with a name or without, each with its way", () => {
    expect(nearOf([null, near(), near({ kind: "fuel" }), near({ kind: null }), near({ name: " " }), near({ name: null }), near({ distanceM: null }), near({ kind: "toilet", location: null })]).map(({ called, ...x }) => ({ ...x, name: called.name }))).toEqual([
      { kind: "cafe", name: "Café Eins", metres: 120, ...LL },
      { kind: "cafe", name: null, metres: 120, ...LL },
      { kind: "cafe", name: null, metres: 120, ...LL },
      { kind: "toilet", name: "Café Eins", metres: 120, lat: null, lon: null },
    ]);
    expect(nearOf(null)).toEqual([]);
  });
  it("its credit and the offer of the database, only where a site names such a place", () => {
    const r = answer([], [credit("osm", "Daten: OpenStreetMap, ODbL"), "stadt"]);
    const html = nearSourceHtml("de", r, [null, {}, { nearbyAmenities: [near()] }]);
    expect(words(html)).toMatch(/OpenStreetMap, ODbL .*ODbL/u);
    expect(html).not.toContain("stadt");
    expect([nearSourceHtml("de", r, [{ nearbyAmenities: [near({ kind: "fuel" })] }]), nearSourceHtml("de", answer([]), [{ nearbyAmenities: [near()] }])]).toEqual(["", ""]);
  });
});

describe("a site's amenities as its publisher states them", () => {
  it.each<[string, unknown, string]>([
    ["present and absent, in the vocabulary's order", { present: ["shower", "toilet", 5, "sauna"], absent: ["wifi", "cafe"] }, "Ausstattung laut Herausgeber: WC · Dusche · kein Café · kein WLAN"],
    ["only absent", { absent: ["wifi"] }, "Ausstattung laut Herausgeber: kein WLAN"],
    ["as many absent as present", { present: ["toilet"], absent: ["wifi"] }, "Ausstattung laut Herausgeber: WC · kein WLAN"],
    ["stated as both: present", { present: ["toilet"], absent: ["toilet"] }, "Ausstattung laut Herausgeber: WC"],
    ["none", { present: [] }, "Ausstattung: keine Angaben"],
    ["no list", { present: "toilet" }, "Ausstattung: keine Angaben"],
    ["nothing stated", null, "Ausstattung: keine Angaben"],
  ])("%s", (_, a, said) => expect(words(amenitiesHtml("de", a))).toBe(said));

  const ALL = ["toilet", "accessible_toilet", "shower", "restaurant", "snack", "cafe", "shop", "fuel", "charging", "drinking_water", "picnic", "playground", "wifi", "security"];
  it("every one has its words in every language", () => {
    for (const lang of LIVE_LANGS) {
      const html = amenitiesHtml(lang, { present: ALL }) + amenitiesHtml(lang, { absent: ALL });
      expect(html, lang).not.toContain("undefined");
      expect(html.split(" · "), lang).toHaveLength(2 * ALL.length - 1);
    }
  });
  it("only a present one is a mark the filter finds", () => expect(/class="([^"]*)"/u.exec(amenitiesHtml("de", { present: ["drinking_water"], absent: ["wifi"] }))?.[1]).toBe("pcard__sub pcard__amen am-drinking-water"));
  it("one chip for each that a listed site states present, five at most", () => {
    const chips = (sites: readonly unknown[]): string[] => each(amenityChipsHtml("de", sites), "label");
    expect(chips([{ present: ["cafe"] }, null, { present: ["toilet"], absent: ["wifi"] }])).toEqual(["WC", "Café"]);
    expect(chips([{ present: ALL }])).toHaveLength(5);
    expect(amenityChipsHtml("de", [{ absent: ["wifi"] }])).toBe("");
  });
});

describe("the publisher's forecast for a car park", () => {
  const band = (fromTime: string, toTime: string, cls: string | null = "green"): Row => ({ fromTime, toTime, class: cls });
  const row = (bands: readonly unknown[], o: Row = {}): Row => ({ forecast: { sourceFamily: "stadt", validFrom: "2026-12-01", bands, ...o } });
  const R = answer([], ["stadt"]);
  /** A minute of a winter's day in Berlin. */
  const at = (clock: string): Date => new Date(`2026-12-27T${clock}:00+01:00`);
  const line = (x: Row, clock = "12:30", lang: Lang = "de"): string => words(forecastHtml(lang, R, x, at(clock)));
  const says = (text: string): string => (text === "" ? "" : `Prognose des Herausgebers für ${text} – keine Messung, Ausgabe vom 1. Dezember 2026`);
  const DAY = [band("06:30", "12:30"), band("12:30", "18:05", "red"), band("18:05", "24:00", "yellow")];

  it.each<[string, readonly unknown[], string, string]>([
    ["the hours it is, and the next ones", DAY, "09:00", "06:30–12:30: meist frei; 12:30–18:05: meist voll"],
    ["at the minute two meet, the later", DAY, "12:30", "12:30–18:05: meist voll; 18:05–00:00: meist teilweise belegt"],
    ["at the first minute of the first", DAY, "06:30", "06:30–12:30: meist frei; 12:30–18:05: meist voll"],
    ["in the last: that alone", DAY, "23:59", "18:05–00:00: meist teilweise belegt"],
    ["before the first: none", DAY, "06:29", ""],
    ["hours of one kind that follow each other are one stretch", [band("06:00", "08:00"), band("08:00", "10:00"), band("10:00", "11:00"), band("11:00", "12:00", "red")], "07:00", "06:00–11:00: meist frei; 11:00–12:00: meist voll"],
    ["hours that do not follow end it", [band("06:00", "08:00"), band("09:00", "10:00", "red")], "07:00", "06:00–08:00: meist frei"],
    ["over midnight, in the evening", [band("22:00", "06:00"), band("06:00", "08:00", "red")], "23:00", "22:00–06:00: meist frei; 06:00–08:00: meist voll"],
    ["over midnight, in the morning", [band("22:00", "06:00"), band("06:00", "08:00", "red")], "05:59", "22:00–06:00: meist frei; 06:00–08:00: meist voll"],
    ["over midnight, at its end", [band("22:00", "06:00")], "06:00", ""],
    ["over midnight, at its start", [band("22:00", "06:00")], "22:00", "22:00–06:00: meist frei"],
    ["joined over midnight", [band("22:00", "24:00"), band("00:00", "03:00"), band("03:00", "04:00", "red")], "23:00", "22:00–03:00: meist frei; 03:00–04:00: meist voll"],
    ["at midnight", [band("22:00", "06:00")], "00:00", "22:00–06:00: meist frei"],
    ["one kind the whole day, from a time to the same", [band("08:00", "08:00")], "07:59", "08:00–08:00: meist frei"],
    ["what is no band is passed over", [null, band("6:00", "08:00"), band("06:00", "8 Uhr"), band("06:00", "09:00", null), band("07:00", "09:00", "red")], "07:30", "07:00–09:00: meist voll"],
    ["times that are no text", [{ fromTime: 6, toTime: "09:00", class: "red" }], "07:30", ""],
    ["a kind without a word: none", [band("06:00", "09:00", "blue")], "07:30", ""],
    ["a next one without a word: the first alone", [band("06:00", "09:00"), band("09:00", "10:00", "blue")], "07:30", "06:00–09:00: meist frei"],
  ])("%s", (_, bands, clock, text) => expect(line(row(bands), clock)).toBe(says(text)));

  it("none without a forecast, its credit or its edition", () => {
    expect([line({}), line(row(DAY, { sourceFamily: "andere" })), line(row(DAY, { validFrom: "bald" }))]).toEqual(["", "", ""]);
  });
  it("credits the forecasts shown and no other", () => {
    expect(forecastFamilies("de", R, [row(DAY), {}, row(DAY, { sourceFamily: "andere" })], at("12:30"))).toEqual([{ sourceFamily: "stadt" }]);
  });
});
