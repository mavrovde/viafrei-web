/** The search on a motorway's page: what a query matches and how well, the names offered for one that found nothing, and what a result says and links. */
import { all, first, text } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import { type RoadJunction } from "../src/blocks/motorway-first.js";
import { foldSearch, MOTORWAY_SEARCH_MAX, motorwaySearchHtml, queryOf, scoreOf, suggestions, textOf } from "../src/blocks/motorway-search.js";
import type { Lang } from "../src/site/pages.js";
import { each, hours, links, NOON, words } from "./fixtures/motorway-decisions.js";

const junction = (o: Partial<RoadJunction> = {}): RoadJunction => ({ id: "1", number: "33", name: "AS Kassel-Nord", kind: "junction", state: "06", lat: 51.3, lon: 9.5, ...o });

describe("a query", () => {
  it("folded: small letters, umlauts spelled out, other accents dropped, anything else a blank", () => {
    expect(["ÄÖÜß", "Café", "Köln-Mülheim", "A 7/2"].map(foldSearch)).toEqual(["aeoeuess", "cafe", "koeln muelheim", "a 7 2"]);
  });
  it.each<[string, readonly string[], string | null]>([
    [" Raststätte  Kassel ", ["rast", "kassel"], null],
    ["33", ["33"], "33"],
    ["AS 33a", ["as", "33a"], "33a"],
    ["Ausfahrt 7", ["as", "7"], "7"],
    ["1234", ["1234"], null],
    ["Kassel 33", ["kassel", "33"], null],
    ["33 b", ["33", "b"], null],
    ["?!", [], null],
  ])("%s", (raw, asked, number) => expect(queryOf(raw)).toEqual({ raw: raw.trim(), words: asked, number }));
  it("no longer than the box takes", () => expect(queryOf(`${"a".repeat(MOTORWAY_SEARCH_MAX - 1)} bc`).raw).toBe("a".repeat(MOTORWAY_SEARCH_MAX - 1)));
});

describe("how well a junction matches", () => {
  const score = (q: string, name: string, no: string | null = "33"): number => scoreOf(queryOf(q), { text: name, no, junction: junction() });
  it.each<[string, string, string, number]>([
    ["its number", "33", "AS Kassel-Nord", 1000],
    ["its number with its type", "AS 33", "AS Kassel-Nord", 1000],
    ["its whole name", "kassel nord", "AS Kassel-Nord", 1000],
    ["the start of its name", "Kass", "AS Kassel-Nord", 800],
    ["a later word", "Nord", "AS Kassel-Nord", 600],
    ["a part of a word", "assel", "AS Kassel-Nord", 600],
    ["its start with a part of a word", "Kassel ord", "AS Kassel-Nord", 600],
    ["three letters inside a word", "ass", "AS Kassel-Nord", 600],
    ["two are too few", "ss", "AS Kassel-Nord", 0],
    ["one word that is not there", "Kassel Süd", "AS Kassel-Nord", 0],
    ["the type asked", "Ausfahrt Kassel", "AS Kassel-Nord", 800],
    ["another type", "Kreuz Kassel", "AS Kassel-Nord", 0],
    ["a type where the name states none", "Kreuz Kassel", "Kassel-Nord", 800],
    ["a type alone", "AS", "AS Kassel-Nord", 0],
    ["nothing", "?", "AS Kassel-Nord", 0],
  ])("%s: %s", (_, q, name, is) => expect(score(q, name)).toBe(is));
  it("a number written with a blank or a capital; none stated matches none", () => {
    expect([score("33a", "Kassel", "33 A"), score("33", "Kassel", "34"), score("33", "Kassel", null), scoreOf(queryOf("Kass"), { text: "Kassel", junction: junction() })]).toEqual([1000, 0, 0, 800]);
  });
});

it.each<[string, string, number]>([
  ["Sperrung", "Sperrung bei Kassel", 150],
  ["Kassel", "Sperrung bei Kassel", 100],
  ["assel", "Sperrung bei Kassel", 100],
  ["Ausfahrt", "Ausfahrt gesperrt", 100],
  ["Kreuz", "Ausfahrt gesperrt", 0],
  ["Bonn", "Sperrung bei Kassel", 0],
  ["?", "Sperrung bei Kassel", 0],
])("a row: %s in %s", (q, row, is) => expect(scoreOf(queryOf(q), { text: row })).toBe(is));

describe("the names offered for a query that found nothing", () => {
  it.each<[string, readonly string[], readonly string[]]>([
    ["Kasel", ["AS Kassel", "AS Bonn"], ["AS Kassel"]],
    ["AS Kasel", ["Kassel"], ["Kassel"]],
    // a letter more, a letter less, a letter changed; two of them in a short name, no more
    ["Bonnn", ["Bonn"], ["Bonn"]],
    ["Bom", ["Bonn"], ["Bonn"]],
    ["Berlin", ["Bernau"], []],
    // a third of a longer one
    ["Leverkusen", ["Leverkxxxx"], ["Leverkxxxx"]],
    ["Leverkusen", ["Leverxxxxx"], []],
    // the start of a long name counts, a little less
    ["Kassl", ["Kassel-Wilhelmshöhe"], ["Kassel-Wilhelmshöhe"]],
    ["Kassl", ["Kassel-Wilhelmshöhe", "Kasse"], ["Kasse", "Kassel-Wilhelmshöhe"]],
    ["Bonn", ["Axnn", "Bonx"], ["Bonx", "Axnn"]],
    ["Wxyzbonn", ["Bonn"], []],
    ["x", ["y"], []],
    ["xy", ["xz"], ["xz"]],
    ["Bonn", ["Bonx", "Bona", "Bonx"], ["Bona", "Bonx"]],
    ["Bonn", ["Bona", "Bonb", "Bonc", "Bond", "Bone", "Bonf"], ["Bona", "Bonb", "Bonc", "Bond", "Bone"]],
  ])("%s of %j", (q, names, near) => expect(suggestions(q, names)).toEqual(near));
});

it("the text of a piece of markup", () => {
  expect(["<p>a</p><b>b</b>", " a  b ", "x<!-- c -->y", "a &lt; b &amp; &quot;c&quot; &#39;d&#x27;&nbsp;e &euro;", "a < b", "a <b>c</b> < d", "ab<i>c"].map(textOf)).toEqual(["a b", "a b", "x y", "a < b & \"c\" 'd' e &euro;", "a < b", "a c < d", "ab c"]);
});

describe("the search on the page", () => {
  const time = (h: number): string => `<time datetime="${hours(h)}">x</time>`;
  const CARD = (kind: string, rows: string, header = "", tag = "section"): string => `<${tag} class="pcard mwk" id="mwk-${kind}"><header>${header}</header><ul>${rows}</ul></${tag}>`;
  type Asked = { readonly lang?: Lang; readonly js?: readonly RoadJunction[] | null; readonly road?: string };
  const search = (find: string, page = "", { lang = "de", js = [], road = "A7" }: Asked = {}): string => motorwaySearchHtml(lang, { road, junctions: js, find, page, slug: (j) => `exit-${j.id}` }, NOON);
  const hits = (html: string): string[] => each(html, "li");
  const heads = (html: string): string[] => each(html, "h3");
  const status = (html: string): string => each(html, "p", 'role="status"')[0] ?? "";
  const hint = (o: Asked): string => /zum Beispiel (.+), AS 33/u.exec(each(search("", "", o), "p")[0]!)![1]!;

  it("the box alone without a text, with the text in it else", () => {
    const [bare, asked] = [search(" "), search(" Kassel & Co ")];
    expect([first(bare, "input")?.attrs["value"], all(bare, "h2"), status(bare)]).toEqual(["", [], ""]);
    expect([first(asked, "input")?.attrs["value"], each(asked, "h2")]).toEqual(["Kassel & Co", ["Suche auf der A7"]]);
    expect(first(asked, "form")?.attrs["action"]).toBe("/de/autobahn/a7#mw-search");
  });
  it("its example is an exit of this road, else any junction of a name, else the road", () => {
    const [cross, exit, typed] = [junction({ name: "Kreuz X", kind: "interchange" }), junction({ name: "Bonn" }), junction({ name: "AS  Ulm", kind: "other" })];
    expect([hint({ js: [cross, exit] }), hint({ js: [cross, typed, exit] }), hint({ js: [junction({ name: "", kind: "interchange" }), cross] }), hint({ js: [] }), hint({ js: null })]).toEqual(["Bonn", "Ulm", "Kreuz X", "A7", "A7"]);
  });

  const ROUTE = '<li id="mw-j-1">x</li><li id="mw-land-06">x</li>';
  it("a junction the page shows: its row, its kilometre, the Stand, its section and the map", () => {
    const html = search("Kassel", ROUTE, { js: [junction({ km: 300.1 }), junction({ id: "2", name: "Kassel-Ost" })] });
    expect(hits(html)).toEqual(["AS Kassel-Nord (33) · 300 km ab Anfang der Strecke · Stand 12:00 · Abschnitt um AS Kassel-Nord zeigen · Karte"]);
    expect(links(html).slice(1, 3)).toEqual(["AS Kassel-Nord (33) -> #mw-j-1", "Abschnitt um AS Kassel-Nord zeigen -> /de/autobahn/a7/exit-1"]);
    expect([status(html), heads(html)]).toEqual(["1 Treffer für „Kassel“ · Suche zurücksetzen", ["Anschlussstellen, Kreuze und Dreiecke"]]);
  });
  it.each<[string, Partial<RoadJunction>]>([["no number", { number: null }], ["an empty one", { number: "" }], ["no kilometre", { km: null }], ["one that is none", { km: Number.NaN }]])("a junction with %s", (_, o) => {
    expect(hits(search("Kassel", ROUTE, { js: [junction(o)] }))[0]).toMatch(/^AS Kassel-Nord(?: \(33\))? · Stand 12:00/u);
  });
  it("without a number there is no bracket", () => {
    for (const number of [null, ""]) expect(hits(search("Kassel", ROUTE, { js: [junction({ number })] }))[0]).toMatch(/^AS Kassel-Nord · /u);
  });
  it("a Land the route marks, by its name here and in German, once", () => {
    const js = [junction({ name: "x" }), junction({ id: "2", name: "y" }), junction({ id: "3", name: "z", state: null }), junction({ id: "4", state: "05" })];
    const page = `${ROUTE}<i id="mw-land-05"></i>`;
    expect(hits(search("Hessen", page, { js }))).toEqual(["Hessen · Stand 12:00"]);
    expect(hits(search("Hessen", page, { js, lang: "fr" }))).toEqual([expect.stringMatching(/^Hesse \/ Hessen · /u)]);
    expect(links(search("Hessen", page, { js }))[1]).toBe("Hessen -> #mw-land-06");
    expect(hits(search("Hessen", "", { js }))).toEqual([]);
    expect(hits(search("99", '<i id="mw-land-99"></i>', { js: [junction({ state: "99", number: null, name: "x" })] }))).toEqual(["99 · Stand 12:00"]);
  });

  it("a card's row: its own words without its map link, its anchor, its time or the card's, its place", () => {
    const map = ' · <a href="https://www.openstreetmap.org/?mlat=51.3&amp;mlon=9.5#map=15" rel="noopener noreferrer nofollow">Karte</a><!--vf-map:de:p:51.3,9.5-->';
    const page = CARD("closures", `<li id="r1">Sperrung Nord ${time(-1)}${map}</li><li>Sperrung Süd</li><li> </li>`, time(-2));
    const html = search("Sperrung", page);
    expect(hits(html)).toEqual(["Sperrung Nord x · Stand 11:00 · Karte", "Sperrung Süd · Stand 10:00"]);
    expect(links(html).filter((x) => x.startsWith("Sperrung"))).toEqual(["Sperrung Nord x -> #r1", "Sperrung Süd -> #mwk-closures"]);
    expect(heads(html)).toEqual(["Sperrungen"]);
  });
  it("without any time none is said, nor for one that is none", () => {
    expect(hits(search("Sperrung", CARD("closures", "<li>Sperrung</li>")))).toEqual(["Sperrung"]);
    expect(hits(search("Sperrung", CARD("closures", '<li>Sperrung <time datetime="bald">x</time></li>')))).toEqual(["Sperrung x"]);
  });
  it("each card's rows are its own: closed by its own tag, cut off by the next card, or by the page's end", () => {
    const of = (page: string): readonly [string[], string[]] => [heads(search("Wort", page)), hits(search("Wort", page))];
    const after = "<li>Wort danach</li>";
    expect(of(CARD("closures", "<li>Wort eins</li>") + after + CARD("jams", "<li>Wort zwei</li>") + after)).toEqual([["Sperrungen", "Staus"], ["Wort eins", "Wort zwei"]]);
    expect(of(`${CARD("closures", "<li>Wort eins</section>x</li>", "", "details")}${after}`)).toEqual([["Sperrungen"], ["Wort eins x"]]);
    expect(of(`${CARD("closures", "<li>Wort <details>eins</details></li>")}`)[1]).toEqual(["Wort eins"]);
    expect(of(`<section class="pcard mwk" id="mwk-closures"><li>Wort eins</li>${CARD("jams", "<li>Wort zwei</li>")}`)[1]).toEqual(["Wort eins", "Wort zwei"]);
    expect(of('<section class="pcard mwk" id="mwk-closures"><li>Wort eins</li><li>Wort zwei</li>')[1]).toEqual(["Wort eins", "Wort zwei"]);
    expect(status(search("Wort", CARD("foo", "<li>Wort</li>") + CARD("jams", "<li>Wort</li>")))).toMatch(/^1 Treffer/u);
  });
  it("the rules' lines, and no line after them", () => {
    const html = search("Tempo", '<section id="mw-rules"><p>Tempo 130</p><p> </p><ul><li class="x">Tempo im Tunnel</li></ul></section><p>Tempo sonst</p>');
    expect([heads(html), hits(html)]).toEqual([["Regeln"], ["Tempo 130 · Stand 12:00", "Tempo im Tunnel · Stand 12:00"]]);
    expect(links(html).at(-1)).toBe("Tempo im Tunnel -> #mw-rules");
    expect(hits(search("Tempo", "<p>Tempo sonst</p>"))).toEqual([]);
  });

  it("the best result's group first, then the page's order; the best first within one", () => {
    const page = `${ROUTE}${CARD("jams", "<li>Stau vor Kassel</li><li>Kassel Stau</li>")}${CARD("closures", "<li>Sperrung Kassel</li>")}<section id="mw-rules"><p>Kassel Regel</p></section>`;
    const of = (js: readonly RoadJunction[]) => heads(search("Kassel", page, { js }));
    expect(of([junction()])).toEqual(["Anschlussstellen, Kreuze und Dreiecke", "Sperrungen", "Staus", "Regeln"]);
    expect(of([])).toEqual(["Staus", "Sperrungen", "Regeln"]);
    expect(hits(search("Kassel", page)).slice(0, 2)).toEqual(["Kassel Stau", "Stau vor Kassel"]);
  });
  it("twelve of a group, the rest counted", () => {
    const of = (n: number): readonly [number, string[]] => {
      const html = search("Stau", CARD("jams", "<li>Stau</li>".repeat(n)));
      return [hits(html).length, all(html, "p.motorway__note").slice(1).map(text)];
    };
    expect([of(12), of(14)]).toEqual([[12, []], [12, ["und 2 weitere – genauer suchen"]]]);
  });
  it("a long row is cut, one that just fits is not", () => {
    const of = (n: number): string => words(text(first(search("aaa", CARD("jams", `<li>${"a".repeat(n - 3)} bb</li>`)), "li a")!));
    expect([of(180), of(183), of(181)]).toEqual([`${"a".repeat(177)} bb`, `${"a".repeat(179)}…`, `${"a".repeat(178)}…`]);
  });

  it("nothing found: said so, the nearest names, and the search of every motorway with as much as it takes", () => {
    const html = search("Kassl", ROUTE, { js: [junction()] });
    expect(status(html)).toBe("Auf der A7 nichts gefunden für „Kassl“. · Suche zurücksetzen");
    expect(links(html)).toEqual(["Suche zurücksetzen -> /de/autobahn/a7", "AS Kassel-Nord -> /de/autobahn/a7?find=AS%20Kassel-Nord#mw-search", "In allen Autobahnen suchen -> /de/autobahn?q=Kassl"]);
    expect(each(html, "p", "mws__did")).toEqual(["Meinten Sie: AS Kassel-Nord"]);
    const none = search("q".repeat(50), ROUTE, { js: null });
    expect([all(none, ".mws__did"), links(none).at(-1)]).toEqual([[], `In allen Autobahnen suchen -> /de/autobahn?q=${"q".repeat(40)}`]);
  });
});
