/**
 * #449, the owner's rule (2026-10-05): every translated page speaks only its
 * own language. Renders the home, /connect, /developers and /business in
 * every live language but German — and the 404 page — against the BUILT shell and the API stand-in (`api-stand-in.ts`: the contract mock's answers over HTTP), and
 * judges each page with `language-purity.ts`.
 *
 * Measured against production before the fix (2026-10-05, v1.7.4): 152
 * findings over the 24 pages — the connect questions in German and English,
 * the publishers' German free text in the reports tile, "Hbf" and German
 * place names in the example questions, "(Impressum)" in every footer.
 */
import type { ChildProcess } from "node:child_process";
import { chromium, type Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { shortSource } from "@viafrei/design";
import catalogue from "../src/generated/catalogue.json" with { type: "json" };
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { tt } from "../src/home/copy.js";
import { LIVE_LANGS, pathFor, type PageId } from "../src/site/pages.js";
import { NEWS_ENTRIES } from "../src/news/entries.js";
import { listedSources, refreshSourceList, sourceCredits, type ListedSource } from "../src/site/source-list.js";
import { placePath } from "../src/site/places.js";
import { motorwayPath } from "../src/site/motorways.js";
import { MOTORWAY_ENDS } from "../src/blocks/motorway-ends.js";
import { stationPath } from "../src/site/stations.js";
import { COLLECT_JS, LATIN_COMMON, LATIN_PHRASES, PUBLISHERS, judge, type PageText } from "./language-purity.js";
import { startApiStandIn } from "./api-stand-in.js";
import { startShell } from "./server.js";
import { startMcpStub } from "../test/mcp-stub.js";
import { readFileSync } from "node:fs";
import { appReference, type AppAny } from "../test/app-reference.js";
const { DWD_LEVEL_NAMES, DWD_ROAD_SUMMARY_LINE, DWD_SUMMARY_LINE, DWD_TRANSLATED_LINE } = await appReference(import.meta.url, "@viafrei/digest");
const { LICENCE_CATALOGUE, MTSK_CONSUMER_NOTE, POI_NEEDS, conditionAsRegistered } = await appReference(import.meta.url, "@viafrei/ingest");
const { ATTRIBUTION } = await appReference(import.meta.url, "@viafrei/ingest");

/** The stand-in's own credit texts: viafrei-api's synthetic example lines ("Synthetic data from family alpha, …"). */
const STAND_IN_ATTRIBUTIONS: readonly string[] = [
  ...new Set(["api-openapi.json", "api-unrecorded.json"].flatMap((f) => readFileSync(new URL(`../test/fixtures/${f}`, import.meta.url), "utf8").match(/Synthetic data from family [^"]*/gu) ?? [])),
];

const PORT = 8806;
const PAGES: readonly PageId[] = ["start", "connect", "developers", "business", "fuel", "news", "motorways", "404"];
const LORRY = BLOCKS_COPY.de.place.lorry;
const VERBATIM: readonly string[] = [
  MTSK_CONSUMER_NOTE,
  // as the register writes it: `judge` reads {Jahr} (#804) as the year the line's answer was read in
  ...Object.values(ATTRIBUTION as Record<string, AppAny>).map((r) => String(r.text)),
  // A publisher's condition of use, printed German under its credit (#454, the RVWD line).
  // A dated condition (the VMZ Bremen lines, #641) is printed on a register page with its date named, never as {date}.
  ...Object.values(ATTRIBUTION as Record<string, AppAny>).flatMap((r) => (r.conditionNote === undefined ? [] : [conditionAsRegistered(r.conditionNote.de, "de")])),
  // ... and its English form, which the register fixes as well and the API prints on a page it has no words of its own for
  ...Object.values(ATTRIBUTION as Record<string, AppAny>).flatMap((r) => (r.conditionNote?.en === undefined ? [] : [conditionAsRegistered(r.conditionNote.en, "en")])),
  ...Object.values(LICENCE_CATALOGUE as Record<string, AppAny>).map((r) => String(r.attribution ?? "")),
  // What the site says of a source in its own words: its German text stands beside every translation of it (`ownNoteHtml`).
  ...[LORRY.notice, LORRY.hbCondition.replace(/ \([^()]*\{date\}[^()]*\)/u, ""), LORRY.banNote, LORRY.heavyTransportNote, BLOCKS_COPY.de.mw.lorry.note, BLOCKS_COPY.de.state.akd.note, tt("de", "tile.lifts.noWarranty")],
  // the city of Hamburg's own words on its car parks, quoted in German in every language
  "Diese Echtzeitdaten sind ungeprüft.",
  // The weather card's credit for a summarised DWD warning: German on every card, as the DWD's own words are (#564).
  DWD_SUMMARY_LINE,
  // #1085: the place Ampel credits a slipperiness reason with the road-weather summary line, as the motorway Ampel does
  DWD_ROAD_SUMMARY_LINE,
  // A warning shown in the German original beside OUR template translation is credited in the DWD's German form for
  // altered data (#937, steward 2026-10-23); the DWD's own English keeps the Quellenvermerk.
  DWD_TRANSLATED_LINE,
  // #716 (steward M25/M26): a motorway page names a DWD warning's level by the DWD's own German Warnstufe name, with our gloss beside it.
  ...DWD_LEVEL_NAMES,
  // The API stand-in answers with viafrei-api's own example attributions (its public document's synthetic lines), which
  // stand where production prints the register's German line in the same `lang="de"` credit: fixture text, not copy.
  ...STAND_IN_ATTRIBUTIONS,
];
/**
 * The words the API states of the listed sources, which the source list prints as they are (names, licences, changes,
 * notes, the German conditions): licence text on the connect page alone. Any other German there is still a finding.
 */
const STATED: string[] = [];
/** The credits of the news entries as the list states them: a source the image's copy does not hold is known from the list alone. */
const NEWS_CREDITS: string[] = [];
/** What one page alone may print besides. */
const OWN_LINES: Partial<Record<PageId, readonly string[]>> = { connect: STATED, news: NEWS_CREDITS };
const statedOf = (s: ListedSource): readonly string[] => {
  const f = s.facts;
  const line = s.credit.text;
  if (f === null) return [line];
  const licence = f.licence.kind === "own" ? [] : [f.licence.name];
  return [line, ...licence, f.publisherName, f.sourceName, f.databaseName, f.changes, f.summary, ...f.parts, ...f.notes.de, ...f.notes.en, ...f.conditions.filter((c) => c.kind !== "share_alike" || c.lang === "de").map((c) => c.text)].filter((x) => x !== null);
};
const USED = new Set<string>();
let browser: Browser;
let shell: ChildProcess;
let api: Awaited<ReturnType<typeof startApiStandIn>>;
// the example answers the pages print, from the loopback MCP stub (never the public server)
let asks: Awaited<ReturnType<typeof startMcpStub>>;

beforeAll(async () => {
  api = await startApiStandIn();
  expect(await refreshSourceList({ baseUrl: api.url }), "the stand-in's source list").toBe(true);
  STATED.push(...listedSources().flatMap(statedOf));
  const credited = new Set(NEWS_ENTRIES.flatMap((e) => e.credits));
  NEWS_CREDITS.push(...sourceCredits().filter((c) => credited.has(c.id)).map((c) => c.text));
  asks = await startMcpStub();
  shell = await startShell(PORT, { VIAFREI_API_URL: api.url, WEB_MCP_URL: asks.url, IMPRESSUM_NAME: "Site Probe", IMPRESSUM_STREET: "Probeweg 3", IMPRESSUM_CITY: "00000 Probe", IMPRESSUM_EMAIL: "site@example.invalid" });
  browser = await chromium.launch();
});

afterAll(async () => {
  await browser?.close();
  shell?.kill();
  await api?.close();
  await asks?.close();
});

describe("translated pages speak only their own language (#449)", () => {
  const langs = LIVE_LANGS.filter((l) => l !== "de");
  it("covers every translated language — not nothing", () => {
    expect(langs.length).toBeGreaterThanOrEqual(6);
  });
  for (const lang of langs) {
    for (const id of PAGES) {
      const path = pathFor(id, lang);
      it(`${path}`, async () => {
        const page = await browser.newPage();
        try {
          await page.goto(`http://127.0.0.1:${PORT}${path}`, { waitUntil: "load" });
          const text: PageText = await page.evaluate(COLLECT_JS);
          // the check read the page: a page whose text it could not reach would pass on nothing
          expect(text.texts.length, path).toBeGreaterThan(20);
          if (id === "start") expect(text.otherLang.filter((x) => x.lang === "de").length, `${path}: the tiles' credit lines were read`).toBeGreaterThan(3);
          const findings = judge(lang, text, [...VERBATIM, ...(OWN_LINES[id] ?? [])], USED, PUBLISHERS);
          expect(findings.map((f) => `${f.why} @ ${f.where}: ${f.text}`), path).toEqual([]);
        } finally {
          await page.close();
        }
      });
    }
    // A place page (#564, #693) is judged WHOLE: its cards, its lead and its menus. The
    // town is the gazetteer's German proper name, printed as such and marked
    // translate="no" in the heading and the lead (a named place, not German words).
    // The <title> and the meta description cannot carry a mark, so they are left out.
    // #715: the A7's page — its junctions are German proper names, marked translate="no" by the digest.
    const a7 = motorwayPath(lang, "A7");
    it(`${a7}`, async () => {
      const page = await browser.newPage();
      try {
        await page.goto(`http://127.0.0.1:${PORT}${a7}`, { waitUntil: "load" });
        expect(await page.locator("#motorway .motorway__ask").count(), a7).toBe(1);
        // the road's two ends (`MOTORWAY_ENDS`) are German proper names, which a <title> and a meta description cannot
        // mark: exactly that pair is taken out of the two, the rest of both is judged
        const ends = (MOTORWAY_ENDS["A7"] ?? []).join(" – ");
        expect(ends).not.toBe("");
        const without = await page.evaluate((pair) => {
          const meta = document.querySelector('meta[name="description"]');
          const both = [document.title, meta?.getAttribute("content") ?? ""];
          document.title = document.title.replace(pair, "");
          meta?.setAttribute("content", (both[1] ?? "").replace(pair, ""));
          return both.filter((x) => x.includes(pair)).length;
        }, ends);
        expect(without, `${a7}: the ends stand in the title or in the description, once`).toBe(1);
        const text: PageText = await page.evaluate(COLLECT_JS);
        expect(text.texts.length, a7).toBeGreaterThan(20);
        const findings = judge(lang, text, VERBATIM, USED, PUBLISHERS);
        expect(findings.map((f) => `${f.why} @ ${f.where}: ${f.text}`), a7).toEqual([]);
      } finally {
        await page.close();
      }
    });
    const place = placePath(lang, "koeln");
    it(`${place}`, async () => {
      const page = await browser.newPage();
      try {
        await page.goto(`http://127.0.0.1:${PORT}${place}`, { waitUntil: "load" });
        // #693's two cards: the stations, and the nearby places — since #1117 one card per everyday need
        expect(await page.locator("#pcard-stations").count(), `${place}: the #693 stations card is on the page`).toBe(1);
        expect(await page.locator(POI_NEEDS.map((n) => `#pcard-${n}`).join(", ")).count(), `${place}: #1117's need cards are on the page`).toBeGreaterThanOrEqual(1);
        await page.evaluate(() => {
          document.title = "";
          document.querySelector('meta[name="description"]')?.remove();
        });
        const text: PageText = await page.evaluate(COLLECT_JS);
        expect(text.texts.length, place).toBeGreaterThan(20);
        const findings = judge(lang, text, VERBATIM, USED, PUBLISHERS);
        expect(findings.map((f) => `${f.why} @ ${f.where}: ${f.text}`), place).toEqual([]);
      } finally {
        await page.close();
      }
    });
    // #1042: a DB station page judged WHOLE — its head, its live cards (the board, the lifts, the platforms, the
    // alerts) and the cards of its position. The station's and the board's places are German proper names, marked
    // translate="no" by the digest; the <title> and the meta description cannot carry a mark, so they are left out.
    const station = stationPath(lang, "koeln-hbf");
    it(`${station}`, async () => {
      const page = await browser.newPage();
      try {
        await page.goto(`http://127.0.0.1:${PORT}${station}`, { waitUntil: "load" });
        expect(await page.locator("#station-live #pcard-station-board").count(), `${station}: the live part is on the page`).toBe(1);
        await page.evaluate(() => {
          document.title = "";
          document.querySelector('meta[name="description"]')?.remove();
        });
        const text: PageText = await page.evaluate(COLLECT_JS);
        expect(text.texts.length, station).toBeGreaterThan(20);
        const findings = judge(lang, text, VERBATIM, USED, PUBLISHERS);
        expect(findings.map((f) => `${f.why} @ ${f.where}: ${f.text}`), station).toEqual([]);
      } finally {
        await page.close();
      }
    });
  }
  // runs after every page above (one file, in order): an allow-list entry no page needs is a hole, not a convenience
  it("every Latin allow-list entry was needed by at least one checked page", () => {
    expect([...LATIN_COMMON, ...LATIN_PHRASES].filter((w) => !USED.has(w))).toEqual([]);
  });
});

describe("the check itself can say NO", () => {
  type Extra = { readonly names?: readonly string[]; readonly otherLang?: readonly { lang: string; text: string }[] };
  const on = (lang: string, texts: readonly string[], extra: Extra = {}): string[] =>
    judge(lang, { pageLang: lang, texts: texts.map((text) => ({ where: "p", text })), names: extra.names ?? [], otherLang: extra.otherLang ?? [] }, VERBATIM, undefined, PUBLISHERS).map((f) => f.why);

  it("flags German words, letters and quotation marks on a translated page", () => {
    expect(on("ru", ["Wann fährt der nächste Zug?"]).length).toBeGreaterThan(0);
    expect(on("en", ["at AS Herbolzheim (aus Richtung Riegel)"]).length).toBeGreaterThan(0);
    expect(on("uk", ["Запитайте: „Чи вільна A8?“"])).toContain("the German quotation mark „");
    expect(on("tr", ["Straße"]).length).toBeGreaterThan(0);
  });
  it("a multiplication sign is no Latin word, a Latin word beside it still is", () => {
    expect(on("ru", ["3 × Зарядка, 1 × Парковка."])).toEqual([]);
    expect(on("ru", ["3 × Laden"])).toEqual(['the Latin-script word "Laden"']);
  });
  it("flags a German place left in Latin script on a Cyrillic page (#449 S2)", () => {
    expect(on("ru", ["Автобусы и поезда в Hamburg"])).toEqual(['the Latin-script word "Hamburg"']);
    expect(on("ru", ["Где парковка в Köln?"])).toContain('the Latin-script word "Köln"');
  });
  it("keeps NAMES per language: Köln is Romanian and Turkish, not English", () => {
    expect(on("ro", ["E liberă A8 spre München?"])).toEqual([]);
    expect(on("tr", ["Köln Ana Garı'ndaki asansör çalışıyor mu?"])).toEqual([]);
    expect(on("en", ["Where is a car park in Köln?"])).toContain("a German letter");
  });
  it("checks a name for German road words and junction abbreviations", () => {
    expect(on("ru", [], { names: ["Vollsperrung"] }).length).toBe(1);
    expect(on("ru", [], { names: ["AS Hagen-West"] }).length).toBe(1);
    expect(on("ru", [], { names: ["Parkplatz Hösel"] }).length).toBe(1);
    expect(on("ru", [], { names: ["Hagen-West", "Elbtunnel (Nordportal)"] })).toEqual([]);
    // #1051: a publisher's name as its register line writes it is accepted; the same word in an invented name is not
    expect(VERBATIM.some((v) => v.includes("Freie und Hansestadt Hamburg"))).toBe(true);
    expect(on("ru", [], { names: ["Freie und Hansestadt Hamburg"] })).toEqual([]);
    expect(on("ru", [], { names: ["Musterstadt und Umgebung"] }).length).toBe(1);
  });
  it("flags an element in another language, and German-marked text that is not licence text", () => {
    expect(on("ru", [], { otherLang: [{ lang: "en", text: "No fares, tickets or booking of any kind." }] })).toEqual(['an element in "en" on a "ru" page']);
    expect(on("en", [], { otherLang: [{ lang: "de", text: "Vollsperrung nach Unfall" }] })).toEqual(["German-marked text that is not licence text"]);
  });
  it("accepts a register publisher's short name marked German (#746), and nothing more around it", () => {
    const delfi = catalogue.credits.find((c) => c.id === "delfi_rt_tu")!;
    const name = shortSource(delfi.text);
    expect(PUBLISHERS.has(name)).toBe(true);
    expect(on("en", [], { otherLang: [{ lang: "de", text: name }] })).toEqual([]);
    expect(on("en", [], { otherLang: [{ lang: "de", text: ` ${name} ` }] })).toEqual([]);
    // the short credit of a source named again (`shortCredit`): the name and the licence, and nothing else after it
    expect(on("en", [], { otherLang: [{ lang: "de", text: `${name}, ODbL` }] })).toEqual([]);
    expect(on("en", [], { otherLang: [{ lang: "de", text: `${name}, Vollsperrung` }] })).toEqual(["German-marked text that is not licence text"]);
    // two names of one database before its licence's label, in either order; without the label, or with a word that is no
    // name in it, it is no credit
    const german = ["German-marked text that is not licence text"];
    for (const text of ["NRW.Mobidrom, © OpenStreetMap (ODbL)", "© OpenStreetMap, NRW.Mobidrom (ODbL)"]) expect(on("ru", [], { otherLang: [{ lang: "de", text }] }), text).toEqual([]);
    for (const text of ["© OpenStreetMap, NRW.Mobidrom", "© OpenStreetMap, Vollsperrung nach Unfall (ODbL)"]) expect(on("ru", [], { otherLang: [{ lang: "de", text }] }), text).toEqual(german);
    // the mutants: an invented German phrase, and a register name with German words beside it, still fail
    expect(on("en", [], { otherLang: [{ lang: "de", text: "Ebenso aus den Quellen oben" }] })).toEqual(["German-marked text that is not licence text"]);
    expect(on("en", [], { otherLang: [{ lang: "de", text: `${name} und Partner` }] })).toEqual(["German-marked text that is not licence text"]);
    expect(on("en", [], { otherLang: [{ lang: "de", text: "Verkehrsverbund Musterstadt" }] })).toEqual(["German-marked text that is not licence text"]);
  });
  it("accepts the language's own words, its quotation marks, allowed Latin words and licence text", () => {
    expect(on("ru", ["Спросите: «Свободна ли A8 в сторону Мюнхена?»"])).toEqual([]);
    expect(on("ru", ["Подключите ViaFrei в Claude: Connectors → Add custom connector, 3 min назад, 150 kW, A8, S1."])).toEqual([]);
    expect(on("bg", ["Попитайте: „Свободна ли е A8?“"])).toEqual([]);
    // a platform's sector range and a pump's pressure are no words of any language
    expect(on("ru", ["Путь 8 D-G (1)"])).toEqual([]);
    expect(on("el", ["700 bar για φορτηγά"])).toEqual([]);
    expect(on("en", [], { otherLang: [{ lang: "de", text: MTSK_CONSUMER_NOTE }] })).toEqual([]);
  });
  it("accepts a condition printed word for word in the page's own language, its German original quoted inside, and nothing around it", () => {
    const said = VERBATIM.find((v) => v.includes("Binding original: „"))!;
    expect(on("en", [said])).toEqual([]);
    expect(on("en", [`${said} Gesperrt und umgeleitet`]).length).toBeGreaterThan(0);
  });
  it("leaves the German page alone", () => {
    expect(on("de", ["Wann fährt der nächste Zug ab Köln Hbf?"])).toEqual([]);
  });
});
