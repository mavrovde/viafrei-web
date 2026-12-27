/** What the cities publish about the roads near a place: which entries stand, how each is called, what its line says, and what stands under a list. */
import { all, text } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import { roadContextHtml } from "../src/blocks/road-context.js";
import type { Lang } from "../src/site/pages.js";
import { answer, each, hours, NOON, words } from "./fixtures/motorway-decisions.js";

type Row = Readonly<Record<string, unknown>>;
type Asked = { readonly lang?: Lang; readonly k?: Row };
const entry = (o: Row): Row => ({ sourceFamily: "stadt", name: "Weg 1", ...o });
const block = (kind: string | null, items: readonly unknown[], { lang = "de", k = {} }: Asked = {}): string => roadContextHtml(lang, answer({ kinds: [{ kind, items, ...k }] }, ["stadt", "land"]), NOON);
/** The lines of a kind's list, its head and the notes under it. */
const rows = (kind: string | null, items: readonly Row[], asked?: Asked): string[] => each(block(kind, items.map(entry), asked), "li");
const row = (kind: string | null, o: Row, asked?: Asked): string => rows(kind, [o], asked)[0] ?? "";
const head = (html: string): string => each(html, "p", 'class="pcard__subhead"')[0] ?? "";
const notes = (html: string): string[] => all(html, ".pcard__note").map((p) => words(text(p)));

describe("a detour", () => {
  it.each<[string, Row, string]>([
    ["for whom", { variant: "lorries" }, "Weg 1 (für Lkw)"],
    ["for nobody it names", { variant: "boats" }, "Weg 1 (Verkehrsart nicht angegeben)"],
    ["how much longer, and its limits", { variant: "cars", facts: { extra_km: 1.5, extra_min: 4, max_weight_t: 7.5, max_height_m: 3.8 } }, "Weg 1 (für Pkw; 1,5 km länger; etwa 4 min mehr; höchstens 7,5 t; Durchfahrtshöhe 3,8 m)"],
    ["nothing longer and no limit is not said", { variant: "cars", facts: { extra_km: 0, extra_min: -1, max_weight_t: null } }, "Weg 1 (für Pkw)"],
    ["its days", { variant: "cars", validFrom: "2026-12-01", validTo: "2027-01-05" }, "Weg 1 (für Pkw; 1. Dezember 2026 – 5. Januar 2027)"],
    ["its last day alone", { variant: "cars", validTo: "2027-01-05" }, "Weg 1 (für Pkw; bis 5. Januar 2027)"],
    ["its first day alone says nothing", { variant: "cars", validFrom: "2026-12-01" }, "Weg 1 (für Pkw)"],
  ])("%s", (_, o, said) => expect(row("detour", o)).toBe(said));
});

describe("an entrance of a pedestrian zone", () => {
  it.each<[string, Row, string]>([
    ["its sign", { variant: "no_entry" }, "Weg 1 (Zeichen 267 Einfahrt verboten)"],
    ["no sign that we know", { variant: "x" }, "Weg 1 (kein Zeichen gelistet)"],
    ["the hours of deliveries", { variant: "no_entry", facts: { loading_days: "workdays", loading_windows: "06:00-10:00, , 18:00-20:00," } }, "Weg 1 (Zeichen 267 Einfahrt verboten; Lieferverkehr werktags 06:00–10:00 und 18:00–20:00)"],
    ["without their days", { variant: "no_entry", facts: { loading_windows: "06:00-10:00" } }, "Weg 1 (Zeichen 267 Einfahrt verboten; Lieferverkehr 06:00–10:00)"],
    ["days without hours say nothing", { variant: "no_entry", facts: { loading_days: "daily", loading_windows: " , " } }, "Weg 1 (Zeichen 267 Einfahrt verboten)"],
    ["the publisher's words last", { variant: "no_entry", detail: "Poller" }, "Weg 1 (Zeichen 267 Einfahrt verboten; laut Herausgeber: „Poller“)"],
  ])("%s", (_, o, said) => expect(row("pedestrian_zone_access", o)).toBe(said));
  it("no double blank where the days are not known", () => {
    expect(text(all(block("pedestrian_zone_access", [entry({ facts: { loading_windows: "06:00-10:00" } })]), "li")[0]!)).not.toContain("  ");
  });
});

describe("a loading bay", () => {
  const USE = "Laden und Liefern";
  const SENSOR = "mit Belegungssensor, dessen Messwert die Stadt nicht veröffentlicht — ob die Zone frei ist, ist nicht bekannt";
  it.each<[string, Row, string]>([
    ["its street and its use", { variant: "load_deliver" }, `Weg 1 · ${USE}`],
    ["a use that is not stated", { variant: "x" }, "Weg 1 · Nutzung nicht angegeben"],
    ["without a street", { name: null, ref: "7", variant: "load_deliver" }, USE],
    ["without a street, with its rule", { name: null, detail: "2 h", variant: "load_deliver" }, `${USE} (Regel laut Herausgeber: „2 h“)`],
    ["its length and for whom", { variant: "load_deliver", facts: { length_m: 12.5, emission_free_only: true } }, `Weg 1 · ${USE} (12,5 m lang; nur für emissionsfreie Fahrzeuge)`],
    ["what its sensor said and when", { variant: "load_deliver", facts: { sensor: true, sensor_state: "free", sensor_read_at: hours(-1) } }, `Weg 1 · ${USE} (Sensor meldete frei (11:00))`],
    ["a reading without its time is none", { variant: "load_deliver", facts: { sensor: true, sensor_state: "free" } }, `Weg 1 · ${USE} (${SENSOR})`],
    ["a time without a reading is none", { variant: "load_deliver", facts: { sensor: true, sensor_read_at: hours(-1) } }, `Weg 1 · ${USE} (${SENSOR})`],
    ["no sensor, no word of one", { variant: "load_deliver", facts: { sensor: false, sensor_state: "broken" } }, `Weg 1 · ${USE}`],
    ["its rule, said once", { name: "Weg 1, 2 h mit Parkscheibe", detail: "2 h mit Parkscheibe", variant: "load_deliver" }, `Weg 1 · ${USE} (Regel laut Herausgeber: „2 h mit Parkscheibe“)`],
    ["a name that is its rule and nothing else stays", { name: "Parkscheibe", detail: "Parkscheibe", variant: "load_deliver" }, `Parkscheibe · ${USE} (Regel laut Herausgeber: „Parkscheibe“)`],
  ])("%s", (_, o, said) => expect(row("loading_zone", o)).toBe(said));
});

describe("an entry's name and what follows it", () => {
  it.each<[string, string, Row, string]>([
    ["a road's winter service", "winter_service", { variant: "priority_2" }, "Weg 1 (Priorität 2)"],
    ["of no priority", "winter_service", { variant: "x" }, "Weg 1"],
    ["a light with a sound", "traffic_signal", { variant: "acoustic" }, "Weg 1 (mit akustischem Signal)"],
    ["one without", "traffic_signal", { variant: "x" }, "Weg 1"],
    ["a ferry", "border_crossing", { variant: "ferry" }, "Weg 1 (Fähre)"],
    ["a crossing with both its sides", "border_crossing", { ref: "B 28", facts: { far_side: "Strasbourg", country: "FR" } }, "B 28 Weg 1 – Strasbourg (FR)"],
    ["the far side without its country", "border_crossing", { facts: { far_side: "Strasbourg" } }, "Weg 1 – Strasbourg"],
    ["a country alone is no side", "border_crossing", { facts: { country: "FR" } }, "Weg 1"],
    ["the far side alone", "border_crossing", { name: null, facts: { far_side: "Strasbourg" } }, "Strasbourg"],
    ["only a crossing has a far side", "motorway_detour", { facts: { far_side: "Strasbourg" } }, "Weg 1"],
    ["a crossing of no name", "border_crossing", { name: null }, "Grenzübergänge in der Nähe"],
    ["a signed detour with its number", "motorway_detour", { ref: "U 12" }, "U 12 Weg 1"],
    ["a number that the name carries", "motorway_detour", { name: "U 12 Nord", ref: "U 12" }, "U 12 Nord"],
    ["the number alone", "motorway_detour", { name: null, ref: "U 12" }, "U 12"],
    ["another kind's number is not said beside the name", "winter_service", { ref: "K 5" }, "Weg 1"],
    ["but in place of one", "winter_service", { name: null, ref: "K 5" }, "K 5"],
    ["no name: what is said of it", "traffic_signal", { name: null, variant: "acoustic" }, "mit akustischem Signal"],
    ["no name and nothing said: the kind", "traffic_signal", { name: null }, "Ampeln in der Nähe"],
    ["how far, and where on the map", "traffic_signal", { distanceM: 300, location: { lat: 51.3, lon: 9.5 } }, "Weg 1 · 300 m · Karte"],
  ])("%s", (_, kind, o, said) => expect(row(kind, o)).toBe(said));
  it("the publisher's words are not said of a kind that has none of its own", () => expect(row("traffic_signal", { detail: "Alt" })).toBe("Weg 1"));
});

describe("a list's head and the notes under it", () => {
  it("how many in which circle, where the answer states both", () => {
    const of = (k: Row): string => head(block("traffic_signal", [entry({})], { k }));
    expect([of({ total: 12, radiusM: 1_500 }), of({ total: 12 }), of({ radiusM: 1_500 })]).toEqual(["12 Ampeln im Umkreis von 1,5 km", "Ampeln in der Nähe", "Ampeln in der Nähe"]);
  });
  it.each<[string, Row, string[]]>([
    ["detour", {}, ["Eine geplante Strecke, keine Aussage über eine Sperrung."]],
    ["motorway_detour", {}, ["Nur für den Fall einer Autobahnsperrung ausgeschildert.", "Hinweis auf die Beschilderung, keine Routenempfehlung."]],
    ["loading_zone", {}, ["Es gilt die Beschilderung vor Ort."]],
    ["pedestrian_zone_access", {}, ["Es gilt die Beschilderung vor Ort."]],
    ["traffic_signal", {}, []],
    ["signal_installation", { variants: { junction: 1_200, pedestrian_crossing: 30 } }, ["1.200 an Kreuzungen, 30 an Fußgängerüberwegen."]],
    ["signal_installation", { variants: { junction: 1_200 } }, []],
    ["signal_installation", { variants: { pedestrian_crossing: 30 } }, []],
    ["signal_installation", {}, []],
  ])("%s %j", (kind, k, said) => expect(notes(block(kind, [entry({})], { k }))).toEqual(said));

  const T = { state: "done", language: "en", machine: true, text: "Bollards" };
  const translated = (kind: string, o: Row = {}): readonly [string, boolean] => {
    const html = block(kind, [entry({ detail: "Poller", detailTranslation: T, ...o })], { lang: "en" });
    return [each(html, "li")[0]!, notes(html).some((n) => n.includes("Opus-MT"))];
  };
  it("the translation after the publisher's words, and what it owes under the list, only where a row shows it", () => {
    expect(translated("pedestrian_zone_access")).toEqual([expect.stringMatching(/in German: Poller; Automatic translation: Bollards\)$/u), true]);
    expect(translated("loading_zone")).toEqual([expect.stringMatching(/in German: Poller; Automatic translation: Bollards\)$/u), true]);
    expect(translated("winter_service")).toEqual(["Weg 1", false]);
    expect(translated("pedestrian_zone_access", { detail: null })).toEqual([expect.not.stringContaining("Bollards"), false]);
    expect(translated("pedestrian_zone_access", { detailTranslation: { ...T, state: "pending", text: null } })).toEqual([expect.stringMatching(/in German: Poller\)$/u), false]);
  });
});

describe("a kind this page has no rule for", () => {
  it("goes by the page's word, else by the API's in its own language, else by the block's title", () => {
    const of = (kind: string | null, k: Row, lang: Lang = "en"): readonly [string, (string | undefined)[]] => {
      const html = block(kind, [entry({})], { lang, k: { total: 3, radiusM: 1_000, ...k } });
      return [head(html), all(html, ".pcard__subhead span").map((s) => s.attrs["lang"])];
    };
    expect(of("taxi_rank", { name: "taxi ranks", nameLanguage: "en" })).toEqual(["Taxi ranks: 3 within 1 km", [undefined]]);
    expect(of("taxi_rank", { name: "Taxistände", nameLanguage: "de" })).toEqual(["Taxistände: 3 within 1 km", ["de"]]);
    expect(of("taxi_rank", { name: "Taxistände" })).toEqual(["Taxistände: 3 within 1 km", [undefined]]);
    expect(of("cycle_route", { name: "Radrouten", nameLanguage: "de" }, "de")).toEqual(["Abschnitte von Radrouten: 3 im Umkreis von 1 km", [undefined]]);
    expect(of("cycle_route", { name: "x", nameLanguage: "de" })[1]).toEqual([undefined]);
    expect(of(null, {}, "de")).toEqual(["Weitere Angaben zu den Straßen in der Nähe: 3 im Umkreis von 1 km", []]);
    expect([of("taxi_rank", { name: "Taxi", total: null }, "de")[0], of("taxi_rank", { name: "Taxi", radiusM: null }, "de")[0]]).toEqual(["Taxi", "Taxi"]);
  });
  it("its list is named by its head, whatever the kind is called", () => {
    const id = (kind: string | null): unknown[] => [all(block(kind, [entry({})]), ".pcard__subhead")[0]?.attrs["id"], all(block(kind, [entry({})]), "ul")[0]?.attrs["aria-labelledby"]];
    expect([id("Taxi rank/x"), id(null)]).toEqual([["pcard-context-Taxi-rank-x", "pcard-context-Taxi-rank-x"], ["pcard-context-other", "pcard-context-other"]]);
  });
  it.each<[string, Row, string]>([
    ["its name and its number", { ref: "T 4" }, "Weg 1 T 4"],
    ["a number that the name carries", { name: "T 4 Nord", ref: "T 4" }, "T 4 Nord"],
    ["the number alone", { name: null, ref: "T 4" }, "T 4"],
    ["the publisher's words", { detail: "6 Plätze" }, "Weg 1 · 6 Plätze"],
    ["those words alone", { name: null, detail: "6 Plätze" }, "6 Plätze"],
    ["neither: where it is", { name: null, distanceM: 300 }, "300 m"],
    ["words that are only the date the list says", { detail: "Stand 01.12.2026", providerUpdatedAt: "2026-12-01T09:00:00Z" }, "Weg 1"],
    ["another date is the source's own statement", { detail: "Stand 02.12.2026", providerUpdatedAt: "2026-12-01T09:00:00Z" }, "Weg 1 · Stand 02.12.2026"],
    ["a date where the list states none", { detail: "Stand 01.12.2026" }, "Weg 1 · Stand 01.12.2026"],
  ])("an entry: %s", (_, o, said) => expect(row("taxi_rank", o)).toBe(said));
  it("on another page its words are quoted as German", () => expect(row("taxi_rank", { detail: "6 Plätze" }, { lang: "en" })).toMatch(/^Weg 1 · .*in German: 6 Plätze$/u));

  const at = (distanceM: number | null, o: Row = {}): Row => ({ name: "Route 1", distanceM, ...o });
  it("the sections of one route are one row: the nearest, and how many it stands for", () => {
    expect(rows("cycle_route", [at(500), at(200), at(900), at(100, { name: "Route 2" })])).toEqual(["Route 1 (3×) · 200 m", "Route 2 · 100 m"]);
    expect(rows("cycle_route", [at(null), at(200)])).toEqual(["Route 1 (2×) · 200 m"]);
    expect(rows("cycle_route", [at(200), at(null)])).toEqual(["Route 1 (2×) · 200 m"]);
    expect(rows("cycle_path", [at(500), at(200)])).toEqual(["Route 1 · 500 m", "Route 1 · 200 m"]);
    expect(rows("cycle_route", [at(500), at(200, { sourceFamily: "land" })])).toEqual(["Route 1 · 500 m", "Route 1 · 200 m"]);
  });
  it("two sections as near: the first one's place", () => {
    const place = (lat: number): Row => at(200, { location: { lat, lon: 9.5 } });
    expect(all(block("cycle_route", [entry(place(51.1)), entry(place(51.2))]), "li a")[0]?.attrs["href"]).toContain("51.1");
  });
  it("one row of several dates goes by the oldest, and by none where one section states none", () => {
    const dated = (d: number, day: string | null): Row => at(d, day === null ? {} : { providerUpdatedAt: `${day}T09:00:00Z` });
    const other = { name: "Route 2", providerUpdatedAt: "2026-11-11T09:00:00Z" };
    expect(rows("cycle_route", [dated(200, "2026-12-05"), dated(500, "2026-12-01"), other])[0]).toMatch(/1\. Dezember 2026/u);
    expect(rows("cycle_route", [dated(500, "2026-12-01"), dated(200, "2026-12-05"), other])[0]).toMatch(/1\. Dezember 2026/u);
    expect(rows("cycle_route", [dated(200, "2026-12-05"), dated(500, null), other])[0]).toBe("Route 1 (2×) · 200 m");
    expect(rows("cycle_route", [dated(200, null), dated(500, "2026-12-05"), other])[0]).toBe("Route 1 (2×) · 200 m");
  });
});

describe("the public cameras", () => {
  const cameras = (c: unknown): string => roadContextHtml("de", answer({ kinds: [], cameras: c }, ["stadt"]), NOON);
  it("each by its label or its number, the head counted, and that we hold no picture", () => {
    const html = cameras({ total: 2, radiusM: 5_000, items: [entry({ label: "Brücke", id: "1", distanceM: 300 }), entry({ id: "K 2" }), entry({ label: "fremd", sourceFamily: "x" })] });
    expect([head(html), each(html, "li"), notes(html)]).toEqual(["2 Verkehrskameras im Umkreis von 5 km", ["Brücke · 300 m", "K 2"], ["Hier steht nur, wo sich die Kameras befinden: ViaFrei hat keine Bilder davon."]]);
    expect(head(cameras({ items: [entry({ id: "1" })] }))).toBe("Verkehrskameras in der Nähe");
  });
  it("none listed, no block", () => expect([cameras({ items: [] }), cameras(null), cameras({ total: 4, items: [entry({ sourceFamily: "x" })] })]).toEqual(["", "", ""]));
});

describe("the blocks as a whole", () => {
  it("an entry whose source is not credited is not shown, and a list of none has no block", () => {
    expect(rows("traffic_signal", [{}, { name: "fremd", sourceFamily: "x" }])).toEqual(["Weg 1"]);
    expect([block("traffic_signal", [entry({ sourceFamily: "x" })]), block("taxi_rank", []), block("traffic_signal", [null])]).toEqual(["", "", ""]);
  });
  it("credits the sources of its own entries", () => {
    const html = block("traffic_signal", [entry({ sourceFamily: "land" })]);
    expect(words(html)).toContain("Amt land");
    expect(words(html)).not.toContain("Amt stadt");
  });
  it("nothing where the API does not offer them; a read that failed says so and claims nothing", () => {
    expect([roadContextHtml("de", undefined, NOON), roadContextHtml("de", answer({ kinds: [] }), NOON)]).toEqual(["", ""]);
    for (const failed of [null, answer(null), answer({}), answer([])]) {
      const html = roadContextHtml("de", failed, NOON);
      expect([head(html), all(html, "li"), notes(html).length]).toEqual(["Weitere Angaben zu den Straßen in der Nähe", [], 1]);
    }
  });
});
