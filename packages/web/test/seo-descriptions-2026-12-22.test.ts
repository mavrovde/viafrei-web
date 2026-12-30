/**
 * SEO audit and heads specification of 2026-12-22, the energy pages, the fuel board, the exits' words and the Land
 * pages' towns, in all 22 languages:
 *   1. a charging site's and a fuel station's title is at most 60 characters and its description a complete sentence of
 *      70–155, for every recorded subject and the audit's real ones — built to fit, never cut with "…" (`heads.ts`);
 *      a charging head states only static facts (the most any point gives, the plugs), a fuel head never a price and
 *      no motorway junction;
 *   2. no doubled noun: "ARAL Tankstelle" in German, "ARAL fuel station" in English;
 *   3. two sites of one operator at one point have their own head; and no live value enters it: shuffled points,
 *      other statuses and no availability at all give the identical title and description;
 *   4. a long place name keeps the title's traffic words;
 *   5. an exit's title says the searcher's word in the language's order;
 *   6. the news and examples titles say what the page holds;
 *   7. the Land pages' town table agrees with the page's own capital and largest towns, and with the Länder's Kreise;
 *   8. the review of #297: no head reads beside the record, the closing sentences promise what the page keeps, and the
 *      languages' forms (hyphens, junction words, prepositions before a name, plug clauses).
 */
import { describe, expect, it } from "vitest";
import { metaOf } from "../src/shared/answer-meta.js";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { streetLine } from "../src/features/charging/address.js";
import { chargingFactsOf } from "../src/features/charging/head.js";
import { renderChargingPage } from "../src/features/charging/page.js";
import { siteOf } from "../src/features/charging/site.js";
import { carriesStationNoun, chargingHead, exitHead, fuelHead, HEAD_DESCRIPTION_MAX, HEAD_DESCRIPTION_MIN, HEAD_TITLE_MAX, junctionWords, placeDescription, roadHead, STATE_CITIES, stateHead, type ChargingFacts, type EnergySubject } from "../src/blocks/heads.js";
import { fuelStationOf, renderFuelPage } from "../src/blocks/fuel-page.js";
import { motorwayPageHead } from "../src/features/motorway/head.js";
import type { RoadJunction } from "../src/blocks/motorway-first.js";
import { VG2500_KREISE } from "../src/generated/vg2500-kreise.js";
import { energyHeadOf } from "../src/lib/energy-page.js";
import { t } from "../src/i18n/index.js";
import { fitDescription, fitTitle, pageMeta, placeMeta } from "../src/site/meta.js";
import { LIVE_LANGS as LANGS, type Lang } from "../src/site/pages.js";
import { exampleOf, snapshotOf } from "./api-mock.js";

type Envelope = { data: unknown; meta: Record<string, unknown> };
const NOW = new Date("2026-12-01T19:00:00Z");

/** A recorded answer as a block read. */
function block(id: string, data?: unknown): BlockRead {
  const e = snapshotOf<Envelope>(id);
  const meta = e === undefined ? null : metaOf(e.meta);
  if (e === undefined || meta === null) throw new Error(`no recorded ${id}`);
  return { data: data ?? e.data, meta, heldMs: 0, stale: false };
}

/** Every recorded charging row (`listChargingOptions`, `getChargingSite`) as the page reads it, its town Köln (the recording's point), with its own facts. */
function chargingSubjects(lang: Lang = "de"): readonly (readonly [EnergySubject, ChargingFacts])[] {
  const rows = [...((snapshotOf<Envelope>("listChargingOptions")?.data ?? []) as unknown[]), snapshotOf<Envelope>("getChargingSite")?.data];
  return rows.flatMap((r) => {
    const s = siteOf(r);
    if (s === null) return [];
    return [[{ who: s.operator, own: s.name, street: streetLine(s.street, s.number), postcode: s.postcode, town: s.city ?? "Köln" }, chargingFactsOf(lang, s.points)] as const];
  });
}

/** Every recorded fuel row (`getFuelStation`, `listFuelOptions`, `listNearby`) with a name, as the page reads it. */
function fuelSubjects(): readonly EnergySubject[] {
  const rows: unknown[] = [snapshotOf<Envelope>("getFuelStation")?.data];
  for (const id of ["listFuelOptions", "listNearby"]) {
    (function walk(o: unknown): void {
      if (Array.isArray(o)) o.forEach(walk);
      else if (o !== null && typeof o === "object") {
        const r = o as Record<string, unknown>;
        if (typeof r["name"] === "string" && "brand" in r) rows.push({ prices: [], ...r, id: typeof r["id"] === "string" ? r["id"] : "osm" });
        Object.values(r).forEach(walk);
      }
    })(snapshotOf<Envelope>(id)?.data);
  }
  return rows.flatMap((r) => {
    const s = fuelStationOf(r);
    return s === null ? [] : [{ who: s.name, own: null, street: s.street, postcode: s.postcode, town: s.city ?? "Köln" }];
  });
}

/** Real subjects of the audit's samples (public master data): long operators, names carrying the noun, long towns. */
const AUDIT_CHARGING: readonly EnergySubject[] = [
  { who: "AVU Aktiengesellschaft für Versorgungs-Unternehmen", own: null, street: "An der Drehbank 18", postcode: "58285", town: "Gevelsberg" },
  { who: "IONITY GmbH", own: "IONITY Niedernhausen", street: "Frankfurter Str. 1", postcode: "65527", town: "Niedernhausen" },
  { who: "EnBW mobility+ AG und Co.KG", own: "Autohof Brandenburg an der Havel", street: "Wilhelmsdorfer Landstraße 27", postcode: "14776", town: "Brandenburg an der Havel" },
  { who: "Daimler Truck AG", own: null, street: "Sunderweg 21", postcode: "44147", town: "Dortmund" },
  { who: "Stadtwerke Jena Netze GmbH", own: "Jena Wallboxnetzwerk AC 22kW", street: "Rudolstädter Str. 39", postcode: "07745", town: "Jena" },
  { who: "Stadtwerke Musterstadt", own: "Ladestation Rathaus", street: "Hauptstr. 1", postcode: "69190", town: "Walldorf" },
  { who: "TankE GmbH", own: "S-Bahn Station Ehrenfeld", street: "Vogelsanger Str. 1", postcode: "50823", town: "Köln" },
  { who: "Compleo Charging Solutions GmbH", own: null, street: "Oberste-Wilms-Str. 15", postcode: "44309", town: "Dortmund" },
  { who: null, own: "[LIS-K] Ludwigstr. 6", street: "Ludwigstr. 6", postcode: "50667", town: "Köln" },
  { who: "Servipark Deutschland GmbH", own: "Contipark Tiefgarage Köln Heumarkt Wallbox 1", street: "Pipinstraße 1", postcode: "50667", town: "Köln" },
  { who: "Servipark Deutschland GmbH", own: "Ladestation Contipark Tiefgarage Köln Heumarkt Ebene 2", street: "Pipinstraße 1", postcode: "50667", town: "Köln" },
  { who: "Stadtwerke Musterstadt Netz und Service GmbH", own: null, street: "Hauptstraße 12", postcode: "12345", town: "Musterstadt" },
];
const AUDIT_FUEL: readonly EnergySubject[] = [
  { who: "ARAL Tankstelle", own: null, street: "Heidelberger Str. 2", postcode: "69190", town: "Walldorf" },
  { who: "Raiffeisen Waren-Zentrale Rhein-Main Tankstelle", own: null, street: "Frankfurter Landstraße 120", postcode: "61352", town: "Bad Homburg vor der Höhe" },
  { who: "Shell Automaten Tankstation", own: null, street: null, postcode: null, town: null },
  { who: "TotalEnergies", own: null, street: "Neustädter Straße 46", postcode: "01877", town: "Schmölln-Putzkau" },
  { who: "Auto-Service Meier", own: null, street: "Hauptstr. 1", postcode: "69190", town: "Walldorf" },
];
/** Each combination of the facts a site can hold: none, power only, plugs only, both, a fast site with three plugs. */
const FACTS = (lang: Lang): readonly ChargingFacts[] => {
  const e = BLOCKS_COPY[lang].energy;
  return [
    { kw: null, fast: false, plugs: [], points: true },
    { kw: "22 kW", fast: false, plugs: [], points: true },
    { kw: null, fast: false, plugs: [e.type2], points: true },
    { kw: "22 kW", fast: false, plugs: [e.type2], points: true },
    { kw: "300 kW", fast: true, plugs: ["CCS2", "CHAdeMO", e.type2], points: true },
  ];
};

/** A price in any of the forms a page prints one ("1,799 €", "1.79", "€"). */
const PRICE = /\d[.,]\d{2,3}|€|EUR/u;

describe("1. a charging site's and a fuel station's head fits, whole sentences, in every language", () => {
  it("the recorded subjects are read (a fixture that yields none proves nothing)", () => {
    expect(chargingSubjects().length).toBeGreaterThanOrEqual(15);
    expect(fuelSubjects().length).toBeGreaterThanOrEqual(2);
  });
  const fits = (lang: Lang, kind: "charging" | "fuel", s: EnergySubject, head: { title: string; description: string }): void => {
    const { title, description: d } = head;
    expect(d.length, d).toBeLessThanOrEqual(HEAD_DESCRIPTION_MAX);
    expect(d.length, d).toBeGreaterThanOrEqual(HEAD_DESCRIPTION_MIN);
    expect(d, d).not.toMatch(/(?:…|\.\.\.)$/u);
    expect(d, d).toMatch(/[.!?]$/u);
    expect(fitDescription(d)).toBe(d);
    expect(d).not.toMatch(/,\s*:|\{|\}|undefined|null/u);
    expect(title.length, title).toBeLessThanOrEqual(HEAD_TITLE_MAX);
    expect(fitTitle(title), title).toBe(title);
    // every title carries the page language's station noun, or a name that carries it in that language
    expect(carriesStationNoun(lang, kind, title), `${lang} ${title}`).toBe(true);
    // a word is said once: no own name or street twice
    for (const part of [s.own, s.street].filter((x): x is string => x !== null)) {
      expect(title.split(part).length - 1, title).toBeLessThanOrEqual(1);
      expect(d.split(part).length - 1, d).toBeLessThanOrEqual(1);
    }
  };
  for (const lang of LANGS) {
    it(`${lang}: titles ≤ ${String(HEAD_TITLE_MAX)}, descriptions ${String(HEAD_DESCRIPTION_MIN)}–${String(HEAD_DESCRIPTION_MAX)}, no "…", for every subject and every combination of facts`, () => {
      for (const [s, f] of chargingSubjects(lang)) fits(lang, "charging", s, chargingHead(lang, s, f));
      for (const s of AUDIT_CHARGING) for (const f of FACTS(lang)) fits(lang, "charging", s, chargingHead(lang, s, f));
      for (const s of [...fuelSubjects(), ...AUDIT_FUEL]) {
        for (const clock of [true, false]) {
          const head = fuelHead(lang, s, clock);
          fits(lang, "fuel", s, head);
          // no price and no motorway junction (the page names the nearest at any distance): spec "fuel station"
          expect(`${head.title} ${head.description}`, head.description).not.toMatch(PRICE);
          expect(head.description, head.description).not.toMatch(/Autobahn|motorway|junction/iu);
        }
      }
    });
  }

  it("the pages carry the built head: the recorded site and station render it on their root", () => {
    for (const lang of LANGS) {
      const site = block("getChargingSite");
      const html = renderChargingPage(lang, { site, slug: "tanke-koeln-ludwigstr-6-qwertzuiop", location: null, near: null }, NOW) ?? "";
      const head = energyHeadOf(html, "charging", "tanke-koeln-ludwigstr-6-qwertzuiop");
      const [s, f] = chargingSubjects(lang).at(-1) ?? [];
      if (s === undefined || f === undefined) throw new Error("no recorded site");
      // the recorded site names no town and no location is read: the head names none either
      expect({ title: head.title, description: head.description }, lang).toEqual(chargingHead(lang, { ...s, town: null }, f));
      const station = block("getFuelStation");
      const fs = fuelStationOf(station.data);
      if (fs === null) throw new Error("no recorded station");
      const fuel = energyHeadOf(renderFuelPage(lang, "beispiel-tankstelle-1-qwertzuiop", station, fs, null), "fuel", "beispiel-tankstelle-1-qwertzuiop");
      const own = fuelHead(lang, { who: fs.name, own: null, street: fs.street, postcode: fs.postcode, town: fs.city }, fs.wholeDay);
      expect({ title: fuel.title, description: fuel.description }, lang).toEqual(own);
    }
  });

  it("German and English as the specification writes them; missing facts leave their words out", () => {
    const avu = { who: "AVU", own: null, street: "Bahnhofstraße 12", postcode: "45525", town: "Hattingen" };
    const type2 = (lang: Lang): string => BLOCKS_COPY[lang].energy.type2;
    expect(chargingHead("de", avu, { kw: "22 kW", fast: false, plugs: [type2("de")], points: true })).toEqual({
      title: "AVU Ladestation Hattingen, Bahnhofstraße 12 – ViaFrei",
      description: "AVU Ladestation, Bahnhofstraße 12, 45525 Hattingen: Laden mit bis zu 22 kW, Stecker Typ 2. Mit Adresse, Betreiber und den Daten der Ladepunkte.",
    });
    expect(chargingHead("en", avu, { kw: "22 kW", fast: false, plugs: [type2("en")], points: true })).toEqual({
      title: "AVU charging station Hattingen, Bahnhofstraße 12 – ViaFrei",
      description: "AVU charging station, Bahnhofstraße 12, 45525 Hattingen: charging at up to 22 kW, Type 2 plug. With address, operator and details of the charge points.",
    });
    // no kW: the plugs alone; no plugs: the power alone; neither: the place and the details
    expect(chargingHead("de", avu, { kw: null, fast: false, plugs: [type2("de")], points: true }).description).toContain(": Stecker Typ 2. Mit Adresse");
    expect(chargingHead("de", avu, { kw: "22 kW", fast: false, plugs: [], points: true }).description).toContain(": Laden mit bis zu 22 kW. Mit Adresse");
    expect(chargingHead("de", avu, { kw: null, fast: false, plugs: [], points: true }).description).toContain(": Standort und Angaben zur Ladestation auf einen Blick.");
    // the town is left out of the title when the operator's name holds it
    expect(chargingHead("de", { who: "Stadtwerke Bochum", own: null, street: "Ostring 28", postcode: "44787", town: "Bochum" }, { kw: "150 kW", fast: true, plugs: ["CCS2", type2("de")], points: true }).title).toBe("Stadtwerke Bochum Schnellladestation, Ostring 28 – ViaFrei");
    // the plain noun where the longer one would cost the street or the town
    expect(chargingHead("de", { who: "Stadtwerke Bochum", own: null, street: "Neue Ostringstr. 28", postcode: "45525", town: "Hattingen" }, { kw: "150 kW", fast: true, plugs: [], points: true }).title).toBe("Stadtwerke Bochum Ladestation Hattingen, Neue Ostringstr. 28");
    const aral = AUDIT_FUEL[0] as EnergySubject;
    expect(fuelHead("de", aral, true)).toEqual({
      title: "ARAL Tankstelle Walldorf, Heidelberger Str. 2 – ViaFrei",
      description: "ARAL Tankstelle, Heidelberger Str. 2, 69190 Walldorf: Adresse, zuletzt bekannte Spritpreise mit Uhrzeit und die Umgebung. Rund um die Uhr geöffnet.",
    });
    expect(fuelHead("en", aral, false)).toEqual({
      title: "ARAL fuel station Walldorf, Heidelberger Str. 2 – ViaFrei",
      description: "ARAL fuel station, Heidelberger Str. 2, 69190 Walldorf: address, last known fuel prices with their time and what is nearby.",
    });
    // a row naming no one: the noun stands, never an internal id
    expect(chargingHead("de", { who: null, own: null, street: null, postcode: null, town: "Köln" }, FACTS("de")[0] as ChargingFacts).title).toMatch(/^Ladestation/u);
  });
});

describe("1b. the fuel board: Germany in the title, the selection statement kept, in every language", () => {
  it("de and en as the specification writes them", () => {
    expect(t("de", "seo.fuelBoardTitle")).toBe("Tankstellen in Deutschland: Auswahl je Bundesland");
    expect(t("de", "seo.fuelBoardDescription")).toBe("Tankstellen in Deutschland nach Bundesland, sortiert nach Super E10: eine Auswahl, nicht unbedingt die günstigsten. Jeder Preis mit Uhrzeit.");
    expect(t("en", "seo.fuelBoardTitle")).toBe("Filling stations in Germany: a selection by state");
    expect(t("en", "seo.fuelBoardDescription")).toBe("Filling stations in Germany by federal state, sorted by Super E10: a selection, not necessarily the cheapest. Every price comes with its time.");
  });
  for (const lang of LANGS) {
    it(lang, () => {
      const m = pageMeta("fuel", lang);
      expect(m.title.length, m.title).toBeLessThanOrEqual(HEAD_TITLE_MAX);
      expect(m.title.startsWith(t(lang, "seo.fuelBoardTitle")), m.title).toBe(true);
      expect(m.description, m.description).toBe(t(lang, "seo.fuelBoardDescription"));
      expect(m.description.length, m.description).toBeLessThanOrEqual(HEAD_DESCRIPTION_MAX);
      expect(m.description.length, m.description).toBeGreaterThanOrEqual(HEAD_DESCRIPTION_MIN);
      expect(m.description, m.description).toMatch(/E10/u);
    });
  }
});

describe("2. a name that carries the station noun is not given it again", () => {
  const aral = AUDIT_FUEL[0] as EnergySubject;
  for (const lang of LANGS) {
    it(lang, () => {
      const noun = BLOCKS_COPY[lang].heads.fuel.noun.toLocaleLowerCase(lang);
      const head = fuelHead(lang, aral, false);
      for (const text of [head.title, head.description]) {
        expect(text.match(/Tankstelle/gu)?.length ?? 0, text).toBeLessThanOrEqual(1);
        expect(text.toLocaleLowerCase(lang).split(noun).length - 1, text).toBeLessThanOrEqual(1);
        if (lang === "de") expect(text, text).not.toMatch(/Tankstelle ARAL|Tankstelle Tankstelle/u);
        // a German noun does not stand for the language's own: "ARAL fuel station", never "ARAL Tankstelle" (spec "fuel station")
        else expect(text, text).not.toContain("Tankstelle");
        expect(carriesStationNoun(lang, "fuel", text), text).toBe(true);
      }
    });
  }
  it("a name without it gets it: 'TotalEnergies Tankstelle', 'TotalEnergies fuel station'", () => {
    const total = AUDIT_FUEL[3] as EnergySubject;
    expect(fuelHead("de", total, false).description).toMatch(/^TotalEnergies Tankstelle, /u);
    expect(fuelHead("en", total, false).description).toMatch(/^TotalEnergies fuel station, /u);
    // the noun once, when the own name carries it
    expect(chargingHead("de", AUDIT_CHARGING[5] as EnergySubject, FACTS("de")[3] as ChargingFacts).description.match(/Lades(?:tation|äule)/gu)?.length).toBe(1);
  });
});

describe("3. two sites of one operator at one point have their own head; no live value enters it", () => {
  const subjects = chargingSubjects().map(([s]) => s);
  const ludwig = subjects.filter((s) => s.who === "TankE GmbH");
  it("the recording holds TankE's twins (the AFIR row with its own name, the register row without)", () => {
    expect(ludwig.some((s) => s.own === "[LIS-K] Ludwigstr. 6")).toBe(true);
    expect(ludwig.some((s) => s.own === null)).toBe(true);
  });
  for (const lang of LANGS) {
    it(lang, () => {
      const f = FACTS(lang)[3] as ChargingFacts;
      const distinct = [...new Map(ludwig.map((s) => [s.own ?? "", s] as const)).values()];
      const heads = distinct.map((s) => chargingHead(lang, s, f));
      expect(new Set(heads.map((h) => h.title)).size, heads.map((h) => h.title).join(" | ")).toBe(distinct.length);
      expect(new Set(heads.map((h) => h.description)).size).toBe(distinct.length);
      const a = { who: "IONITY GmbH", own: "IONITY Niedernhausen Ost", street: "Frankfurter Str. 1", postcode: "65527", town: "Niedernhausen" };
      const b = { ...a, own: "IONITY Niedernhausen West" };
      expect(chargingHead(lang, a, f).title).not.toBe(chargingHead(lang, b, f).title);
      expect(chargingHead(lang, a, f).description).not.toBe(chargingHead(lang, b, f).description);
      const c = { who: "Stadtwerke München GmbH", own: null, street: "Leopoldstraße 12", postcode: "80802", town: "München" };
      expect(chargingHead(lang, c, f).title).not.toBe(chargingHead(lang, { ...c, street: "Lindwurmstraße 3", postcode: "80337" }, f).title);
      const s = AUDIT_CHARGING[9] as EnergySubject;
      expect(chargingHead(lang, s, f).title, lang).not.toBe(chargingHead(lang, { ...s, own: "Contipark Tiefgarage Köln Heumarkt Wallbox 2", street: "Gürzenichstraße 2" }, f).title);
    });
  }
  it("the same site with its points shuffled, other statuses, no availability or another summary renders the identical head (owner: static facts in, dynamic out)", () => {
    const site = block("getChargingSite");
    const data = site.data as Record<string, unknown> & { chargePoints: Record<string, unknown>[] };
    expect(data.chargePoints.length).toBeGreaterThanOrEqual(2);
    const variants: Record<string, unknown>[] = [
      { ...data, chargePoints: [...data.chargePoints].reverse() },
      { ...data, chargePoints: data.chargePoints.map((p, i) => ({ ...p, availability: { state: i === 0 ? "occupied" : "outOfOrder", observedAt: "2026-12-01T18:59:00Z" } })) },
      { ...data, chargePoints: data.chargePoints.map(({ availability: _, ...p }) => p) },
      { ...data, summary: { chargePoints: 9, availableNow: 0, maxPowerKw: 350 } },
    ];
    for (const lang of LANGS) {
      const headOf = (d: unknown) => {
        const h = energyHeadOf(renderChargingPage(lang, { site: { ...site, data: d }, slug: "x-qwertzuiop", location: null, near: null }, NOW) ?? "", "charging", "x-qwertzuiop");
        return { title: h.title, description: h.description };
      };
      const one = headOf(data);
      for (const [i, v] of variants.entries()) expect(headOf(v), `${lang} variant ${String(i)}`).toEqual(one);
    }
  });
  it("a fuel station with other prices, no prices or no location read renders the identical head", () => {
    const station = block("getFuelStation");
    const data = station.data as Record<string, unknown>;
    const variants: Record<string, unknown>[] = [{ ...data, prices: [] }, { ...data, prices: (Array.isArray(data["prices"]) ? data["prices"] : []).map((p) => ({ ...(p as object), price: 9.999 })) }];
    for (const lang of LANGS) {
      const headOf = (d: Record<string, unknown>) => {
        const fs = fuelStationOf(d);
        if (fs === null) throw new Error("no station");
        const h = energyHeadOf(renderFuelPage(lang, "x-qwertzuiop", { ...station, data: d }, fs, null), "fuel", "x-qwertzuiop");
        return { title: h.title, description: h.description };
      };
      const one = headOf(data);
      for (const [i, v] of variants.entries()) expect(headOf(v), `${lang} variant ${String(i)}`).toEqual(one);
    }
  });
  it("an own name stating a static fact keeps its words, and the head is the same on every read", () => {
    const jena = AUDIT_CHARGING[4] as EnergySubject;
    for (const lang of LANGS) expect(chargingHead(lang, jena, FACTS(lang)[1] as ChargingFacts)).toEqual(chargingHead(lang, { ...jena }, FACTS(lang)[1] as ChargingFacts));
  });
  it("no operator: the own name carrying the street does not print the street again", () => {
    const bare = AUDIT_CHARGING[8] as EnergySubject;
    const head = chargingHead("de", bare, FACTS("de")[3] as ChargingFacts);
    expect(head.title.split("Ludwigstr. 6").length - 1).toBe(1);
    expect(head.description.split("Ludwigstr. 6").length - 1).toBe(1);
  });
});

/** The traffic words each language's place title leads with (the words a searcher adds to a town's name). */
const TRAFFIC: Readonly<Record<Lang, string>> = {
  bg: "трафик сега", cs: "doprava", da: "trafik nu", de: "Verkehr aktuell", el: "κίνηση τώρα", en: "traffic now", es: "tráfico en directo", fr: "trafic en direct",
  hr: "promet sada", hu: "forgalom", it: "traffico ora", lt: "eismas", lv: "satiksme", nl: "verkeer", pl: "ruch teraz", pt: "trânsito agora",
  ro: "trafic acum", ru: "движение сейчас", sk: "doprava", sr: "саобраћај сада", tr: "trafik", uk: "рух зараз",
};

describe("4. a long place name keeps the title's traffic words, within 60", () => {
  const names = ["Brandenburg an der Havel", "Neustadt an der Weinstraße", "Schwarzach bei Straubing-Bogen", "Lappersdorf"];
  it("de and en: the owner's order stays, the middle item goes first", () => {
    expect(placeMeta("Köln", "de").title).toBe("Köln: Sperrungen, Baustellen, Verkehr aktuell – ViaFrei");
    expect(placeMeta("Brandenburg an der Havel", "de").title).toBe("Brandenburg an der Havel: Sperrungen, Verkehr aktuell");
    expect(placeMeta("Brandenburg an der Havel", "en").title).toBe("Brandenburg an der Havel: closures, roadworks, traffic now");
    expect(placeMeta("Schwarzach bei Straubing-Bogen", "en").title).toBe("Schwarzach bei Straubing-Bogen: closures, traffic now");
  });
  for (const lang of LANGS) {
    it(lang, () => {
      for (const n of names) {
        const title = placeMeta(n, lang).title;
        expect(title.length, title).toBeLessThanOrEqual(60);
        expect(title, title).toContain(TRAFFIC[lang]);
        expect(title, title).toContain(n);
      }
    });
  }
});

describe("5. an exit's title says the searcher's word, in the language's order, never the register's 'AS'", () => {
  const j = (name: string, kind = "junction"): RoadJunction => ({ id: "1", number: "40", name, kind, state: "08", lat: 49.3, lon: 8.6 });
  it("A5 Ausfahrt Walldorf / A5 exit Walldorf; hu and tr after the name, lt and cs before", () => {
    expect(motorwayPageHead("de", "A5", j("AS Walldorf"), null).title).toBe("A5 Ausfahrt Walldorf: Sperrung, Stau, Baustelle aktuell");
    expect(motorwayPageHead("en", "A5", j("AS Walldorf"), null).title).toBe("A5 exit Walldorf: closures, jams, roadworks now – ViaFrei");
    expect(motorwayPageHead("hu", "A5", j("AS Walldorf"), null).title).toMatch(/^A5 Walldorf kijárat/u);
    expect(motorwayPageHead("tr", "A5", j("AS Walldorf"), null).title).toMatch(/^A5 Walldorf çıkışı/u);
    expect(motorwayPageHead("lt", "A5", j("AS Walldorf"), null).title).toMatch(/^A5 nuvažiavimas Walldorf/u);
    expect(motorwayPageHead("cs", "A5", j("AS Walldorf"), null).title).toMatch(/^A5 sjezd Walldorf/u);
    // the type word from the junction's kind; none when the name already says it
    expect(motorwayPageHead("de", "A5", j("AK Walldorf", "interchange"), null).title).toMatch(/^A5 Kreuz Walldorf: /u);
    expect(motorwayPageHead("de", "A3", j("Wiesbadener Kreuz", "interchange"), null).title).toMatch(/^A3 Wiesbadener Kreuz: /u);
  });
  for (const lang of LANGS) {
    it(lang, () => {
      const exitWord = BLOCKS_COPY[lang].heads.exit.exit;
      for (const name of ["AS Walldorf", "AS Passau-Nord", "AS Hamburg-Bahrenfeld"]) {
        const title = motorwayPageHead(lang, "A5", j(name), null).title;
        expect(title, title).not.toMatch(/\bAS\b/u);
        expect(title, title).toContain(exitWord.replace("{name}", name.slice(3)));
        expect(title.length, title).toBeLessThanOrEqual(60);
      }
    });
  }
});

describe("6. the news and examples titles say what the page holds", () => {
  it("de and en", () => {
    expect(pageMeta("news", "de").title).toBe("Neuigkeiten und lange Sperrungen in Deutschland — ViaFrei");
    expect(pageMeta("news", "en").title).toBe("News and long road closures in Germany — ViaFrei");
    expect(pageMeta("examples", "de").title).toBe("Beispielfragen: Stau, Bahn, Laden live per KI — ViaFrei");
    expect(pageMeta("examples", "en").title).toBe("Example questions: traffic, trains, charging — ViaFrei");
    expect(pageMeta("news", "fr").title).toContain("en Allemagne");
  });
  for (const lang of LANGS) {
    it(lang, () => {
      for (const [page, key] of [["news", "seo.newsTitle"], ["examples", "seo.examplesTitle"]] as const) {
        const title = pageMeta(page, lang).title;
        expect(title.length, title).toBeLessThanOrEqual(60);
        expect(title, title).toContain(t(lang, key).split(/[:,]/u)[0] ?? "\u0000");
        expect(title).not.toBe(`${t(lang, page === "news" ? "newsPage.title" : "examplesPage.title")} — ViaFrei`);
      }
    });
  }
});

describe("7. the Land pages' town table (spec 'state')", () => {
  type Facts = { data: { state: string; capitals: { name: string }[]; cities: { name: string; population: number | null }[] } };
  /** The table agrees with a Land page's own answer: its capital first, then its largest towns by population, as far as the answer counts them. */
  const agrees = (f: Facts["data"]): void => {
    const table = STATE_CITIES[f.state] ?? [];
    const capital = f.capitals[0]?.name;
    if (capital !== undefined && table.length > 0) expect(table[0], f.state).toBe(capital);
    const counted = f.cities.filter((c) => c.population !== null && c.name !== capital).sort((a, b) => (b.population ?? 0) - (a.population ?? 0));
    for (const [i, town] of table.slice(1).entries()) {
      if (counted.length <= i) break;
      expect(town, f.state).toBe(counted[i]?.name);
    }
  };
  it("agrees with the page's capital and largest-towns answer (the API's example: Bayern, München)", () => {
    const f = (exampleOf("getStateFacts") as Facts).data;
    expect(f.capitals.length).toBeGreaterThan(0);
    agrees(f);
  });
  it("a Land answer that disagrees is caught (the check is no tautology)", () => {
    expect(() => agrees({ state: "09", capitals: [{ name: "Nürnberg" }], cities: [] })).toThrow();
    expect(() => agrees({ state: "09", capitals: [{ name: "München" }], cities: [{ name: "Augsburg", population: 9 }, { name: "Nürnberg", population: 5 }] })).toThrow();
  });
  it("every Land has a row; Berlin and Hamburg none, Bremen its other town; every town lies in its Land (BKG VG2500 Kreise, by AGS)", () => {
    expect(Object.keys(STATE_CITIES).sort()).toEqual(Array.from({ length: 16 }, (_, i) => String(i + 1).padStart(2, "0")));
    expect([STATE_CITIES["11"], STATE_CITIES["02"], STATE_CITIES["04"]]).toEqual([[], [], ["Bremerhaven"]]);
    // Neubrandenburg is no Kreis of its own (Mecklenburgische Seenplatte); Hannover and Saarbrücken name their Region
    const inKreis: Readonly<Record<string, string>> = { Neubrandenburg: "Mecklenburgische Seenplatte" };
    for (const [code, towns] of Object.entries(STATE_CITIES)) {
      const kreise = VG2500_KREISE.kreise.filter(([ags]) => ags.startsWith(code)).map(([, name]) => name);
      for (const town of towns) expect(kreise.some((k) => k.includes(inKreis[town] ?? town)), `${code} ${town}`).toBe(true);
    }
  });
});

describe("8. review of #297: no read beside the record, promises the page keeps, the languages' forms", () => {
  it("1. a charging site's and a fuel station's head take only the record's own town: a whereabouts read or none gives the same head", () => {
    const where = block("describeLocation");
    const site = block("getChargingSite");
    const a = (site.data as Record<string, unknown>)["address"];
    const noCity = { ...site, data: { ...(site.data as object), address: { ...(typeof a === "object" && a !== null ? a : {}), city: null } } };
    const station = block("getFuelStation");
    const fs = fuelStationOf(station.data);
    if (fs === null) throw new Error("no recorded station");
    const fsNoCity = { ...fs, city: null };
    for (const lang of LANGS) {
      for (const s of [site, noCity]) {
        const head = (location: BlockRead | null) => {
          const h = energyHeadOf(renderChargingPage(lang, { site: s, slug: "x-qwertzuiop", location, near: null }, NOW) ?? "", "charging", "x-qwertzuiop");
          return { title: h.title, description: h.description };
        };
        expect(head(where), lang).toEqual(head(null));
      }
      for (const f of [fs, fsNoCity]) {
        const head = (location: BlockRead | null) => {
          const h = energyHeadOf(renderFuelPage(lang, "x-qwertzuiop", station, f, location), "fuel", "x-qwertzuiop");
          return { title: h.title, description: h.description };
        };
        expect(head(where), lang).toEqual(head(null));
      }
    }
  });

  it("7. the closing sentence promises the address only with a street and the points' data only when points are listed", () => {
    const facts = { kw: "22 kW", fast: false, plugs: ["Typ 2"], points: true };
    const noStreet = { who: "AVU", own: null, street: null, postcode: null, town: "Hattingen" };
    for (const lang of LANGS) {
      const w = BLOCKS_COPY[lang].heads.charging;
      expect(chargingHead(lang, noStreet, facts).description, lang).toContain(w.moreNoAddress);
      expect(chargingHead(lang, { ...noStreet, who: null }, facts).description, lang).toContain(w.moreNoAddressNoOperator);
      const none = chargingHead(lang, { ...noStreet, street: "Bahnhofstraße 12" }, { ...facts, points: false }).description;
      for (const m of [w.more, w.moreNoOperator, w.moreNoAddress, w.moreNoAddressNoOperator]) expect(none, lang).not.toContain(m);
    }
    expect(chargingHead("de", noStreet, facts).description).not.toMatch(/Adresse/u);
  });

  it("8/11. a town named Kreuz… is no interchange: the exit and the interchange keep their own words", () => {
    expect(junctionWords("de", { name: "AS Bad Kreuznach", kind: "junction" }, true)).toBe("Ausfahrt Bad Kreuznach");
    expect(junctionWords("de", { name: "AK Kreuztal", kind: "interchange" }, false)).toBe("Kreuz Kreuztal");
    expect(junctionWords("de", { name: "Wiesbadener Kreuz", kind: "interchange" }, false)).toBe("Wiesbadener Kreuz");
    expect(junctionWords("de", { name: "AD Kirchheimer Dreieck", kind: "triangle" }, false)).toBe("Kirchheimer Dreieck");
  });

  it("9. a German noun at a name's end or start goes with its hyphen; one inside the name stays", () => {
    const at = { own: null, street: "Hauptstr. 1", postcode: "69190", town: "Walldorf" };
    for (const lang of LANGS.filter((l) => l !== "de")) {
      const r = fuelHead(lang, { ...at, who: "Raiffeisen-Tankstelle" }, false);
      for (const text of [r.title, r.description]) {
        expect(text, text).not.toMatch(/- |-,|Tankstelle/u);
        expect(text, text).toContain("Raiffeisen");
      }
      const free = fuelHead(lang, { ...at, who: "Freie Tankstelle Süd" }, false);
      expect(free.description, lang).toContain("Freie Tankstelle Süd");
    }
    expect(fuelHead("en", { ...at, who: "Raiffeisen-Tankstelle" }, false).description).toMatch(/^Raiffeisen fuel station, /u);
  });

  it("10. an exit at a road's end next to an interchange says the junction's word once, in every language", () => {
    const exit = { id: "1", name: "AS Walldorf", kind: "junction", order: 1 };
    const ic = { id: "2", name: "AK Wiesloch", kind: "interchange", order: 2 };
    for (const lang of LANGS) {
      const d = exitHead(lang, "A5", exit, [exit, ic], null).description;
      const word = BLOCKS_COPY[lang].heads.exit.interchange.replace("{name}", "").trim().toLocaleLowerCase(lang);
      expect(d.toLocaleLowerCase(lang).split(word).length - 1, d).toBe(1);
      expect(d, d).toContain("Wiesloch");
    }
  });

  it("12. an own name carrying the noun leaves it out only where the own name is printed", () => {
    const servipark = { who: "Servipark Deutschland GmbH", own: "Ladestation Contipark Tiefgarage Köln Heumarkt Ebene 2", street: "Pipinstraße 1", postcode: "50667", town: "Köln" };
    for (const lang of LANGS) {
      const head = chargingHead(lang, servipark, { kw: "11 kW", fast: false, plugs: [BLOCKS_COPY[lang].energy.type2], points: true });
      expect(carriesStationNoun(lang, "charging", head.title), `${lang} ${head.title}`).toBe(true);
      expect(carriesStationNoun(lang, "charging", head.description), `${lang} ${head.description}`).toBe(true);
    }
  });

  it("5, 13-15, 17, 18. the Land's bus and rail disruptions; no preposition before an inserted name; the ru, uk, pl forms", () => {
    expect(stateHead("en", "NW", "North Rhine-Westphalia").description).toContain("bus and rail disruptions");
    for (const lang of LANGS) expect(stateHead(lang, "BY", "Bayern").description, lang).not.toMatch(/Pünktlichkeit|punctuality/u);
    expect(stateHead("fr", "BY", "Bavière").description).toMatch(/^Trafic Bavière/u);
    expect(stateHead("it", "BY", "Baviera").description).toMatch(/^Traffico Baviera/u);
    expect(stateHead("pt", "BY", "Baviera").description).toMatch(/^Trânsito Baviera/u);
    expect(placeDescription("fr", "Köln")).toMatch(/^Köln\u00a0: /u);
    expect(placeDescription("ru", "Köln")).toMatch(/^Köln: сообщения о перекрытиях/u);
    expect(placeDescription("uk", "Köln")).toMatch(/^Köln: повідомлені перекриття/u);
    expect(roadHead("pl", "L 380", "Baden-Württemberg", "BW").description).toContain("droga landowa");
    expect(BLOCKS_COPY.fr.heads.station.named).toBe("Gare {name}");
  });

  it("16. the plugs alone are a lower-case clause after the colon, never a second label", () => {
    const avu = { who: "AVU", own: null, street: "Bahnhofstraße 12", postcode: "45525", town: "Hattingen" };
    for (const lang of LANGS) {
      const d = chargingHead(lang, avu, { kw: null, fast: false, plugs: ["CCS2"], points: true }).description;
      expect(d, d).not.toMatch(/: \p{Lu}[^:]*: /u);
    }
    expect(chargingHead("nl", avu, { kw: null, fast: false, plugs: ["CCS2"], points: true }).description).toContain(": laden met stekker CCS2.");
  });
});
