/** A place without a name is shown by its kind, with its operator or brand and its street, and with what is not known said as that; in every list alike. */
import { all, text } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import { chargingBlockHtml } from "../src/features/charging/block.js";
import { siteOf } from "../src/features/charging/site.js";
import { parkingRow } from "../src/features/place/parking-rows.js";
import { connectionsCard } from "../src/features/station/connections.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { factsOf } from "../src/features/facts/facts.js";
import { factsHtml } from "../src/features/facts/html.js";
import { kindWord } from "../src/features/facts/kind.js";
import { calledOf, placeName, placeNameHtml } from "../src/features/facts/name.js";
import { motorwayLines } from "../src/features/place/motorways.js";
import { NEED_CARDS } from "../src/features/place/needs.js";
import { nearbyHtml } from "../src/features/motorway/parking-amenities.js";
import { poiHits } from "../src/features/search/places.js";
import { parseSearchQuery } from "../src/features/search/query.js";
import { aroundCard } from "../src/features/station/around.js";
import { answer, NOON, words } from "./fixtures/motorway-decisions.js";
import { CHARGE } from "./fixtures/next-facts.js";

type Row = Readonly<Record<string, unknown>>;
const atm = (o: Row = {}): Row => ({ kind: "amenity=atm", name: null, operator: null, brand: null, street: null, houseNo: null, nearStreet: null, moreFacts: {}, distanceM: 80, location: { lat: 50.94, lon: 6.96 }, sourceFamily: "osm", ...o });
const WITHHELD = { moreFacts: { operator_withheld: "yes" } };
const PRIVATE = { moreFacts: { operator_private: "yes" } };
const said = (x: Row, lang: "de" | "en" = "de"): string => placeName(lang, calledOf(x));

describe("what a place is called", () => {
  it.each<[string, Row, string]>([
    ["its name alone, whatever else is stated", { name: "Kiosk am Dom", operator: "X", ...WITHHELD }, "Kiosk am Dom"],
    ["its operator", { operator: "Sparkasse KölnBonn" }, "Geldautomat, Sparkasse KölnBonn"],
    ["its brand", { brand: "Postbank" }, "Geldautomat, Postbank"],
    ["the operator before the brand, a name of both once", { operator: "Postbank", brand: "Postbank" }, "Geldautomat, Postbank"],
    ["with its own street", { operator: "Postbank", street: "Domstraße", houseNo: "5", nearStreet: "Marzellenstraße" }, "Geldautomat, Postbank, Domstraße 5"],
    ["with a street near it", { operator: "Postbank", nearStreet: "Domstraße" }, "Geldautomat, Postbank, nahe Domstraße"],
    ["nobody stated, with a street", { nearStreet: "Domstraße" }, "Geldautomat, nahe Domstraße, Betreiber unbekannt"],
    ["nobody stated, nor a street", {}, "Geldautomat, nähere Angaben unbekannt"],
    ["with its hours alone: the details are not unknown, its operator is", { openingHours: { alwaysOpen: true, times: [], text: null } }, "Geldautomat, Betreiber unbekannt"],
    ["with a price alone", { fee: { charged: false, text: null } }, "Geldautomat, Betreiber unbekannt"],
    ["with whom it is for alone", { whoMayPark: ["customers"] }, "Geldautomat, Betreiber unbekannt"],
    ["with a fact of its kind alone", { moreFacts: { level: "1" } }, "Geldautomat, Betreiber unbekannt"],
    ["with every field there and none stated", { openingHours: null, fee: { charged: null, text: "" }, payment: { accepted: [], refused: [] }, maxStay: { unlimited: false, minutes: null }, whoMayPark: [], wheelchair: null, capacityTotal: null, moreFacts: {} }, "Geldautomat, nähere Angaben unbekannt"],
    ["one withheld", { nearStreet: "Domstraße", ...WITHHELD }, "Geldautomat, nahe Domstraße, Betreiber wird nicht angezeigt"],
    ["one withheld without a street", WITHHELD, "Geldautomat, Betreiber wird nicht angezeigt"],
    ["one run privately", PRIVATE, "Geldautomat, privat betrieben"],
    ["a brand beside a withheld operator", { brand: "Postbank", ...WITHHELD }, "Geldautomat, Postbank"],
  ])("%s", (_, o, wanted) => expect(said(atm(o))).toBe(wanted));

  it.each(LIVE_LANGS)("%s: withheld and private are never said to be unknown, and every form has its words", (lang) => {
    const w = BLOCKS_COPY[lang].facts.unnamed;
    const forms = [{}, WITHHELD, PRIVATE, { nearStreet: "Domstraße" }].map((o) => placeName(lang, calledOf(atm(o))));
    expect(new Set(forms).size).toBe(4);
    for (const i of [1, 2]) for (const unknown of [w.operator, w.details]) expect(forms[i]).not.toContain(unknown);
    expect(forms[3]).toContain("Domstraße");
  });
  it("its proper names alone are kept from translation", () => {
    expect(placeNameHtml("en", calledOf(atm({ operator: "A & B", nearStreet: "Weg" })))).toBe('Cash machine, <span translate="no">A &amp; B</span>, near <span translate="no">Weg</span>');
  });
  it.each(LIVE_LANGS)("%s: the word of every kind begins a line with a capital, where its letters have one", (lang) => {
    const c = BLOCKS_COPY[lang];
    const own = ["parking", "fuel", "charging_station", "playground", "drinking_water", "shower", "picnic_site", "ice_cream", "post_box", "place_of_worship", "x"];
    const words = [...own, ...Object.keys(c.place.needs.kind)].map((k) => kindWord(lang, k, null));
    expect(words.filter((w) => /^\p{Ll}/u.test(w))).toEqual([]);
  });
  it("a kind by its value, else a shop of any word, else a place", () => {
    const of = (kind: string | null, category: string | null = null): string => kindWord("de", kind, category);
    expect([of("post_office", "amenity"), of("amenity=playground"), of("leisure=pitch"), of("parking"), of("shop=anime"), of("anime", "shop"), of("amenity=x"), of(null), of("constructor")]).toEqual(["Post", "Spielplatz", "Sportplatz", "Parkplatz", "Geschäft", "Geschäft", "Einrichtung", "Ort", "Ort"]);
  });
});

describe("what its facts say of the operator", () => {
  const fold = (x: Row): string => words(factsHtml("de", factsOf({ ...x, fee: { charged: false } }, NOON, "carPark"), NOON));
  it("withheld or private as that, also at a place with a name, and not as not stated", () => {
    const missing = (t: string): string => /Nicht angegeben: .*$/u.exec(t)?.[0] ?? "";
    for (const [mark, stated] of [[WITHHELD, "Betreiber wird nicht angezeigt"], [PRIVATE, "Betreiber privat"]] as const) {
      const html = fold({ name: "Hof", operator: null, ...mark });
      expect(html).toContain(stated);
      expect(missing(html)).not.toContain("Betreiber");
    }
    expect(missing(fold({ name: "Hof", operator: null, moreFacts: {} }))).toContain("Betreiber");
  });
  it("the brand it is called by is not said again, one beside its operator is", () => {
    expect([factsOf(atm({ brand: "Postbank" }), NOON, "office").brand, factsOf(atm({ operator: "X", brand: "Postbank" }), NOON, "office").brand]).toEqual([undefined, "Postbank"]);
  });
});

describe("every list keeps a place without a name", () => {
  const NAMED = atm({ name: "Automat am Tor", distanceM: 200 });
  const needs = (...places: readonly Row[]) => answer({ needs: [{ need: "money", radiusM: 1000, places }], junctions: [] }, ["osm"]);
  it("the needs of a town: the nearer one first, its street said once", () => {
    const card = NEED_CARDS.find((c) => c.id.includes("money"))!;
    const view = card.view({ nearby: needs(atm({ operator: "Sparkasse", street: "Domstraße", houseNo: "5" }), NAMED, atm({ kind: "amenity=post_office" })) } as never, { lang: "de", now: NOON, fold: false } as never)!;
    const rows = all(view.body, "li").map((li) => words(text(li)));
    expect(rows[0]).toMatch(/^Geldautomat, Sparkasse 100 m · Domstraße 5/u);
    expect(rows[1]).toMatch(/^Geldautomat Automat am Tor 200 m/u);
    expect(rows[2]).toMatch(/^Post, nähere Angaben unbekannt 100 m/u);
  });
  it("around a station", () => {
    const rows = all(aroundCard("de", needs(atm({ brand: "Postbank" }), NAMED), NOON), "li").map((li) => words(text(li)));
    expect([rows.length, rows[0]!.startsWith("Geldautomat, Postbank 100 m"), rows[1]!.startsWith("Automat am Tor 200 m")]).toEqual([2, true, true]);
  });
  it("the search", () => {
    const hits = poiHits("de", answer([atm({ id: 7, category: "amenity", kind: "atm", operator: "Sparkasse KölnBonn", place: "Köln" })], ["osm"]), parseSearchQuery("Sparkasse")!);
    expect(hits.map((h) => [h.name, h.where, h.href])).toEqual([["Geldautomat, Sparkasse KölnBonn", ["Köln"], "/de?at=poi:7"]]);
  });
  it("the search says what kind it is, and a place with a name keeps its name alone", () => {
    const row = (o: Row): Row => atm({ id: 7, category: "amenity", kind: "cinema", place: "Köln", ...o });
    const hits = poiHits("de", answer([row({}), row({ id: 8, category: "office", kind: "x" }), row({ id: 9, name: "Kino am Ring" })], ["osm"]), parseSearchQuery("Kino Köln")!);
    expect(hits.map((h) => h.name)).toEqual(["Kino, nähere Angaben unbekannt", "Büro, nähere Angaben unbekannt", "Kino am Ring"]);
  });
  it("what lies near a car park: the kind stands in its line already", () => {
    const near = (o: Row): Row => ({ kind: "toilet", name: null, distanceM: 120, location: null, ...o });
    expect(words(nearbyHtml("de", [near({ nearStreet: "Domstraße" }), near({}), near({ name: "Hofcafé", kind: "cafe" })]))).toContain("WC 120 m (nahe Domstraße, Betreiber unbekannt) · WC 120 m (nähere Angaben unbekannt) · Café 120 m (Hofcafé)");
  });
  it("a published car park: beside its kind, with today's answer and with the marks", () => {
    const site = (o: Row): string => words(parkingRow("de", "parking", { kind: "garage", name: null, distanceM: 300, ...o }, NOON).split("<details")[0]!);
    expect(site({ operator: "Stadtwerke", nearStreet: "Domstraße" })).toMatch(/^Parkhaus oder Parkplatz · Stadtwerke, nahe Domstraße\s?· 300 m/u);
    expect(site({ operator: null })).toMatch(/^Parkhaus oder Parkplatz · nähere Angaben unbekannt · 300 m/u);
    expect(site({ operator: null, address: { street: "Domstraße", number: "5" }, ...WITHHELD })).toMatch(/^Parkhaus oder Parkplatz · Domstraße 5\s?, Betreiber wird nicht angezeigt · 300 m/u);
    expect(site({ name: "Dom", operator: "Stadtwerke" })).toMatch(/^Parkhaus oder Parkplatz · Dom · 300 m/u);
  });
  it("a charging site is called one behind its tap", () => {
    const row = { ...CHARGE, name: null, operator: "EnBW", brand: null, address: { street: "Hauptstr.", number: "5" } };
    expect(words(chargingBlockHtml("en", siteOf(row)!, NOON, ""))).toMatch(/EV charger, EnBW\s?, Hauptstr\. 5/u);
  });
  it("a station's junction: its link holds the road alone, what is not known stands after it", () => {
    const near = answer({ junctions: [{ road: "A4", name: null, number: "12", distanceM: 900, location: null }, { road: "A3", name: "Köln-Ost", number: null, distanceM: 1000, location: null }] }, ["osm"]);
    const html = connectionsCard("en", { slug: "x", name: "X" } as never, null, near, undefined as never);
    expect(all(html, "li a").map(text)).toEqual(["A4 (12)", "A3 · Köln-Ost"]);
    expect(words(html)).toContain("A4 (12) · details are unknown");
  });
  it("a motorway whose nearest junction has none", () => {
    const j = (name: string | null, distanceM: number): Row => ({ road: "A4", name, number: null, distanceM, location: null });
    expect(motorwayLines("de", { junctions: [j(null, 500), j("Köln-Ost", 900)] }).map((l) => [l.road, l.junction, l.metres, l.exit])).toEqual([["A4", null, 500, null]]);
  });
});
