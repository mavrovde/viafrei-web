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
import { creditsIn, namesSource, overviewOf, pageCreditsOf, sourcesLineHtml, withoutCredits } from "../src/lib/sources-line.js";
import { type Attribution, metaOf, type NowMeta } from "../src/shared/answer-meta.js";
import { creditsOf, registerCreditHtml } from "../src/shared/credit-lines.js";
import { countable, inViewOf } from "../src/shared/licence-class.js";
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

  const notes = (html: string): readonly string[] => all(html, ".sources__note").map((x) => text(x));

  it("a note stands inside, whole and once, and the few words of its kind after the name it concerns", () => {
    const noted = { [NOTED.family]: [ROADWORKS] };
    const html = card(credits([NOTED, TOWN, OSM], noted) + credits([NOTED], noted));
    expect(notes(html)).toEqual([]);
    expect(inside(html).join(" ").split(ROADWORKS)).toHaveLength(2);
    expect(inView(html)).toBe("© OpenStreetMap (ODbL) · Amt Hinweis, kurzfristig geplant, oft geändert; ersetzt weder Genehmigung noch Streckenkontrolle");
    expect(summary(html), "the label says that notes stand in it").toBe("Quellen, Lizenzen und Hinweise");
    // the kinds of a licence and of a note are said once
    const fuel = source("tk", "CC BY 4.0 plus the MTS-K purpose limitation", "Kraftstoffpreise: Tankerkönig.de, CC BY 4.0");
    expect(inView(card(credits([fuel], { tk: ["Nur zur Verbraucherinformation zu nutzen, sagt das Amt."] })))).toBe("Tankerkönig.de (MTS-K), nur zur Verbraucherinformation");
    // a lamp, a zero or a total shows nobody's figure: nothing to warn of
    expect(inView(card(overviewOf(credits([NOTED], noted))))).toBe("");
  });
  it("the same words are said once, after the last name they concern", () => {
    const html = card(credits([LAND, NOTED, TOWN], { [LAND.family]: ["Ohne Gewähr."], [NOTED.family]: ["Ohne Gewähr.", ROADWORKS], [TOWN.family]: ["Ohne Gewähr."] }));
    expect(inView(html)).toBe("© Land Muster 2026, Daten verändert · Amt Hinweis, kurzfristig geplant, oft geändert; ersetzt weder Genehmigung noch Streckenkontrolle · Stadt Muster, ohne Gewähr");
  });
  it("a note of no known kind stands whole in view, once; one on the legal frame inside, with no word of it", () => {
    const own = { [NOTED.family]: ["Alle Zeiten vorläufig."] };
    const html = card(credits([NOTED, TOWN], own) + credits([NOTED], own));
    expect(notes(html)).toEqual(["Alle Zeiten vorläufig."]);
    expect(inside(html).join(" ")).not.toContain("vorläufig");
    expect(notes(card(credits([TOWN], {}, ["Alle Zeiten vorläufig."])))).toEqual(["Alle Zeiten vorläufig."]);
    // what the card says already is not said twice
    expect(notes(card(`<p>Alle Zeiten vorläufig.</p>${credits([NOTED], own)}`))).toEqual([]);
    const legal = "Für die Richtigkeit und Vollständigkeit der Angaben sind die angeschlossenen, jeweils zuständigen Verkehrsbehörden verantwortlich.";
    const framed = card(credits([NOTED], { [NOTED.family]: [legal] }));
    expect([notes(framed), inView(framed)]).toEqual([[], ""]);
    expect(inside(framed).join(" ")).toContain(legal);
  });
  it("the words of a note no source carries follow its publisher, else a word for its data; a note that is a credit stands as it is", () => {
    expect(inView(card(credits([OSM, TOWN], {}, ["Ohne Gewähr."])))).toBe("© OpenStreetMap (ODbL) · Angaben: ohne Gewähr");
    // the publisher it names: a source of the card, or one of the register
    expect(inView(card(credits([OSM, TOWN], {}, ["Stadt Muster stellt die Daten ohne jede Gewähr bereit."])))).toBe("© OpenStreetMap (ODbL) · Stadt Muster, ohne Gewähr");
    expect(inView(card(credits([OSM, TOWN], {}, ["Die Kölner Verkehrs-Betriebe AG stellt die Daten ohne jede Gewähr bereit."])))).toMatch(/^© OpenStreetMap \(ODbL\) · Kölner Verkehrs-Betriebe AG[^·]*, ohne Gewähr$/u);
    expect(inView(card(credits([OSM, DWD], {}, ["Planned short-duration roadworks are planned at short notice and often changed; they replace neither a permit for oversize and heavy transports nor the route check before setting off."])))).toBe("© OpenStreetMap (ODbL) · Quelle: Deutscher Wetterdienst · Kurzzeitbaustellen: kurzfristig geplant, oft geändert; ersetzt weder Genehmigung noch Streckenkontrolle");
    // an answer with one source: its name
    expect(inView(card(credits([TOWN], {}, ["Ohne Gewähr."])))).toBe("Stadt Muster, ohne Gewähr");
    // a note the card prints itself is not said in other words beside the line
    expect(inView(card(`<p>Ohne Gewähr.</p>${credits([OSM], { [OSM.family]: ["Ohne Gewähr."] })}`))).toBe("© OpenStreetMap (ODbL)");
    expect(inView(card(credits([DWD], { dwd: ["© GeoBasis-DE / BKG 2021 (Daten modifiziert)"] })))).toBe("Quelle: Deutscher Wetterdienst · © GeoBasis-DE / BKG 2021 (Daten modifiziert)");
  });

  it("a publisher under two licences is named once, as the one that asks for more names it", () => {
    const road = (licence: string, line: string): Attribution => source(licence, licence, line);
    const twice = [road("open data (Autobahn GmbH)", "Staus: Die Autobahn GmbH des Bundes, open data"), road("GeoNutzV", "Baustellen: © Die Autobahn GmbH des Bundes 2026 — GeoNutzV, Daten verändert")];
    const noted = { [twice[0]!.family]: ["Ohne Gewähr."] };
    expect(inView(card(credits(twice, noted)))).toBe("© Die Autobahn GmbH des Bundes 2026, ohne Gewähr; Daten verändert");
  });
  it("words the card says at its data itself are not said on the line", () => {
    const note = "Für Muster liegt uns keine Umweltzonen-Grenze vor.";
    expect(inView(card(credits([OSM, TOWN], {}, [note])))).toMatch(/· Angaben: keine Umweltzone bekannt/u);
    const html = card(`<p data-said="zone_unknown">Keine Umweltzone bekannt.</p>${credits([OSM, TOWN], {}, [note])}`);
    expect([inView(html), inside(html).join(" ").includes(note)]).toEqual(["© OpenStreetMap (ODbL)", true]);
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
  const BKG = source("bkg", "dl-de/by-2-0", "Orte: © BKG (2026) dl-de/by-2-0, Daten verändert");
  const page = (body: string): string => leaves(`<!doctype html><html lang="de"><body><main>${body}</main></body></html>`);
  it("the notice of the BKG stands in view once on a page, at the first card with its data; the others hold it inside", () => {
    const html = page(`<article id="a">1${credits([TOWN])}</article><article id="b">2${credits([OSM, BKG])}</article><article id="c">3${credits([BKG])}</article><div>${sourcesLineHtml("de", credits([OSM, BKG]))}</div>`);
    expect(wellFormed(html)).toEqual([]);
    expect(all(html, ".sources__view").map((x) => text(x))).toEqual(["© OpenStreetMap (ODbL) · © BKG (2026) dl-de/by-2-0", "© OpenStreetMap (ODbL)"]);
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
    const LANDS = Array.from({ length: 12 }, (_, i) => source(`Land ${String.fromCharCode(65 + i)}`, "GeoNutzV", `Baustellen: © Land ${String.fromCharCode(65 + i)} 2026 — GeoNutzV, Daten verändert`));
    const BASES = Array.from({ length: 10 }, (_, i) => source(`Verbund ${String.fromCharCode(65 + i)}`, "ODbL 1.0", `Halte: Verbund ${String.fromCharCode(65 + i)}, ODbL 1.0`));
    const own = (html: string): string => text(all(html, ".sources__line").at(-1)!);
    const views = (html: string): readonly string[] => all(html, ".sources__view").map((x) => text(x));
    const end = (list: readonly Attribution[], notes: Notes = {}, loose: readonly string[] = []): string => `<section id="road"><h1>A7</h1><footer>${pageCreditsOf(credits(list, notes, loose), "end")}</footer><p>Fragen</p></section>`;
    it("names no publisher a card above names, however many there are, and holds them all", () => {
      const cards = [...LANDS, ...BASES].map((a) => `<article>1${credits([a], { [a.family]: ["Ohne Gewähr."] })}</article>`).join("");
      const html = page(cards + end([...LANDS, ...BASES], Object.fromEntries([...LANDS, ...BASES].map((a) => [a.family, ["Ohne Gewähr."]]))));
      expect(own(html).split("Baustellen: ")).toHaveLength(13);
      const line = all(html, ".sources__line").at(-1)!;
      expect([text(first(line, "summary")!), all(line, ".sources__view").length]).toEqual(["Quellen, Lizenzen und Hinweise", 0]);
      const names = views(html).flatMap((v) => v.split(" · ").map((x) => x.split(", ")[0]));
      expect(names).toHaveLength(22);
      expect(new Set(names).size).toBe(22);
      expect(html, "the last thing on the page").toMatch(/<p>Fragen<\/p><\/section><footer class="sources__line">.*<\/footer><\/main>/u);
    });
    it("names what stands above in a closed fold, in a card that is replaced, or nowhere", () => {
      const html = page(`<article>1${credits([LANDS[0]!])}</article><details><summary>x</summary><article>2${credits([LANDS[1]!])}</article></details><article data-card="/x">3${credits([BASES[0]!])}</article>${end([LANDS[0]!, LANDS[1]!, BASES[0]!, BASES[1]!])}`);
      expect(views(html).at(-1)).toBe("Verbund A (ODbL) · Verbund B (ODbL) · © Land B 2026, Daten verändert");
    });
    it("gives a number for a source a card above counts, and no words where no name stands", () => {
      const html = page(`<article>1${overviewOf(credits(LANDS))}</article><article>2${credits([NOTED, OSM], {}, [ROADWORKS])}</article>${end([...LANDS, NOTED, OSM], {}, [ROADWORKS])}`);
      const line = all(html, ".sources__line").at(-1)!;
      expect([text(first(line, "summary")!), all(line, ".sources__view").length]).toEqual(["Quellen, Lizenzen und Hinweise (14)", 0]);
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
    expect(shown("toll_collect_sid")).toBe("Toll Collect GmbH (SID), kann ungenau, unvollständig oder veraltet sein");
  });
});
