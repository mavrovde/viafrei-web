/** The low-emission zone beside a place's cards: which sentence an answer gives, the zone's name, distance and date; then the named point and the quiet block. */
import { all, text } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { namedPointOf, quietHtml, zoneDistance, zoneHtml } from "../src/blocks/place-cards.js";
import type { Lang } from "../src/site/pages.js";
import { answer, credit, each, hours, NOON, words } from "./fixtures/motorway-decisions.js";

type Row = Readonly<Record<string, unknown>>;
type Asked = { readonly lang?: Lang; readonly town?: string | null; readonly centre?: boolean };
const block = (data: unknown, { lang = "de", town = "Kassel", centre = false }: Asked = {}): string => zoneHtml(lang, answer(data, ["uba"]), town, centre);
/** The block's own sentences: the boundary's, the entry's and the review date. */
const said = (data: unknown, asked: Asked = {}): string[] => each(block(data, asked), "p", 'class="[^"]*pcard__note[^"]*"');
const ask = (html: string): string => (each(html, "q")[0] ?? "").replace(" ?", "?");

const ZONE = { key: "k", name: "Umweltzone Kassel", city: "Kassel" };
const verdict = (v: Row, zones: readonly unknown[] = [ZONE], more: Row = {}): Row => ({ zoneVerdict: v, zones, ...more });
const INSIDE = { kind: "inside", zone: "k" };
const IN = "Der gewählte Punkt liegt in der Umweltzone Kassel.";

describe("the published boundary's sentence", () => {
  it.each<[string, Row, Asked, string[]]>([
    ["inside", INSIDE, {}, [IN]],
    ["a place's page speaks of its centre", INSIDE, { centre: true }, ["Der Mittelpunkt von Kassel liegt in der Umweltzone Kassel."]],
    ["outside, with the way to the boundary", { kind: "outside", zone: "k", distanceM: 1_234 }, {}, ["Der gewählte Punkt liegt außerhalb der Umweltzone Kassel; ihre Grenze ist 1,2 km entfernt."]],
    ["outside, no distance stated: none is made up", { kind: "outside", zone: "k" }, {}, []],
    ["in a released area, by its own name", { kind: "transfer", transfer: "k", zone: "x" }, {}, ["Der gewählte Punkt liegt in der freigegebenen Fläche „Umweltzone Kassel“ am Rand der Umweltzone."]],
    ["in a released area the answer does not list: by the verdict's name, never by the zone's", { kind: "transfer", transfer: "x", zone: "k", zoneName: "Umweltzone Ulm", releasedAreaName: "Hafen" }, {}, ["Der gewählte Punkt liegt in der freigegebenen Fläche „Hafen“ am Rand der Umweltzone."]],
    ["without that name either: nothing", { kind: "transfer", transfer: "x", zone: "k", zoneName: "Umweltzone Ulm" }, {}, []],
    ["in a zone the answer does not list: by the verdict's name", { ...INSIDE, zone: "x", zoneName: "Umweltzone Ulm", releasedAreaName: "Hafen" }, {}, ["Der gewählte Punkt liegt in der Umweltzone Ulm."]],
    ["outside such a one", { kind: "outside", zone: "x", zoneName: "Umweltzone Ulm", distanceM: 1_234 }, {}, ["Der gewählte Punkt liegt außerhalb der Umweltzone Ulm; ihre Grenze ist 1,2 km entfernt."]],
    ["the zone's row before the verdict's name", { ...INSIDE, zoneName: "Umweltzone Ulm" }, {}, [IN]],
    ["without that name either: nothing", { ...INSIDE, zone: "x" }, {}, []],
    ["no boundary held says nothing", { kind: "unknown", zone: "k", distanceM: 500 }, {}, []],
    ["a lifted zone's boundary says nothing", { ...INSIDE, liftedOn: "2025-03-01" }, {}, []],
  ])("%s", (_, v, asked, sentences) => expect(said(verdict(v), asked)).toEqual(sentences));

  it("without the point's town only a point inside is told, and never as a centre", () => {
    expect(said(verdict(INSIDE), { town: null, centre: true })).toEqual([IN]);
    expect([block(verdict({ kind: "outside", zone: "k", distanceM: 500 }), { town: null }), block({ zoneCity: { name: "Kassel", covered: true, plakette: "green" } }, { town: null })]).toEqual(["", ""]);
  });

  it.each<[string, Row, string]>([
    ["the national register's rows by their city, whatever they are called", { name: "Plakettengebiet Mitte", city: "Kassel", sourceFamily: "uba_umweltzonen" }, "Umweltzone Kassel"],
    ["a row of it that names its city keeps no name of its own", { name: "Umweltzone Kassel Mitte", city: "Kassel", sourceFamily: "uba_umweltzonen" }, "Umweltzone Kassel"],
    ["without a city by its publisher", { name: "Mitte", sourceFamily: "uba_umweltzonen", publisher: "UBA" }, "Umweltzone (UBA)"],
    ["without either", { name: "Mitte", sourceFamily: "uba_umweltzonen" }, "Umweltzone ()"],
    ["a register key is no name", { name: "DE_NW_23", city: "Köln" }, "Umweltzone Köln"],
    ["a register key without a city", { name: "DE_NW_23", publisher: "LANUV" }, "Umweltzone (LANUV)"],
    ["a name that lacks its city", { name: "Umweltzone Innenstadt", city: "Köln" }, "Umweltzone Köln"],
    ["a name that holds it, however it is written", { name: "UMWELTZONE KÖLN-MITTE", city: "Köln" }, "UMWELTZONE KÖLN-MITTE"],
    ["a name without the word", { name: "Ruhrgebiet" }, "Umweltzone Ruhrgebiet"],
    ["a name with it", { name: "Regionale Umweltzone Ruhr" }, "Regionale Umweltzone Ruhr"],
    ["no name at all", {}, "Umweltzone"],
  ])("the zone's name: %s", (_, row, name) => {
    expect(said(verdict(INSIDE, [{ key: "other", name: "Umweltzone Ulm", city: "Ulm" }, null, { ...row, key: "k" }]))).toEqual([`Der gewählte Punkt liegt in der ${name}.`]);
  });
  it("a released area whose row has no name goes by the verdict's; without one it is not spoken of", () => {
    const area = (o: Row): string[] => said(verdict({ kind: "transfer", transfer: "k", ...o }, [{ key: "k", city: "Kassel" }]));
    expect([area({ releasedAreaName: "Hafen" }), area({})]).toEqual([["Der gewählte Punkt liegt in der freigegebenen Fläche „Hafen“ am Rand der Umweltzone."], []]);
  });

  it("the national fact on the plaque only where the boundary speaks alone", () => {
    const plaque = { from: "national_fact", plakette: "green" };
    const [alone] = said(verdict({ ...INSIDE, plaque }));
    expect(alone).toMatch(/^Der gewählte Punkt liegt in der Umweltzone Kassel\. Praktisch alle .* grüne Plakette/u);
    const [beside, entry] = said(verdict({ ...INSIDE, plaque }, [ZONE], { zoneCity: { name: "Kassel", covered: true, plakette: "green" } }));
    expect([beside, entry]).toEqual([IN, "Kassel: Umweltzone — Einfahrt nur mit der grünen Plakette (Schadstoffgruppe 4)."]);
    expect(said(verdict({ ...INSIDE, plaque: { ...plaque, from: "zone" } }))).toEqual([IN]);
  });

  it.each<[string, Row, string]>([
    ["the publisher's day, before the day it was read", { dataDate: "2026-11-05", boundaryReadAt: hours(-24) }, " Stand der Zonendaten: 5. November 2026 (Angabe des Herausgebers)."],
    ["the day it was read, in Berlin", { boundaryReadAt: "2026-11-05T23:30:00Z" }, " Zonengrenze zuletzt abgerufen am 6. November 2026."],
    ["none", { boundaryReadAt: "bald" }, ""],
  ])("its date: %s", (_, dates, end) => expect(said(verdict({ ...INSIDE, ...dates }))).toEqual([`${IN}${end}`]));
});

describe("how far a zone's boundary is", () => {
  it.each([[0, "10 m"], [14, "10 m"], [16, "20 m"], [994, "990 m"], [995, "1,0 km"], [12_345, "12,3 km"]] as const)("%d", (m, text) => expect(zoneDistance("de", m)).toBe(text));
});

describe("the curated entry's sentence", () => {
  const CITY = { name: "Kassel", covered: true, plakette: "green" };
  const entry = (city: Row | null, v: Row | null = null, lang: Lang = "de"): string => said({ zoneCity: city, zoneVerdict: v }, { lang, town: "X" })[0] ?? "";
  const GREEN = "Kassel: Umweltzone — Einfahrt nur mit der grünen Plakette (Schadstoffgruppe 4).";
  const EXCLUDED = "Kassel hat eine Umweltzone; ihre Daten dürfen wir nicht weitergeben. Ohne grüne Plakette besser nicht hineinfahren.";
  const LIFTED = "Kassel: Die Umweltzone wurde am 1. März 2025 aufgehoben; eine Plakette ist dort nicht mehr nötig — maßgeblich bleibt die Beschilderung vor Ort.";
  const DOUBT = " Nicht jede Einzelheit ist bestätigt — bitte an der Quelle nachlesen.";
  it.each<[string, Row | null, Row | null, string]>([
    ["a green zone", CITY, null, GREEN],
    ["one whose data may not be passed on, whatever else is said of it", { ...CITY, excluded: true }, null, EXCLUDED],
    ["one only excluded", { name: "Kassel", excluded: true }, null, EXCLUDED],
    ["a zone without a plaque says nothing", { name: "Kassel", covered: true }, null, ""],
    ["a lifted one, before all else", { ...CITY, excluded: true }, { liftedOn: "2025-03-01" }, LIFTED],
    ["one the list does not hold", { ...CITY, covered: false }, null, ""],
    ["one without a name", { ...CITY, name: " " }, null, ""],
    ["its open doubt", { ...CITY, unconfirmed: "seit wann" }, null, GREEN + DOUBT],
    ["its source", { ...CITY, source: "Stadt Kassel" }, null, `${GREEN} Quelle: Stadt Kassel`],
    ["both, of a zone not passed on", { ...CITY, excluded: true, unconfirmed: "x", source: "Stadt Kassel" }, null, `${EXCLUDED}${DOUBT} Quelle: Stadt Kassel`],
    ["both, of a lifted one", { ...CITY, unconfirmed: "x", source: "Stadt Kassel" }, { liftedOn: "2025-03-01" }, `${LIFTED}${DOUBT} Quelle: Stadt Kassel`],
  ])("%s", (_, city, v, sentence) => expect(entry(city, v)).toBe(sentence));

  const curated = { from: "curated_entry", entry: "Kassel", plakette: "green", covered: true };
  it.each<[string, Row | null, Row, string]>([
    ["the verdict's plaque names it where the town has none", null, curated, GREEN],
    ["the town's own entry comes first", { ...CITY, name: "Baunatal" }, curated, GREEN.replace("Kassel", "Baunatal")],
    ["a town the list does not hold leaves it to the plaque", { name: "Baunatal" }, curated, GREEN],
    ["a plaque of a zone not covered", null, { ...curated, covered: false }, EXCLUDED],
    ["a plaque without an entry", null, { ...curated, entry: null }, ""],
    ["a plaque from elsewhere", null, { ...curated, from: "zone" }, ""],
  ])("%s", (_, city, plaque, sentence) => expect(entry(city, { kind: "unknown", plaque })).toBe(sentence));

  const RULE = "Erforderlich: die grüne Plakette (Schadstoffgruppe 4). Sie gibt es bei Zulassungsstellen, TÜV/DEKRA/GTÜ/KÜS und anerkannten Werkstätten gegen Vorlage der Zulassungsbescheinigung Teil I.";
  const WHOLE = { ...CITY, zone: "Das Gebiet im Ring.", source: "Stadt Kassel" };
  it.each<[string, Row, string]>([
    ["what it covers, what it takes, its source", WHOLE, `Kassel: Das Gebiet im Ring. ${RULE} (Stadt Kassel)`],
    ["its doubt in the answer's words", { ...WHOLE, unconfirmedNote: "offen: der Tunnel" }, `Kassel: Das Gebiet im Ring. ${RULE} (Stadt Kassel; offen: der Tunnel)`],
    ["why its data is not passed on, in place of the plaque", { ...WHOLE, excluded: true, excludedText: "Nicht frei." }, "Kassel: Das Gebiet im Ring. Nicht frei. (Stadt Kassel)"],
    ["the same without a plaque", { ...WHOLE, plakette: null, excludedText: "Nicht frei." }, "Kassel: Das Gebiet im Ring. Nicht frei. (Stadt Kassel)"],
    ["a zone without a plaque: what it covers alone", { ...WHOLE, plakette: null }, "Kassel: Das Gebiet im Ring. (Stadt Kassel)"],
    ["no source, no whole sentence", { ...WHOLE, source: null }, GREEN],
  ])("in full: %s", (_, city, sentence) => expect(entry(city)).toBe(sentence));

  it("in full on another language's page: the English description marked, the rest in the page's words; only of a green zone", () => {
    const html = block({ zoneCity: { ...WHOLE, zone: "The area inside the ring.", unconfirmedNote: "open: the tunnel" } }, { lang: "fr" });
    expect(all(html, 'span[lang="en"]').map(text)).toContain("The area inside the ring.");
    expect(html).not.toContain("open: the tunnel");
    const [whole] = said({ zoneCity: { ...WHOLE, zone: "The area inside the ring.", unconfirmedNote: "open: the tunnel" } }, { lang: "fr" });
    expect(whole).toMatch(/^Kassel: The area inside the ring\. .+ \(Stadt Kassel; .+[^.]\)$/u);
    expect(entry({ ...WHOLE, unconfirmedNote: null }, null, "fr")).toMatch(/ \(Stadt Kassel\)$/u);
    for (const other of [{ plakette: null, excluded: true }, { excluded: true, excludedText: "Not free." }]) {
      const text = entry({ ...WHOLE, ...other }, null, "fr");
      expect(text).toContain("Stadt Kassel");
      expect(text).not.toMatch(/The area|Das Gebiet|Not free/u);
    }
    const en = block({ zoneCity: { ...WHOLE, zone: "The area inside the ring.", unconfirmedNote: "open: the tunnel" } }, { lang: "en" });
    expect(words(en)).toContain("(Stadt Kassel; open: the tunnel)");
    expect(all(en, 'span[lang="en"]')).toEqual([]);
  });
});

describe("the zone's block", () => {
  it("nothing for an answer that says nothing; a read that failed is said under the head", () => {
    expect([block([]), block({}), block({ reviewedOn: "2026-12-01" })]).toEqual(["", "", ""]);
    expect(words(zoneHtml("de", null, "Kassel", false))).toBe(`${BLOCKS_COPY.de.place.zone.head} ${BLOCKS_COPY.de.mw.cards.unread}`);
  });
  it("its review date, its question and its credits", () => {
    const html = block(verdict(INSIDE, [ZONE], { reviewedOn: "2026-12-01" }));
    expect(said(verdict(INSIDE, [ZONE], { reviewedOn: "2026-12-01" }))).toEqual([IN, "Geprüft am 1. Dezember 2026 · Informativ, keine Rechtsberatung."]);
    expect(ask(html)).toBe("Welche Regeln gelten für die Umweltzone in Kassel?");
    expect(words(html)).toContain("Amt uba");
  });
  it("the question names the town, else the entry's, else is left out", () => {
    const plaque = { from: "curated_entry", entry: "Baunatal", plakette: "green", covered: true };
    expect(ask(block(verdict({ ...INSIDE, plaque })))).toContain("in Kassel?");
    expect(ask(block(verdict({ ...INSIDE, plaque }), { town: null }))).toContain("in Baunatal?");
    expect(block(verdict(INSIDE), { town: null })).not.toContain("pcard__ask");
  });
});

describe("a place's named point", () => {
  const place = (o: Row = {}): unknown => ({ place: { name: " Kassel ", location: { lat: 51.3127, lon: 9.4797123 }, ...o } });
  it.each<[string, unknown, unknown]>([
    ["its name and point", place(), { name: "Kassel", at: "51.31270,9.47971" }],
    ["no name", place({ name: " " }), null],
    ["a name that is none", place({ name: 5 }), null],
    ["no location", place({ location: null }), null],
    ["half a location", place({ location: { lat: 51 } }), null],
    ["the other half", place({ location: { lon: 9 } }), null],
    ["no place", { place: null }, null],
    ["no answer", null, null],
  ])("%s", (_, data, point) => expect(namedPointOf(data)).toEqual(point));
});

describe("what is quiet around a place", () => {
  it.each([
    ["a report on the roads", answer({ situations: [{ kind: "jam" }] })],
    ["roads nobody could read", null],
    ["roads read long ago", answer({ situations: [] }, [], { stale: true })],
    ["a road source that did not answer", answer({ situations: [], roadStatus: { missingSources: ["autobahn"] } })],
  ])("no 'all quiet' beside %s, only that no warning is in force", (_, roads) => {
    const said = words(quietHtml("de", answer({ warnings: [] }), NOON, roads));
    expect(said).not.toContain("Alles ruhig");
    expect(said).toContain("keine Unwetterwarnung");
  });
  it("said only when the weather answer holds no warning, with its credit", () => {
    const quiet = quietHtml("de", answer({ warnings: [] }, [credit("dwd_warnings", "Datenbasis: Deutscher Wetterdienst, CC BY 4.0")]), NOON, answer({ situations: [] }));
    expect(words(quiet)).toMatch(/Alles ruhig .*keine Unwetterwarnung .*Deutscher Wetterdienst/u);
    const credits = all(quiet, ".credit").map(text);
    expect(credits).toHaveLength(1);
    expect(credits[0]).toContain("Deutscher Wetterdienst");
    expect([quietHtml("de", null, NOON, null), quietHtml("de", answer({ warnings: [{ level: 2, headline: "Sturm" }] }), NOON, null), quietHtml("de", answer({ warnings: [] }, [], { stale: true }), NOON, null)]).toEqual(["", "", ""]);
  });
});
