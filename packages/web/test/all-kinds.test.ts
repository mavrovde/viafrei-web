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
import { hoursText, websiteUrls } from "../src/features/facts/graph.js";
import { factsHtml, nowHtml } from "../src/features/facts/html.js";
import { moreLabel, moreSaid } from "../src/features/facts/more.js";
import { type Group, groupOf } from "../src/features/facts/table.js";
import { NEED_CARDS } from "../src/features/place/needs.js";
import { mappedItem } from "../src/features/place/parking-osm.js";
import { poiHits } from "../src/features/search/places.js";
import { parseSearchQuery } from "../src/features/search/query.js";
import { aroundCard } from "../src/features/station/around.js";
import { parkingRow } from "../src/features/place/parking-rows.js";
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
const NEXT = json("api-next-schemas.json") as { readonly running: { readonly members: Readonly<Record<string, readonly string[]>> }; readonly moreFacts: readonly string[]; readonly schemas: Readonly<Record<string, Schema>> };
const PINNED = (json("api-openapi.json") as { readonly components: { readonly schemas: Readonly<Record<string, Schema>> } }).components.schemas;
const membersOf = (s: Schema | undefined): Readonly<Record<string, Schema>> => (s?.["properties"] ?? {}) as Readonly<Record<string, Schema>>;
const nullableOf = (schema: string): string[] => Object.entries(membersOf(NEXT.schemas[schema])).flatMap(([k, s]) => (Array.isArray(s["type"]) && s["type"].includes("null") ? [k] : []));
/** As a reader sees it: the place's name in a fold's line is for a screen reader alone (`spoken`). */
const spoken = (html: string): string => html.replace(/<\/?(?:dt|dd|div|summary|li|p)\b[^>]*>/gu, " ").replace(/<[^>]+>/gu, "").replace(/\s+/gu, " ").trim();
const text = (html: string): string => html.replace(/<span class="visually-hidden">: (?:<span[^>]*>[^<]*<\/span>|[^<])*<\/span>/gu, "").replace(/<\/?(?:dt|dd|div|summary|span|li|p)\b[^>]*>/gu, " ").replace(/<[^>]+>/gu, "").replace(/&amp;/gu, "&").replace(/\s+/gu, " ").trim();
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
    ["a hotel", { ...NEED, moreFacts: { stars: 3, internet_access: "wlan", dogs: "leashed" } }, "lodging", ["Sterne: 3 · Internet: WLAN", "Rollstuhlgerecht: ja · Hunde erlaubt: angeleint"]],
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
      "All details Opening hours Mon–Fri 06:00–20:00 Sat, public holidays 08:00–18:00 Sun closed Payment cash, girocard , contactless · not: credit cards Wheelchair access yes Yes organic Only self-service Address Feldstraße 4 Operator Markt GmbH Brand Kette Phone +49 4103 5550100 Website markt.example Details as of 11 May 2024".replace(/06:00–20:00 Sat/u, "06:00–20:00Sat").replace(/18:00 Sun/u, "18:00Sun"),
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
    expect(said).toContain("Preis kostenlos · gebührenpflichtig: Mo–Fr 08:00–18:00 · kostenlos: Parkdauer &lt; 2 Stunden");
    expect(said).toContain("Wohnmobile nur für Kunden");
    expect(said).toContain("Nein bewacht, Lkw");
    const cond = (condition: string): string => fold({ fee: { charged: null, text: null, hours: null, condition } }, "carPark");
    expect(cond("yes @ (Mo-Fr 08:00-18:00); no @ (stay <= 30 min)")).toContain("Preis gebührenpflichtig: Mo–Fr 08:00–18:00 · kostenlos: Parkdauer &lt;= 30 Minuten");
    expect(cond("members @ (Su)")).toContain("Preis members @ (Su)");
    expect(cond("no @ (stay < 2 hours) or so")).toContain("Preis no @ (stay &lt; 2 hours) or so");
  });
  it("a website that is no address of the web is none", () => {
    expect(["javascript:alert(1)", "markt", null, "http://a.example", "https://a.example;b.example"].map((x) => websiteUrls(x))).toEqual([[], [], [], ["http://a.example/"], ["https://a.example/"]]);
    expect(websiteUrls("nowhere;b.example;https://c.example")).toEqual(["https://c.example/"]);
    expect(fold({ operator: "X", website: "javascript:alert(1)" }, "shop")).toBe("Alle Angaben Betreiber X");
  });
});

const fee = (condition: string | null, o: Row = {}): Row => ({ fee: { charged: null, text: null, hours: null, condition, ...o } });
const FEE_LINE = /^Alle Angaben Preis (.*?)(?: Nicht angegeben.*)?$/u;
describe("a fee under conditions, as the API gives them", () => {
  it.each<[string, string | undefined, string]>([
    ["no; yes @ (Mo-Fr 08:00-18:00)", "Zeitweise gebührenpflichtig", "kostenlos · gebührenpflichtig: Mo–Fr 08:00–18:00"],
    ["yes @ (Mo-Fr 08:00-18:00); no", "Zeitweise gebührenpflichtig", "kostenlos · gebührenpflichtig: Mo–Fr 08:00–18:00"],
    ["yes @ (Mo-Sa,PH 08:00-18:00)", "Zeitweise gebührenpflichtig", "gebührenpflichtig: Mo–Sa, Feiertage 08:00–18:00"],
    ["yes; no @ (stay < 30 min)", "Unter Bedingungen kostenlos", "gebührenpflichtig · kostenlos: Parkdauer &lt; 30 Minuten"],
    ["no @ (stay < 2 hours)", "Unter Bedingungen kostenlos", "kostenlos: Parkdauer &lt; 2 Stunden"],
    ["yes @ (stay > 3 months)", "Unter Bedingungen gebührenpflichtig", "gebührenpflichtig: stay &gt; 3 months"],
    ["no; yes @ (stay > 2 hours)", "Unter Bedingungen gebührenpflichtig", "kostenlos · gebührenpflichtig: Parkdauer &gt; 2 Stunden"],
    ["no; yes @ (Mo-Fr 08:00-18:00); yes @ (stay > 2 hours)", "Unter Bedingungen gebührenpflichtig", "kostenlos · gebührenpflichtig: Mo–Fr 08:00–18:00 · gebührenpflichtig: Parkdauer &gt; 2 Stunden"],
    ["no; yes @ (Mo-Fr 08:00-18:00 AND stay > 1 hour)", "Unter Bedingungen gebührenpflichtig", "kostenlos · gebührenpflichtig: Mo-Fr 08:00-18:00 AND stay &gt; 1 hour"],
    ["yes @ (24/7)", "Gebührenpflichtig", "gebührenpflichtig: 24/7"],
    ["yes @ (Mo-Su 00:00-24:00); no", "Gebührenpflichtig", "kostenlos · gebührenpflichtig: täglich 00:00–24:00"],
    ["yes @ (24/7); no @ (stay < 1 hour)", "Unter Bedingungen kostenlos", "gebührenpflichtig: 24/7 · kostenlos: Parkdauer &lt; 1 Stunde"],
    ["yes @ (stay > 2 weeks); no", "Unter Bedingungen gebührenpflichtig", "kostenlos · gebührenpflichtig: stay &gt; 2 weeks"],
    ["no @ (stay < 90 mins)", "Unter Bedingungen kostenlos", "kostenlos: Parkdauer &lt; 90 Minuten"],
    ["no @ (stay <= 1 d)", "Unter Bedingungen kostenlos", "kostenlos: Parkdauer &lt;= 1 Tag"],
    ["no @ (Apr-Oct 08:00-18:00)", "Unter Bedingungen kostenlos", "kostenlos: Apr-Oct 08:00-18:00"],
    ["yes; yes @ (Su)", "Gebührenpflichtig", "gebührenpflichtig · gebührenpflichtig: So"],
    ["yes; no", undefined, "yes; no"],
    ["no; members @ (Su)", undefined, "no; members @ (Su)"],
    ["no @ (stay < 2 hours", undefined, "no @ (stay &lt; 2 hours"],
  ])("%s", (condition, line, inFold) => {
    expect(lines(fee(condition), "carPark")[0]).toBe(line);
    expect(FEE_LINE.exec(fold(fee(condition), "carPark"))?.[1]).toBe(inFold);
  });
  it("a fee with its hours is one at times, also on the card; free is free", () => {
    expect(lines(fee(null, { charged: true, hours: "Mo-Fr 08:00-18:00; Sa 08:00-12:00" }), "carPark")).toEqual(["Zeitweise gebührenpflichtig"]);
    expect(fold(fee(null, { charged: true, hours: "Mo-Fr 08:00-18:00; Sa 08:00-12:00" }), "carPark")).toContain("Preis gebührenpflichtig · Mo–Fr 08:00–18:00; Sa 08:00–12:00");
    expect(fold(fee(null, { hours: "werktags 8-18 Uhr" }), "carPark")).toContain("Preis „werktags 8-18 Uhr“");
    expect(lines(fee(null, { hours: "werktags 8-18 Uhr" }), "carPark")).toEqual(["Zeitweise gebührenpflichtig"]);
    for (const hours of ["24/7", "Mo-Su 00:00-24:00", "00:00-24:00"]) expect([lines(fee(null, { charged: true, hours }), "carPark"), lines(fee(null, { hours }), "carPark")]).toEqual([["Gebührenpflichtig"], ["Gebührenpflichtig"]]);
    expect([lines(fee(null, { charged: false }), "carPark"), lines(fee(null, { text: "1 Euro" }), "carPark")]).toEqual([["Kostenlos"], []]);
  });
  it.each(LIVE_LANGS)("%s says it in words of its own, without a word of the notation", (lang) => {
    const html = factsHtml(lang, factsOf(fee("no; yes @ (Mo-Fr 08:00-18:00)"), NOW, "carPark"), NOW);
    expect(text(html)).not.toMatch(/@|yes|\bMo-Fr\b/u);
    const c = BLOCKS_COPY[lang].facts;
    expect(new Set([c.free, c.paid, c.paidAtTimes, c.paidUnderConditions, c.freeAtTimes]).size).toBe(5);
  });
});

describe("values as they are stated", () => {
  const more = (moreFacts: Row, lang: "de" | "en" = "de"): string => fold({ moreFacts }, "other", lang).replace(/ Nicht angegeben.*| Not stated.*/u, "");
  it("internet by its kind, wireless only where it is", () => {
    expect(["wlan", "terminal", "wired", "wlan;terminal", "yes", "service", "no"].map((internet_access) => more({ internet_access }))).toEqual(
      ["Internet WLAN", "Internet Computer vor Ort", "Internet per Kabel", "Internet WLAN, Computer vor Ort", "Ja Internet", "Ja Internet", "Nein Internet"].map((x) => `Alle Angaben ${x}`),
    );
    expect(lines({ moreFacts: { internet_access: "yes" } }, "lodging")).toEqual(["Internet"]);
    expect(more({ internet_access: "pigeon" })).toBe("");
  });
  it("the kitchen's hours in the page's days, else quoted; levels and networks one after the other", () => {
    expect(more({ kitchen_hours: "Mo-Fr 11:00-14:00,17:00-22:00; Sa,Su 12:00-22:00" }, "en")).toBe("All details Kitchen hours Mon–Fri 11:00–14:00, 17:00–22:00; Sat, Sun 12:00–22:00");
    expect([more({ kitchen_hours: "12:00-21:00" }), more({ kitchen_hours: "Sa-Mo 12:00-21:00" }), more({ kitchen_hours: "Mo-Su" })]).toEqual(["Alle Angaben Küchenzeiten 12:00–21:00", "Alle Angaben Küchenzeiten Mo, Sa, So 12:00–21:00", "Alle Angaben Küchenzeiten täglich"]);
    for (const raw of ["Mo-Fr 11:00+", "bis 22 Uhr", "SH off", "Mo-Fr 11:00-14:00; Aug off"]) expect(more({ kitchen_hours: raw })).toBe(`Alle Angaben Küchenzeiten „${raw}“`);
    expect(more({ level: "0;1", network: "A-Netz; B-Netz" })).toBe("Alle Angaben Ebene (0 = Erdgeschoss) 0, 1 Netz A-Netz, B-Netz");
  });
  it("whom a vehicle or a thing is kept for, and that there is a rule we do not know", () => {
    const names = { hgv: "Lkw", bus: "Reisebusse", motorcar: "Pkw", motorhome: "Wohnmobile", motorcycle: "Motorräder", caravan: "Wohnwagen", toilets: "Toiletten", shower: "Dusche" } as const;
    for (const [fact, label] of Object.entries(names)) {
      const permit = fact === "toilets" || fact === "shower" ? "nur mit Berechtigung" : "nur für Inhaber einer Parkberechtigung";
      expect(["customers", "permit", "destination"].map((w) => more({ [fact]: w })), fact).toEqual(["nur für Kunden", permit, "nur für Anlieger"].map((said) => `Alle Angaben ${label} ${said}`));
      expect(more({ [fact]: "private" }), fact).toBe(`Alle Angaben ${label} privat, nur mit Erlaubnis des Eigentümers`);
    }
    for (const fact of ["hgv", "bus", "motorcar", "motorhome", "motorcycle", "caravan"]) expect(more({ [fact]: "tuesdays" })).toMatch(/^Alle Angaben .+ mit einer Regel, die wir nicht kennen$/u);
    expect(lines({ moreFacts: { toilets: "customers" } }, "fuel")).toEqual(["Toiletten: nur für Kunden"]);
    expect(more({ toilets_wheelchair: "designated" })).toBe("Alle Angaben Ja Rollstuhltoilette");
    expect(more({ access_condition: "customers @ (Mo-Fr 08:00-18:00); no" })).toBe("Alle Angaben Zugang nein · nur für Kunden: Mo–Fr 08:00–18:00");
    expect(more({ access_condition: "tuesdays @ (Su)" })).toBe("Alle Angaben Zugang tuesdays @ (Su)");
  });
  it("free with words of its own shows them on the card too", () => {
    const of = (text: string): string[] => lines({ fee: { charged: false, text, hours: null, condition: null } }, "carPark");
    expect([of("kostenlos nur bis 1 h"), of("kostenlos")]).toEqual([["Kostenlos · „kostenlos nur bis 1 h“"], ["Kostenlos"]]);
    expect(fold({ fee: { charged: false, text: "kostenlos nur bis 1 h", hours: null, condition: null } }, "carPark")).toContain("Preis kostenlos · „kostenlos nur bis 1 h“");
  });
  it("a narrower word is not said as a wider one that is untrue of it", () => {
    expect(more({ speciality: "child_psychiatry;plastic_surgery;dental_oral_maxillo_facial_surgery" })).toBe("Alle Angaben Fachgebiet Kinder- und Jugendpsychiatrie, Plastische Chirurgie, Mund-, Kiefer- und Gesichtschirurgie");
    expect([more({ park_ride: "hov" }), more({ park_ride: "train;hov" }), more({ park_ride: "bus" })]).toEqual(["Ja Plätze für Fahrgemeinschaften", "Ja Park and Ride, Plätze für Fahrgemeinschaften", "Ja Park and Ride"].map((x) => `Alle Angaben ${x}`));
    expect(lines({ cuisine: ["brunch", "fried_food", "pastry"] }, "food")).toEqual(["Küche: Brunch, Frittiertes, Gebäck"]);
  });
  it("a word never says more, or something else, than is stated", () => {
    expect([more({ denomination: "catholic" }), more({ denomination: "roman_catholic" })]).toEqual(["Alle Angaben Konfession katholisch", "Alle Angaben Konfession römisch-katholisch"]);
    expect(["9pin", "10pin", "bowling"].map((sport) => more({ sport }))).toEqual(["Kegeln", "Bowling", "Bowling"].map((x) => `Alle Angaben Sport ${x}`));
    const kitchen = (lang: "de" | "en", ...cuisine: string[]): string => fold({ cuisine }, "food", lang).replace(/ Nicht angegeben.*| Not stated.*/u, "");
    expect(kitchen("de", "pancake", "crepe", "friture", "bubble_tea", "tea", "arab", "oriental", "kebab", "doner")).toBe("Alle Angaben Küche Pfannkuchen, Crêpes, Frittiertes, Bubble Tea, Tee, arabisch, orientalisch, Kebab, Döner");
    expect([kitchen("en", "oriental", "middle_eastern"), kitchen("en", "oriental")]).toEqual(["All details Cuisine Middle Eastern", ""]);
    expect([more({ parking: "sheds" }), more({ surface: "grass_paver" }), more({ social_facility: "food_bank" })]).toEqual(["Alle Angaben Bauart Unterstände", "Alle Angaben Belag Rasengittersteine", "Alle Angaben Art der Einrichtung Lebensmittelausgabe"]);
    expect(["migrant", "refugee", "refugees"].map((x) => more({ social_facility_for: x }))).toEqual(["Migranten", "Geflüchtete", "Geflüchtete"].map((x) => `Alle Angaben Für ${x}`));
  });
  it("who has business there: residents, visitors and deliveries; but where a name alone says it, visitors", () => {
    const of = (ruleStatedBy: readonly string[]): string => text(mappedItem("de", { ...UNNAMED, whoMayPark: ["visitors"], ruleStatedBy }, AT, NOW));
    expect(of(["access"])).toContain("· nur für Anlieger ·");
    expect(of(["name"])).toContain("· nur für Besucher, dem Namen nach ·");
  });
  it("a dessert is no cake", () => {
    expect(lines({ cuisine: ["dessert", "cake"] }, "food")).toEqual(["Küche: Desserts, Kuchen"]);
  });
  it.each(LIVE_LANGS)("%s names a vehicle as a label, not as in the words of a rule", (lang) => {
    const { name, rule } = BLOCKS_COPY[lang].facts;
    const own = [["hgv", "lorry"], ["bus", "coach"], ["motorcar", "car"], ["motorhome", "motorhome"]] as const;
    expect(own.map(([n]) => moreLabel(lang, n))).toEqual(own.map(([n]) => name[n]));
    // these languages have a case of their own after "only for"
    if (["ru", "uk", "pl", "lt", "lv"].includes(lang)) for (const [n, v] of own) expect(name[n], n).not.toBe(rule.vehicles[v]);
    if (["hr", "sr"].includes(lang)) expect(name.hgv).not.toBe(rule.vehicles.lorry);
  });
  it("two web pages are two links, two telephones too; a (0) is left out after a country code alone", () => {
    const links = (x: Row): unknown[] => all(factsHtml("de", factsOf(x, NOW, "shop"), NOW), "a").map((a) => a.attrs["href"]);
    expect(links({ website: "https://a.example;https://b.example/x" })).toEqual(["https://a.example/", "https://b.example/x"]);
    expect(links({ website: "https://a.example/x;y" })).toEqual(["https://a.example/x;y"]);
    expect(links({ phone: "+49 (0)30 5550100; (0)30 5550101; 0049(0) 30 5550102" })).toEqual(["tel:+49305550100", "tel:0305550101", "tel:0049305550102"]);
  });
  it("an exception nobody could read is said once", () => {
    const of = (exceptions: readonly Row[]): string => fold({ openingHours: { ...HOURS, exceptions } }, "shop");
    expect(of([{ from: null, to: null, open: true, text: null }, { from: "later", to: "2027-01-01T23:00:00Z", open: false, text: null }]).match(/es gibt eine Ausnahme, die wir nicht lesen können/gu)).toHaveLength(1);
    expect(of([{ from: null, to: null, open: null, text: "Kirmes zu" }])).toContain("„Kirmes zu“");
  });
  it("the first letter in Greek keeps its accent", () => {
    expect(text(factsHtml("el", factsOf({ moreFacts: { organic: "no" } }, NOW, "other"), NOW))).toContain("Όχι");
  });
  it("the line to tap names the place, for a screen reader", () => {
    const of = (x: Row, group: Group = "shop"): string | undefined => /^Alle Angaben(?:: [\p{L}\d, ]+?(?= (?:Für wen|Öffnungszeiten|Adresse|Preis|Telefon)))?/u.exec(spoken(factsHtml("de", factsOf(x, NOW, group), NOW)))?.[0];
    expect([of(NEED), of(UNNAMED, "carPark"), of({ brand: "Kette", fee: { charged: true } }), of({ phone: "1" })]).toEqual(["Alle Angaben: Markt am Tor", "Alle Angaben: Parkplatz, nahe Bahnhofstraße, Betreiber unbekannt", "Alle Angaben: Ort, Kette", "Alle Angaben"]);
    const unseen = (title: string | null): unknown[] => all(factsHtml("de", factsOf(NEED, NOW, "shop"), NOW, title), "summary").flatMap((s) => all(s, "span")).map((x) => [x.attrs["class"] ?? x.attrs["translate"], textIn(x)]);
    expect([unseen(null), unseen("Schalter")]).toEqual([[["visually-hidden", ": Markt am Tor"], ["no", "Markt am Tor"]], [["visually-hidden", ": Schalter"]]]);
  });
});

describe("the open lists", () => {
  it.each(LIVE_LANGS)("%s has a word for every fact the contract names, and for each means of payment", (lang) => {
    expect(NEXT.moreFacts.filter((n) => moreLabel(lang, n) === null)).toEqual([]);
    const means = (((membersOf(NEXT.schemas["Poi"])["payment"]?.["properties"] as Row)["accepted"] as Row)["items"] as Row)["enum"] as string[];
    const said = means.map((m) => text(factsHtml(lang, factsOf({ payment: { accepted: [m], refused: [] } }, NOW, "shop"), NOW)));
    expect(new Set(said).size).toBe(means.length);
  });
  it.each<[string, string | number]>([["sauna", "yes"], ["organic", "somewhat"], ["sport", "quidditch"], ["speciality", "constructor"], ["constructor", "yes"], ["stars", "many"], ["wheelchair", "designated"], ["organic", " "], ["dogs", "designated"]])("a name or a word nobody here knows says nothing, not even that it is not stated: %s=%s", (name, v) => {
    expect(fold({ operator: "X", moreFacts: { [name]: v } }, "other")).toBe("Alle Angaben Betreiber X");
    expect(moreLabel("de", name) === null || moreSaid("de", name, v) === null).toBe(true);
  });
  it("a means of payment and a fuel that have a name are marked as names, for they stand so in every language; our words are not", () => {
    const facts = factsOf({ payment: { accepted: ["cash", "girocard", "apple_pay"], refused: ["visa", "cheque"] }, moreFacts: { fuels: "adblue;diesel;e10" } }, NOW, "shop");
    for (const lang of LIVE_LANGS) expect(all(factsHtml(lang, facts, NOW), '[translate="no"]').map(textIn).filter((t) => t !== ""), lang).toEqual(["girocard", "Apple Pay", "Visa", "AdBlue", "E10"]);
    expect(textIn(first(factsHtml("ru", facts, NOW), "dd")!)).toMatch(/^наличные, girocard, Apple Pay · не принимают: Visa, /u);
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

describe("an answer of the release that runs, 2.39.0, which has only the car parks' first facts", () => {
  const { members } = NEXT.running;
  const cut = (schema: string, row: Row): Row => Object.fromEntries(Object.entries(row).filter(([k]) => members[schema]!.includes(k)));
  it.each([...KINDS, ["a published car park", "ParkingSite", SITE, (x: Row) => parkingRow("de", "parking", x, NOW)] as const])("%s stands, and says nothing of a fact the answer does not have", (_, schema, row, write) => {
    const [html, whole] = [write(cut(schema, row)), write(row)];
    expect(html.match(/<li/gu)).toHaveLength(1);
    expect(html).not.toMatch(/null|undefined|NaN|\[object/u);
    // what it does not state is not called "not stated"
    const missing = (x: string): string => /Nicht angegeben: [^<]*/u.exec(x)?.[0] ?? "";
    for (const word of ["rollstuhlgerecht", "Zahlung", "Höchste Einfahrt", ...(schema === "ParkingSite" ? [] : ["Öffnungszeiten", "Preis"])]) expect(missing(html), word).not.toContain(word);
    expect(html.includes("pcard__now")).toBe(schema === "ParkingSite");
    expect(whole).toContain("pcard__now");
  });
});

describe("a car park without a name", () => {
  it("lies near a street, wherever it is listed", () => {
    expect(text(mappedItem("de", UNNAMED, AT, NOW))).toMatch(/^Parkplatz, nahe Bahnhofstraße\s?, Betreiber unbekannt · öffentlich · /u);
    expect(text(osmParkingHtml("en", read({}), [UNNAMED], NOW))).toMatch(/Parking, near Bahnhofstraße\s?, operator unknown · public/u);
    expect(text(mappedItem("de", { ...UNNAMED, nearStreet: null }, AT, NOW))).toMatch(/^Parkplatz, nähere Angaben unbekannt · öffentlich/u);
    const hit = poiHits("de", read([{ ...POI, ...UNNAMED, kind: "parking", id: 5, place: "Alsdorf" }]), parseSearchQuery("Bahnhofstraße")!);
    expect(hit).toMatchObject([{ name: "Parkplatz, nahe Bahnhofstraße, Betreiber unbekannt", where: ["öffentlich", "Alsdorf"] }]);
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
    const daily = { ...HOURS, times: [{ weekdays: ["monday"], publicHolidays: false, from: "00:00", to: "24:00" }] };
    expect([of({ ...daily, publicHolidays: "not_stated" }), of({ ...daily, publicHolidays: "closed" })]).toEqual(["0 00:00-23:59", "0 00:00-23:59;7 00:00-00:00"]);
    expect(of({ ...daily, times: [{ weekdays: [], publicHolidays: false, from: "00:00", to: "24:00" }] })).toBeNull();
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

describe("a charging site open at all hours", () => {
  const ALWAYS = { terms: { open247: true } };
  const HELD = { ...HOURS, alwaysOpen: true, times: null, exceptions: [] };
  const card = (x: Row): string => text(chargingBlockHtml("de", siteOf({ ...CHARGE, ...ALWAYS, ...x })!, NOW, "90 m"));
  const page = (x: Row): readonly [string, string] => {
    const html = renderChargingPage("de", { site: read({ ...CHARGE, ...ALWAYS, ...x }), slug: "ladepark", location: null, near: null }, NOW)!;
    return [text(html).includes("Rund um die Uhr geöffnet.") ? "lead" : "no lead", all(html, ".pcard__now").map((e) => textIn(e)).join(" | ").replace(/ \|.*/u, "")];
  };
  it("a card says so, by its hours or by the register's word", () => {
    expect(card({ openUntil: null, openingHours: HELD })).toContain("90 m Rund um die Uhr geöffnet");
    expect(card({ openingState: "unknown", openUntil: null, openingHours: null })).toMatch(/90 m Rund um die Uhr geöffnet .*Öffnungszeiten rund um die Uhr geöffnet/u);
    expect(card({})).toContain("90 m Offen bis 20:00");
  });
  it("its page says it once, in its lead, and never against the stated hours", () => {
    expect(page({ openUntil: null, openingHours: HELD })).toEqual(["lead", "Zahlung: App · Rollstuhlgerecht: eigens für Rollstühle"]);
    expect(page({ openingState: "unknown", openUntil: null, openingHours: null })[0]).toBe("lead");
    expect(page({})).toEqual(["no lead", "Offen bis 20:00"]);
    expect(page({ openingState: "closed", openUntil: null, opensAt: null, openingHours: HELD })).toEqual(["no lead", "Geschlossen"]);
    expect(page({ openingState: undefined, openingHours: undefined })[0]).toBe("lead");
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
