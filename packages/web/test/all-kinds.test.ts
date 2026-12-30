/**
 * The facts of every kind of place (viafrei-api's nullable members on each answer that names one): what the two lines say by
 * the table, what stands behind the tap, what is named as not stated, and what is never said: a word nobody here knows. Each
 * nullable member of the contract is null in turn. SYNTHETIC rows.
 */
import { readFileSync } from "node:fs";
import { all, first, text as textIn } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { chargingBlockHtml } from "../src/features/charging/block.js";
import { renderChargingPage } from "../src/features/charging/page.js";
import { siteOf } from "../src/features/charging/site.js";
import { factsOf } from "../src/features/facts/facts.js";
import { hoursText, websiteUrl } from "../src/features/facts/graph.js";
import { factsHtml, nowHtml } from "../src/features/facts/html.js";
import { moreLabel, moreSaid } from "../src/features/facts/more.js";
import { type Group, groupOf } from "../src/features/facts/table.js";
import { NEED_CARDS } from "../src/features/place/needs.js";
import { mappedItem } from "../src/features/place/parking-osm.js";
import { poiHits } from "../src/features/search/places.js";
import { parseSearchQuery } from "../src/features/search/query.js";
import { aroundCard } from "../src/features/station/around.js";
import { osmParkingHtml } from "../src/features/motorway/parking-rows.js";
import { energyHeadOf } from "../src/lib/energy-page.js";
import { openingSpecs } from "../src/shared/opening-spec.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { energyJsonLd, stationJsonLd } from "../src/site/structured-data.js";
import { AT, CHARGE, FOOD, HOURS, NEED, OSM_FUEL, POI, SITE, UNNAMED } from "./fixtures/next-facts.js";
import { answer, credit } from "./fixtures/motorway-decisions.js";
import type { Schema } from "./schema-violations.js";

type Row = Record<string, unknown>;
const NOW = new Date("2026-12-30T12:00:00Z");
const json = (name: string): unknown => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8"));
const NEXT = json("api-next-schemas.json") as { readonly moreFacts: readonly string[]; readonly schemas: Readonly<Record<string, Schema>> };
const PINNED = (json("api-openapi.json") as { readonly components: { readonly schemas: Readonly<Record<string, Schema>> } }).components.schemas;
const membersOf = (s: Schema | undefined): Readonly<Record<string, Schema>> => (s?.["properties"] ?? {}) as Readonly<Record<string, Schema>>;
const nullableOf = (schema: string): string[] => Object.entries(membersOf(NEXT.schemas[schema])).flatMap(([k, s]) => (Array.isArray(s["type"]) && s["type"].includes("null") ? [k] : []));
const text = (html: string): string => html.replace(/<\/?(?:dt|dd|div|summary|span|li|p)\b[^>]*>/gu, " ").replace(/<[^>]+>/gu, "").replace(/&amp;/gu, "&").replace(/\s+/gu, " ").trim();
const read = (data: unknown): BlockRead => answer(data, [credit("osm")]) as unknown as BlockRead;

const lines = (x: Row, group: Group, lang: "de" | "en" = "de"): string[] => all(nowHtml(lang, factsOf(x, NOW, group), NOW), ".pcard__now").map((e) => textIn(e));
const fold = (x: Row, group: Group, lang: "de" | "en" = "de"): string => text(factsHtml(lang, factsOf(x, NOW, group), NOW));

describe("the two lines, by the kind of the place", () => {
  it.each<[string, Row, Group, readonly string[]]>([
    ["a shop", NEED, "shop", ["Offen bis 20:00", "Rollstuhlgerecht: ja · Kette · Bio"]],
    ["a restaurant", FOOD, "food", ["Küche: asiatisch, Sushi, Vietnam · Offen bis 20:00", "Plätze im Freien · Zum Mitnehmen: nur · Vegetarisch · Rollstuhlgerecht: ja"]],
    ["a museum", POI, "leisure", ["Offen bis 20:00 · Kostenlos", "Rollstuhlgerecht: eingeschränkt"]],
    ["a filling station of OpenStreetMap", OSM_FUEL, "fuel", ["Offen bis 20:00", "Laden · Druckluft"]],
    ["a doctor", { ...NEED, moreFacts: { speciality: "general;internal", level: "2" } }, "health", ["Fachgebiet: Allgemeinmedizin, Innere Medizin · Offen bis 20:00", "Rollstuhlgerecht: ja · Ebene (0 = Erdgeschoss): 2"]],
    ["a bank", { ...NEED, moreFacts: { cash_machine: "yes" } }, "office", ["Offen bis 20:00", "Geldautomat · Rollstuhlgerecht: ja"]],
    ["a hotel", { ...NEED, moreFacts: { stars: 3, internet_access: "wlan", dogs: "leashed" } }, "lodging", ["Sterne: 3 · Internet (WLAN)", "Rollstuhlgerecht: ja · Hunde erlaubt: angeleint"]],
    ["a car park", { ...SITE, maxHeight: { centimetres: 200, unlimited: false } }, "carPark", ["Offen bis 20:00 · Gebührenpflichtig", "Höchstparkdauer: 2 Stunden · Höchste Einfahrt: 2,00 m · 120 Plätze · Behindertenstellplätze: 3"]],
  ])("%s", (_, row, group, said) => {
    expect(lines(row, group)).toEqual(said);
  });
  it("is dated from three years on, to the day", () => {
    const of = (day: string): string => lines({ ...NEED, factsStatedOn: day }, "office").at(-1) ?? "";
    expect(of("2015-03-01")).toContain("Stand der Angaben: 2015");
    expect(of("2023-12-29")).toContain("Stand der Angaben: 2023");
    expect(of("2023-12-31")).not.toContain("Stand");
  });
  it.each([["amenity=pharmacy", null, "health"], ["shop=pharmacy", null, "shop"], ["museum", "tourism", "leisure"], ["hotel", "tourism", "lodging"], ["building=supermarket", null, "shop"], ["parking", "amenity", "carPark"], ["amenity=later", null, "other"], [null, null, "other"], ["constructor", "constructor", "other"]])("%s of %s is of the group %s", (kind, category, group) => {
    expect(groupOf(kind, category)).toBe(group);
  });
});

describe("behind the tap", () => {
  it("every fact, with links to call and to the place's own page", () => {
    expect(fold(NEED, "shop", "en")).toBe(
      "All details Opening hours Mon–Fri 06:00–20:00 Sat, public holidays 08:00–18:00 Sun closed Payment cash, girocard, contactless · not: credit cards Wheelchair access yes Yes organic Only self-service Address Feldstraße 4 Operator Markt GmbH Brand Kette Phone +49 4103 5550100 Website markt.example Details as of 11 May 2024".replace(/06:00–20:00 Sat/u, "06:00–20:00Sat").replace(/18:00 Sun/u, "18:00Sun"),
    );
    const links = all(factsHtml("de", factsOf(NEED, NOW, "shop"), NOW), "a").map((a) => a.attrs);
    expect(links).toMatchObject([{ href: "tel:+4941035550100" }, { href: "https://www.markt.example/filiale", rel: "nofollow noopener noreferrer" }]);
  });
  it("names what matters for the kind and is not stated, never a telephone or a website, and nothing of another kind", () => {
    const none = { ...FOOD, openingHours: null, cuisine: null, moreFacts: null, phone: null, website: null, wheelchair: null, operator: "X" };
    expect(fold(none, "food")).toMatch(/Nicht angegeben: Küche, Öffnungszeiten, Plätze im Freien, zum Mitnehmen, vegetarisch, rollstuhlgerecht, Zahlung$/u);
    expect(fold({ operator: "X" }, "food")).toBe("Alle Angaben Betreiber X");
  });
  it("says nothing of what a place may simply not have", () => {
    expect(fold({ ...POI, moreFacts: {} }, "leisure")).not.toContain("Nicht angegeben");
    expect(fold({ ...NEED, brand: null, moreFacts: {} }, "shop")).not.toContain("Nicht angegeben");
    expect(fold({ operator: "X", moreFacts: {} }, "health")).toBe("Alle Angaben Betreiber X");
  });
  it("the address of a point of interest whole", () => {
    expect(fold(POI, "leisure")).toContain("Adresse Ring 1, 52477 Alsdorf");
  });
  it("the condition of a fee and the vehicles a place is open to, in words", () => {
    const said = fold(UNNAMED, "carPark");
    expect(said).toContain("Preis gebührenpflichtig · kostenlos: Parkdauer &lt; 2 Stunden");
    expect(said).toContain("Wohnmobile nur für Kunden");
    expect(said).toContain("Nein bewacht, Lkw");
    const cond = (condition: string): string => fold({ fee: { charged: null, text: null, hours: null, condition } }, "carPark");
    expect(cond("yes @ (Mo-Fr 08:00-18:00); no @ (stay <= 30 min)")).toContain("Preis gebührenpflichtig: Mo-Fr 08:00-18:00 · kostenlos: Parkdauer &lt;= 30 Minuten");
    expect(cond("members @ (Su)")).toContain("Preis members @ (Su)");
    expect(cond("no @ (stay < 2 hours) or so")).toContain("Preis no @ (stay &lt; 2 hours) or so");
  });
  it("a website that is no address of the web is none", () => {
    expect([websiteUrl("javascript:alert(1)"), websiteUrl("markt"), websiteUrl(null), websiteUrl("http://a.example")]).toEqual([null, null, null, "http://a.example/"]);
    expect(fold({ operator: "X", website: "javascript:alert(1)" }, "shop")).toBe("Alle Angaben Betreiber X");
  });
});

describe("the open lists", () => {
  it.each(LIVE_LANGS)("%s has a word for every fact the contract names, and for each means of payment", (lang) => {
    expect(NEXT.moreFacts.filter((n) => moreLabel(lang, n) === null)).toEqual([]);
    const means = (((membersOf(NEXT.schemas["Poi"])["payment"]?.["properties"] as Row)["accepted"] as Row)["items"] as Row)["enum"] as string[];
    const said = means.map((m) => text(factsHtml(lang, factsOf({ payment: { accepted: [m], refused: [] } }, NOW, "shop"), NOW)));
    expect(new Set(said).size).toBe(means.length);
  });
  it.each<[string, string | number]>([["sauna", "yes"], ["organic", "somewhat"], ["sport", "quidditch"], ["speciality", "constructor"], ["constructor", "yes"], ["stars", "many"], ["wheelchair", "designated"], ["hgv", "tuesdays"], ["organic", " "], ["dogs", "designated"]])("a name or a word nobody here knows says nothing, not even that it is not stated: %s=%s", (name, v) => {
    expect(fold({ operator: "X", moreFacts: { [name]: v } }, "other")).toBe("Alle Angaben Betreiber X");
    expect(moreLabel("de", name) === null || moreSaid("de", name, v) === null).toBe(true);
  });
  it("an unknown kitchen is left out beside a known one, an unknown means of payment is another one, an unknown wheelchair word is nothing", () => {
    expect(fold({ cuisine: ["martian", "pizza", "italian_pizza"] }, "food")).toMatch(/^Alle Angaben Küche Pizza/u);
    expect(lines({ cuisine: ["martian"] }, "food")).toEqual([]);
    expect(fold({ payment: { accepted: ["shells", "cash"], refused: [] } }, "shop")).toMatch(/Zahlung anderes, bar/u);
    expect(fold({ operator: "X", wheelchair: "mostly" }, "shop")).toBe("Alle Angaben Betreiber X");
  });
});

/** Each kind of row: its schema in the contract, how a page writes it, and what it is in the answer. */
const needs = (x: Row, id = "groceries"): string => NEED_CARDS.find((c) => c.id === id)!.view({ nearby: read({ needs: [{ need: id, radiusM: 1000, widened: false, places: [x] }] }) } as never, { lang: "de", now: NOW, fold: false } as never)!.body;
const KINDS: readonly (readonly [string, string, Row, (x: Row) => string])[] = [
  ["an everyday need", "NeedPlace", NEED, needs],
  ["a place around a station", "NeedPlace", { ...FOOD, distanceM: 100 }, (x) => aroundCard("de", read({ needs: [{ need: "food", places: [x] }] }), NOW)],
  ["a car park without a name", "OSMCarPark", UNNAMED, (x) => mappedItem("de", x, AT, NOW)],
  ["one of them at a junction", "MotorwayCarPark", { ...UNNAMED, junction: { id: "1", number: "5", name: "Aachen" }, houseNumber: null, extractDate: "2026-12-29" }, (x) => osmParkingHtml("de", read({}), [x], NOW)],
  ["a charging site", "ChargingSite", CHARGE, (x) => `<li>${chargingBlockHtml("de", siteOf(x)!, NOW, "90 m")}</li>`],
];
describe.each(KINDS)("%s", (_, schema, row, write) => {
  it.each(nullableOf(schema))("stands with %s null", (member) => {
    const html = write({ ...row, [member]: null });
    expect(html.match(/<li/gu)).toHaveLength(1);
    expect(html).not.toMatch(/null|undefined|NaN|\[object/u);
  });
  it("stands with all of them null, and without a fact as the pinned answer states it", () => {
    const nothing = write({ ...row, ...Object.fromEntries(nullableOf(schema).map((k) => [k, null])), openingState: "unknown" });
    expect(nothing.match(/<li/gu)).toHaveLength(1);
    expect(nothing).not.toMatch(/null|undefined|NaN|pcard__now/u);
    const held = Object.keys(membersOf(PINNED[schema]));
    const before = write(Object.fromEntries(Object.entries(row).filter(([k]) => held.includes(k))));
    expect(before.match(/<li/gu)).toHaveLength(1);
    expect(before).not.toMatch(/pcard__now|null|undefined/u);
  });
});

describe("a car park without a name", () => {
  it("lies near a street, wherever it is listed", () => {
    expect(text(mappedItem("de", UNNAMED, AT, NOW))).toMatch(/^Parkplatz nahe Bahnhofstraße · öffentlich · /u);
    expect(text(osmParkingHtml("en", read({}), [UNNAMED], NOW))).toContain("Car park near Bahnhofstraße · public");
    expect(text(mappedItem("de", { ...UNNAMED, nearStreet: null }, AT, NOW))).toMatch(/^Parkplatz · öffentlich/u);
    const hit = poiHits("de", read([{ ...POI, ...UNNAMED, id: 5, place: "Alsdorf" }]), parseSearchQuery("Bahnhofstraße")!);
    expect(hit).toMatchObject([{ name: "Parkplatz nahe Bahnhofstraße", where: ["öffentlich", "Alsdorf"] }]);
  });
  it.each(LIVE_LANGS)("%s keeps the street's name whole", (lang) => {
    expect(textIn(first(mappedItem(lang, UNNAMED, AT, NOW), "span")!)).toBe("Bahnhofstraße");
    expect(text(mappedItem(lang, UNNAMED, AT, NOW))).toContain("Bahnhofstraße");
  });
});

describe("what a page's structured data takes of them", () => {
  it("the hours whole, or none", () => {
    const of = (openingHours: unknown): string | null => hoursText(factsOf({ openingHours }, NOW, "charging"));
    expect(of(HOURS)).toBe("0,1,2,3,4 06:00-20:00;5,7 08:00-18:00");
    expect(of({ ...HOURS, alwaysOpen: true, times: null })).toBe("0,1,2,3,4,5,6 00:00-23:59");
    expect([of(null), of({ ...HOURS, alwaysOpen: null, times: null })]).toEqual([null, null]);
    expect(openingSpecs(of(HOURS))?.[1]).toEqual({ "@type": "OpeningHoursSpecification", dayOfWeek: ["https://schema.org/Saturday", "https://schema.org/PublicHolidays"], opens: "08:00", closes: "18:00" });
    expect([openingSpecs(null), openingSpecs("0 06:00-20:00;x")]).toEqual([null, null]);
  });
});

describe("whom a charging site is for", () => {
  const of = (x: Row): string => text(chargingBlockHtml("de", siteOf({ ...CHARGE, ...x })!, NOW, "90 m"));
  it("customers alone where the register says so, a rule we do not know where access is restricted and nobody says how, else nothing", () => {
    expect(of({ terms: { public: false }, access: "restricted" })).toContain("90 m nur für Kunden Offen bis 20:00");
    expect(of({ access: "restricted" })).toContain("90 m mit einer Regel, die wir nicht kennen Offen");
    for (const x of [{}, { terms: { public: null }, access: "unknown" }, { access: "later" }, { terms: { public: true } }]) expect(of(x)).toContain("90 m Offen bis 20:00");
  });
});

describe("a charging site's page", () => {
  const page = (x: Row, kind = "charging"): Row | undefined => {
    const html = renderChargingPage("de", { site: read(x), slug: "ladepark", location: null, near: null }, NOW)!;
    const h = energyHeadOf(html, "charging", "ladepark");
    expect(h.html).not.toMatch(/data-(?:phone|website|hours)=/u);
    const graph = JSON.parse(energyJsonLd(kind as "charging", "de", "Ladepark", "t", "d", "/de/laden/ladepark", h)) as { readonly "@graph": readonly Row[] };
    return graph["@graph"].find((n) => n["@type"] === (kind === "fuel" ? "GasStation" : "Place"));
  };
  it("states in its graph the telephone, the web page and the hours the page shows", () => {
    expect(page(CHARGE)).toMatchObject({ telephone: "+49 30 5550111", url: "https://strom.example/", openingHoursSpecification: [{ opens: "06:00", closes: "20:00" }, { opens: "08:00", closes: "18:00" }] });
    expect(text(renderChargingPage("de", { site: read(CHARGE), slug: "ladepark", location: null, near: null }, NOW)!)).toContain("Telefon +49 30 5550111 Website strom.example");
    expect(page({ ...CHARGE, phone: "+49 30 1; +49 30 2" })).toMatchObject({ telephone: "+49 30 1" });
  });
  it("states none that is not there, and a filling station's graph has none of them", () => {
    const none = page({ ...CHARGE, phone: null, website: "javascript:alert(1)", openingHours: { ...HOURS, alwaysOpen: null, times: null } });
    for (const k of ["telephone", "url", "openingHoursSpecification"]) {
      expect(none).not.toHaveProperty(k);
      expect(page(CHARGE, "fuel")).not.toHaveProperty(k);
    }
  });
  it("a station's graph has its service telephone", () => {
    const of = (phone: string | null): string => stationJsonLd("de", "Alsdorf", "/de/bahnhof/alsdorf", { street: null, zip: null, city: null, lat: null, lon: null, amenities: [], phone });
    expect(of("030 5550100")).toContain('"telephone":"030 5550100"');
    expect(of(null)).not.toContain("telephone");
  });
});

describe("the words", () => {
  it("each list has one word for one value", () => {
    for (const lang of LIVE_LANGS) for (const [list, words] of Object.entries(BLOCKS_COPY[lang].facts.word)) expect(new Set(Object.values(words)).size, `${lang} ${list}`).toBe(Object.keys(words).length);
  });
});
