/**
 * SEO audit 2026-12-22 (titles and meta descriptions at 0.19.1): the defects that need no owner decision, in all 22
 * languages.
 *   1. a charging site's and a fuel station's description is a complete sentence of 70–155 characters for every
 *      recorded subject — built to fit, never cut with "…" (`energy-head.ts`); the fuel board's too;
 *   2. no doubled noun: "ARAL Tankstelle" is never "Tankstelle ARAL Tankstelle";
 *   3. two sites of one operator at one point (the recorded AFIR and register rows of TankE's Ludwigstr. 6) have their
 *      own title and description: the site's own name, else its street, tells them apart — never a live value;
 *   4. a long place name keeps the title's traffic words;
 *   5. an exit's title says the searcher's word ("Ausfahrt", "exit"), not the register's "AS";
 *   6. the news and examples titles say what the page holds.
 */
import { describe, expect, it } from "vitest";
import { metaOf } from "../src/home/germany-now.js";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { renderChargingPage, siteOf, streetLine } from "../src/blocks/charging-page.js";
import { carriesStationNoun, ENERGY_DESCRIPTION_MAX, ENERGY_DESCRIPTION_MIN, ENERGY_TITLE_MAX, energyDescription, energyTitle, type EnergySubject } from "../src/blocks/energy-head.js";
import { fuelStationOf, renderFuelPage } from "../src/blocks/fuel-page.js";
import { evergreenTitle } from "../src/blocks/motorway-page.js";
import type { RoadJunction } from "../src/blocks/motorway-first.js";
import { energyHeadOf } from "../src/lib/energy-page.js";
import { t } from "../src/i18n/index.js";
import { fitDescription, fitTitle, pageMeta, placeMeta } from "../src/site/meta.js";
import { LIVE_LANGS as LANGS, type Lang } from "../src/site/pages.js";
import { snapshotOf } from "./api-mock.js";

type Envelope = { data: unknown; meta: Record<string, unknown> };
const NOW = new Date("2026-12-01T19:00:00Z");

/** A recorded answer as a block read. */
function block(id: string, data?: unknown): BlockRead {
  const e = snapshotOf<Envelope>(id);
  const meta = e === undefined ? null : metaOf(e.meta);
  if (e === undefined || meta === null) throw new Error(`no recorded ${id}`);
  return { data: data ?? e.data, meta, heldMs: 0, stale: false };
}

/** Every recorded charging row (`listChargingOptions`, `getChargingSite`) as the page reads it, its town Köln (the recording's point). */
function chargingSubjects(): readonly EnergySubject[] {
  const rows = [...((snapshotOf<Envelope>("listChargingOptions")?.data ?? []) as unknown[]), snapshotOf<Envelope>("getChargingSite")?.data];
  return rows.flatMap((r) => {
    const s = siteOf(r);
    if (s === null) return [];
    return [{ who: s.operator, own: s.name, street: streetLine(s.street, s.number), postcode: s.postcode, town: s.city ?? "Köln" }];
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
  // review of #297: an own name stating a static fact, a noun in the own name, generic words, no operator, a long own name
  { who: "Stadtwerke Jena Netze GmbH", own: "Jena Wallboxnetzwerk AC 22kW", street: "Rudolstädter Str. 39", postcode: "07745", town: "Jena" },
  { who: "Stadtwerke Musterstadt", own: "Ladestation Rathaus", street: "Hauptstr. 1", postcode: "69190", town: "Walldorf" },
  { who: "TankE GmbH", own: "S-Bahn Station Ehrenfeld", street: "Vogelsanger Str. 1", postcode: "50823", town: "Köln" },
  { who: "Compleo Charging Solutions GmbH", own: null, street: "Oberste-Wilms-Str. 15", postcode: "44309", town: "Dortmund" },
  { who: null, own: "[LIS-K] Ludwigstr. 6", street: "Ludwigstr. 6", postcode: "50667", town: "Köln" },
  { who: "Servipark Deutschland GmbH", own: "Contipark Tiefgarage Köln Heumarkt Wallbox 1", street: "Pipinstraße 1", postcode: "50667", town: "Köln" },
  { who: "Stadtwerke Musterstadt Netz und Service GmbH", own: null, street: "Hauptstraße 12", postcode: "12345", town: "Musterstadt" },
];
const AUDIT_FUEL: readonly EnergySubject[] = [
  { who: "ARAL Tankstelle", own: null, street: "Heidelberger Str. 2", postcode: "69190", town: "Walldorf" },
  { who: "Raiffeisen Waren-Zentrale Rhein-Main Tankstelle", own: null, street: "Frankfurter Landstraße 120", postcode: "61352", town: "Bad Homburg vor der Höhe" },
  { who: "Shell Automaten Tankstation", own: null, street: null, postcode: null, town: null },
  { who: "TotalEnergies", own: null, street: "Neustädter Straße 46", postcode: "01877", town: "Schmölln-Putzkau" },
  { who: "Auto-Service Meier", own: null, street: "Hauptstr. 1", postcode: "69190", town: "Walldorf" },
];
const AVU_DE = "Ladestation AVU Aktiengesellschaft für Versorgungs-Unternehmen, An der Drehbank 18: jeder Ladepunkt mit Stecker, Leistung und, falls gemeldet, Status.";
const RAIFFEISEN_DE = "Frankfurter Landstraße 120: Tankstelle";

describe("1. a charging site's and a fuel station's description fits, a whole sentence, in every language", () => {
  const cases = [
    ...[...chargingSubjects(), ...AUDIT_CHARGING].map((s) => ["charging", s] as const),
    ...[...fuelSubjects(), ...AUDIT_FUEL].map((s) => ["fuel", s] as const),
  ];
  it("the recorded subjects are read (a fixture that yields none proves nothing)", () => {
    expect(chargingSubjects().length).toBeGreaterThanOrEqual(15);
    expect(fuelSubjects().length).toBeGreaterThanOrEqual(2);
  });
  for (const lang of LANGS) {
    it(`${lang}: ${String(ENERGY_DESCRIPTION_MIN)}–${String(ENERGY_DESCRIPTION_MAX)} characters, no "…", the shell's fit leaves it whole; titles ≤ ${String(ENERGY_TITLE_MAX)}`, () => {
      for (const [kind, s] of cases) {
        const d = energyDescription(lang, kind, s);
        expect(d.length, d).toBeLessThanOrEqual(ENERGY_DESCRIPTION_MAX);
        expect(d.length, d).toBeGreaterThanOrEqual(ENERGY_DESCRIPTION_MIN);
        expect(d, d).not.toMatch(/(?:…|\.\.\.)$/u);
        expect(d, d).toMatch(/[.!?]$/u);
        expect(fitDescription(d)).toBe(d);
        expect(d).not.toMatch(/,\s*:|\{|\}|undefined|null/u);
        const title = energyTitle(lang, kind, s);
        expect(title.length, title).toBeLessThanOrEqual(ENERGY_TITLE_MAX);
        expect(fitTitle(`${title} – ViaFrei`), title).not.toMatch(/…$/u);
        // every title carries the page language's station noun, or a name that carries it in that language
        expect(carriesStationNoun(lang, kind, title), `${lang} ${title}`).toBe(true);
        // a word is said once: no noun, own name or street twice
        for (const part of [s.own, s.street].filter((x): x is string => x !== null)) {
          expect(title.split(part).length - 1, title).toBeLessThanOrEqual(1);
          expect(d.split(part).length - 1, d).toBeLessThanOrEqual(1);
        }
        const noun = BLOCKS_COPY[lang].energy[kind === "fuel" ? "fuelNamed" : "chargingNamed"].replace("{name}", "").trim().toLocaleLowerCase(lang);
        expect(d.toLocaleLowerCase(lang).split(noun).length - 1, d).toBeLessThanOrEqual(1);
      }
    });
  }

  it("the pages carry the built head: the recorded site and station render it on their root", () => {
    for (const lang of LANGS) {
      const site = block("getChargingSite");
      const html = renderChargingPage(lang, { site, slug: "tanke-koeln-ludwigstr-6-qwertzuiop", location: null, near: null }, NOW) ?? "";
      const head = energyHeadOf(html, "charging", "tanke-koeln-ludwigstr-6-qwertzuiop");
      const s = chargingSubjects().at(-1) as EnergySubject;
      expect(head.description, lang).toBe(energyDescription(lang, "charging", { ...s, town: null }));
      const station = block("getFuelStation");
      const fs = fuelStationOf(station.data);
      if (fs === null) throw new Error("no recorded station");
      const fuel = energyHeadOf(renderFuelPage(lang, "beispiel-tankstelle-1-qwertzuiop", station, fs, null), "fuel", "beispiel-tankstelle-1-qwertzuiop");
      expect(fuel.description, lang).toBe(energyDescription(lang, "fuel", { who: fs.name, own: null, street: fs.street, postcode: fs.postcode, town: fs.city }));
      expect(fuel.title, lang).toBe(energyTitle(lang, "fuel", { who: fs.name, own: null, street: fs.street, postcode: fs.postcode, town: fs.city }));
    }
  });

  it("German and English read as before where they fit, and drop the long offer before the place", () => {
    const aral = AUDIT_FUEL[0] as EnergySubject;
    expect(energyDescription("de", "fuel", aral)).toBe("ARAL Tankstelle, Heidelberger Str. 2, 69190 Walldorf: Spritpreise mit Uhrzeit, Laden und Autobahnanschluss in der Nähe.");
    expect(energyDescription("en", "fuel", aral)).toBe("Fuel station ARAL Tankstelle, Heidelberger Str. 2, 69190 Walldorf: fuel prices with their time, charging and the motorway junction nearby.");
    expect(energyTitle("ru", "fuel", aral)).toBe("ARAL Tankstelle, Heidelberger Str. 2 в Walldorf: АЗС");
    // a short subject keeps the long offer
    expect(energyDescription("de", "fuel", { who: "Esso", own: null, street: "Hauptstr. 1", postcode: null, town: "Bonn" })).toBe("Tankstelle Esso, Hauptstr. 1, Bonn: Adresse, die zuletzt gemeldeten Kraftstoffpreise mit Uhrzeit, Ladestationen und Autobahnanschluss in der Nähe.");
    // a row naming no one: its town stands in, never an internal id
    expect(energyTitle("de", "charging", { who: null, own: null, street: null, postcode: null, town: "Köln" })).toBe("Köln: Ladestation");
    const avu = AUDIT_CHARGING[0] as EnergySubject;
    expect(energyDescription("de", "charging", avu)).toBe(AVU_DE);
    // review of #297: a form that drops the name carrying the noun keeps the noun
    expect(energyTitle("de", "fuel", AUDIT_FUEL[1] as EnergySubject)).toBe(RAIFFEISEN_DE);
    // the noun once, when the own name carries it
    expect(energyDescription("de", "charging", AUDIT_CHARGING[5] as EnergySubject)).toMatch(/^Stadtwerke Musterstadt, Ladestation Rathaus, /u);
    // generic words are no station noun
    expect(energyTitle("de", "fuel", AUDIT_FUEL[4] as EnergySubject)).toMatch(/: Tankstelle$/u);
    expect(energyTitle("de", "charging", AUDIT_CHARGING[7] as EnergySubject)).toMatch(/: Ladestation$/u);
  });
});

describe("1b. the fuel board's description: the lead's whole sentences within 155, in every language", () => {
  for (const lang of LANGS) {
    it(lang, () => {
      const d = pageMeta("fuel", lang).description;
      expect(d.length, d).toBeLessThanOrEqual(155);
      expect(d.length, d).toBeGreaterThanOrEqual(70);
      expect(d, d).not.toMatch(/…$/u);
      expect(t(lang, "fuelPage.lead").startsWith(d.split(/(?<=[.!?])\s/u)[0] ?? "\u0000"), d).toBe(true);
    });
  }
});

describe("2. a name that carries the station noun is not given it again", () => {
  const aral = AUDIT_FUEL[0] as EnergySubject;
  for (const lang of LANGS) {
    it(lang, () => {
      const noun = BLOCKS_COPY[lang].energy.fuelNamed.replace("{name}", "").trim();
      for (const text of [energyDescription(lang, "fuel", aral), energyTitle(lang, "fuel", aral)]) {
        expect(text.match(/Tankstelle/gu)?.length ?? 0, text).toBeLessThanOrEqual(1);
        expect(text.toLocaleLowerCase(lang).split(noun.toLocaleLowerCase(lang)).length - 1, text).toBeLessThanOrEqual(1);
        if (lang === "de") expect(text, text).not.toMatch(/Tankstelle ARAL|ARAL Tankstelle in /u);
        // a German name does not stand for the noun in another language: the Russian title keeps its "АЗС" (review of #297)
        else expect(carriesStationNoun(lang, "fuel", text.replaceAll("Tankstelle", "")), text).toBe(true);
      }
    });
  }
  it("a name without it keeps it: 'Tankstelle TotalEnergies', 'Fuel station TotalEnergies'", () => {
    const total = AUDIT_FUEL[3] as EnergySubject;
    expect(energyDescription("de", "fuel", total)).toMatch(/^Tankstelle TotalEnergies, /u);
    expect(energyDescription("en", "fuel", total)).toMatch(/^Fuel station TotalEnergies, /u);
    expect(energyTitle("de", "fuel", AUDIT_FUEL[0] as EnergySubject)).toBe("ARAL Tankstelle, Heidelberger Str. 2, Walldorf");
  });
});

describe("3. two sites of one operator at one point have their own title and description", () => {
  const subjects = chargingSubjects();
  const ludwig = subjects.filter((s) => s.who === "TankE GmbH");
  it("the recording holds TankE's twins (the AFIR row with its own name, the register row without)", () => {
    expect(ludwig.some((s) => s.own === "[LIS-K] Ludwigstr. 6")).toBe(true);
    expect(ludwig.some((s) => s.own === null)).toBe(true);
  });
  for (const lang of LANGS) {
    it(lang, () => {
      // one site per own name: the AFIR and OCPDB rows of one site are one site under two feeds, with one name
      const distinct = [...new Map(ludwig.map((s) => [s.own ?? "", s] as const)).values()];
      const titles = new Set(distinct.map((s) => energyTitle(lang, "charging", s)));
      const descriptions = new Set(distinct.map((s) => energyDescription(lang, "charging", s)));
      expect(titles.size, [...titles].join(" | ")).toBe(distinct.length);
      expect(descriptions.size, [...descriptions].join(" | ")).toBe(distinct.length);
      // the same operator and address, the own name apart: distinct too
      const a = { who: "IONITY GmbH", own: "IONITY Niedernhausen Ost", street: "Frankfurter Str. 1", postcode: "65527", town: "Niedernhausen" };
      const b = { ...a, own: "IONITY Niedernhausen West" };
      expect(energyTitle(lang, "charging", a)).not.toBe(energyTitle(lang, "charging", b));
      expect(energyDescription(lang, "charging", a)).not.toBe(energyDescription(lang, "charging", b));
      // one operator, two streets of one town: the street tells them apart
      const c = { who: "Stadtwerke München GmbH", own: null, street: "Leopoldstraße 12", postcode: "80802", town: "München" };
      const d = { ...c, street: "Lindwurmstraße 3", postcode: "80337" };
      expect(energyTitle(lang, "charging", c)).not.toBe(energyTitle(lang, "charging", d));
    });
  }
  it("no live value is part of a head: the same subject gives the same head whatever its points say", () => {
    const site = block("getChargingSite");
    const data = site.data as Record<string, unknown>;
    const other = { ...data, chargePoints: [], summary: { chargePoints: 9, availableNow: 9, maxPowerKw: 350 } };
    const one = energyHeadOf(renderChargingPage("de", { site, slug: "x-qwertzuiop", location: null, near: null }, NOW) ?? "", "charging", "x-qwertzuiop");
    const two = energyHeadOf(renderChargingPage("de", { site: { ...site, data: other }, slug: "x-qwertzuiop", location: null, near: null }, NOW) ?? "", "charging", "x-qwertzuiop");
    expect(two.title).toBe(one.title);
    expect(two.description).toBe(one.description);
    expect(one.description).not.toMatch(/\d+\s*kW|\b2\b/u);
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

describe("5. an exit's title says the searcher's word, not the register's 'AS'", () => {
  const j = (name: string): RoadJunction => ({ id: "1", number: "40", name, kind: "exit", state: "BW", lat: 49.3, lon: 8.6 });
  it("A5 Ausfahrt Walldorf / A5 exit Walldorf", () => {
    expect(fitTitle(evergreenTitle("de", "A5", j("AS Walldorf"), BLOCKS_COPY.de.mw))).toBe("A5 Ausfahrt Walldorf: Stau, Baustelle, Sperrung aktuell");
    expect(fitTitle(evergreenTitle("en", "A5", j("AS Walldorf"), BLOCKS_COPY.en.mw))).toBe("A5 exit Walldorf: jams, roadworks, closures now – ViaFrei");
  });
  for (const lang of LANGS) {
    it(lang, () => {
      const mw = BLOCKS_COPY[lang].mw;
      for (const name of ["AS Walldorf", "AS Passau-Nord", "AS Hamburg-Bahrenfeld"]) {
        const title = fitTitle(evergreenTitle(lang, "A5", j(name), mw));
        expect(title, title).not.toMatch(/\bAS\b/u);
        expect(title, title).toContain(mw.exitSeo.exitNamed.replace("{name}", name.slice(3)));
        expect(title.length, title).toBeLessThanOrEqual(60);
      }
      // an interchange keeps its own name
      expect(evergreenTitle(lang, "A5", j("AK Walldorf"), mw)).toContain("AK Walldorf");
    });
  }
});

describe("6. the news and examples titles say what the page holds", () => {
  it("de and en", () => {
    expect(pageMeta("news", "de").title).toBe("Neuigkeiten und lange Sperrungen in Deutschland — ViaFrei");
    expect(pageMeta("news", "en").title).toBe("News and long road closures in Germany — ViaFrei");
    expect(pageMeta("examples", "de").title).toBe("Beispielfragen: Stau, Bahn, Laden live per KI — ViaFrei");
    expect(pageMeta("examples", "en").title).toBe("Example questions: traffic, trains, charging — ViaFrei");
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

describe("review of #297", () => {
  /** Each language's condition on the status in the short charging offer: most operators publish none. */
  const CONDITION: Readonly<Record<Lang, string>> = {
    bg: "ако е публикувано", cs: "je-li zveřejněn", da: "hvis den offentliggøres", de: "falls gemeldet", el: "όπου δημοσιεύεται", en: "if published",
    es: "si se publica", fr: "s’il est publié", hr: "ako je objavljeno", hu: "ha közzéteszik", it: "se pubblicato", lt: "jei skelbiama",
    lv: "ja publicēts", nl: "waar gepubliceerd", pl: "jeśli dostępny", pt: "se publicado", ro: "dacă e publicată", ru: "если есть",
    sk: "ak je zverejnený", sr: "ако је објављено", tr: "yayımlanıyorsa", uk: "якщо є",
  };
  for (const lang of LANGS) {
    it(`${lang}: no charging description promises a status for every point`, () => {
      const e = BLOCKS_COPY[lang].energy;
      expect(e.chargingDescriptionShort, lang).toContain(CONDITION[lang]);
      for (const s of [...chargingSubjects(), ...AUDIT_CHARGING]) {
        const d = energyDescription(lang, "charging", s);
        const offer = [e.chargingDescription, e.chargingDescriptionShort].map((x) => x.slice(x.lastIndexOf(":") + 1).trim());
        expect(offer.some((o) => d.endsWith(o)), d).toBe(true);
      }
    });
  }
  it("hu and tr put the exit word after the name; lt and cs say nuvažiavimas and sjezd", () => {
    const j: RoadJunction = { id: "1", number: "40", name: "AS Walldorf", kind: "exit", state: "BW", lat: 49.3, lon: 8.6 };
    expect(evergreenTitle("hu", "A5", j, BLOCKS_COPY.hu.mw)).toMatch(/^A5 Walldorf kijárat/u);
    expect(evergreenTitle("tr", "A5", j, BLOCKS_COPY.tr.mw)).toMatch(/^A5 Walldorf çıkışı/u);
    expect(evergreenTitle("lt", "A5", j, BLOCKS_COPY.lt.mw)).toMatch(/^A5 nuvažiavimas Walldorf/u);
    expect(evergreenTitle("cs", "A5", j, BLOCKS_COPY.cs.mw)).toMatch(/^A5 sjezd Walldorf/u);
  });
  it("the French news title names Germany", () => {
    expect(pageMeta("news", "fr").title).toContain("en Allemagne");
  });
  it("a long own name gives way to the street: two Servipark sites in Köln keep their own titles in every language", () => {
    const a = AUDIT_CHARGING[9] as EnergySubject;
    const b = { ...a, own: "Contipark Tiefgarage Köln Heumarkt Wallbox 2", street: "Gürzenichstraße 2" };
    for (const lang of LANGS) expect(energyTitle(lang, "charging", a), lang).not.toBe(energyTitle(lang, "charging", b));
  });
  it("an own name stating a static fact is said once and stays the same on every read", () => {
    const jena = AUDIT_CHARGING[4] as EnergySubject;
    for (const lang of LANGS) {
      for (const text of [energyTitle(lang, "charging", jena), energyDescription(lang, "charging", jena)]) {
        expect(text.match(/22\s*kW/gu)?.length ?? 0, text).toBeLessThanOrEqual(1);
      }
      expect(energyDescription(lang, "charging", jena)).toBe(energyDescription(lang, "charging", { ...jena }));
    }
  });
  it("no operator: the own name carrying the street does not print the street again", () => {
    const bare = AUDIT_CHARGING[8] as EnergySubject;
    expect(energyTitle("de", "charging", bare)).toBe("[LIS-K] Ludwigstr. 6 in Köln: Ladestation");
  });
});
