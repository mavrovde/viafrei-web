/**
 * The real answers on the connect page (#472, extended for v1.8.1), checked at
 * their sources: the tools they name are tools the server lists, the credit
 * lines they print are register lines the server answers from, the honest
 * sentences are said in every language, and every value still waiting for a
 * production answer — or read off a recording and waiting for production to
 * confirm it — is named here, so the lists below are the record of what is left.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { webPinned } from "./lang-pins.js";
import { describe, expect, it } from "vitest";
import catalogue from "../src/generated/catalogue.json" with { type: "json" };
import register from "../src/generated/register.json" with { type: "json" };
import { catalogue as deck, t, type MessageKey } from "../src/i18n/index.js";
import { CARD_EXPIRES, CITYWORK_CARD_EXPIRES, CONNECT_EXAMPLES, connectExamples, KIEL_CARD_EXPIRES, LIVE_EXAMPLES, TODO_VALUE, isRecorded, namesOf, pendingValues, recheckAfterDeploy } from "../src/site/live-examples.js";
import { CARD_ORDER, DOMAINS, type LiveExample, type RecordedExample, type RecordedKey } from "../src/site/live-examples/types.js";
import { LIVE_LANGS, PAGE_IDS } from "../src/site/pages.js";
import { FUEL_ASKS, MOMENTS } from "../src/site/examples.js";
import { isExampleFuelKey } from "../src/blocks/example-fuel.js";
import { jsonLdText, pageJsonLd, structuredData } from "../src/site/structured-data.js";
import { appReference } from "./app-reference.js";
const { MOBILITHEK_FEEDS } = await appReference(import.meta.url, "@viafrei/ingest");

/** The keys the connect page renders `ms` milliseconds after `at` (#473: an ended card is withdrawn at the request's clock). */
const shownAt = (at: Date, ms: number): readonly string[] => connectExamples(new Date(at.getTime() + ms)).map((e) => e.key);

/**
 * The values the v1.7.6 deploy has to supply (#472): read them off ONE
 * production answer to each question, write them into
 * `src/site/live-examples.ts`, and empty this list in the same commit.
 */
const STILL_PENDING: string[] = [];

/**
 * The v1.8.1 examples, read off the recorded pulls of 2026-10-05 before the
 * feeds reach production. After the v1.8.1 deploy: ask production each
 * question, confirm or replace the figures and the "Stand", drop `recheck`
 * from the example, and remove its key here in the same commit.
 */
// v1.9.14 (#488, #490): the BEMaS and the Hamburg Bauweiser cards were read off the recorded cuts; #746 asked production
// both on 2026-10-16 (Bauweiser confirmed, BEMaS replaced with production's answer), so none is left.
const RECHECK_AFTER_DEPLOY: string[] = [];

const KEYS = [
  "stadtbahn", "bikes",
  "lift", "alert", "enbw", "ecomove", "ocpdb", "lsr", "charger", "hamburg", "hhworks", "muenster", "carpark",
  "motorway", "citywork", "landroad", "saxony", "bwroad", "roadworks", "kiel",
  "truckstop", "lorry", "parkride", "platform", "train", "region", "tomorrow", "closure", "weather",
  "fuelcity", "fuelroad", "fuelland",
] as const;

/** The v1.8.2 PR 3 answers asked of PRODUCTION on 2026-10-05 (owner: "more interesting and useful examples, about parkings for example"). */
// "closure" was asked of production again on 2026-10-09 (v1.9.6) and has its own block below.
const ASKED_OF_PRODUCTION = ["truckstop", "parkride", "platform", "region", "tomorrow", "weather"] as const;
/** The fuel cards are answered live (owner 2026-12-02, `blocks/example-fuel.ts`): no recorded answer to hold here. */
const RECORDED = LIVE_EXAMPLES.filter(isRecorded);
/** The deck keys of the recorded cards: the fuel cards keep only their title and question. */
const RECORDED_KEYS = KEYS.filter((k): k is RecordedKey => !k.startsWith("fuel"));

describe("real answers on the connect page (#472, v1.8.1, v1.8.2)", () => {
  it("stand in the stated order, each key with exactly one card (#335: one file per domain)", () => {
    expect(LIVE_EXAMPLES.map((e) => e.key)).toEqual([...CARD_ORDER]);
  });

  it("are the two v1.8.16 cards, one answer per v1.8.1 integration and the v1.8.2 to v1.8.12 answers, each with the tool that gave it", () => {
    expect(LIVE_EXAMPLES.map((e) => [e.key, e.tool])).toEqual([
      ["stadtbahn", "check_station_facilities"],
      ["bikes", "find_sharing"],
      ["lift", "check_station_facilities"],
      ["alert", "check_transit_disruption"],
      ["enbw", "find_charging_station"],
      ["ecomove", "find_charging_station"],
      ["ocpdb", "find_charging_station"],
      ["lsr", "find_charging_station"],
      ["charger", "find_charging_station"],
      ["hamburg", "find_parking"],
      ["hhworks", "find_roadworks_ahead"],
      ["muenster", "find_parking"],
      ["carpark", "find_parking"],
      ["motorway", "check_road_status"],
      ["citywork", "check_road_status"],
      ["landroad", "find_roadworks_ahead"],
      ["saxony", "find_roadworks_ahead"],
      ["bwroad", "find_roadworks_ahead"],
      ["roadworks", "find_roadworks_ahead"],
      ["kiel", "check_road_status"],
      ["truckstop", "find_parking"],
      ["lorry", "find_parking"],
      ["parkride", "find_parking"],
      ["platform", "get_train_departures"],
      ["train", "get_train_departures"],
      ["region", "check_transit_disruption"],
      ["tomorrow", "find_roadworks_ahead"],
      ["closure", "check_road_status"],
      ["weather", "check_weather_warnings"],
      ["fuelcity", "find_cheapest_fuel"],
      ["fuelroad", "find_cheapest_fuel"],
      ["fuelland", "find_cheapest_fuel"],
    ]);
  });

  it("name tools the server lists", () => {
    const tools = catalogue.tools.map((x) => x.name);
    for (const e of LIVE_EXAMPLES) expect(tools, e.tool).toContain(e.tool);
  });

  it("print credit lines the server answers from today — none planned, none missing", () => {
    const live = new Set(catalogue.credits.map((c) => c.id));
    for (const e of LIVE_EXAMPLES) {
      expect(e.credits.length, e.key).toBeGreaterThan(0);
      for (const id of e.credits) expect(live.has(id), `${e.key}: ${id}`).toBe(true);
    }
  });

  it("credit the v1.8.1 feeds each example rests on", () => {
    const credits = Object.fromEntries(LIVE_EXAMPLES.map((e) => [e.key, [...e.credits].sort()]));
    // 2.6.19 (#746, 2026-11-16): the answer's Quelle line names the DELFI stop register and the KVB list too (its Stadtbahn half).
    expect(credits["lift"]).toEqual(["db_fasta", "delfi_static", "mobilithek_openstation_netex", "mobilithek_openstation_siri_fm"]);
    expect(credits["alert"]).toEqual(["delfi_rt_sa", "delfi_rt_tu", "delfi_siri_sx"]);
    // The e-clearing.net charger (#468), back since #746: its static and availability lines, and OSM for the address.
    expect(credits["charger"]).toEqual(["bnetza_lsr", "mobilithek_afir_eclearing_dyn", "mobilithek_afir_eclearing_stat", "osm"]);
  });

  it("show a live AFIR pair on the site, each with BOTH its halves' lines, as production answered (#467)", () => {
    const credits = Object.fromEntries(LIVE_EXAMPLES.map((e) => [e.key, [...e.credits].sort()]));
    // EnBW: the static and the availability line (the VW line came with another site of the same answer).
    // #746 (2026-10-16): the register line came with a third site of the same answer, as the VW line once did.
    // 2.5.4 (2026-11-02): production answered the site with no status for any of its five points and no EnBW availability
    // line among its sources, so the card credits the static half alone and says there is no status.
    expect(credits["enbw"]).toEqual(["bnetza_lsr", "mobilithek_afir_enbw_dyn", "mobilithek_afir_enbw_stat", "osm"]);
    // Eco-Movement: the static and the availability line.
    expect(credits["ecomove"]).toEqual(["mobilithek_afir_ecomovement", "mobilithek_afir_ecomovement_dyn", "osm"]);
    // CC BY 4.0 on both availability lines: the catalogue carries the licence link ConnectPage renders beside them.
    for (const id of ["mobilithek_afir_enbw_dyn", "mobilithek_afir_ecomovement_dyn"]) {
      expect(catalogue.credits.find((c) => c.id === id)?.licence?.url, id).toBe("https://creativecommons.org/licenses/by/4.0/");
    }
    for (const k of ["enbw", "ecomove"] as const) {
      const e = LIVE_EXAMPLES.find((x) => x.key === k)!;
      expect(e.recheck, k).toBeUndefined();
      expect(e.values["asOf"], k).toMatch(/^14\.12\.2026, \d\d:\d\d$/);
      const vars = { ...e.values, ...namesOf(e) };
      expect(t("de", `connectPage.live.${k}.a`, vars), k).toContain(`${e.values["euro"]},${e.values["cent"]} €/kWh`);
      expect(t("en", `connectPage.live.${k}.a`, vars), k).toContain(`€${e.values["euro"]}.${e.values["cent"]}/kWh`);
      // one or two sentences: the page-weight budget (owner)
      for (const lang of LIVE_LANGS) expect(t(lang, `connectPage.live.${k}.a`, vars).length, `${lang}: ${k}`).toBeLessThanOrEqual(140);
    }
    // re-asked 2026-12-14: EnBW's answer carries no status at all ("unbekannt", never "frei") and JOLT's is from 11.12., too old to say "frei"
    const vv = (k: string) => { const e = LIVE_EXAMPLES.find((x) => x.key === k)!; return { ...e.values, ...namesOf(e) }; };
    expect(t("de", "connectPage.live.enbw.a", vv("enbw"))).toBe("EnBW: bis 300 kW, 0,70 €/kWh; einen Status meldet der Betreiber gerade nicht – also „unbekannt“, nicht „frei“.");
    expect(t("de", "connectPage.live.ecomove.a", vv("ecomove"))).toBe("JOLT Energy: bis 350 kW, 0,833 €/kWh; der letzte Status stammt vom 11.12. – zu alt, um „frei“ zu sagen.");
  });

  it("show one card per feed that went live in v1.8.12, each crediting exactly what production answered (#481, #482, #484, #485)", () => {
    const credits = Object.fromEntries(LIVE_EXAMPLES.map((e) => [e.key, [...e.credits].sort()]));
    expect(credits["ocpdb"]).toEqual(["mobilithek_afir_chargecloud_stat", "ocpdb_chargecloud", "osm"]);
    expect(credits["lsr"]).toEqual(["bnetza_lsr", "osm"]);
    expect(credits["hamburg"]).toEqual(["delfi_zhv", "hamburg_parkhaeuser", "hh_parkraum", "hh_reisebusparkplaetze", "osm"]);
    expect(credits["muenster"]).toEqual(["bkg_gvisys", "delfi_zhv", "muenster_pls", "osm"]);
    for (const k of ["ocpdb", "lsr", "hamburg", "muenster"] as const) {
      const e = LIVE_EXAMPLES.find((x) => x.key === k)!;
      expect(e.recheck, k).toBeUndefined();
      expect(e.values["asOf"], k).toMatch(/^14\.12\.2026, \d\d:\d\d$/);
      // short cards: the page-weight budget (owner)
      for (const lang of LIVE_LANGS) expect(t(lang, `connectPage.live.${k}.a`, { ...e.values, ...namesOf(e) }).length, `${lang}: ${k}`).toBeLessThanOrEqual(170);
    }
    const vars = (k: string) => { const e = LIVE_EXAMPLES.find((x) => x.key === k)!; return { ...e.values, ...namesOf(e) }; };
    expect(t("de", "connectPage.live.ocpdb.a", vars("ocpdb"))).toBe("CCS und Typ 2 bis 50 kW, 0,49 €/kWh netto; 2 von 2 Ladepunkten frei.");
    expect(t("de", "connectPage.live.muenster.a", vars("muenster"))).toBe("3 von 288 Plätzen frei – dazu 18 weitere Parkhäuser in der Nähe, jedes mit seiner Belegung.");
    // the register has no live status, and says so in every language; its own Stand is quoted
    for (const lang of LIVE_LANGS) expect(t(lang, "connectPage.live.lsr.a", vars("lsr")), lang).toContain("14.12.2026");
    // CC BY 4.0 § 3(a)(1)(A)(iv): the publisher's no-warranty notice travels with every share of register data
    // (steward ruling on #482) — the tool's own clause in German and English, its meaning in each other language
    const NO_WARRANTY: Record<(typeof LIVE_LANGS)[number], string> = {
      de: "ohne Gewähr für Richtigkeit und Vollständigkeit", en: "no warranty of accuracy or completeness",
      ru: "без гарантии точности и полноты", bg: "без гаранция за точност и пълнота", uk: "без гарантії точності та повноти",
      ro: "fără garanție de exactitate sau completitudine", tr: "doğruluk ve eksiksizlik garantisi verilmez",
      ...webPinned((p) => p.noWarranty),
    };
    for (const lang of LIVE_LANGS) expect(t(lang, "connectPage.live.lsr.a", vars("lsr")), lang).toContain(NO_WARRANTY[lang]);
    // Hamburg's own caveat: verbatim in German, in each language's own words elsewhere — never the German quoted
    expect(t("de", "connectPage.live.hamburg.a", vars("hamburg"))).toContain("„Diese Echtzeitdaten sind ungeprüft.“");
    const UNVERIFIED: Record<(typeof LIVE_LANGS)[number], string> = {
      de: "ungeprüft", en: "unverified", ru: "не проверены", bg: "не са проверени", uk: "не перевірені", ro: "nu sunt verificate", tr: "doğrulanmadığını",
      ...webPinned((p) => p.unverified),
    };
    for (const lang of LIVE_LANGS) {
      const a = t(lang, "connectPage.live.hamburg.a", vars("hamburg"));
      expect(a, lang).toContain(UNVERIFIED[lang]);
      if (lang !== "de") expect(a, lang).not.toContain("Echtzeitdaten");
    }
  });

  it("credit the feeds behind each answer asked of production on 2026-10-05, re-asked on 2026-10-16 (#746) and 2026-11-02 (2.5.4)", () => {
    const credits = Object.fromEntries(LIVE_EXAMPLES.map((e) => [e.key, [...e.credits].sort()]));
    expect(credits["truckstop"]).toEqual(["mobilithek_park_bosch_dyn", "mobilithek_park_bosch_static", "mobilithek_truckpark_static_geonutzv", "osm"]);
    expect(credits["parkride"]).toEqual(["bkg_gvisys", "mobilithek_park_nrw_pr", "osm", "vrr_park_ride"]);
    expect(credits["platform"]).toEqual(["db_stada", "db_timetables", "delfi_static"]);
    expect(credits["region"]).toEqual(["delfi_rt_tu"]);
    expect(credits["tomorrow"]).toEqual(["autobahn", "mobilithek_ald_14d", "mobilithek_bab_messages", "mobilithek_roadworks_akd", "mobilithek_roadworks_bast", "mobilithek_roadworks_bayern"]);
    expect(credits["closure"]).toEqual(["autobahn", "bast_lcl", "bkg_gvisys", "mobilithek_ald_14d", "mobilithek_bab_messages", "mobilithek_roadworks_akd", "mobilithek_roadworks_bast", "mobilithek_roadworks_bayern"]);
    expect(credits["weather"]).toEqual(["bkg_gvisys", "dwd", "dwd_road"]);
    // owner 2026-12-02: a fuel card is answered live, so it carries the Tankerkönig line alone
    for (const k of ["fuelcity", "fuelroad", "fuelland"]) expect(credits[k], k).toEqual(["tankerkoenig"]);
    // production's own answers: nothing to re-check, every one re-asked on 2026-11-16 (2.6.19, #746)
    for (const k of ASKED_OF_PRODUCTION) {
      const e = LIVE_EXAMPLES.find((x) => x.key === k)!;
      expect(e.recheck, k).toBeUndefined();
      expect(e.values["asOf"], k).toMatch(/^14\.12\.2026, \d\d:\d\d$/);
    }
    // the share-alike P+R line keeps its licence in the credit, never in the copy
    expect(catalogue.credits.find((c) => c.id === "mobilithek_park_nrw_pr")?.text).toContain("CC BY-SA");
  });

  it("each carry the question, a response excerpt with the answer's figures, a date and a credit (owner 2026-10-05)", () => {
    for (const e of RECORDED) {
      const vars = { ...e.values, ...namesOf(e) };
      for (const lang of LIVE_LANGS) {
        const a = t(lang, `connectPage.live.${e.key}.a`, vars);
        expect(a.trim().length, `${lang}: ${e.key} has no response`).toBeGreaterThan(15);
        // the response is not the question said again
        expect(a, `${lang}: ${e.key}`).not.toBe(t(lang, e.question, vars));
        // and quotes at least one of the answer's own figures, unless it is an honest "none"
        const figures = Object.entries(e.values).filter(([k]) => k !== "asOf").map(([, v]) => v);
        if (figures.length > 0) expect(figures.some((f) => a.includes(f)), `${lang}: ${e.key} quotes none of ${figures.join(", ")}`).toBe(true);
      }
      expect(e.values["asOf"], e.key).toMatch(/^\d\d\.\d\d\.\d{4}, \d\d:\d\d$/);
      expect(e.credits.length, e.key).toBeGreaterThan(0);
    }
  });

  it("the fuel examples are answered live (owner 2026-12-02): the question kept, no recorded station, address, price or time", () => {
    const fuel = LIVE_EXAMPLES.filter((e) => e.tool === "find_cheapest_fuel");
    // v1.8.18 rotated Würzburg and Stuttgart off; #746 brought them back (three, the steward's ceiling below)
    expect(fuel.map((e) => e.key)).toEqual(["fuelcity", "fuelroad", "fuelland"]);
    for (const e of fuel) {
      expect([e.names, e.values, e.name], e.key).toEqual([{}, {}, undefined]);
      expect(isExampleFuelKey(e.key), e.key).toBe(true);
      for (const lang of LIVE_LANGS) expect(() => t(lang, e.question), `${lang}: ${e.key} q`).not.toThrow();
    }
    // the credit, verbatim from the register; the live answer prints it only when the API's own lines carry it
    expect(catalogue.credits.find((c) => c.id === "tankerkoenig")?.text).toBe("Tankstellenpreise: Tankerkönig.de — MTS-K, CC BY 4.0, bearbeitet");
    // the card markup lives in LiveCard.astro since #746, shared by the connect page and the examples page (#747): a fuel card is the live slot
    const connect = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "src", "components", "LiveCard.astro"), "utf8");
    expect(connect).toContain('const live = e.domain === "fuel" && isExampleFuelKey(e.key) ? e.key : null;');
    expect(connect).not.toContain("connectPage.live.fuelExample");
  });

  describe("the data steward's conditions on the fuel examples (2026-10-05, APPROVE WITH CONDITIONS)", () => {
    const fuel = LIVE_EXAMPLES.filter((e) => e.credits.includes("tankerkoenig"));
    // the card markup lives in LiveCard.astro since #746 (the connect page and the examples page render it)
    const connect = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "src", "components", "LiveCard.astro"), "utf8");

    it("(1) at most three, each a find_cheapest_fuel / find_fuel_station answer", () => {
      expect(fuel.length).toBeGreaterThan(0);
      expect(fuel.length).toBeLessThanOrEqual(3);
      for (const e of fuel) expect(["find_cheapest_fuel", "find_fuel_station"], e.key).toContain(e.tool);
    });

    it("(2) say visibly when the answer was given, to the minute: the live answer names its own time (owner 2026-12-02)", () => {
      // no recorded date to print: the rendered answer carries the API answer's generatedAt (test/example-fuel-13.test.ts)
      for (const e of fuel) expect(e.values["asOf"], e.key).toBeUndefined();
      expect(connect).not.toContain("connectPage.live.fuelExample");
    });

    it("(3) show no id and no coordinates", () => {
      for (const e of fuel) for (const v of [...Object.values(e.values), ...Object.values(namesOf(e))]) {
        expect(v, e.key).not.toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-/i);
        expect(v, e.key).not.toMatch(/\d+\.\d{3,},?\s*\d+\.\d{3,}/);
      }
    });

    it("(5) carry the Tankerkönig line and the MTS-K consumer note verbatim, German-marked", () => {
      // 2.6.19 (#746): the answer's Quelle line names the address lookups beside the Tankerkönig line
      const LOOKUPS = new Set(["osm", "bkg_gvisys", "geonames"]);
      for (const e of fuel) {
        expect(e.credits, e.key).toContain("tankerkoenig");
        for (const id of e.credits) if (id !== "tankerkoenig") expect(LOOKUPS.has(id), `${e.key}: ${id}`).toBe(true);
      }
      expect(register.mtskNote).toMatch(/^Hinweis zu den Kraftstoffpreisdaten \(MTS-K\): Diese Daten dürfen ausschließlich zum Zweck der Verbraucherinformation verwendet werden/);
      // the live answer carries both from the API's own attribution, or shows no price (test/example-fuel-13.test.ts)
      expect(connect).toContain("<FuelLive lang={lang} ex={live}");
    });

    // #531 put one JSON-LD block in every page's <head> (Organization, WebSite, the app, the connect FAQ). Condition 6 is
    // about the EXAMPLES — they may not be machine-readable — so it is held here as exactly that: no data-* attribute and
    // no microdata in the templates that render them; the one ld+json element is Base.astro's, built by
    // site/structured-data.ts alone, which reads no live example and no register data; and the JSON-LD of EVERY page in
    // EVERY language carries none of a fuel example's figures, names or date, no Tankerkönig credit and no MTS-K note.
    it("(6) are not machine-readable: no data-* attribute, no microdata, and nothing of them in any page's JSON-LD (#531)", () => {
      const prices = (v: Readonly<Record<string, string>>): string[] =>
        ["", "2"].flatMap((n) => (v[`euro${n}`] !== undefined && v[`cent${n}`] !== undefined ? [`${v[`euro${n}`]},${v[`cent${n}`]}`, `${v[`euro${n}`]}.${v[`cent${n}`]}`] : []));
      const src = (f: string): string => readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "src", f), "utf8");
      for (const f of ["layouts/ConnectPage.astro", "components/LiveCard.astro", "layouts/ExamplesPage.astro", "layouts/Base.astro", "layouts/Home.astro", "layouts/FuelPage.astro", "components/Day.astro", "components/Answer.astro"]) {
        // data-*: the templates the connect examples render in, as before #531 (the home's board script keeps its own rules, #404)
        // #717: Base.astro's `<body data-clarity-mask>` is the one exemption — a masking flag for Microsoft Clarity that carries
        // no value of an example (it HIDES them from a recording), named exactly so that no other data-* can ride on it.
        if (f === "layouts/ConnectPage.astro" || f === "components/LiveCard.astro" || f === "layouts/ExamplesPage.astro" || f === "layouts/Base.astro")
          expect(src(f).replace(/<body data-clarity-mask=\{clarity !== undefined \? "true" : undefined\}>/g, "<body>"), f).not.toMatch(/\sdata-[a-z]/);
        expect(src(f), f).not.toMatch(/itemprop|itemscope|schema\.org/);
        expect((src(f).match(/ld\+json/g) ?? []).length, f).toBe(f === "layouts/Base.astro" ? 1 : 0);
      }
      expect(src("layouts/Base.astro")).toMatch(/application\/ld\+json"[^>]*set:html=\{jsonLd\}/);
      const builder = src("site/structured-data.ts");
      expect(builder).not.toMatch(/^import (?!type )[^;]*from "\.\/(live-examples|examples)\.js"/m);
      expect(builder).not.toMatch(/generated\/(register|catalogue)\.json/);
      // #1025: the one register line the JSON-LD carries is the LCL's credit, read in its own module, which reads that id alone
      const lcl = src("site/lcl-credit.ts");
      expect([...lcl.matchAll(/id === "([a-z_0-9]+)"/g)].map((m) => m[1])).toEqual(["bast_lcl"]);
      expect(lcl).not.toMatch(/tankerkoenig|mtsk/i);
      const forbidden = [
        // every price and every station name and address of a fuel example, the connect page's and the home's (Day.astro) —
        // as whole prices: a bare "159" is also the end of a Hannover postcode, and a date is shared by any answer asked that minute
        ...fuel.map((e) => ({ values: e.values, names: namesOf(e) })).flatMap((a) => [
          ...prices(a.values),
          ...Object.values(a.names),
        ]),
        register.mtskNote,
        ...catalogue.credits.filter((c) => c.id === "tankerkoenig").map((c) => c.text),
        "Tankerkönig",
        "MTS-K",
      ].filter((v) => v.length >= 3);
      expect(forbidden.length).toBeGreaterThanOrEqual(4);
      for (const page of PAGE_IDS) {
        for (const lang of LIVE_LANGS) {
          const plain = JSON.stringify(JSON.parse(jsonLdText(structuredData(page, lang, "1.0.0"))));
          if (page === "fuel") expect(pageJsonLd(page, lang, "1.0.0"), `${lang}: the fuel page carries no JSON-LD`).toBeNull();
          for (const v of forbidden) expect(plain, `${page}/${lang}: the JSON-LD carries "${v}"`).not.toContain(v);
        }
      }
    });

    it("(7) are no older than 90 days: answered live, nothing recorded to age (owner 2026-12-02)", () => {
      for (const e of fuel) expect(Object.keys(e.values), e.key).toEqual([]);
    });
  });

  it("credit the v1.8.2 feeds each example rests on, and carry the RVWD line under the Baden-Württemberg credit", () => {
    const credits = Object.fromEntries(LIVE_EXAMPLES.map((e) => [e.key, [...e.credits].sort()]));
    // The BW police message left the page (#454 C1); the A6 card is an Autobahn GmbH answer, credited as answered.
    expect(credits["motorway"]).toEqual(["autobahn", "bast_lcl", "bkg_gvisys", "mobilithek_ald_14d", "mobilithek_roadworks_akd", "mobilithek_roadworks_bast", "mobilithek_roadworks_bayern"]);
    expect(LIVE_EXAMPLES.filter((e) => e.credits.includes("mobilithek_traffic_bw")).map((e) => e.key)).toEqual([]);
    expect(credits["landroad"]).toEqual(["mobilithek_roadworks_ald_th"]);
    // 2.6.63: S95, a Staatsstraße of Sachsen; the B6 answer ran through three Länder without naming them.
    expect(credits["saxony"]).toEqual(["mobilithek_roadworks_ald_sn", "mobilithek_sperrinfosys_sn"]);
    // #746: the B3 card, back — the two Lower Saxony lines the answer credited for its sites there
    // 2.6.63: L111, a Landesstraße of Niedersachsen (the B3 answer spanned Germany).
    expect(credits["roadworks"]).toEqual(["mobilithek_roadworks_ald_ni", "mobilithek_roadworks_nlstbv"]);
    // 2.5.4 (2026-11-02): the ferry message had ended and no SH police message stood near Kiel, so the card is the city of
    // Kiel's own roadworks register, credited alone; the answer's other credits came from rows the card does not show.
    // 2.6.19 (#746): the card credits the answer's whole Quelle line.
    expect(credits["kiel"]).toEqual(["bkg_gvisys", "kiel_baustellen", "sh_baustellen"]);
    // #474: the Berlin card, as production v1.8.10 answered it by place (2026-10-06T04:31:20Z).
    expect(credits["citywork"]).toEqual(["berlin_planb", "mobilithek_traffic_berlin", "osm"]);
    const credit = (id: string) => catalogue.credits.find((c) => c.id === id);
    // The condition of use is the register's, German, under the one credit that owes it (#454).
    expect(credit("mobilithek_traffic_bw")?.condition).toMatch(/^Amtliche Meldungen des Verkehrswarndienstes .*RVWD.* ungekürzt und nur aktuell wiedergegeben\.$/);
    // Ten credits carry a condition — BW's RVWD line, Sachsen's SPERRINFOSYS sentence on who answers for
    // the data (#606, v2.2.3), KVB's no-warranty sentence (#487), the Hamburg cameras' "not reliably
    // available 24h" caveat (#491), the DWD road-weather disclaimer (#456) and BASt's notice on the
    // long-lorry network extract (#638, v2.2.6), and VMZ Bremen's two offers' condition of the owner's ruling
    // (#641: the signs on site bind, not for route guidance, the read date given in each answer), and Dresden's
    // lorry ban zones' note that a ban is information, not legal advice (#586), and Hamburg's heavy-transport
    // network's note that it is no permit (#570), and the Autobahn GmbH's short-duration works' note that they
    // are planned at short notice and are no GST permit (#836, AK3, v2.3.21), and the Toll Collect SID's notice beside its truck-parking figures (#707, "keine Gewähr", the terms at #sid) — and only BW's binds the wording of what is shown (the verbatim rule below reads `verbatim`, not `condition`).
    expect(catalogue.credits.filter((c) => c.condition !== null).map((c) => c.id)).toEqual(["dwd_road", "mobilithek_traffic_bw", "mobilithek_sperrinfosys_sn", "toll_collect_sid", "mobilithek_roadworks_akd", "hh_verkehrskameras", "lorry_bast_langlkw", "lorry_hb_durchfahrtshoehen", "lorry_hb_fuehrungshoehen", "lorry_dresden_verbotszonen", "lorry_hh_gst_netz", "kvb_lifts"]);
    expect(catalogue.credits.filter((c) => c.verbatim).map((c) => c.id)).toEqual(["mobilithek_traffic_bw"]);
    // One link to the licence text: BW and Berlin spell it inside their prescribed line, so the
    // catalogue's link is the only CLICKABLE one; the TLBV (GeoNutzV) owes none.
    expect(credit("mobilithek_traffic_bw")?.licence?.url).toBe("https://www.govdata.de/dl-de/by-2-0");
    expect(credit("mobilithek_traffic_berlin")?.licence?.url).toBe("https://www.govdata.de/dl-de/by-2-0");
    expect(credit("mobilithek_roadworks_ald_th")?.licence).toBeNull();
  });

  it("fill every placeholder the deck's question and answer use, in every language", () => {
    for (const e of RECORDED) {
      const vars = { ...e.values, ...namesOf(e) };
      for (const lang of LIVE_LANGS) {
        expect(() => t(lang, e.question, vars), `${lang}: ${e.key} q`).not.toThrow();
        expect(() => t(lang, `connectPage.live.${e.key}.a`, vars), `${lang}: ${e.key}`).not.toThrow();
        expect(() => t(lang, "connectPage.live.asOf", e.values), `${lang}: ${e.key}`).not.toThrow();
      }
    }
  });

  it("put each proper name in the question or the answer, never left as a figure", () => {
    const muenster = LIVE_EXAMPLES.find((e) => e.key === "muenster")!;
    expect(muenster.name).toBe("Parkhaus Stubengasse");
    for (const lang of LIVE_LANGS) {
      const q = t(lang, muenster.question, { name: "\u0000" });
      expect(q.split("\u0000"), lang).toHaveLength(2);
    }
    // every name an example carries is used by its question or its answer, in every language
    for (const e of LIVE_EXAMPLES) {
      for (const [k, v] of Object.entries(namesOf(e))) {
        for (const lang of LIVE_LANGS) {
          const marked = { ...e.values, ...Object.fromEntries(Object.keys(namesOf(e)).map((n) => [n, n === k ? "\u0000" : "x"])) };
          const both = t(lang, e.question, marked) + (isRecorded(e) ? t(lang, `connectPage.live.${e.key}.a`, marked) : "");
          expect(both.includes("\u0000"), `${lang}: ${e.key} never says ${v}`).toBe(true);
        }
      }
    }
  });

  it("say the honest limits in every language, each in its own words", () => {
    for (const k of KEYS) {
      // a fuel card's answer is live (owner 2026-12-02): the deck holds its title and question only
      const parts = RECORDED_KEYS.includes(k as RecordedKey) ? (["note", "q", "a", "title"] as const) : (["q", "title"] as const);
      for (const part of parts) {
        const key = `connectPage.live.${k}.${part}` as MessageKey;
        const seen = new Map<string, string>();
        for (const lang of LIVE_LANGS) {
          const e = LIVE_EXAMPLES.find((x) => x.key === k)!;
          const s = t(lang, key, { ...e.values, ...namesOf(e) });
          expect(seen.get(s), `${lang}: ${key} is ${seen.get(s)}'s text`).toBeUndefined();
          seen.set(s, lang);
        }
      }
    }
    // the Land-road note is the coverage sentence: the Länder named (pinned against the registry below)
    expect(t("de", "connectPage.live.landroad.note")).toMatch(/Landesstraßen kennen wir in Baden-Württemberg, Niedersachsen und Thüringen, Staatsstraßen in Sachsen/);
    // unknown is never said as working or free
    expect(t("de", "connectPage.live.lift.note")).toMatch(/nie „in Betrieb“/);
    // (the charger card that said it moved off in 1.9.15; the register card says it now)
    expect(t("de", "connectPage.live.lsr.note")).toMatch(/nie „frei“/);
  });

  it("name exactly the Länder whose roadworks feed the registry carries, in every language (1.8.2 audit)", () => {
    // A Land roadworks feed is `roadworks_ald_<land>`, titled "… in <Land> (<authority>)". The coverage
    // note (Land roads; the federal-road card moved off in v1.8.16) must name every such Land in every language — so a Land feed
    // added to the registry fails here until the copy says so, and a Land dropped from the copy fails too.
    const LAND: Readonly<Record<string, Readonly<Record<(typeof LIVE_LANGS)[number], string>>>> = {
      Niedersachsen: { de: "Niedersachsen", en: "Lower Saxony", ru: "Нижней Саксонии", bg: "Долна Саксония", uk: "Нижній Саксонії", ro: "Saxonia Inferioară", tr: "Aşağı Saksonya", ...webPinned((p) => p.lands.Niedersachsen) },
      Sachsen: { de: "Sachsen", en: "Saxony", ru: "Саксонии", bg: "Саксония", uk: "Саксонії", ro: "Saxonia", tr: "Saksonya", ...webPinned((p) => p.lands.Sachsen) },
      Thüringen: { de: "Thüringen", en: "Thuringia", ru: "Тюрингии", bg: "Тюрингия", uk: "Тюрингії", ro: "Turingia", tr: "Thüringen", ...webPinned((p) => p.lands.Thüringen) },
    };
    const feeds = MOBILITHEK_FEEDS.filter((f) => /^roadworks_ald_[a-z]{2}$/.test(f.key));
    const covered = feeds.map((f) => /\bin (\S+) \(/u.exec(f.title)?.[1]).sort();
    expect(covered, "a Land roadworks feed whose title names no Land").not.toContain(undefined);
    expect(covered).toEqual(Object.keys(LAND).sort());
    for (const key of ["landroad"] as const) {
      for (const lang of LIVE_LANGS) {
        // Each Land's name is taken out once found: "Sachsen" is inside "Niedersachsen" (and so in every
        // language), so the longer name is matched first and Sachsen must still be there after it.
        let rest = t(lang, `connectPage.live.${key}.note`);
        for (const land of Object.keys(LAND).sort((a, b) => LAND[b]![lang].length - LAND[a]![lang].length)) {
          const name = LAND[land]![lang];
          expect(rest.includes(name), `${lang}: connectPage.live.${key}.note does not name ${land} ("${name}")`).toBe(true);
          rest = rest.replace(name, " ");
        }
      }
    }
  });

  it("say the BEMaS sites as production answered them, credited as the answer's Quelle line, in every language (#488, re-asked #746)", () => {
    const e = LIVE_EXAMPLES.find((x) => x.key === "bwroad")!;
    // the L1100, a Landesstraße of Baden-Württemberg, asked for this week (re-asked 2026-12-14); its Quelle line names BEMaS and, as answered, the Thüringen register.
    expect([...e.credits]).toEqual(["bemas_bw", "mobilithek_roadworks_ald_th"]);
    expect(e.recheck).toBeUndefined();
    const a = (lang: (typeof LIVE_LANGS)[number]): string => t(lang, "connectPage.live.bwroad.a", { ...e.values, ...namesOf(e) });
    expect(a("de")).toBe("Arbeitsstellen: 1, vom 14.12.2026 bis 20.12.2026; eine davon läuft bis 31.12.2029.");
    expect(a("en")).toBe("Roadworks sites: 1, from 14.12.2026 to 20.12.2026; one of them runs until 31.12.2029.");
    for (const lang of LIVE_LANGS) expect(a(lang).length, lang).toBeLessThanOrEqual(140);
    // The catalogue carries the steward's line (DL-DE BY 2.0, "bearbeitet") the card renders.
    expect(catalogue.credits.find((c) => c.id === "bemas_bw")?.text).toMatch(/Datenlizenz Deutschland – Namensnennung – Version 2\.0.*bearbeitet$/);
  });

  it("carry the share-alike licence in the credit line and its licence link, never in the copy (#377 D4 rule 1)", () => {
    // The deck may not name a licence (legal-strings.test.ts); the credit line
    // the example prints names it verbatim, and the catalogue carries the link
    // to the licence text that ConnectPage renders beside it.
    const credit = (id: string) => catalogue.credits.find((c) => c.id === id);
    expect(credit("delfi_rt_sa")?.text).toContain("CC BY-SA 4.0");
    expect(credit("delfi_rt_sa")?.licence?.url).toBe("https://creativecommons.org/licenses/by-sa/4.0/");
    expect(credit("delfi_siri_et")?.text).toContain("CC BY-SA");
    expect(credit("delfi_siri_et")?.licence).not.toBeNull();
    for (const lang of LIVE_LANGS) {
      for (const k of RECORDED_KEYS) expect(t(lang, `connectPage.live.${k}.note`), `${lang}: ${k}`).not.toMatch(/CC BY|CC0/);
    }
  });

  it("names every value still waiting for a production answer — and invents none", () => {
    expect([...pendingValues()].sort()).toEqual([...STILL_PENDING].sort());
    // a value that is not the marker must look like a figure read off an answer, never left blank
    for (const e of LIVE_EXAMPLES) for (const [k, v] of Object.entries(e.values)) if (v !== TODO_VALUE) expect(v.trim(), `${e.key}.${k}`).not.toBe("");
  });

  it("names every example read off a recording, to be re-checked against production after the deploy", () => {
    expect([...recheckAfterDeploy()].sort()).toEqual([...RECHECK_AFTER_DEPLOY].sort());
    // and every example carries the date its figures describe
    for (const e of RECORDED) expect(e.values["asOf"], e.key).toMatch(/^\d\d\.\d\d\.\d{4}, \d\d:\d\d$/);
  });
});

/**
 * The data steward's ruling on #454 (C1, 2026-10-06): a message under the RVWD
 * condition — "Der Meldungstext wird ungekürzt und nur aktuell wiedergegeben" —
 * may not be shown reworded. Which sources bind their text is read from the
 * catalogue (a credit flagged `verbatim`, the register's `currentAndUnabridged`),
 * not typed here, so a second such source is guarded the day its register row
 * says so. Until #487 this read "a credit carrying a `condition`", which was the
 * same set while BW's was the only condition; KVB's no-warranty sentence is a
 * condition that binds no wording, so the rule now reads the flag that says so.
 */
const VERBATIM_BOUND: readonly string[] = catalogue.credits.filter((c) => c.verbatim).map((c) => c.id);

/** Every way an example breaks the verbatim rule, by key and language. Empty when none does. */
function verbatimViolations(examples: readonly LiveExample[]): string[] {
  const out: string[] = [];
  for (const e of examples.filter(isRecorded)) {
    const bound = e.credits.filter((id) => VERBATIM_BOUND.includes(id));
    if (bound.length === 0) continue;
    const v = e.verbatim?.trim() ?? "";
    if (v === "") {
      out.push(`${e.key}: credits ${bound.join(", ")} but carries no verbatim message`);
      continue;
    }
    for (const lang of LIVE_LANGS) {
      const a = t(lang, `connectPage.live.${e.key}.a`, { ...e.values, ...namesOf(e) });
      if (!a.includes(v)) out.push(`${e.key} (${lang}): the answer is not the publisher's message, verbatim`);
    }
  }
  return out;
}

describe("a source whose terms bind the message text is quoted verbatim or not at all (#454 C1)", () => {
  it("the catalogue names the bound sources, and Baden-Württemberg is one", () => {
    expect(VERBATIM_BOUND).toContain("mobilithek_traffic_bw");
  });

  it("no example on the page breaks the rule", () => {
    expect(verbatimViolations(LIVE_EXAMPLES)).toEqual([]);
  });

  it("refuses the example that was there: the A6 jam, reworded, and the same with a verbatim text the answers do not carry", () => {
    // MUTANTS, run inline so the guard is proved on every run: the shape of the
    // 2026-10-05 card (a BW credit, the answer reworded in seven languages).
    const motorway = LIVE_EXAMPLES.find((e) => e.key === "motorway")!;
    const reworded: LiveExample = { ...motorway, credits: ["mobilithek_traffic_bw"] };
    expect(verbatimViolations([reworded])).toEqual(["motorway: credits mobilithek_traffic_bw but carries no verbatim message"]);
    const quotedNowhere: LiveExample = {
      ...reworded,
      verbatim: "A6 Mannheim Richtung Heilbronn zwischen Dreieck Hockenheim und Kreuz Walldorf 6 km Stau",
    };
    expect(verbatimViolations([quotedNowhere])).toHaveLength(LIVE_LANGS.length);
  });
});

/**
 * The data steward's conditions on the reworded Kiel card (#473, ruling of 2026-10-06, option (a)): the
 * Landesmeldestelle Schleswig-Holstein's messages are to be shown unabridged, so a summary is allowed only if
 * it carries every content element of the message, says it is a summary, and is withdrawn when the message ends.
 */
describe("the Kiel card: a summary that keeps every element of the message (#473)", () => {
  type Lang = (typeof LIVE_LANGS)[number];
  const kiel = LIVE_EXAMPLES.find((e) => e.key === "kiel")!;
  const vars = { ...kiel.values, ...namesOf(kiel) };
  const card = (lang: Lang): string => `${t(lang, kiel.question, vars)} ${t(lang, "connectPage.live.kiel.a", vars)}`;
  /** Every way the card loses an element of the message, by language. Empty when none does. */
  function missing(read: (lang: Lang) => string): string[] {
    const out: string[] = [];
    for (const lang of LIVE_LANGS) {
      const c = read(lang);
      for (const el of ["Kiel", "19.12.2026"]) {
        if (!c.includes(el)) out.push(`${lang}: ${el}`);
      }
    }
    return out;
  }

  it("names the city and the last day of the closure, in every language (2.6.63: the answer no longer names the street)", () => {
    expect(kiel.values).toMatchObject({ to: "19.12.2026" });
    expect(namesOf(kiel)).toEqual({ city: "Kiel" });
    expect(missing(card)).toEqual([]);
  });

  it("goes red when one language drops the date (mutant, run inline)", () => {
    const dropped = (lang: Lang): string => (lang === "ro" ? card(lang).replace("19.12.2026", "") : card(lang));
    expect(missing(dropped)).toEqual(["ro: 19.12.2026"]);
  });

  it("says, in every language, that it is a summary and the tool shows the message in full — and the note agrees", () => {
    const SUMMARY: Record<Lang, string> = {
      de: "(Beispiel, zusammengefasst; im Werkzeug ungekürzt)",
      en: "(Example, summarised; the tool shows it in full)",
      ru: "(Пример, в кратком изложении; инструмент показывает сообщение полностью)",
      bg: "(Пример, обобщено; инструментът показва съобщението изцяло)",
      uk: "(Приклад, стисло; інструмент показує повідомлення повністю)",
      ro: "(Exemplu, rezumat; instrumentul îl arată integral)",
      tr: "(Örnek, özetlenmiştir; araç bildirimi eksiksiz gösterir)",
      ...webPinned((p) => p.summary),
    };
    for (const lang of LIVE_LANGS) expect(t(lang, "connectPage.live.kiel.a", vars), lang).toContain(SUMMARY[lang]);
    // The note under the card may not claim the CARD is unabridged: it says the card summarises, the tool does not.
    expect(t("de", "connectPage.live.kiel.note")).toContain("Diese Karte fasst eine Meldung zusammen; das Werkzeug zeigt ihre Meldungen ungekürzt");
    expect(t("de", "connectPage.live.kiel.note")).not.toMatch(/ViaFrei zeigt ihre Meldungen ungekürzt/);
    expect(t("en", "connectPage.live.kiel.note")).toContain("This card summarises one message; the tool shows them unabridged");
  });

  it("is withdrawn once the closure has ended: shown up to its stated last day, gone from that instant on", () => {
    // The constant is the example's own last day (the register gives a date, no hour: the card holds to 23:59 that day,
    // CET), so moving one without the other fails here first.
    const [d, m, y] = kiel.values["to"]!.split(".");
    expect(KIEL_CARD_EXPIRES.getTime()).toBe(new Date(`${y}-${m}-${d}T00:00:00+01:00`).getTime());
    expect(CARD_EXPIRES.kiel).toBe(KIEL_CARD_EXPIRES);
    expect(shownAt(KIEL_CARD_EXPIRES, -1)).toContain("kiel");
    expect(shownAt(KIEL_CARD_EXPIRES, 0)).not.toContain("kiel");
  });
});

describe("the Berlin card: a city-street message found by place, confirmed on production v1.8.10 (#474)", () => {
  const card = LIVE_EXAMPLES.find((e) => e.key === "citywork")!;

  it("names the question production was asked, with the answer's own Stand and no recheck flag", () => {
    expect(card.tool).toBe("check_road_status");
    expect(card.recheck).toBeUndefined();
    expect(card.values["asOf"]).toBe("14.12.2026, 11:31");
    // 2.6.63: the answer no longer names the street or its section ("Ort nicht angegeben"), so the card says only that a carriageway is fully closed.
    expect(card.names).toEqual({ city: "Schiffbauerdamm, Berlin" });
    expect(t("de", card.question, { ...card.values, ...namesOf(card) })).toBe("Schiffbauerdamm, Berlin: Ist gerade eine Straße voll gesperrt?");
    // the note promises what v1.8.10 does: by place, nearest first
    expect(t("de", "connectPage.live.citywork.note")).toMatch(/Straßenbehörden und Städte/);
  });

  it("is withdrawn once the works have ended: shown up to their stated end, gone from that instant on", () => {
    const [d, m, y] = card.values["to"]!.split(".");
    // 2.6.63: "bis 22.12.2028, 00:00", winter time (CET)
    expect(CITYWORK_CARD_EXPIRES.getTime()).toBe(new Date(`${y}-${m}-${d}T00:00:00+01:00`).getTime());
    expect(CARD_EXPIRES.citywork).toBe(CITYWORK_CARD_EXPIRES);
    expect(shownAt(CITYWORK_CARD_EXPIRES, -1)).toContain("citywork");
    expect(shownAt(CITYWORK_CARD_EXPIRES, 0)).not.toContain("citywork");
  });
});

describe("the closure card: an A7 closure near Hamburg, re-asked of production on 2026-12-14 (#746)", () => {
  const card = LIVE_EXAMPLES.find((e) => e.key === "closure")!;

  it("names the question production was asked, with the answer's own Stand and no recheck flag", () => {
    expect(card.tool).toBe("check_road_status");
    expect(card.recheck).toBeUndefined();
    expect(card.credits).toEqual(["autobahn", "bast_lcl", "bkg_gvisys", "mobilithek_ald_14d", "mobilithek_bab_messages", "mobilithek_roadworks_akd", "mobilithek_roadworks_bast", "mobilithek_roadworks_bayern"]);
    // re-asked 2026-12-14: the answer lists the Altonatunnel works between HH-Volkspark and HH-Othmarschen, no ramp, no Bahrenfeld and no end
    expect(card.values).toEqual({ asOf: "14.12.2026, 11:39" });
    expect(card.names).toEqual({ a: "HH-Volkspark", b: "HH-Othmarschen" });
    const vars = { ...card.values, ...namesOf(card) };
    expect(t("de", card.question, vars)).toBe("Ist auf der A7 bei Hamburg gerade etwas gesperrt?");
    expect(t("de", "connectPage.live.closure.a", vars)).toBe(
      "Ja: die Autobahn GmbH meldet eine Sperrung auf dem Abschnitt zwischen den Anschlussstellen HH-Volkspark und HH-Othmarschen, wo die A7 ausgebaut wird; ein Ende nennt die Meldung nicht.",
    );
  });

  it("says no more than the answer did, and every figure in every language", () => {
    const vars = { ...card.values, ...namesOf(card) };
    for (const lang of LIVE_LANGS) {
      const a = t(lang, "connectPage.live.closure.a", vars);
      for (const el of ["HH-Volkspark", "HH-Othmarschen", "Autobahn GmbH"]) expect(a, `${lang}: ${el}`).toContain(el);
      // the A1 card this replaced said "full closure" and "structural work"; the A7 answer says neither
      expect(t(lang, card.question, vars), lang).toContain("A7");
    }
    expect(t("de", "connectPage.live.closure.a", vars)).not.toMatch(/Vollsperrung|Bauwerk/);
    for (const lang of LIVE_LANGS) expect(t(lang, "connectPage.live.closure.a", vars), lang).not.toContain("Bahrenfeld");
    expect(t("de", "connectPage.live.closure.a", vars)).not.toMatch(/Rampe/);
    expect(t("en", "connectPage.live.closure.a", vars)).not.toMatch(/ramp/);
    expect(t("en", "connectPage.live.closure.a", vars)).not.toMatch(/full closure|structural/);
  });

  it("states no end, so it carries no expiry and claims none in any language (the answer names none since 2026-12-14)", () => {
    expect(CARD_EXPIRES.closure).toBeUndefined();
    expect(card.values["until"]).toBeUndefined();
    expect(shownAt(new Date("2027-10-31T05:00:00+01:00"), 0)).toContain("closure");
    for (const lang of LIVE_LANGS) expect(t(lang, "connectPage.live.closure.a", { ...card.values, ...namesOf(card) }), lang).not.toMatch(/\d\d\.\d\d\.\d{4}/);
  });
});

/**
 * #746 (owner 2026-10-15: "restore every removed example"): the connect page renders EVERY card. The rotation that
 * kept 25 under the 100 KB budget is gone with the cap, because the page limit is 500 KB since #742
 * (`scripts/budget.ts`), and the cards that had moved off are back.
 */
describe("the connect page renders every card, no cap and no rotation (#746)", () => {
  const connect = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "src", "layouts", "ConnectPage.astro"), "utf8");
  const liveCard = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "src", "components", "LiveCard.astro"), "utf8");

  it("renders the whole list through the one card component — every card but a retired fuel example (Verdict 2)", () => {
    // #1179 under FS-2026-11-06: the open cards and the folded ones are one split of the whole list (`splitFold`)
    expect(connect).toContain("const cards = splitFold(liveCards, EXAMPLES_OPEN, (e) => e.credits);");
    expect(connect).toContain('cards.open.map((e) => <LiveCard lang={lang} e={e} source="connect" />)');
    expect(connect).toContain('cards.folded.map((e) => <LiveCard lang={lang} e={e} source="connect" />)');
    expect(connect).not.toMatch(/connectCards|CONNECT_CARD_CAP/);
    expect(CONNECT_EXAMPLES.map((e) => e.key)).toEqual(LIVE_EXAMPLES.map((e) => e.key).filter((k) => k !== "fuelland"));
  });

  it("the seven cards that had rotated off are back", () => {
    const keys = new Set<string>(LIVE_EXAMPLES.map((e) => e.key));
    for (const k of ["charger", "carpark", "lorry", "roadworks", "train", "fuelroad", "fuelland"]) expect(keys.has(k), k).toBe(true);
  });

  it("keeps at least one card per domain: transit, parking, charging, fuel and roads", () => {
    const domains = new Set(LIVE_EXAMPLES.map((e) => e.domain));
    for (const d of DOMAINS) expect(domains.has(d), d).toBe(true);
  });

  it("prints the ODbL § 4.6 offer under the Trucklounge card, and under no card for an address lookup alone (data-steward C2)", () => {
    expect(liveCard).toContain("offerHtml(lang, e.credits.filter((id) => ODBL_DATABASES[id] !== undefined))");
    const lorry = LIVE_EXAMPLES.find((e) => e.key === "lorry")!;
    expect(lorry.credits).toEqual(expect.arrayContaining(["mobilithek_park_trucklounge", "mobilithek_park_trucklounge_occ"]));
    expect(lorry.name).toBe("Trucklounge Ecopark");
  });
});

/**
 * The data steward's rulings on #487 (the KVB lift feed) and #486 (the bike card): the transport company's short mark
 * appears in no human-readable text of these cards, in any language — the publisher is named in full,
 * "Kölner Verkehrs-Betriebe AG", the mode is "Stadtbahn" — and the publisher's no-warranty sentence is said in every
 * language. The bike card is Kiel's (Donkey Republic), so the bike system's Köln name never reaches the page.
 */
describe("the v1.8.16 cards: the Stadtbahn lifts (#487) and the shared bikes (#486)", () => {
  type Lang = (typeof LIVE_LANGS)[number];
  const card = (k: string): RecordedExample => RECORDED.find((e) => e.key === k)!;
  const PARTS = ["title", "q", "a", "note"] as const;
  /** Every human-readable text a card puts on the page in `lang`: its deck strings with names filled, its names, its credit lines. */
  const texts = (e: RecordedExample, lang: Lang): string[] => [
    ...PARTS.map((p) => t(lang, `connectPage.live.${e.key}.${p}`, { ...e.values, ...namesOf(e) })),
    ...Object.values(namesOf(e)),
    ...e.credits.flatMap((id) => {
      const c = catalogue.credits.find((x) => x.id === id)!;
      return [c.text, c.condition ?? ""];
    }),
  ];
  /** Every text of a card that carries the short mark, by language. Empty when none does. */
  const marks = (e: RecordedExample): string[] => LIVE_LANGS.flatMap((lang) => texts(e, lang).filter((s) => /kvb/i.test(s)).map((s) => `${lang}: ${s}`));
  const answer = (e: RecordedExample, lang: Lang): string => t(lang, `connectPage.live.${e.key}.a`, { ...e.values, ...namesOf(e) });
  it("the escalator card (key stadtbahn, kept by the ledger) is production's answer for a station of the Bahn's own data, credited as answered (2.6.63)", () => {
    const e = card("stadtbahn");
    expect(e.tool).toBe("check_station_facilities");
    expect([...e.credits].sort()).toEqual(["db_fasta", "delfi_static"]);
    expect(namesOf(e)).toEqual({ station: "Frankfurt (Main) Hbf" });
    // 11 of 42 out, among them 2 in Wartung and 4 im Umbau, as production counted them (re-asked 2026-12-14)
    expect(e.values).toEqual({ out: "11", total: "42", maint: "2", rebuild: "4", asOf: "14.12.2026, 11:49" });
    expect(e.recheck).toBeUndefined();
    expect(Number(e.values["maint"]) + Number(e.values["rebuild"])).toBeLessThanOrEqual(Number(e.values["out"]));
    expect(answer(e, "de")).toBe(
      "11 von 42 gemeldeten Anlagen sind außer Betrieb, darunter 2 in Wartung und 4 im Umbau. Gezählt sind die Anlagen, die die Bahn für den Bahnhof meldet; Anlagen städtischer Verkehrsbetriebe fehlen.",
    );
    expect(marks(e)).toEqual([]);
  });

  it("the bike card is Kiel's, from Donkey Republic, credited exactly as answered — no mark and no city of the Köln company", () => {
    const e = card("bikes");
    expect(e.tool).toBe("find_sharing");
    expect([...e.credits].sort()).toEqual(["db_stada", "gbfs_donkey"]);
    expect(namesOf(e)).toEqual({ station: "Kiel Hbf", dock: "Hauptbahnhof", operator: "Donkey Republic" });
    expect(e.values).toEqual({ free: "12", docks: "8", radius: "1", asOf: "14.12.2026, 11:50" });
    expect(marks(e)).toEqual([]);
    for (const lang of LIVE_LANGS) for (const s of texts(e, lang)) expect(s, lang).not.toMatch(/K(ö|oe)ln|Cologne|Кельн|Кёльн|Кьолн/u);
    expect(answer(e, "de")).toBe(
      "Station Hauptbahnhof von Donkey Republic: 12 Räder frei – und 8 Stationen im Umkreis von 1 km, jede mit ihrem Bestand.",
    );
  });
});

describe("the fuel reasons say why one asks, never a statistic (data-steward Verdict 2, conditions 3 and 4)", () => {
  /** A digit followed by a cent word, in each of the seven languages' spellings. */
  const CENT_FIGURE = /\d\s*(?:cent|ct\b|цент|сент|sent|cenț|cenţ)/iu;
  const reasons = (lang: (typeof LIVE_LANGS)[number]): [string, string][] => [
    ...FUEL_ASKS.map((a): [string, string] => [`day.fuelAsks.${a.key}.why`, t(lang, `day.fuelAsks.${a.key}.why`)]),
  ];

  it("no fuel reason or card note carries a figure in cents, in any language", () => {
    for (const lang of LIVE_LANGS) for (const [k, s] of reasons(lang)) expect(s, `${lang} ${k}`).not.toMatch(CENT_FIGURE);
  });

  it("the check can say no: the 2.1.24 Görlitz reason, and each language's spelling (mutants, run inline)", () => {
    for (const s of ["lagen 7 Cent je Liter auseinander", "were 7 cents a litre apart", "разошлись на 7 центов", "с 7 цента", "на 7 центів", "au fost 7 cenți", "7 sent fark", "10 ct"]) expect(s).toMatch(CENT_FIGURE);
  });

  /** The capitalised words of a request (the city, the fuel; a Turkish case ending cut at its apostrophe), minus the question word
   * opening it: a reason naming one tells the request's story. */
  const named = (q: string): string[] =>
    q.split(/[\s,?.!:;«»„“”"'’]+/u).filter((w, i) => /^\p{Lu}/u.test(w) && w !== "ViaFrei" && (i > 0 || w.length > 4 || /\d/u.test(w)));
  const tellsStory = (q: string, why: string): string[] => named(q).filter((w) => why.includes(w));

  it("a fuel reason is a general statement: it names neither the request's city nor its fuel, in any language (review 2026-12-02)", () => {
    // a reason telling what ViaFrei once answered for this city could be contradicted by the live answer beside it
    for (const lang of LIVE_LANGS)
      for (const a of FUEL_ASKS) {
        const q = t(lang, `day.fuelAsks.${a.key}.q`);
        expect(named(q).length, `${lang} ${a.key}: the request names something`).toBeGreaterThan(0);
        expect(tellsStory(q, t(lang, `day.fuelAsks.${a.key}.why`)), `${lang} ${a.key}`).toEqual([]);
      }
  });

  it("the check can say no: the reason the review refused, naming Munich, is caught (mutant, run inline)", () => {
    const q = "Wo ist Super E10 in München gerade am günstigsten?";
    expect(tellsStory(q, "Ein Preis kann vom Vorabend sein: Für München hatte ViaFrei an diesem Nachmittag keinen neuen Preis.")).toEqual(["München"]);
  });

  it("no fuel answer names a second station: the answer as the tool gave it, one station each", () => {
    // the answers are live (owner 2026-12-02): the request keeps no recorded name; the live answer names one station
    for (const a of FUEL_ASKS) expect(Object.keys(a.answer), a.key).toEqual(["credits"]);
    // and no copy keeps a placeholder for a second station or a computed figure, in any language
    for (const lang of LIVE_LANGS)
      for (const a of FUEL_ASKS) {
        const copy = ["why", "a"].map((f) => deck(lang)[`day.fuelAsks.${a.key}.${f}`] ?? "").join(" ");
        expect(copy.match(/\{(?:station2|address2|euro2|cent2|c|same)\}/g) ?? [], `${lang} ${a.key}`).toEqual([]);
      }
  });
});


describe("#473: an ended card is withdrawn by the clock, never left saying the past is now", () => {
  it("before any stated end every card is shown; past the last one only the cards without an end", () => {
    const ends = Object.values(CARD_EXPIRES).map((d) => d.getTime());
    // kiel and citywork; the closure card states no end since its 2026-12-14 answer
    expect(Object.keys(CARD_EXPIRES).sort()).toEqual(["citywork", "kiel"]);
    expect(connectExamples(new Date(Math.min(...ends) - 1)).map((e) => e.key)).toEqual(CONNECT_EXAMPLES.map((e) => e.key));
    const after = connectExamples(new Date(Math.max(...ends)));
    expect(after.map((e) => e.key)).toEqual(CONNECT_EXAMPLES.filter((e) => CARD_EXPIRES[e.key] === undefined).map((e) => e.key));
  });

  it("every card with an end is a card of the file", () => {
    for (const k of Object.keys(CARD_EXPIRES)) expect(LIVE_EXAMPLES.map((e) => e.key), k).toContain(k);
  });
});

describe("2.6.19 (#746): a card claims nothing its answer does not say", () => {
  const card = (k: string): LiveExample => LIVE_EXAMPLES.find((e) => e.key === k)!;

  it("the P+R card quotes the VRR block, never a capacity of the share-alike P+R NRW block, and still credits that block with its licence", () => {
    const e = card("parkride");
    expect(namesOf(e)).toEqual({ p1: "Dortmund Hbf", p2: "Dortmund Hafen" });
    const vars = { ...e.values, ...namesOf(e) };
    expect(t("de", "connectPage.live.parkride.a", vars)).toBe("Dortmund Hbf, 0,9 km entfernt, und Dortmund Hafen, 1,7 km – für beide sind keine Belegungsdaten veröffentlicht.");
    expect(t("en", "connectPage.live.parkride.a", vars)).toContain("1.7 km");
    for (const lang of LIVE_LANGS) expect(t(lang, "connectPage.live.parkride.a", vars), lang).not.toMatch(/430|190|P&R/);
    expect(e.credits).toContain("mobilithek_park_nrw_pr");
    expect(catalogue.credits.find((c) => c.id === "mobilithek_park_nrw_pr")?.licence?.name).toBe("CC BY-SA");
  });

  it("the commute moment states the board's planned order only: the on-time train is no longer said to leave after the late one", () => {
    expect(deck("de")["day.moments.commute.a2"]).not.toMatch(/danach/);
    expect(deck("en")["day.moments.commute.a2"]).not.toMatch(/\bthen\b/);
  });

  it("the Köln car park card is the Altstadt-Nord/Hbf's current report: 200 of 550 and 19 more car parks, credited as answered", () => {
    const e = card("carpark");
    expect(e.name).toBe("Altstadt-Nord/Hbf");
    expect([...e.credits]).toEqual(["osm", "mobilithek_park_koeln_dyn", "mobilithek_park_koeln_static", "mobilithek_park_nrw_parken", "db_stada"]);
    // 2.6.63: the answer carries a current Stand (12:04) for the row, so the card says "frei", as the Münster card does
    expect(e.values).toEqual({ free: "200", total: "550", more: "19", asOf: "14.12.2026, 11:43" });
    const vars = { ...e.values, ...namesOf(e) };
    expect(t("de", "connectPage.live.carpark.a", vars)).toBe("200 von 550 Plätzen frei – dazu 19 weitere Parkhäuser in der Nähe, jedes mit seiner Belegung.");
    expect(t("en", "connectPage.live.carpark.a", vars)).toBe("200 of 550 spaces free, plus 19 more car parks nearby, each with its own count.");
  });

  it("the Essen P+R moment quotes the VRR block and says what its rows say: no occupancy data published", () => {
    const m = MOMENTS.find((x) => x.key === "parking")!;
    const a = m.answers[2]!;
    expect(a.names).toEqual({ p1: "Essen West S", p2: "Essen Frohnhausen S" });
    expect(a.credits[0]).toBe("vrr_park_ride");
    const vars = { ...a.values, ...a.names };
    expect(t("de", "day.moments.parking.a3", vars)).toBe("Essen West S, 2,5 km entfernt, und Essen Frohnhausen S, 3,5 km; für beide sind keine Belegungsdaten veröffentlicht.");
    expect(t("en", "day.moments.parking.a3", vars)).toBe("Essen West S, 2.5 km away, and Essen Frohnhausen S, 3.5 km; no occupancy data is published for either.");
    for (const lang of LIVE_LANGS) expect(t(lang, "day.moments.parking.a3", vars), lang).not.toMatch(/übernimmt|take the occupancy/);
  });

  it("the commute moment says the timetable's order and the Leipzig reason ranks only the stations named", () => {
    expect(deck("de")["day.moments.commute.a2"]).toMatch(/^Laut Plan zuerst /);
    expect(deck("en")["day.moments.commute.a2"]).toMatch(/^First by the timetable is /);
    // the fuel asks are answered live here (owner 2026-12-02): the reason says how the answer ranks, never a recorded price's age
    expect(deck("de")["day.fuelAsks.leipzig.why"]).toContain("nicht immer die günstigste");
    expect(deck("de")["day.fuelAsks.leipzig.why"]).not.toContain("in Leipzig");
    expect(deck("en")["day.fuelAsks.leipzig.why"]).not.toContain("in Leipzig");
  });

  it("the A7 card's note names every source its count joins: the BASt and the Autobahn GmbH, in every language", () => {
    expect(card("tomorrow").credits).toEqual(expect.arrayContaining(["mobilithek_roadworks_bast", "mobilithek_ald_14d", "mobilithek_roadworks_akd"]));
    for (const lang of LIVE_LANGS) expect(t(lang, "connectPage.live.tomorrow.note"), lang).toContain("Autobahn GmbH");
    expect(t("de", "connectPage.live.tomorrow.note")).toContain("Bundesanstalt für Straßenwesen");
  });
});
