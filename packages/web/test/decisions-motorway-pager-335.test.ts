/** The pages of a motorway card's list: which rows are in view, which stand kept behind the line, what the line says and what it asks for. */
import { first } from "@viafrei/design/testing";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { cardHtml, listHtml } from "../src/blocks/motorway-card.js";
import { cardListOf, cardOpenOf, cardRowsOf, cardStepHtml, foldAfter, pageCard, wholeListLink, type CardPaging } from "../src/blocks/motorway-card-pager.js";
import { links, words } from "./fixtures/motorway-decisions.js";

const row = (i: number): string => `<li id="r${String(i)}">z${String(i)}<ul><li>innen</li></ul></li>`;
const some = (n: number, from = 1): string[] => Array.from({ length: n }, (_, i) => row(from + i));
const YOU = '<li class="mwk__you">hier</li>';
const card = (rows: readonly string[], o: { readonly count?: number; readonly cls?: string; readonly kind?: string } = {}): string =>
  cardHtml("de", o.kind ?? "parking", "Parken", o.count ?? rows.length, "", `<p>vor</p>${listHtml(rows)}<p>nach</p>`, o.cls === undefined ? {} : { cls: o.cls });
const ROAD: CardPaging = { lang: "de", road: "A7", exit: null, open: null };

/** Numbers by their runs: "1-3 14-16". */
const runs = (ns: readonly number[]): string => {
  const starts = ns.filter((n) => !ns.includes(n - 1));
  const ends = ns.filter((n) => !ns.includes(n + 1));
  return ns.length === 0 ? "-" : starts.map((n, i) => `${String(n)}-${String(ends[i])}`).join(" ");
};
/** The rows in view, those a phone keeps and those every screen keeps, and the words of the line. */
function seen(html: string): string {
  const rows = [...html.matchAll(/<li id="r(\d+)"([^>]*)>/gu)].map((m) => ({ n: Number(m[1]), cls: m[2]! }));
  const those = (mark: string): string => runs(rows.filter((x) => (mark === "" ? !/pcard__(?:rest|ph)/u.test(x.cls) : x.cls.includes(mark))).map((x) => x.n));
  const line = [...html.matchAll(/<summary[^>]*>([\s\S]*?)<\/summary>/gu)].map((m) => words(m[1]!)).join(" + ");
  return `view ${those("")}, phone ${those("pcard__ph")}, kept ${those("pcard__rest")}: ${line}`;
}

describe("a card's first page", () => {
  it.each<[string, string, CardPaging, number | undefined, string]>([
    ["one page: as it was written", card(some(5)), ROAD, undefined, "view 1-5, phone -, kept -: "],
    ["one more row stands behind the line", card(some(6)), ROAD, undefined, "view 1-5, phone -, kept 6-6: alle 6 anzeigen"],
    ["a full page of the pager asks for nothing", card(some(12)), ROAD, undefined, "view 1-5, phone -, kept 6-12: alle 12 anzeigen"],
    ["past it the line opens the page's others and the next step's", card(some(13)), ROAD, undefined, "view 1-5, phone -, kept 6-12: Nächste 8 (6–13 von 13)"],
    ["no steps: every row in the page", card(some(30)), ROAD, Infinity, "view 1-5, phone -, kept 6-30: alle 30 anzeigen"],
    ["a card cut by its read says how many there are", card(some(20), { count: 90, cls: "mwk--cut" }), ROAD, undefined, "view 1-5, phone -, kept 6-20: Nächste 15 (6–20 von 90)"],
    ["a cut card with fewer rows than a page", card(some(4), { count: 90, cls: "mwk--cut" }), ROAD, undefined, "view 1-4, phone -, kept -: "],
    ["a page smaller than what is in view", card(some(6)), ROAD, 4, "view 1-4, phone -, kept -: Nächste 2 (5–6 von 6)"],
  ])("%s", (_, html, p, size, said) => expect(seen(size === undefined ? pageCard(html, p) : pageCard(html, p, size))).toBe(said));

  it("leaves a card of one page, one without a list and one no filter knows as they are, and keeps what stands around the list", () => {
    for (const html of [card(some(5)), cardHtml("de", "parking", "Parken", 0, "", "<p>keine</p>"), card(some(30), { kind: "other" }), "<p>keine Karte</p>"]) expect(pageCard(html, ROAD)).toBe(html);
    expect(words(pageCard(card(some(6)), ROAD))).toMatch(/^Parken 6 Einträge vor z1 .* alle 6 anzeigen nach$/u);
  });

  it("the list it writes is the one its line names", () => {
    const html = pageCard(card(some(6)), ROAD);
    expect([html.includes('id="mwk-parking-rows"'), html.includes('aria-controls="mwk-parking-rows"')]).toEqual([true, true]);
  });
});

describe("a card around the visitor's place", () => {
  const around = (before: number, after: number): string => card([...some(before), YOU, ...some(after, before + 1)]);
  it.each<[string, string, number, string]>([
    ["five rows before it and five after it in view", around(8, 8), Infinity, "view 4-13, phone -, kept 1-3 14-16: alle 17 anzeigen"],
    ["at the start of the list", around(0, 8), Infinity, "view 1-5, phone -, kept 6-8: alle 9 anzeigen"],
    ["at its end", around(8, 0), Infinity, "view 4-8, phone -, kept 1-3: alle 9 anzeigen"],
    ["whose head counts more than it lists: all it lists", card([YOU, ...some(8)], { count: 90 }), Infinity, "view 1-5, phone -, kept 6-8: alle 9 anzeigen"],
    ["all of it in view", around(5, 5), Infinity, "view 1-10, phone -, kept -: "],
    ["in a list of more than one page", around(8, 8), 12, "view 4-11, phone -, kept 1-3: Nächste 5 (13–17 von 17)"],
  ])("%s", (_, html, size, said) => expect(seen(pageCard(html, ROAD, size))).toBe(said));
  it("its rows keep their order", () => {
    expect([...pageCard(around(8, 8), ROAD, Infinity).matchAll(/id="r(\d+)"/gu)].map((m) => Number(m[1]))).toEqual(Array.from({ length: 16 }, (_, i) => i + 1));
  });
});

describe("a card its address opens", () => {
  const open = (kind: "parking" | "jams", pages: number): CardPaging => ({ ...ROAD, open: { kind, pages } });
  it.each<[string, CardPaging, number, string]>([
    ["to two pages: all of them in view", open("parking", 2), 30, "view 1-24, phone -, kept -: Nächste 6 (25–30 von 30)"],
    ["to its end, which it says", open("parking", 3), 30, "view 1-30, phone -, kept -: "],
    ["another card stays as it is", open("jams", 2), 30, "view 1-5, phone -, kept 6-12: Nächste 19 (6–24 von 30)"],
  ])("%s", (_, p, n, said) => expect(seen(pageCard(card(some(n)), p))).toBe(said));
  it("the end is said of a list longer than a page alone", () => {
    expect(words(pageCard(card(some(30)), open("parking", 3)))).toContain("Ende der Liste (30 Einträge) nach");
    expect(pageCard(card(some(12)), open("parking", 3))).not.toContain("Ende der Liste");
  });
  it.each([
    ["parking=2", { kind: "parking", pages: 2 }],
    ["parking=99", { kind: "parking", pages: 99 }],
    ["parking=1", null],
    ["parking=100", null],
    ["parking=null", null],
    ["other=2", null],
    ["", null],
    ["parking=x&jams=3", { kind: "jams", pages: 3 }],
  ])("the address '%s' opens %j", (q, o) => expect(cardOpenOf(new URLSearchParams(q))).toEqual(o));
});

describe("the line after a list", () => {
  const exit = { lang: "de", road: "A7", exit: "kassel-süd" } as const;
  it("asks for the next rows of the page's road and exit, and leads to the page that holds the first of them", () => {
    const html = foldAfter(exit, "jams", 12, 40);
    expect(/data-more="([^"]*)"/u.exec(html)?.[1]).toBe("/fragment/more?card=jams&amp;lang=de&amp;road=A7&amp;exit=kassel-s%C3%BCd&amp;n=40&amp;from=13");
    expect(foldAfter(ROAD, "jams", 12, 40)).not.toContain("exit=");
    expect(links(html)).toEqual(["Einträge 13–24 anzeigen -> ?jams=2"]);
    expect(links(foldAfter(exit, "jams", 16, 40))).toEqual(["Einträge 17–28 anzeigen -> ?jams=2"]);
    expect(html).toContain('data-loaded="12 weitere Einträge geladen"');
    expect(first(html, ".pager")?.attrs.class).toBe("pcard__more pager");
    expect(first(foldAfter(exit, "jams", 12, 40, 12, 5), ".pager")?.attrs.class).toBe("pcard__more pcard__more--rows pager");
  });
  it("a phone that shows fewer rows has its own words; one that shows as many has not", () => {
    const html = foldAfter(ROAD, "jams", 12, 40, 12, 5, "", 3);
    expect(words(html)).toContain("Nächste 19 (6–24 von 40) Nächste 21 (4–24 von 40)");
    expect(html).toContain('data-loaded="19 weitere Einträge geladen" data-loaded-ph="21 weitere Einträge geladen"');
    for (const phone of [0, 5, 6]) expect(foldAfter(ROAD, "jams", 12, 40, 12, 5, "", phone)).not.toMatch(/phonly|loaded-ph/u);
  });
  it("leads to the whole list of a cut card", () => expect(links(wholeListLink("de", "jams"))).toEqual(["Alle Einträge anzeigen -> ?jams=99"]));
});

describe("a step of the line", () => {
  const list = cardListOf(card(some(30)))!;
  const step = (from: number, size?: number): string => (size === undefined ? cardStepHtml(ROAD, "parking", list, from) : cardStepHtml(ROAD, "parking", list, from, size));
  it("holds the rows after those shown, then the next line, and at the end that it is the end", () => {
    expect(seen(step(13))).toBe("view 13-24, phone -, kept -: Nächste 6 (25–30 von 30)");
    expect(seen(step(25))).toBe("view 25-30, phone -, kept -: ");
    expect(words(step(25))).toContain("Ende der Liste (30 Einträge)");
    expect([step(31), seen(step(3, 2))]).toEqual(["", "view 3-4, phone -, kept -: Nächste 2 (5–6 von 30)"]);
  });
});

describe("the list a card holds", () => {
  const ids = (html: string): (string | undefined)[] => (cardListOf(html)?.rows ?? []).map((r) => /id="r(\d+)"/u.exec(r)?.[1]);
  const rest = (inner: string): string => `<details class="pcard__more mwk__more"><summary>mehr</summary>${inner}</details>`;
  it("its rows, and those of the fold right after it, but of no list further on", () => {
    expect(ids(listHtml(some(2)))).toEqual(["1", "2"]);
    expect(ids(`<p>a</p>${listHtml(some(2))}${rest(listHtml(some(2, 3)))}<ul><li>x</li></ul>`)).toEqual(["1", "2", "3", "4"]);
    expect(ids(`${listHtml(some(2))}<p>a</p>${rest(listHtml(some(2, 3)))}`)).toEqual(["1", "2"]);
    expect(ids(`${listHtml(some(2))}${rest("<p>nichts</p>")}`)).toEqual(["1", "2"]);
    expect(cardListOf("<p>keine</p>")).toBeNull();
  });
  it("ends where its fold ends", () => {
    const html = `${listHtml(some(1))}${rest(listHtml(some(1, 2)))}`;
    expect(cardListOf(`<p>a</p>${html}<p>b</p>`)).toMatchObject({ start: 8, end: 8 + html.length });
    expect(cardListOf(`${listHtml(some(1))}<p>b</p>`)?.end).toBe(listHtml(some(1)).length);
  });
  it("of the page's card of the kind asked, and of no other", () => {
    const page = `<main>${card(some(1), { kind: "jams" })}${card(some(2, 2))}</main>`;
    expect(cardRowsOf(page, "parking")?.rows.map((r) => /id="r(\d+)"/u.exec(r)?.[1])).toEqual(["2", "3"]);
    expect(cardRowsOf(card(some(1)), "parking")?.rows).toHaveLength(1);
    expect([cardRowsOf("<p>nichts</p>", "fuel"), cardRowsOf(page, "fuel"), cardRowsOf(`${cardHtml("de", "fuel", "x", 0, "", "")}${page}`, "fuel")]).toEqual([null, null, null]);
  });
  it("a card that is not closed is an error, not a shorter list", () => expect(() => cardListOf(listHtml(some(1)).replace(/<\/ul>$/u, ""))).toThrow("unclosed <ul>"));
});

describe("on a phone that shows three rows", () => {
  let phone: { readonly pageCard: typeof pageCard };
  beforeAll(async () => {
    vi.stubEnv("WEB_FOLD_CARD_ROWS_PHONE", "3");
    vi.resetModules();
    phone = await import("../src/blocks/motorway-card-pager.js");
  });
  afterAll(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });
  it.each<[string, string, string]>([
    ["a page of three", card(some(3)), "view 1-3, phone -, kept -: "],
    ["a page a desktop shows whole has a line of its own", card(some(5)), "view 1-3, phone 4-5, kept -: alle 5 anzeigen"],
    ["a longer list: the steps' line in both words", card(some(13)), "view 1-3, phone 4-5, kept 6-12: Nächste 8 (6–13 von 13) Nächste 10 (4–13 von 13)"],
    ["a cut card's line in both words", card(some(20), { count: 90, cls: "mwk--cut" }), "view 1-3, phone 4-5, kept 6-20: Nächste 15 (6–20 von 90) Nächste 17 (4–20 von 90)"],
    ["around the visitor's place the page is the desktop's", card([YOU, ...some(20)]), "view 1-5, phone -, kept 6-11: Nächste 15 (7–21 von 21)"],
  ])("%s", (_, html, said) => expect(seen(phone.pageCard(html, ROAD))).toBe(said));
});
