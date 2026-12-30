/**
 * One closed line of sources per card (owner and data-steward, 2026-12-30): what stands in view beside it by the class of
 * the licence, what stands in it, and that the credits of a card reach it whole, wherever in the card and in whatever
 * pieces they come.
 */
import { readFileSync } from "node:fs";
import { all, first, text, wellFormed } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import { cardSourcesRewriter } from "../src/lib/card-sources.js";
import { pageRewriter } from "../src/lib/html-stream.js";
import { creditsIn, namesSource, overviewOf, sourcesLineHtml, withoutCredits } from "../src/lib/sources-line.js";
import { type Attribution, metaOf, type NowMeta } from "../src/shared/answer-meta.js";
import { creditsOf } from "../src/shared/credit-lines.js";
import { countable, inViewOf } from "../src/shared/licence-class.js";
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
const inView = (html: string): string => all(html, ".sources__view").map((x) => text(x)).join(" | ");
const summary = (html: string): string => all(html, "summary").map((x) => text(x)).join(" | ");
const inside = (html: string): readonly string[] => all(first(html, ".sources__list") ?? "", "p").map((x) => text(x));

describe("what stands in view beside the line", () => {
  it.each([
    ["a licence that leaves the place open: nothing", [TOWN], ""],
    ["ODbL: the name and the label, both linked", [OSM], "© OpenStreetMap (ODbL)"],
    ["GeoNutzV: the name, and once for all of them that the data was changed", [LAND, TOWN, COAST], "© Land Muster 2026 · © Land Küste 2026, Daten verändert"],
    ["the DWD: its line as the law words it", [DWD], "Quelle: Deutscher Wetterdienst"],
    ["CC BY 3.0: every holder of rights", [source("wbd", "CC BY 3.0 DE", "Umweltzone: Stadt Muster, WBD, DVG, CC BY 3.0 DE")], "Stadt Muster, WBD, DVG"],
    ["a use bound to its purpose: the name", [source("akd", "LICENSE_RESTRICTED_USE_FREE_OF_CHARGE", "Baustellen: Amt für Straßen, freie Nutzung")], "Amt für Straßen"],
    ["the fuel prices: the name and whom they are for", [source("tk", "CC BY 4.0 plus the MTS-K purpose limitation", "Kraftstoffpreise: Tankerkönig.de, CC BY 4.0")], "Tankerkönig.de (MTS-K), nur zur Verbraucherinformation"],
    ["the lorry spaces: the name and that they may be wrong", [source("sid", "Nutzungsbedingungen Toll Collect SID 1.0", "Stellplätze: Toll Collect GmbH, SID")], "Toll Collect GmbH (SID), kann ungenau, unvollständig oder veraltet sein"],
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

  it("a card that shows no publisher's own figure counts the sources that may be counted and names the others", () => {
    const many = [TOWN, LAND, OSM, DWD, NEW, source("akd", "lizenzfrei (conditionForUse)", "Laden: Betreiber GmbH")];
    const html = card(overviewOf(credits(many)));
    expect(summary(html)).toBe("Quellen und Lizenzen (6)");
    expect(inView(html)).toBe("© OpenStreetMap (ODbL) · Quelle: Deutscher Wetterdienst · Kreis Neu (Musterlizenz 1.0)");
    expect(inside(html)).toHaveLength(6);
    // the same source with a figure of its own in the same card is named
    expect(inView(card(overviewOf(credits([LAND])) + credits([LAND])))).toBe("© Land Muster 2026, Daten verändert");
  });

  it("a note on what the figures are worth stands in view, once; one on the legal frame and those summed up in few words inside", () => {
    const noted = { [NOTED.family]: ["Angaben ohne Gewähr."] };
    const html = card(credits([NOTED, TOWN], noted) + credits([NOTED], noted));
    expect(all(html, ".sources__note").map((x) => text(x))).toEqual(["Angaben ohne Gewähr."]);
    expect(inside(html).join(" ")).not.toContain("ohne Gewähr");
    const fuel = source("tk", "CC BY 4.0 plus the MTS-K purpose limitation", "Kraftstoffpreise: Tankerkönig.de, CC BY 4.0");
    const sold = card(credits([fuel], { tk: ["Nur zur Verbraucherinformation zu nutzen, sagt das Amt."] }));
    expect(all(sold, ".sources__note")).toEqual([]);
    expect(inside(sold).join(" ")).toContain("sagt das Amt.");
    // what the card says already is not said twice, nor is a note no source carries lost
    expect(all(card(`<p>Angaben ohne Gewähr.</p>${credits([NOTED], noted)}`), ".sources__note")).toEqual([]);
    expect(all(card(credits([TOWN], {}, ["Alle Zeiten vorläufig."])), ".sources__note").map((x) => text(x))).toEqual(["Alle Zeiten vorläufig."]);
  });

  it("the licence of our own figures and an offer of a database stand inside", () => {
    const html = card(`${credits([source("sa", "CC BY-SA 4.0", "Aufzüge: Verbund, CC BY-SA 4.0", { shareAlike: true })])}<p class="qa-answer__note qa-answer__offer">Kopie auf Anfrage.</p>`);
    expect(inside(html).filter((x) => /unsere|Kopie/iu.test(x))).toHaveLength(2);
    expect(inView(html)).toBe("");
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
  it("the pieces a page arrives in make no difference", () => {
    const doc = `<!doctype html><html lang="fr"><body><main><section class="pcard" id="a"><p>x</p><footer>${credits([OSM, LAND], { osm: ["Ohne Gewähr."] })}</footer></section><aside>${overviewOf(credits([TOWN, DWD]))}</aside></main></body></html>`;
    const whole = pageRewriter({ before: (x) => x, after: (x) => x });
    const one = whole.push(doc) + whole.end();
    expect(all(one, ".sources__line")).toHaveLength(2);
    for (const step of [1, 7, 64, 999]) {
      const r = pageRewriter({ before: (x) => x, after: (x) => x });
      let out = "";
      for (let i = 0; i < doc.length; i += step) out += r.push(doc.slice(i, i + step));
      expect(out + r.end(), String(step)).toBe(one);
    }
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
  it("every source of the DWD and the BKG's register of places is named by its own words, in a count too", () => {
    const asked = SOURCES.filter((s) => s.family.startsWith("dwd_") || s.family === "bkg_gvisys");
    expect(asked.map((s) => s.family)).toEqual(expect.arrayContaining(["bkg_gvisys", "dwd_road_forecast", "dwd_warnings"]));
    for (const s of asked) {
      const view = inViewOf(s.licence, s.attribution ?? "");
      expect(view.form, s.family).toBe(s.family === "bkg_gvisys" ? "notice" : "prescribed");
      expect(countable(view), s.family).toBe(false);
    }
  });
  it("a line that names its licence alone is read by it; one that names none keeps its name in view", () => {
    expect(inViewOf(null, "Haltestellen: Verbund, ODbL 1.0").form).toBe("labelled");
    expect(inViewOf(null, "Baustellen: Stadt Muster, Datenlizenz Deutschland – Zero – Version 2.0").form).toBe("inside");
    expect(inViewOf(null, "Baustellen: Stadt Muster").form).toBe("name");
  });
});
