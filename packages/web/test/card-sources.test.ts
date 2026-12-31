/**
 * One closed line of sources per card (owner and data-steward, 2026-12-30): what stands in view beside it by the class of
 * the licence, what stands in it, and that the credits of a card reach it whole, wherever in the card and in whatever
 * pieces they come.
 */
import { readFileSync } from "node:fs";
import { all, first, text, wellFormed } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { cardSourcesRewriter } from "../src/lib/card-sources.js";
import { pageRewriter } from "../src/lib/html-stream.js";
import { creditsIn, fits, madeOf, namesSource, oneOfThem, overviewOf, pageCreditsOf, sourcesLineHtml, withoutCredits } from "../src/lib/sources-line.js";
import { type Attribution, metaOf, type NowMeta } from "../src/shared/answer-meta.js";
import { creditsOf, registerCreditHtml } from "../src/shared/credit-lines.js";
import { inViewOf, shortestOf } from "../src/shared/licence-class.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { textWidth } from "../src/shared/text-width.js";
import { BUILT_CREDITS, licenceNameOf } from "../src/site/source-list.js";
import { creditTextOf } from "../src/site/summary-credit.js";

const source = (family: string, licence: string, line = `Daten: ${family}, ${licence}`, o: Partial<Attribution> = {}): Attribution => ({
  family, domain: "x", publisher: family, text: line, licence, licenceUrl: "https://example.org/licence", shareAlike: false, shareAlikeOffer: null, termsUrl: null, sourceUrl: `https://example.org/${encodeURIComponent(family)}`, ...o,
});
const OSM = source("osm", "ODbL 1.0", "OSM-Standortdaten: © OpenStreetMap-Mitwirkende, ODbL 1.0");
const TOWN = source("Stadt Muster", "CC BY 4.0");
const LAND = source("Land Muster", "GeoNutzV", "Baustellen: © Land Muster 2026 — GeoNutzV, Daten verändert");
const COAST = source("Land Küste", "GeoNutzV", "Baustellen: © Land Küste 2026 — GeoNutzV, Daten verändert");
const DWD = source("dwd", "CC BY 4.0", "Quelle: Deutscher Wetterdienst, CC BY 4.0");
const NEW = source("Kreis Neu", "Musterlizenz 1.0", "Daten: Kreis Neu, 2026");
const NOTED = source("Amt Hinweis", "dl-de/by-2-0");
const ROADWORKS = "Geplante Arbeitsstellen kürzerer Dauer werden kurzfristig geplant und oft geändert; sie ersetzen weder eine Genehmigung für Großraum- und Schwertransporte noch die Wegkontrolle vor Fahrtantritt.";
type Notes = Readonly<Record<string, readonly string[]>>;
const metaWith = (list: readonly Attribution[], notes: Notes = {}, loose: readonly string[] = []): NowMeta =>
  metaOf({ requestId: "r", generatedAt: "2026-12-30T00:00:00Z", language: "de", asOf: null, attribution: list, notes: { condition: [...loose, ...Object.values(notes).flat()], purpose: [] }, notesByFamily: Object.fromEntries(Object.entries(notes).map(([f, condition]) => [f, { condition, purpose: [] }])), warnings: [] }) ?? expect.fail("no meta");
const credits = (list: readonly Attribution[], notes: Notes = {}, loose: readonly string[] = []): string => creditsOf({ lang: "de", meta: metaWith(list, notes, loose) }, list);
const leaves = (html: string, step = html.length): string => {
  const r = cardSourcesRewriter();
  let out = "";
  for (let i = 0; i < html.length; i += step) out += r.piece(html.slice(i, i + step));
  return out + r.rest();
};
const card = (body: string): string => leaves(`<article class="pcard"><h3>Karte</h3>${body}</article>`);
const creditsInLang = (lang: "de" | "ru", list: readonly Attribution[]): string => creditsOf({ lang, meta: metaWith(list) }, list);
const inView = (html: string): string => all(html, ".sources__view").map((x) => text(x)).join(" | ");
const summary = (html: string): string => all(html, "summary").map((x) => text(x)).join(" | ");
const inside = (html: string): readonly string[] => all(first(html, ".sources__list") ?? "", "p").map((x) => text(x));

describe("a card that is one closed fold", () => {
  const FOLD = '<details class="fold"><summary>Zeigen</summary>';
  const tile = (body: string): string => leaves(`<section class="tile">${body}</section>`);
  /** What stands in the card itself, by its tag. */
  const own = (html: string): readonly string[] => (first(html, ".tile")?.children ?? []).flatMap((x) => (typeof x === "string" || !("tag" in x) ? [] : [x.tag]));
  it("shows its fold's line alone: its sources stand at the fold's end, once, also past a list folded in it", () => {
    const html = tile(`${FOLD}<p>1</p><details><summary>mehr</summary>${credits([DWD])}</details><p>2</p>${credits([OSM])}</details>`);
    expect(own(html)).toEqual(["details"]);
    expect(all(html, ".sources__line")).toHaveLength(1);
    expect(inside(html)).toHaveLength(2);
    expect(inView(html)).toBe("© OpenStreetMap · Deutscher Wetterdienst");
    expect(html).toMatch(/<p>2<\/p><footer class="sources__line">.*<\/footer><\/details><\/section>$/u);
    expect(wellFormed(html)).toEqual([]);
  });
  it("so does one with a line break before its fold; a section that is no card, and a hidden part with a fold in it, are none", () => {
    expect(own(tile(`\n${FOLD}<p>1</p>${credits([OSM])}</details>`))).toEqual(["details"]);
    const section = leaves(`<section>${FOLD}<p>1</p>${credits([OSM])}</details></section>`);
    expect(section).toMatch(/<\/details><footer class="sources__line">.*<\/footer><\/section>$/u);
    expect(own(tile(`<section hidden>${FOLD}<p>1</p>${credits([OSM])}</details></section><p>2</p>`))).toEqual(["section", "p", "footer"]);
  });
  it("one that shows anything of its data outside its fold has the line outside too, and so has one whose fold stands open", () => {
    for (const body of [`<p>3 Meldungen</p>${FOLD}<p>1</p>${credits([OSM])}</details>`, `<div><p>3</p></div>${FOLD}<p>1</p>${credits([OSM])}</details>`]) expect(own(tile(body)).slice(-2)).toEqual(["details", "footer"]);
    expect(own(tile(`<details open><summary>Zeigen</summary>${credits([OSM])}</details>`))).toEqual(["details", "footer"]);
  });
  it("what is credited after the fold stands in a line of its own", () => {
    expect(own(tile(`${FOLD}<p>1</p>${credits([OSM])}</details><p>2</p>${credits([DWD])}`))).toEqual(["details", "p", "footer"]);
  });
});

describe("a line beside a page's column", () => {
  it("has the column's width and place, on a dashboard page too", () => {
    const read = (f: string): string => readFileSync(new URL(`../src/styles/site/${f}`, import.meta.url), "utf8");
    const width = /\.wrap \{ (width: [^}]*?;? margin-inline: auto;) \}/u.exec(read("base.css"))?.[1] ?? "no rule";
    expect(read("cards.css")).toContain(`:is(main, section:has(> .wrap)) > .sources__line { ${width} }`);
    expect(read("desktop.css")).toContain(".desk .wrap, .desk section:has(> .wrap) > .sources__line { width: auto; margin-inline: 0; }");
  });
});

/** The closed line on a phone, as the styles lay it out: the names run on in its row. */
/** Two words that fill a row between them: 21 380 thousandths. */
const FULL = "aaaaaaaaaaaaaaaaaaaaaaaaa iiiissssrrrrrr";
describe("on a phone", () => {
  const css = readFileSync(new URL("../src/styles/site/cards.css", import.meta.url), "utf8");
  const phone = /@media screen and \(max-width: 600px\) \{\n( {2}\.sources__line[\s\S]*?)\n\}/u.exec(css)?.[1] ?? "";
  it("the names stand in the row of the closed line and break as words do", () => {
    expect(phone).toMatch(/\.sources__line \{[^}]*display: flow-root/u);
    expect(phone).toMatch(/\.sources:not\(\[open\]\) \{[^}]*float: left/u);
    expect(phone).toMatch(/\.sources__view a \{[^}]*display: inline;/u);
  });
  it("what a label and its names take is told by their letters: two rows hold, a third does not", () => {
    expect(fits("Quellen und Lizenzen", "")).toBe(true);
    expect(fits("Quellen und Lizenzen (14)", "Datenbasis: Deutscher Wetterdienst")).toBe(true);
    expect(fits("Quellen und Lizenzen", "Tankerkönig.de (MTS-K), nur zur Verbraucherinformation")).toBe(true);
    expect(fits("Quellen und Lizenzen (14)", "Tankerkönig.de (MTS-K), nur zur Verbraucherinformation und mehr")).toBe(false);
    // a word is not broken, a label of two rows leaves no room, one of three does not hold
    expect(fits("Quellen und Lizenzen", `${"a".repeat(24)} ${"b".repeat(8)}`)).toBe(true);
    expect(fits("Quellen und Lizenzen", `a${"b".repeat(30)} ${"c".repeat(12)}`)).toBe(false);
    // a row that is full to its last bit is no more than full
    expect(textWidth(FULL)).toBe(21_380);
    expect([fits("Quellen", FULL), fits("Quellen", `${FULL}i`)]).toEqual([true, false]);
    const long = "Quellen und Lizenzen aller Angaben auf dieser Karte";
    expect([fits(long, ""), fits(long, "A")]).toEqual([true, false]);
    // a word wider than a row takes as many as it fills
    expect([fits("Quellen", "a".repeat(30)), fits("Quellen", "a".repeat(60)), fits("a".repeat(30), ""), fits("a".repeat(60), "")]).toEqual([true, false, true, false]);
    // a script whose letters are wider holds fewer of them; of one nobody measured a capital is taken for wider than a small letter
    expect(["Ж", "Б", "б"].map(textWidth)).toEqual([1080, 800, 660]);
    expect([fits("Quellen", "w".repeat(20)), fits("Quellen", "i".repeat(20))]).toEqual([true, true]);
    expect([fits("Quellen", `${"щ".repeat(19)} ${"щ".repeat(19)}`), fits("Quellen", `${"i".repeat(19)} ${"i".repeat(19)}`)]).toEqual([false, true]);
  });
  it("the names the law words are never too long, in no language", () => {
    for (const [lang, { sources }] of Object.entries(BLOCKS_COPY))
      for (const said of ["Quelle: Deutscher Wetterdienst", "Datenbasis: Deutscher Wetterdienst", "© OpenStreetMap (ODbL)", "Tankerkönig.de (MTS-K)", "Toll Collect GmbH (SID)", "© BKG (2026) dl-de/by-2-0"]) expect(fits(`${sources.creditsMore} (99)`, said), `${lang}: ${said}`).toBe(true);
  });
});

describe("what stands in view beside the line", () => {
  it.each([
    ["a licence that leaves the place open: nothing", [TOWN], ""],
    ["ODbL: the name and the label, both linked", [OSM], "© OpenStreetMap (ODbL)"],
    ["GeoNutzV: the name, and once for all of them that the data was changed", [source("a", "GeoNutzV", "Staus: © Amt A 2026 — GeoNutzV, Daten verändert"), TOWN, source("b", "GeoNutzV", "Staus: © Amt B 2026 — GeoNutzV, Daten verändert")], "© Amt A 2026 · © Amt B 2026, Daten verändert"],
    ["the DWD: its line as the law words it", [DWD], "Quelle: Deutscher Wetterdienst"],
    ["the DWD's data changed: the words prescribed for it, never those for unchanged data; how it was changed stands inside where it finds no room", [source("dwd", "CC BY 4.0", "Datenbasis: Deutscher Wetterdienst, zusammengefasst")], "Datenbasis: Deutscher Wetterdienst"],
    ["CC BY 3.0: every holder of rights", [source("wbd", "CC BY 3.0 DE", "Umweltzone: Stadt Muster, WBD, DVG, CC BY 3.0 DE")], "Stadt Muster, WBD, DVG"],
    ["a use bound to its purpose: the name", [source("akd", "LICENSE_RESTRICTED_USE_FREE_OF_CHARGE", "Baustellen: Amt für Straßen, freie Nutzung")], "Amt für Straßen"],
    ["the fuel prices: the name and whom they are for", [source("tk", "CC BY 4.0 plus the MTS-K purpose limitation", "Kraftstoffpreise: Tankerkönig.de, CC BY 4.0")], "Tankerkönig.de (MTS-K), nur zur Verbraucherinformation"],
    ["the lorry spaces: the name; that they may be wrong finds no room", [source("sid", "Nutzungsbedingungen Toll Collect SID 1.0", "Stellplätze: Toll Collect GmbH, SID")], "Toll Collect GmbH (SID)"],
    ["the BKG: its own notice", [source("bkg", "dl-de/by-2-0", "Orte: © BKG (2026) dl-de/by-2-0, Daten verändert")], "© BKG (2026) dl-de/by-2-0"],
    ["a licence nobody ruled on: the name and the licence as the API calls it", [NEW], "Kreis Neu (Musterlizenz 1.0)"],
    ["a database made of another one: both names", [source("sevas", "ODbL 1.0", "Lkw-Daten: Mobidrom GmbH, dl-de/zero-2-0; Geometrie: © OpenStreetMap-Mitwirkende, ODbL 1.0")], "Mobidrom GmbH, © OpenStreetMap (ODbL)"],
  ])("%s", (_what, list, said) => {
    const html = card(`<p>5</p>${credits(list)}`);
    expect(wellFormed(html)).toEqual([]);
    expect(all(html, ".sources__line")).toHaveLength(1);
    expect(inView(html)).toBe(said);
    expect(summary(html), "never in the control that opens the line").toBe("Quellen und Lizenzen");
    // every line stands inside, whole
    for (const a of list) expect(inside(html).join("\n")).toContain(creditTextOf(a));
    for (const link of all(html, ".sources__view a")) expect(link.attrs["href"]).toMatch(/^https:/u);
  });

  it("a source that was only asked is named inside alone, whatever its licence; the line gives the number", () => {
    const many = [TOWN, LAND, OSM, DWD, NEW, source("akd", "lizenzfrei (conditionForUse)", "Laden: Betreiber GmbH")];
    const html = card(overviewOf(credits(many)));
    expect(summary(html)).toBe("Quellen und Lizenzen (6)");
    expect(all(html, ".sources__view")).toEqual([]);
    expect(inside(html)).toHaveLength(6);
    // the same source with a figure of its own in the same card is named
    expect(inView(card(overviewOf(credits([LAND])) + credits([LAND])))).toBe("© Land Muster 2026, Daten verändert");
    // one whose licence asks for no name is not counted as left out
    expect(summary(card(overviewOf(credits([TOWN]))))).toBe("Quellen und Lizenzen");
  });
  it("of the names that ask for a place those the law words come first; the rest stands inside and is counted", () => {
    const html = card(credits([NEW, source("wbd", "CC BY 3.0 DE", "Umweltzone: Stadt Muster, WBD, DVG, CC BY 3.0 DE"), LAND, COAST, OSM, DWD]));
    // a third would have room without the number, but the fourth has none: the number stays
    expect(inView(html)).toBe("© OpenStreetMap · Deutscher Wetterdienst");
    expect(summary(html)).toBe("Quellen und Lizenzen (6)");
    // with every name in view it goes
    const three = card(credits([LAND, OSM, DWD, NEW]));
    expect([summary(three), inView(three)]).toEqual(["Quellen und Lizenzen", "Land Muster · © OpenStreetMap · Deutscher Wetterdienst"]);
    // of fourteen that ask for it a few stand in view, and the number says that there are more
    const many = Array.from({ length: 14 }, (_, i) => source(`Amt ${String.fromCharCode(65 + i)}`, "GeoNutzV", `Lage: © Amt ${String.fromCharCode(65 + i)} 2026 — GeoNutzV, Daten verändert`));
    const some = card(oneOfThem(credits(many)));
    expect(summary(some)).toBe("Quellen und Lizenzen (14)");
    expect(inView(some).split(" · ").length).toBeGreaterThan(1);
    expect(inside(html)).toHaveLength(6);
    // a long name is said as short as its class allows, also beside another
    const lorry = source("bab", "GeoNutzV", "Lkw: © Lkw-Parken BAB Deutschland / Bundesministerium für Verkehr — GeoNutzV, Daten verändert");
    expect([inView(card(credits([lorry]))), summary(card(credits([lorry])))]).toEqual(["Lkw-Parken BAB Deutschland", "Quellen und Lizenzen"]);
    expect(inView(card(credits([lorry, LAND])))).toBe("Lkw-Parken BAB Deutschland · © Land Muster 2026");
  });

  it("of several sources nobody told apart those stand in view whose class asks for the name, as short as it may be; the others inside", () => {
    const sid = source("sid", "Nutzungsbedingungen Toll Collect SID 1.0", "Stellplätze: Toll Collect GmbH, SID");
    const lorry = source("bab", "GeoNutzV", "Lkw: © Lkw-Parken BAB Deutschland / Bundesministerium für Verkehr — GeoNutzV, Daten verändert");
    expect(inView(card(oneOfThem(credits([OSM, DWD, TOWN, NEW]))))).toBe("© OpenStreetMap · Deutscher Wetterdienst");
    expect(inView(card(oneOfThem(credits([lorry, sid, TOWN]))))).toBe("Toll Collect (SID) · Lkw-Parken BAB Deutschland");
    expect(inView(card(oneOfThem(credits([TOWN, NEW, source("x", "lizenzfrei (conditionForUse)", "Laden: Betreiber GmbH")]))))).toBe("");
  });
  describe("a figure made of many sources (a count, a lamp, a ranking)", () => {
    const sid = source("sid", "Nutzungsbedingungen Toll Collect SID 1.0", "Stellplätze: Toll Collect GmbH, SID");
    const fuel = source("tk", "MTS-K", "Preise: Tankerkönig, MTS-K");
    it("names the databases and the lorry spaces' source, whoever else went into it; the others by the number", () => {
      const html = card(madeOf(credits([LAND, COAST, DWD, fuel, TOWN, OSM, sid])));
      expect(inView(html)).toBe("© OpenStreetMap (ODbL) · Toll Collect (SID)");
      expect(summary(html)).toBe("Quellen und Lizenzen (7)");
      expect(inside(html)).toHaveLength(7);
      expect(inView(card(madeOf(credits([LAND, DWD, fuel, TOWN]))))).toBe("");
      expect(inView(card(overviewOf(credits([OSM, sid]))))).toBe("");
    });
    it("a single value beside it is named by its own source", () => {
      expect(inView(card(credits([LAND]) + madeOf(credits([LAND, COAST]))))).toBe("© Land Muster 2026, Daten verändert");
    });
    it("a page's own line names what no line above it could", () => {
      const last = (above: string): string => all(leaves(`<main><section><article>1${above}</article></section>${pageCreditsOf(madeOf(credits([OSM])), "end")}</main>`), ".sources__line").slice(-1).flatMap((x) => all(x, ".sources__view")).map((x) => text(x)).join();
      expect([last(madeOf(credits([OSM]))), last(madeOf(credits([LAND])))]).toEqual(["", expect.stringContaining("© OpenStreetMap")]);
    });
    it("asks nobody to read it with a name, but where a class does; its notes are read inside", () => {
      expect([namesSource(madeOf(credits([TOWN]))), namesSource(madeOf(credits([OSM])))]).toEqual([false, true]);
      expect(namesSource(madeOf(credits([TOWN], {}, ["Ungeprüfte Punktmessungen."])))).toBe(false);
      const own = credits([TOWN], { [TOWN.family]: ["Ungeprüfte Punktmessungen."] });
      expect([namesSource(madeOf(own)), namesSource(own)]).toEqual([false, true]);
      expect(inView(card(madeOf(credits([TOWN], {}, ["Ungeprüfte Punktmessungen."]))))).toBe("");
    });
  });
  it.each([
    ["ODbL 1.0", "© OpenStreetMap", "© OpenStreetMap"],
    ["ODbL 1.0", "© Betreiber GmbH & Co.KG", "Betreiber"],
    ["Nutzungsbedingungen SID", "Toll Collect GmbH", "Toll Collect"],
    ["GeoNutzV", "© Die Autobahn GmbH des Bundes 2026", "Autobahn GmbH"],
    ["GeoNutzV", "© Stadt Muster am Main 2026", "Stadt Muster am Main"],
    ["CC BY 3.0 DE", "Daten der Stadt Muster, WBD", "Stadt Muster"],
    ["CC BY 3.0 DE", "Kommunalservice Muster", "Kommunalservice Muster"],
  ])("the shortest name of a publisher under %s: %s", (licence, publisher, short) => {
    expect(shortestOf(inViewOf(licence, publisher), publisher)).toBe(short);
  });
  it("two long names stand in the order in which both have room", () => {
    const road = source("aut", "GeoNutzV", "Lage: © Die Autobahn GmbH des Bundes 2026 — GeoNutzV, Daten verändert");
    const works = source("by", "GeoNutzV", "Baustellen: © Bayerische Straßenbauverwaltung – Zentralstelle 2026 — GeoNutzV, Daten verändert");
    expect(inView(card(oneOfThem(credits([road, works]))))).toBe("© Bayerische Straßenbauverwaltung · Autobahn GmbH");
    // a name inside is said by a number, but where that takes the room of a name its class asks for
    const lineIn = (lang: "de" | "ru"): readonly string[] => [`${oneOfThem(creditsInLang(lang, [road, works]))}${overviewOf(creditsInLang(lang, [LAND]))}`].flatMap((x) => [summary(card(x)), inView(card(x))]);
    expect(lineIn("de")).toEqual(["Quellen und Lizenzen (3)", "Bayerische Straßenbauverwaltung · Autobahn GmbH"]);
    expect(lineIn("ru")).toEqual(["Источники и лицензии", "Bayerische Straßenbauverwaltung · Autobahn GmbH"]);
    // no other name does: a publisher's without such a duty stays inside, and is counted
    const firms = [works, road].map((a) => source(a.family, "lizenzfrei (conditionForUse)", a.text.replace(/ 2026.*$/u, "")));
    const other = `${creditsInLang("ru", firms)}${overviewOf(creditsInLang("ru", [LAND]))}`;
    expect(summary(card(other))).toBe("Источники и лицензии (3)");
    // what no number says stands with its number on the page's own line
    const end = pageCreditsOf(overviewOf(creditsInLang("ru", [LAND, road, works])), "end");
    const last = (html: string): string => text(first(all(html, ".sources__line").at(-1)!, "summary")!);
    const above = `${oneOfThem(creditsInLang("ru", [road, works]))}${overviewOf(creditsInLang("ru", [LAND]))}`;
    expect(last(leaves(`<main><section><article>1${above}</article></section>${end}</main>`))).toBe("Источники и лицензии (3)");
    expect(last(leaves(`<main><section><article>1${other}</article></section>${end}</main>`)), "a name a line above has inside and counts").toBe("Источники и лицензии");
  });
  it("a database that another one is made of is named once", () => {
    const made = (id: string): Attribution => source(id, "ODbL 1.0", `Daten: ${id}, dl-de/zero-2-0; Geometrie: © Netz-Mitwirkende, ODbL 1.0`);
    const net = source("Netz", "ODbL 1.0", "Wege: © Netz-Mitwirkende, ODbL 1.0");
    expect(inView(card(credits([made("A"), made("B")])))).toBe("A, © Netz (ODbL) · B (ODbL)");
    expect(card(credits([made("A")]))).toContain(", © Netz (<a");
    expect(inView(card(credits([made("A"), net])))).toBe("A (ODbL) · © Netz (ODbL)");
  });
  const LONG = "Landesbetrieb für Straßen Brücken und Tunnel Mitte";
  it("one made of OpenStreetMap never stands without it: beside its name, before it where that saves room, or alone with the number", () => {
    const made = (id: string): Attribution => source(id, "ODbL 1.0", `Daten: ${id}, dl-de/zero-2-0; Geometrie: © OpenStreetMap-Mitwirkende, ODbL 1.0`);
    const line = (lang: "de" | "ru", id: string): readonly string[] => [card(creditsInLang(lang, [made(id)]))].flatMap((x) => [summary(x), inView(x)]);
    expect(line("de", "Mobidrom GmbH")).toEqual(["Quellen und Lizenzen", "Mobidrom GmbH, © OpenStreetMap (ODbL)"]);
    expect(line("ru", "NRW.Mobidrom GmbH")).toEqual(["Источники и лицензии", "© OpenStreetMap, NRW.Mobidrom (ODbL)"]);
    expect(line("de", LONG)).toEqual(["Quellen und Lizenzen (1)", "© OpenStreetMap"]);
    expect(all(card(credits([made(LONG)])), ".sources__view a").map((x) => [text(x), x.attrs["href"]])).toEqual([["© OpenStreetMap", "https://www.openstreetmap.org/copyright"]]);
  });
  it("a short name keeps its licence's label, linked to the licence; one nobody has ruled on too", () => {
    const html = card(credits([source("ENMO", "ODbL 1.0", "Lkw: Betreiber Nord GmbH & Co.KG, ODbL 1.0"), DWD, source("Kreis Neu", "Musterlizenz 1.0", "Daten: Kreis Neu GmbH, 2026")]));
    expect(inView(html)).toContain("Betreiber Nord (ODbL)");
    expect(all(html, ".sources__view a").map((x) => text(x))).toContain("ODbL");
    const two = card(credits([source("neu", "Musterlizenz 1.0", "Daten: Verkehrsamt Kreis Neu GmbH & Co.KG")]));
    expect(inView(two)).toBe("Verkehrsamt Kreis Neu (Musterlizenz 1.0)");
  });
  it("a city that names its suppliers beside itself is named alone where they find no room", () => {
    const works = source("du", "CC BY 3.0 DE", "Baustellen: Daten der Stadt Duisburg, WBD, DVG, Nerra, Netze-Duisburg (© Stadt Duisburg; Amt für Bodenordnung, Geomanagement und Kataster), CC BY 3.0 DE, bearbeitet");
    expect(inView(card(credits([works, OSM])))).toBe("© OpenStreetMap (ODbL) · Stadt Duisburg");
  });

  it("the DWD's own readings beside data made of its warnings: one name in view, both lines inside, word for word", () => {
    const made = source("dwd_marks", "CC BY 4.0", "Datenbasis: Deutscher Wetterdienst, zusammengefasst");
    for (const list of [[DWD, made], [made, DWD]]) {
      const html = card(credits(list));
      expect(inView(html)).toBe("Quelle: Deutscher Wetterdienst");
      expect(inside(html)).toHaveLength(2);
      expect(inside(html).join("\n")).toContain("Datenbasis: Deutscher Wetterdienst, zusammengefasst");
    }
  });

  const FIGURES = "Die Daten der Glättemeldeanlagen stellen ungeprüfte Punktmessungen dar.";
  it("a note stands inside, whole and once; the words of one that changes what a figure says also after the name it concerns", () => {
    const noted = { [NOTED.family]: [ROADWORKS, FIGURES] };
    const html = card(credits([NOTED, TOWN], noted) + credits([NOTED], noted));
    for (const n of [ROADWORKS, FIGURES]) expect(inside(html).join(" ").split(n)).toHaveLength(2);
    expect(inView(html)).toBe("Amt Hinweis, ungeprüfte Messwerte");
    expect(summary(html)).toBe("Quellen und Lizenzen");
    // the kinds of a licence and of a note are said once
    const fuel = source("tk", "CC BY 4.0 plus the MTS-K purpose limitation", "Kraftstoffpreise: Tankerkönig.de, CC BY 4.0");
    expect(inView(card(credits([fuel], { tk: ["Nur zur Verbraucherinformation zu nutzen, sagt das Amt."] })))).toBe("Tankerkönig.de (MTS-K), nur zur Verbraucherinformation");
    // a source that was only asked shows no figure: nothing to warn of
    expect(inView(card(overviewOf(credits([NOTED], noted))))).toBe("");
  });
  it("names with the same words stand together, those without first", () => {
    const [a, b, c] = [source("a", "GeoNutzV", "Staus: © Amt A — GeoNutzV, Daten verändert"), source("Amt B", "lizenzfrei (conditionForUse)", "Laden: Amt B"), source("c", "GeoNutzV", "Staus: © Amt C — GeoNutzV, Daten verändert")];
    for (const list of [[a, b, c], [c, b, a], [b, a, c]]) expect(inView(card(credits(list)))).toMatch(/^Amt B · © Amt [AC] · © Amt [AC], Daten verändert$/u);
  });
  it("the words of a source that was only asked are not said of the one shown", () => {
    expect(inView(card(credits([TOWN]) + overviewOf(credits([TOWN], {}, [FIGURES]))))).toBe("");
  });
  it("the same words are said once, after the last name they concern", () => {
    const html = card(credits([source("A", "dl-de/by-2-0"), source("B", "dl-de/by-2-0")], { A: [FIGURES], B: [FIGURES] }));
    expect(inView(html)).toBe("A · B, ungeprüfte Messwerte");
  });
  it("every other note stands inside alone: one on the legal frame or on use, one of no known kind", () => {
    const legal = "Für die Richtigkeit und Vollständigkeit der Angaben sind die angeschlossenen, jeweils zuständigen Verkehrsbehörden verantwortlich.";
    for (const note of ["Ohne Gewähr.", ROADWORKS, "Alle Zeiten vorläufig.", legal]) {
      for (const html of [card(credits([NOTED, TOWN], { [NOTED.family]: [note] }) + credits([NOTED], { [NOTED.family]: [note] })), card(credits([NOTED, TOWN], {}, [note]))]) {
        expect([inView(html), summary(html)], note).toEqual(["", "Quellen und Lizenzen"]);
        expect(inside(html).join(" ").split(note), note).toHaveLength(2);
      }
      // what the card says already is not said twice
      expect(inside(card(`<p>${note}</p>${credits([NOTED], { [NOTED.family]: [note] })}`)), note).toEqual(["Daten: Amt Hinweis, dl-de/by-2-0 · Lizenztext"]);
    }
  });
  it("the words of a note no source carries follow its publisher, or the only source there is; a note that is a credit stands as it is", () => {
    const measured = "Stadt Muster: ungeprüfte Punktmessungen.";
    expect(inView(card(credits([NOTED, TOWN], {}, [measured])))).toBe("Stadt Muster, ungeprüfte Messwerte");
    expect(inView(card(credits([NOTED, TOWN], {}, [FIGURES])))).toBe("");
    expect(inView(card(credits([TOWN], {}, [FIGURES])))).toBe("Stadt Muster, ungeprüfte Messwerte");
    // a note the card prints itself is not said in other words beside the line
    expect(inView(card(`<p>${FIGURES}</p>${credits([TOWN], { [TOWN.family]: [FIGURES] })}`))).toBe("");
    expect(inView(card(credits([TOWN], { [TOWN.family]: ["© GeoBasis-DE / BKG 2021 (Daten modifiziert)"] })))).toBe("© GeoBasis-DE / BKG 2021 (Daten modifiziert)");
  });

  it("a publisher under two licences is named once, as the one that asks for more names it", () => {
    const road = (licence: string, line: string): Attribution => source(licence, licence, line);
    const twice = [road("open data (Autobahn GmbH)", "Staus: Die Autobahn GmbH des Bundes, open data"), road("GeoNutzV", "Baustellen: © Die Autobahn GmbH des Bundes 2026 — GeoNutzV, Daten verändert")];
    const noted = { [twice[0]!.family]: [FIGURES] };
    for (const list of [twice, [...twice].reverse()]) expect(inView(card(credits(list, noted)))).toBe("© Die Autobahn GmbH des Bundes 2026, Daten verändert");
  });

  it("the licence of our own figures and an offer of a database stand inside", () => {
    const html = card(`${credits([source("sa", "CC BY-SA 4.0", "Aufzüge: Verbund, CC BY-SA 4.0", { shareAlike: true })])}<p class="qa-answer__note qa-answer__offer">Kopie auf Anfrage.</p>`);
    expect(inside(html).filter((x) => /unsere|Kopie/iu.test(x))).toHaveLength(2);
    expect(inView(html)).toBe("");
  });
});

describe("any number of sources, any of them with a row in the card", () => {
  const LICENCES = ["CC BY 4.0", "ODbL 1.0", "GeoNutzV", "CC BY 3.0 DE", "Musterlizenz 1.0", "lizenzfrei (conditionForUse)", "dl-de/by-2-0"];
  const many = (n: number): readonly Attribution[] => Array.from({ length: n }, (_, i) => source(`Landesamt ${"für Straßen und Verkehr ".repeat(i % 3)}${String.fromCharCode(65 + i)}`, LICENCES[i % LICENCES.length]!));
  it.each([0, 1, 3, 14].flatMap((n) => [0, 1, 2, n].filter((k) => k <= n).map((k) => [n, k] as const)))("%i asked, %i with a row: only those are named, in two rows, all stand inside, the number says so", (n, k) => {
    for (const lang of LIVE_LANGS) {
      const list = many(n);
      const said = (part: readonly Attribution[]): string => (part.length === 0 ? "" : creditsOf({ lang, meta: metaWith(list) }, part));
      // the rows' sources stand last, so that their order alone decides nothing
      const html = card(overviewOf(said(list.slice(0, n - k))) + said(list.slice(n - k)));
      if (n === 0) {
        expect(all(html, ".sources__line")).toEqual([]);
        continue;
      }
      expect(all(html, ".sources__line")).toHaveLength(1);
      expect(inside(html)).toHaveLength(n);
      const names = inView(html).split(" · ").filter((x) => x !== "");
      for (const a of list.slice(0, n - k)) expect(inView(html), lang).not.toMatch(new RegExp(`${a.family}(?: \\(|$| ·)`, "u"));
      expect(names.length).toBeLessThanOrEqual(k);
      expect(fits(summary(html), inView(html)), `${lang}: ${summary(html)} ${inView(html)}`).toBe(true);
      const asks = list.filter((a) => inViewOf(a.licence, a.text).form !== "inside").length;
      const number = ` (${String(n)})`;
      // the number gives way to a name its class asks for, and to nothing else
      if (names.length < asks && !summary(html).endsWith(number)) expect(fits(summary(html) + number, inView(html)), `${lang}: ${summary(html)} ${inView(html)}`).toBe(false);
      else expect(summary(html).endsWith(number), `${lang}: ${summary(html)} ${inView(html)}`).toBe(names.length < asks);
    }
  });
});

describe("the credits of a card", () => {
  const own = (html: string, id: string): readonly string[] => all(first(html, `#${id}`)!, ".sources__line").map((x) => text(x));
  it("stand in one line at its end, wherever they were written, each once; a box that held them alone leaves", () => {
    const html = leaves(`<section class="pcard" id="a"><ul><li>Zeile <b>1</b></li><li><footer>${credits([OSM])}</footer></li></ul><footer class="pcard__foot">${credits([TOWN, OSM])}</footer><p>Ende</p></section>`);
    expect(html).toMatch(/^<section class="pcard" id="a"><ul><li>Zeile <b>1<\/b><\/li><\/ul><p>Ende<\/p><footer class="sources__line">.*<\/footer><\/section>$/u);
    expect(inside(html)).toHaveLength(2);
  });
  it("a card's belong to it whatever stands in it; the parts of a page beside each other have their own", () => {
    const html = leaves(`<main><section id="s"><p>1</p>${credits([TOWN])}<article id="c"><section>${credits([OSM])}</section></article></section><figure><figcaption id="f">Karte${credits([DWD])}</figcaption></figure>${credits([LAND])}</main>`);
    expect(own(html, "c")).toHaveLength(1);
    expect(own(html, "s")).toHaveLength(2);
    expect(own(html, "f")).toHaveLength(1);
    expect(all(html, ".sources__line")).toHaveLength(4);
    expect(html.endsWith("</footer></main>")).toBe(true);
    expect(wellFormed(html)).toEqual([]);
  });
  it("a part loaded into a page has its line at its end", () => {
    expect(leaves(`<div class="x"><p>1</p></div>${credits([OSM])}`)).toMatch(/^<div class="x"><p>1<\/p><\/div><footer class="sources__line">/u);
  });
  it("a finished line stays as it is, and nothing else is touched: text in scripts, comments, a closing tag's words", () => {
    const line = sourcesLineHtml("de", credits([OSM]));
    for (const html of [`<div class="motorway__mapsrc">${line}</div>`, `<script>const x = '<p class="credit">';</script><!-- <p class="credit"> --><p class="creditor">x</p><ul></ul><div> </div>`]) expect(leaves(html)).toBe(html);
    expect(sourcesLineHtml("de", "")).toBe("");
  });
  it("a render that breaks off keeps what came in", () => {
    const html = leaves(`<article class="pcard"><p>1</p>${credits([OSM])}<div><p>2</p>`);
    expect(inView(html)).toBe("© OpenStreetMap (ODbL)");
  });
  const BKG = source("bkg", "dl-de/by-2-0", "Orte: © BKG (2026) dl-de/by-2-0, Daten verändert");
  const page = (body: string): string => leaves(`<!doctype html><html lang="de"><body><main>${body}</main></body></html>`);
  const views = (html: string): readonly string[] => all(html, ".sources__view").map((x) => text(x));
  it("the notice of the BKG stands in view once on a page, at the first card with its data and room for it; the others hold it inside", () => {
    const html = page(`<article id="a">1${credits([TOWN])}</article><article id="b">2${credits([OSM, BKG])}</article><article id="c">3${credits([BKG])}</article><div>${sourcesLineHtml("de", credits([OSM, BKG]))}</div>`);
    expect(wellFormed(html)).toEqual([]);
    expect(all(html, ".sources__view").map((x) => text(x))).toEqual(["© OpenStreetMap (ODbL)", "© BKG (2026) dl-de/by-2-0", "© OpenStreetMap (ODbL)"]);
    // it takes no room from a name of the card, but on the page's last line, where it must stand
    expect(views(page(`<article>1${credits([BKG, OSM])}</article>`))).toEqual(["© OpenStreetMap (ODbL)", "© BKG (2026) dl-de/by-2-0"]);
    expect(views(page(`<article data-card="/x">1${credits([BKG])}</article><footer>${pageCreditsOf(credits([BKG, OSM]), "end")}</footer>`))).toEqual(["© BKG (2026) dl-de/by-2-0"]);
    expect(html.split("Orte: ")).toHaveLength(4);
  });
  it("a page that may load such a card says it from the start on its own line; a loaded card does not repeat it", () => {
    const script = '<script>fetch("/fragment/place")</script>';
    expect(inView(page(`<article>1${credits([TOWN])}</article>${script}`))).toBe("© BKG (2026) dl-de/by-2-0");
    expect(inView(page(`<article>1${credits([BKG])}</article>${script}`))).toBe("© BKG (2026) dl-de/by-2-0");
    expect(inView(page(`<article>1${credits([TOWN])}</article><script>fetch("/fragment/suggest")</script>`))).toBe("");
    const part = cardSourcesRewriter(false);
    const loaded = part.piece(`<article>1${credits([OSM, BKG])}</article>`) + part.rest();
    expect([inView(loaded), inside(loaded).length]).toEqual(["© OpenStreetMap (ODbL)", 2]);
  });
  const NOTICE = "© BKG (2026) dl-de/by-2-0";
  it("one that comes as a note beside a name that leaves it no room stands in view once all the same, on the page's last line", () => {
    const GEO = "© GeoBasis-DE / BKG 2021 (Daten modifiziert)";
    const noted = `<article>1${credits([DWD], { [DWD.family]: [GEO] })}</article>`;
    for (const html of [page(noted), page(noted + noted)]) {
      const said = views(html);
      expect(said.filter((x) => x.includes(GEO))).toHaveLength(1);
      expect(said.slice(0, -1).every((x) => x === "Quelle: Deutscher Wetterdienst"), said.join(" | ")).toBe(true);
      expect(said.at(-1)).toBe(GEO);
    }
  });
  it("stands once though two cards have room for it, and on the page's last line where the BKG was only asked", () => {
    expect(views(page(`<article>1${credits([BKG])}</article><article>2${credits([BKG])}</article>`))).toEqual([NOTICE]);
    expect(views(page(`<article>1${overviewOf(credits([BKG]))}</article>`))).toEqual([NOTICE]);
  });
  it("a card that is refreshed, a closed fold or a box a script fills does not hold the notice: the next card does, else the page's own line", () => {
    const own = `<article id="x" data-card="/fragment/x">1${credits([OSM, BKG])}</article>`;
    const folded = `<details><summary>mehr</summary><article id="y">2${credits([BKG])}</article></details>`;
    const slot = `<div id="s" data-swapped><div><article id="z">3${credits([BKG])}</article></div></div>`;
    for (const hidden of [own, folded, slot]) {
      const alone = page(`${hidden}<p>Ende</p>`);
      expect(all(alone, "article .sources__notice"), hidden).toHaveLength(0);
      expect(all(alone, ".sources__notice").map((x) => text(x)), hidden).toEqual([NOTICE]);
      expect(alone, "on the page's last line").toMatch(/<p>Ende<\/p><footer class="sources__line">.*<\/footer><\/main>/u);
      const next = page(`${hidden}<article id="n">4${credits([BKG])}</article>`);
      expect([all(next, "#n .sources__notice").length, all(next, ".sources__notice").length], hidden).toEqual([1, 1]);
    }
    // nor does what nobody sees: a template, an element with `hidden`, the card's own too
    for (const unseen of [`<template><article id="t">5${credits([BKG, LAND])}</article></template>`, `<div class="hidden" hidden><div>x</div><article id="t">5${credits([BKG, LAND])}</article></div>`, `<article id="t" hidden>5${credits([BKG, LAND])}</article>`]) {
      const html = page(`${unseen}<article id="n">4${credits([BKG])}</article><footer>${pageCreditsOf(credits([LAND]), "end")}</footer>`);
      expect([all(html, "#n .sources__notice").length, all(html, ".sources__notice").length], unseen).toEqual([1, 1]);
      expect(text(all(html, ".sources__view").at(-1)!), unseen).toBe("© Land Muster 2026, Daten verändert");
    }
    // the word in a class or a value, or on an element without an end, hides nothing
    expect(all(page(`<input type="text" hidden><div class="hidden" title=" hidden "><article id="t">5${credits([BKG])}</article></div>`), "#t .sources__notice")).toHaveLength(1);
    // an open fold hides nothing
    expect(all(page(folded.replace("<details>", "<details open>")), "#y .sources__notice")).toHaveLength(1);
    // a figure a script fills holds it inside its finished line alone
    expect(inView(page(`<figure>${sourcesLineHtml("de", credits([BKG]))}</figure>`))).toBe(NOTICE);
  });
  it("a refreshed card is the page's own, byte for byte, while its data is the same: nothing says it changed", () => {
    const html = `<article class="pcard" data-card="/fragment/x"><p>1</p>${credits([OSM, BKG, LAND])}</article>`;
    const part = cardSourcesRewriter(false);
    const loaded = part.piece(html) + part.rest();
    expect(page(html)).toContain(loaded);
    expect(page(`<article>0${credits([OSM])}</article>${html}`)).toContain(loaded);
  });
  describe("the page's own line", () => {
    const FIRMS = Array.from({ length: 12 }, (_, i) => source(`Firma ${String.fromCharCode(65 + i)}`, "lizenzfrei (conditionForUse)"));
    const LANDS = Array.from({ length: 12 }, (_, i) => source(`Land ${String.fromCharCode(65 + i)}`, "GeoNutzV", `Baustellen: © Land ${String.fromCharCode(65 + i)} 2026 — GeoNutzV, Daten verändert`));
    const BASES = Array.from({ length: 10 }, (_, i) => source(`Verbund ${String.fromCharCode(65 + i)}`, "ODbL 1.0", `Halte: Verbund ${String.fromCharCode(65 + i)}, ODbL 1.0`));
    const own = (html: string): string => text(all(html, ".sources__line").at(-1)!);
    const end = (list: readonly Attribution[], notes: Notes = {}, loose: readonly string[] = []): string => `<section id="road"><h1>A7</h1><footer>${pageCreditsOf(credits(list, notes, loose), "end")}</footer><p>Fragen</p></section>`;
    it("names no publisher a card above names, however many there are, and holds them all", () => {
      const cards = [...LANDS, ...BASES].map((a) => `<article>1${credits([a], { [a.family]: ["Ohne Gewähr."] })}</article>`).join("");
      const html = page(cards + end([...LANDS, ...BASES], Object.fromEntries([...LANDS, ...BASES].map((a) => [a.family, ["Ohne Gewähr."]]))));
      expect(own(html).split("Baustellen: ")).toHaveLength(13);
      const line = all(html, ".sources__line").at(-1)!;
      expect([text(first(line, "summary")!), all(line, ".sources__view").length]).toEqual(["Quellen und Lizenzen", 0]);
      const names = views(html).flatMap((v) => v.split(" · ").map((x) => x.split(", ")[0]));
      expect(names).toHaveLength(22);
      expect(new Set(names).size).toBe(22);
      expect(html, "the last thing on the page").toMatch(/<p>Fragen<\/p><\/section><footer class="sources__line">.*<\/footer><\/main>/u);
    });
    it("names what stands above in a closed fold, in a card that is replaced, or nowhere", () => {
      const html = page(`<article>1${credits([LANDS[0]!])}</article><details><summary>x</summary><article>2${credits([LANDS[1]!])}</article></details><article data-card="/x">3${credits([BASES[0]!])}</article>${end([LANDS[0]!, LANDS[1]!, BASES[0]!, BASES[1]!])}`);
      expect(views(html).at(-1)).toBe("Verbund A (ODbL) · Verbund B (ODbL) · Land B");
      expect(text(first(all(html, ".sources__line").at(-1)!, "summary")!)).toBe("Quellen und Lizenzen");
    });
    it("gives neither a name nor a number for a source a card above has inside and counts", () => {
      const html = page(`<article>1${overviewOf(credits(FIRMS))}</article><article>2${credits([NOTED, OSM], {}, [ROADWORKS])}</article>${end([...FIRMS, NOTED, OSM], {}, [ROADWORKS])}`);
      const line = all(html, ".sources__line").at(-1)!;
      expect([text(first(line, "summary")!), all(line, ".sources__view").length]).toEqual(["Quellen und Lizenzen", 0]);
      // a number is not enough for a name its class asks for
      expect(views(page(`<article>1${overviewOf(credits(LANDS))}</article>${end([...LANDS.slice(0, 1), NOTED])}`)).at(-1)).toBe("© Land A 2026, Daten verändert");
    });
    it("a list of the page's sources in a section of its own keeps to the same rule, and a part has its line where it was written", () => {
      const list = (html: string): string => `<section class="pcard" id="list"><h2>Quellen</h2>${pageCreditsOf(html, "here")}</section>`;
      const html = page(`<article>1${credits([OSM])}</article>${list(credits([OSM, LAND]))}`);
      expect(views(html)).toEqual(["© OpenStreetMap (ODbL)", "© Land Muster 2026, Daten verändert"]);
      const part = cardSourcesRewriter(false);
      const loaded = part.piece(end([OSM])) + part.rest();
      expect([all(loaded, "#road .sources__line").length, all(loaded, ".sources__line").length]).toEqual([1, 1]);
    });
  });
  it("the pieces a page arrives in make no difference", () => {
    const doc = `<!doctype html><html lang="fr"><body><main><div data-swapped><details><article>0${credits([BKG, LAND])}</article></details><footer>${pageCreditsOf(credits([OSM, LAND, COAST]), "end")}</footer></div><section class="pcard" id="a"><p>x</p><footer>${credits([OSM, LAND], { osm: ["Ohne Gewähr."] })}</footer></section><aside>${overviewOf(credits([TOWN, DWD]))}</aside><script>fetch("/fragment/place")</script></main></body></html>`;
    const whole = pageRewriter({ before: (x) => x, after: (x) => x });
    const one = whole.push(doc) + whole.end();
    expect(all(one, ".sources__line")).toHaveLength(4);
    for (const step of [1, 7, 64, 999]) {
      const r = pageRewriter({ before: (x) => x, after: (x) => x });
      let out = "";
      for (let i = 0; i < doc.length; i += step) out += r.push(doc.slice(i, i + step));
      expect(out + r.end(), String(step)).toBe(one);
    }
  });
  describe("what one source, one sum and one line of the page say", () => {
    const UNKNOWN = "Nur bei Vollmond gültig.";
    const NO_WARRANTY = "Ohne Gewähr.";
    const MEASURED = "Ungeprüfte Punktmessungen.";
    const GEO = source("Land Alt", "GeoNutzV", "Baustellen: © Land Alt 2026 — GeoNutzV");
    const views = (html: string): readonly string[] => all(html, ".sources__line").map((l) => all(l, ".sources__view").map((x) => text(x)).join(""));
    const end = (html: string): string => `<footer>${pageCreditsOf(html, "end")}</footer>`;
    it("the line speaks the language its credits say, by their mark or by their links", () => {
      const list = [TOWN];
      const drawn = '<p class="credit" lang="de"><a href="https://example.org/k">Karte: Amt K</a> · <a class="credit__entry" href="/en/connect#k" lang="en">legal details</a></p>';
      for (const html of [drawn, creditsOf({ lang: "en", meta: metaWith(list) }, list), registerCreditHtml(BUILT_CREDITS.find((c) => c.id === "bkg_gvisys")!, "en")]) expect(summary(card(html)), html).toBe("Sources and licences");
    });
    it("two lines of the same words are one: the first, but the one with its licence's link where the first has none", () => {
      const [bare, other, linked, second] = [["a", false], ["b", false], ["c", true], ["d", true]].map(([id, licence]) => credits([{ ...TOWN, sourceUrl: `https://example.org/${String(id)}` }]).replace(licence === true ? "" : / · <a class="credit__licence".*?<\/a>/u, ""));
      const kept = (...x: readonly (string | undefined)[]): string => all(first(card(x.join("")), ".sources__list")!, "a")[0]!.attrs["href"]!;
      expect([kept(bare, other), kept(bare, linked), kept(linked, bare), kept(linked, second)]).toEqual(["a", "c", "c", "c"].map((x) => `https://example.org/${x}`));
    });
    it("a sum says nothing of its sources' notes, whole or in words; a figure beside it does", () => {
      const sum = overviewOf(credits([TOWN], { [TOWN.family]: [MEASURED, UNKNOWN, "© Amt A 2020"] }) + credits([TOWN], {}, [MEASURED, UNKNOWN]));
      expect([views(card(sum)), inside(card(sum)).join(" ").includes(UNKNOWN)]).toEqual([[""], true]);
      expect(summary(card(overviewOf(credits([TOWN])))), "no number where no name is left out").toBe("Quellen und Lizenzen");
      const [asked, shows] = [overviewOf(credits([TOWN], {}, [MEASURED])), credits([TOWN], {}, [MEASURED])];
      for (const both of [asked + shows, shows + asked]) expect(inView(card(both))).toBe("Stadt Muster, ungeprüfte Messwerte");
    });
    it("a note the card prints itself is not said again, nor a publisher's notice; one two sources share stands inside once", () => {
      const said = (note: string): string => card(`<p>${note}</p>${credits([TOWN, OSM], {}, [note])}`);
      expect([inView(said(NO_WARRANTY)), inView(said("© Amt A 2020"))]).toEqual(["© OpenStreetMap (ODbL)", "© OpenStreetMap (ODbL)"]);
      expect(inView(card(credits([TOWN, OSM], {}, ["© Amt A 2020"])))).toBe("© OpenStreetMap (ODbL) · © Amt A 2020");
            expect(inView(card(`<p>© Amt A 2020</p>${credits([TOWN], { [TOWN.family]: ["© Amt A 2020"] })}`))).toBe("");
      const shared = card(credits([TOWN, OSM], { [TOWN.family]: [NO_WARRANTY] }) + credits([TOWN], {}, [NO_WARRANTY]));
      expect(inside(shared).filter((x) => x.trim() === "")).toEqual([]);
      expect(inside(shared).join(" ").split(NO_WARRANTY)).toHaveLength(2);
    });
    it("a name that holds another's sign, an empty link, a sentence that holds a credit's class, a note marked twice: as they were written first", () => {
      expect(inView(card(credits([source("v", "ODbL 1.0", "Halte: Verbund © Muster GmbH, ODbL 1.0")])))).toBe("Verbund © Muster GmbH (ODbL)");
      expect(all(first(card('<p class="credit" lang="de"><a href="">Baustellen: © Amt Leer 2026 — GeoNutzV</a></p>'), ".sources__view")!, "a")).toHaveLength(0);
      const licence = '<p class="tile__licence">Unter der <span class="credit ">ODbL</span>.</p>';
      const list = first(card(licence), ".sources__list")!;
      expect(all(list, ".tile__licence")).toHaveLength(1);
      expect(all(list, ".tile__licence .credit").map((x) => text(x))).toEqual(["ODbL"]);
      expect(text(list)).toBe("Unter der ODbL.");
      const noted = (lang: string): string => `<p class="credit" lang="de">Daten: Amt A <span class="credit__note" lang="${lang}">Ohne Gewähr.</span></p>`;
      expect(all(first(card(noted("de") + noted("en")), ".sources__list")!, ".credit__note").map((x) => x.attrs["lang"])).toEqual(["de"]);
    });
    it("only data that was changed is said to be, by the source whose licence asks for it", () => {
      expect(inView(card(credits([GEO])))).toBe("© Land Alt 2026");
      expect(inView(card(credits([GEO, source("Netz", "ODbL 1.0", "Netz: Verbund Netz, ODbL 1.0, bearbeitet")])))).not.toContain("Daten verändert");
    });
    it("a publisher is named once, with or without its article, by its own line or in another's, and as text where its line has no link", () => {
      const roads = ["Autobahn GmbH des Bundes", "Die Autobahn GmbH des Bundes"].map((x, i) => source(`r${String(i)}`, "GeoNutzV", `Staus: © ${x} — GeoNutzV`));
      expect(inView(card(credits(roads)))).toBe("© Autobahn GmbH des Bundes");
      expect(inView(card(credits([...roads].reverse())))).toBe("© Die Autobahn GmbH des Bundes");
      const made = ["A", "B"].map((x) => source(`Netz ${x}`, "ODbL 1.0", `Halte: Netz ${x}, © OpenStreetMap-Mitwirkende, ODbL 1.0`));
      expect(inView(card(credits(made)))).toBe("Netz B (ODbL) · Netz A, © OpenStreetMap (ODbL)");
      expect(inView(card(credits([OSM])))).toBe("© OpenStreetMap (ODbL)");
      expect(inView(card(credits([source("Verbund X", "ODbL 1.0", "Karte: Verbund X, ODbL 1.0, © Verbund X 2026")])))).toBe("Verbund X (ODbL)");
      expect(all(first(card(credits([OSM])), ".sources__view")!, "a").map((x) => x.attrs["href"])).toEqual(["https://example.org/osm", "https://example.org/licence"]);
      const plain = card('<p class="credit" lang="de">Baustellen: © Amt Ohne 2026 — GeoNutzV, Daten verändert</p>');
      expect([inView(plain), all(plain, "a").length]).toEqual(["© Amt Ohne 2026, Daten verändert", 0]);
    });
    it("a card with nothing but the sentence on its licence has its line", () => {
      const html = card('<p class="tile__licence">Unter der ODbL.</p>');
      expect([summary(html), all(html, ".sources__list p").map((x) => text(x))]).toEqual(["Quellen und Lizenzen", ["Unter der ODbL."]]);
    });
    it("a line whose holders or notice cannot be told apart stands whole", () => {
      for (const line of ["Amt A; Amt B (CC BY 3.0 DE)", "Orte: © BKG 2026"]) expect(inView(card(credits([source("eins", line.includes("BKG") ? "dl-de/by-2-0" : "CC BY 3.0", line)]))), line).toBe(line);
    });
    it("a card names its own source though a sum above counts it; the page's line names what only a fold counts", () => {
      const html = page(`<article>1${overviewOf(credits([LAND]))}</article><article id="b">2${credits([LAND])}</article>`);
      expect([text(first(first(html, "#b")!, "summary")!), views(html)]).toEqual(["Quellen und Lizenzen", ["", "© Land Muster 2026, Daten verändert"]]);
      const folded = page(`<details><summary>x</summary><article>1${overviewOf(credits([LAND]))}</article></details>${end(credits([LAND]))}`);
      expect(views(folded).at(-1)).toBe("© Land Muster 2026, Daten verändert");
      const part = cardSourcesRewriter(false);
      expect(summary(part.piece(`<article>1${overviewOf(credits([LAND]))}</article>`) + part.rest())).toBe("Quellen und Lizenzen (1)");
    });
    it("a note that changes what a figure says is said at every card that shows one, and by the page's line only where no line above names its source", () => {
      const noted = (): string => credits([TOWN], { [TOWN.family]: [MEASURED] });
      const one = `<article>1${noted()}</article>`;
      const said = "Stadt Muster, ungeprüfte Messwerte";
      expect(views(page(one + `<article>2${noted()}</article>` + end(noted())))).toEqual([said, said, ""]);
      expect(views(page(`<details><summary>x</summary>${one}</details>${end(noted())}`))).toEqual([said, said]);
      const part = cardSourcesRewriter(false);
      expect(views(part.piece(one) + part.rest())).toEqual([said]);
    });
    it.each<[string, string, boolean]>([
      ["a licence that leaves the place open", credits([TOWN]), false],
      ["a note that changes what a figure says", credits([TOWN], { [TOWN.family]: [MEASURED] }), true],
      ["one with words of another kind", credits([TOWN], { [TOWN.family]: [NO_WARRANTY] }), true],
      ["one nobody has ruled on", credits([TOWN], { [TOWN.family]: [UNKNOWN] }), true],
      ["a note that is a credit", credits([TOWN], { [TOWN.family]: ["© Amt A 2020"] }), true],
      ["such a note in a sum", overviewOf(credits([TOWN], { [TOWN.family]: [UNKNOWN] })), false],
      ["one no source carries, beside the only source", credits([TOWN], {}, [MEASURED]), true],
      ["one no source carries, of nobody", credits([TOWN, NOTED], {}, [UNKNOWN]), true],
      ["a source that was only asked, whose licence asks for its name", overviewOf(credits([OSM])), true],
      ["one no source carries, in a sum", overviewOf(credits([TOWN], {}, [MEASURED])), false],
      ["one that changes a figure in a sum", overviewOf(credits([TOWN], { [TOWN.family]: [MEASURED] })), false],
      ["one on the legal frame", credits([TOWN], {}, ["Nutzungsbedingung ist die RVWD."]), false],
    ])("a figure is not quoted without its source: %s", (_, html, want) => expect(namesSource(html)).toBe(want));
  });
  describe("nothing a reader has is lost or out of its place", () => {
    const LINE = /<footer class="sources__line">.*?<\/footer>/gu;
    const without = (html: string): string => html.replace(LINE, "#");
    it.each([
      ["words beside a credit in one box stay", `<article><div>Stand 14:05 ${credits([TOWN])}</div></article>`, "<article><div>Stand 14:05 </div>#</article>"],
      ["a list of credits leaves whole, also where it is written on several lines", `<article><p>1</p><ul> <li>\n${credits([TOWN])}</li> </ul></article>`, "<article><p>1</p>#</article>"],
      ["a cell or a term of a table stays, empty", `<article><dl><dt>Quelle</dt><dd>${credits([TOWN])}</dd></dl></article>`, "<article><dl><dt>Quelle</dt><dd></dd></dl>#</article>"],
      ["a box around a card opens before it", `<div class="grid"><ul><article>1${credits([TOWN])}</article></ul></div>`, '<div class="grid"><ul><article>1#</article></ul></div>'],
      ["a card with a section of its own tag ends at its own end", `<section class="pcard"><section>1</section><p>2</p>${credits([TOWN])}</section>`, '<section class="pcard"><section>1</section><p>2</p>#</section>'],
      ["a section around such a card goes on after it", `<section id="s"><section class="pcard">1${credits([TOWN])}</section><p>2</p>${credits([OSM])}</section><p>3</p>`, '<section id="s"><section class="pcard">1#</section><p>2</p>#</section><p>3</p>'],
      ["a tile that is no section keeps the credits of the sections in it", `<div class="tile"><section>1${credits([TOWN])}</section><p>2</p></div><section>${credits([OSM])}</section>`, '<div class="tile"><section>1</section><p>2</p>#</div><section>#</section>'],
      ["what follows a script, a style, a comment or a finished line is read again", `<script>a</script><!-- b --><style>c</style><div>${sourcesLineHtml("de", credits([OSM]))}</div><article>1${credits([TOWN])}</article>`, "<script>a</script><!-- b --><style>c</style><div>#</div><article>1#</article>"],
    ])("%s", (_, html, want) => {
      expect(without(leaves(html))).toBe(want);
    });
    it("a script that arrives in pieces is no markup until its end, wherever the pieces are cut", () => {
      const r = cardSourcesRewriter();
      const html = [`<article><script>const a='`, `<p class="credit">x</p>`, `</script><p>1</p>${credits([TOWN])}</article>`].map((x) => r.piece(x)).join("") + r.rest();
      expect(without(html)).toBe(`<article><script>const a='<p class="credit">x</p></script><p>1</p>#</article>`);
    });
    it("a page that breaks off keeps its text in order, its credits, the card's before the page's, and the page's notice, also inside a closed fold", () => {
      const html = leaves(`<section>0${credits([LAND])}<article>1${credits([TOWN])}<ul><li>`);
      expect(without(html)).toBe("<section>0<article>1<ul><li>##");
      expect(all(html, ".sources__list").map((x) => text(x).includes("Stadt Muster"))).toEqual([true, false]);
      expect(inside(leaves(`<article>1${credits([TOWN]).replace(/<\/p>$/u, "")}`)).join("")).toContain("Stadt Muster");
      expect(leaves(sourcesLineHtml("de", credits([OSM])).replace(/<\/footer>$/u, ""))).toContain("OpenStreetMap");
      expect(all(leaves(`<!doctype html><html lang="de"><main><details><p>1</p>${credits([BKG])}`), ".sources__notice")).toHaveLength(1);
    });
    it("the page's own line speaks the page's language where no credit of it says one; a word in another language on the page changes nothing", () => {
      const html = leaves('<!doctype html><html lang="en-DE"><body><main><p><span lang="fr">Bonjour</span></p><script>fetch("/fragment/place")</script></main></body></html>');
      expect(summary(html)).toBe("Sources and licences");
      expect(summary(leaves('<!doctype html><html lang="xx"><body><main><script>fetch("/fragment/place")</script></main></body></html>'))).toBe("Quellen und Lizenzen");
    });
    it("a notice stands on the page's own line with the links its register line has; another edition's as its card words it", () => {
      const loads = page(`<article>1${credits([TOWN])}</article><script>fetch("/fragment/place")</script>`);
      expect(all(all(loads, ".sources__line").at(-1)!, ".sources__list a").length).toBeGreaterThan(0);
      const older = source("bkg_old", "dl-de/by-2-0", "Karte: © BKG (2024) dl-de/by-2-0, Daten verändert");
      expect(all(page(`<article data-card="/x">1${credits([older])}</article>`), ".sources__notice").map((x) => text(x))).toEqual(["© BKG (2024) dl-de/by-2-0"]);
    });
    it("a hidden box that leaves with its credits, or a hidden part of a drawing, hides no card after it", () => {
      for (const before of [`<div hidden>${credits([TOWN])}</div>`, '<svg><g hidden /><path d="M0 0"/></svg>'])
        expect(all(page(`${before}<article id="n">1${credits([BKG])}</article>`), "#n .sources__notice"), before).toHaveLength(1);
      expect(leaves('<svg><g hidden /><path d="M0 0"/></svg>')).toBe('<svg><g hidden /><path d="M0 0"/></svg>');
    });
  });
  it("another block may state a card's data: its credits, and whether one of them must be seen", () => {
    const html = `<article>x${credits([TOWN, OSM])}y</article>`;
    expect(creditsIn(html)).toBe(credits([TOWN, OSM]));
    expect(withoutCredits(html)).toBe("<article>xy</article>");
    expect(namesSource(credits([TOWN]))).toBe(false);
    expect(namesSource(credits([TOWN, OSM]))).toBe(true);
  });
});

describe("the licence classes of the sources", () => {
  type Source = { readonly family: string; readonly licence: string; readonly attribution: string | null };
  const SOURCES = (JSON.parse(readFileSync(new URL("./fixtures/api-snapshots/listSources.json", import.meta.url), "utf8")) as { data: Source[] }).data;
  const unruled = (sources: readonly Source[]): string[] => [...new Set(sources.filter((s) => inViewOf(s.licence, "Daten: x").form === "unruled").map((s) => s.licence))];

  it("every source of the recorded list is of a class the steward ruled on; a new one is caught, and named in view until then", () => {
    expect(SOURCES.length).toBeGreaterThan(300);
    expect(unruled(SOURCES), "a new class: ask the data steward, then add it to CLASSES").toEqual([]);
    expect(unruled([{ family: "zz", licence: "Musterlizenz 1.0", attribution: null }])).toEqual(["Musterlizenz 1.0"]);
  });
  it("what must be seen at the figures is seen, and only that", () => {
    const seen = /^(?:ODbL|Open Database License|GeoNutzV|CC BY 3\.0|Nutzungsbedingungen Toll Collect|CC BY 4\.0 plus the MTS-K|lizenzfrei|LICENSE_RESTRICTED_USE)/u;
    for (const licence of new Set(SOURCES.map((s) => s.licence))) expect(inViewOf(licence, "Daten: x").form !== "inside", licence).toBe(seen.test(licence));
  });
  it("every source of the DWD and the BKG's register of places is named by its own words", () => {
    const asked = SOURCES.filter((s) => s.family.startsWith("dwd_") || s.family === "bkg_gvisys");
    expect(asked.map((s) => s.family)).toEqual(expect.arrayContaining(["bkg_gvisys", "dwd_road_forecast", "dwd_warnings"]));
    for (const s of asked) {
      const view = inViewOf(s.licence, s.attribution ?? "");
      expect(view.form, s.family).toBe(s.family === "bkg_gvisys" ? "notice" : "prescribed");
    }
  });
  it("terms of use are the lorry spaces' only where the line says so, and that word alone names no licence", () => {
    expect([inViewOf(null, "Stellplätze: Toll Collect GmbH, SID, Nutzungsbedingungen").form, inViewOf(null, "Daten: Amt A, Nutzungsbedingungen").form, inViewOf(null, "Daten: SID Verbund, CC BY 4.0").form]).toEqual(["cautioned", "name", "inside"]);
  });
  it("a line that names its licence alone is read by it; one that names none keeps its name in view", () => {
    expect(inViewOf(null, "Haltestellen: Verbund, ODbL 1.0").form).toBe("labelled");
    expect(inViewOf(null, "Baustellen: Stadt Muster, Datenlizenz Deutschland – Zero – Version 2.0").form).toBe("inside");
    expect(inViewOf(null, "Baustellen: Stadt Muster").form).toBe("name");
    expect(inViewOf(null, "Ladepunkte: Betreiber B.V., Open Data (freie Nutzung)").form).toBe("inside");
  });
  it("a line that names several licences is read by the one that asks for most, wherever it stands", () => {
    const line = (family: string): string => SOURCES.find((x) => x.family === family)?.attribution ?? expect.fail(family);
    for (const family of ["lorry_sevas_nrw", "lorry_ivm_vorrangnetz"]) {
      expect(line(family)).toMatch(/dl-de\/|Datenlizenz Deutschland/u);
      expect(inViewOf(null, line(family)), family).toEqual({ form: "labelled", label: "ODbL" });
    }
    expect(inViewOf(null, line("bab_messages")).form).toBe("changed");
  });
  it("every recorded source hands on the licence the API names, so an example answer names nobody without need", () => {
    const named = BUILT_CREDITS.filter((c) => licenceNameOf(c) === null).map((c) => c.id);
    expect(named, "the lorry spaces' terms are read from their line").toEqual(["toll_collect_sid"]);
    const shown = (id: string): string => inView(card(registerCreditHtml(BUILT_CREDITS.find((c) => c.id === id)!, "de")));
    for (const id of ["autobahn", "mobilithek_afir_road_stat", "viafrei_watch", "viafrei_rules"]) expect(shown(id), id).toBe("");
    expect(shown("toll_collect_sid")).toBe("Toll Collect GmbH (SID)");
  });
});
