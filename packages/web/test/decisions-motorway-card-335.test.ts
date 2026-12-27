/** One motorway card's frame, and where each card of the page stands: the order, the quiet line, the block of bridges and borders. */
import { describe, expect, it } from "vitest";
import type { BlockRead } from "../src/blocks/common.js";
import { ampelHowHtml, ampelSvgHtml } from "../src/blocks/motorway-ampel-parts.js";
import { cardErrorHtml, cardHtml, freshHtml, layoutCardsHtml, sourceFreshHtml, warningsFreshHtml } from "../src/blocks/motorway-card.js";
import { answer, each, hours, NOON, words } from "./fixtures/motorway-decisions.js";

type Seen = { readonly family: string; readonly dataAsOf: string | null; readonly stale?: boolean; readonly lastCheckedAt?: string };
const seen = (freshness: readonly Seen[], stale = false): BlockRead => answer({}, [], { stale, meta: { freshness } });
const of = (family: string, h: number | null, o: Partial<Seen> = {}): Seen => ({ family, dataAsOf: h === null ? null : hours(h), ...o });
const LIVE = "aktuell · Stand";
const OLD = "veraltet · Stand";

describe("how fresh a card is called", () => {
  it.each<[string, BlockRead, string | undefined, string]>([
    ["the freshest source's time", seen([of("a", -3), of("b", -1)]), undefined, `${LIVE} 11:00`],
    ["the asked source's own", seen([of("a", -3), of("b", -1)]), "a", `${LIVE} 09:00`],
    ["an asked source past its cadence", seen([of("a", -3, { stale: true }), of("b", -1)]), "a", `${OLD} 09:00`],
    ["a copy kept past its life", seen([of("a", -3)], true), undefined, `${OLD} 09:00`],
    ["no source's time: when the answer was written", answer({}), undefined, `${LIVE} 12:00`],
  ])("%s", (_, r, family, said) => expect(words(freshHtml("de", r, NOON, family))).toBe(said));

  it.each<[string, BlockRead, string]>([
    ["its data's time", seen([of("a", -3, { lastCheckedAt: hours(-1) }), of("b", 0)]), `${LIVE} 09:00`],
    ["else when it was last checked", seen([of("a", null, { lastCheckedAt: hours(-1) }), of("b", 0)]), `${LIVE} 11:00`],
    ["past its cadence", seen([of("a", -3, { stale: true })]), `${OLD} 09:00`],
    ["of a kept copy", seen([of("a", -3)], true), `${OLD} 09:00`],
    ["with no time of its own it has no sign, whatever another source says", seen([of("a", null), of("b", 0)]), ""],
    ["nor has one the answer does not name", seen([of("b", 0)]), ""],
  ])("one source alone: %s", (_, r, said) => expect(words(sourceFreshHtml("de", r, NOON, "a"))).toBe(said));

  it.each<[string, BlockRead, string]>([
    ["current warnings: the answer's sign", seen([of("dwd_warnings", -3), of("roads", -1)]), `${LIVE} 11:00`],
    ["old ones: their own time, though another weather source is current", seen([of("dwd_warnings", -3, { stale: true }), of("roads", -1)]), `${OLD} 09:00`],
    ["old ones of an unknown time: no sign", seen([of("dwd_warnings", null, { stale: true }), of("roads", -1)]), ""],
  ])("%s", (_, r, said) => expect(words(warningsFreshHtml("de", r, NOON))).toBe(said));
});

const RETRY = { href: "/f?a=1&b", waitsMs: [500, 2000] };
const card = (kind: string, n: number | null, body = `<p>${kind}</p>`, fresh = ""): string => cardHtml("de", kind, kind.toUpperCase(), n, fresh, body);

describe("a card's frame", () => {
  it("a count when there is one, the foot after the body, out of a search engine's snippet when asked", () => {
    expect(words(card("jams", 2))).toBe("JAMS 2 Einträge jams");
    expect(words(card("jams", null))).toBe("JAMS jams");
    expect(words(cardHtml("de", "jams", "Staus", 0, "", "<p>a</p>", { foot: "<p>b</p>" }))).toBe("Staus 0 Einträge a b");
    expect([cardHtml("de", "jams", "x", 0, "", "", { nosnippet: true }), card("jams", 0)].map((x) => x.includes("data-nosnippet"))).toEqual([true, false]);
  });
  it("a card that is asked again carries where and when, and beside its error the sentence for the while, hidden", () => {
    const html = cardHtml("de", "jams", "x", null, "", "", { retry: RETRY, cls: "own" });
    expect(html).toContain('data-retry="/f?a=1&amp;b" data-retry-waits="500,2000"');
    expect(/^<section class="([^"]*)"/u.exec(html)?.[1]).toBe("pcard mwk own mwk--retry");
    expect(/^<section class="([^"]*)"/u.exec(card("jams", 1))?.[1]).toBe("pcard mwk");
    expect(cardErrorHtml("de", "Fehler", RETRY).match(/ hidden>/gu)).toHaveLength(1);
    expect(cardErrorHtml("de", "Fehler", undefined)).toBe('<p class="motorway__error">Fehler</p>');
  });
});

describe("where the cards stand", () => {
  const laid = (cards: readonly string[], checked: Date | null = null) => layoutCardsHtml("de", cards, checked, NOON);
  const places = (cards: readonly string[]) => (({ grid, ref, quiet }) => ({ grid, ref, quiet }))(laid(cards));
  const ERROR = cardErrorHtml("de", "Fehler", undefined);

  it("danger first, then the route, then the services; within one, cards with entries first and then the page's own order", () => {
    const cards = [card("parking", 2), card("detours", null), card("planned", 0, ERROR), card("roadworks", 1), "", card("jams", 1), card("closures", null)];
    expect(places(cards)).toEqual({ grid: ["closures", "jams", "roadworks", "detours", "planned", "parking"], ref: [], quiet: [] });
  });

  it("a card that holds nothing stands in the quiet line, one that could not be read in the grid; bridges and borders apart", () => {
    const cards = [card("borders", 3), card("bridges", 1), card("jams", 0), card("fuel", 0), card("closures", 0, ERROR), card("weather", null)];
    expect(places(cards)).toEqual({ grid: ["weather", "closures"], ref: ["bridges", "borders"], quiet: ["jams", "fuel"] });
    expect(places([card("bridges", 0)])).toEqual({ grid: [], ref: [], quiet: ["bridges"] });
  });

  it("each part is written only when a card stands in it, the quiet one with its time when that is known", () => {
    const parts = (cards: readonly string[], at: Date | null = null): string[] => [...laid(cards, at).html.matchAll(/ id="(mw-[a-z]+)"/gu)].map((m) => m[1]!);
    expect([parts([card("jams", 1)]), parts([card("bridges", 1)]), parts([card("jams", 0)]), parts([])]).toEqual([["mw-cards"], ["mw-ref"], ["mw-quiet"], []]);
    expect(words(laid([card("jams", 0)], new Date(hours(-1))).html)).toBe("Nichts gemeldet: JAMS jams geprüft 11:00");
    expect(words(laid([card("jams", 0)]).html)).toBe("Nichts gemeldet: JAMS jams");
  });

  it("a card of the quiet line keeps its words under its fold; that its source is old stands outside it", () => {
    const old = '<i class="fresh fresh--stale">ALT</i>';
    const html = laid([card("jams", 0, "<p>keine</p>", old), card("fuel", 0, "<p>keine</p>", '<i class="fresh">NEU</i>')]).html;
    expect(each(html, "summary")).toEqual(["JAMS ALT", "FUEL"]);
    expect(each(html, "div", "mwk__foldbody")).toEqual(["keine", "NEU keine"]);
    expect(html).not.toContain("section>");
  });

  it("closures and jams stand over all columns, and break the columns beside them", () => {
    const tall = "<p>word word word</p>".repeat(9);
    const breaks = (kinds: readonly string[]): number => (laid(kinds.map((k) => card(k, 1, tall))).html.match(/class="pk pk2"/gu) ?? []).length;
    // three cards in two columns need one break; the two wide ones are in no column
    expect([breaks(["warnings", "weather", "roadweather"]), breaks(["closures", "warnings", "weather"]), breaks(["jams", "warnings", "weather"])]).toEqual([1, 0, 0]);
  });

  it("refuses what is no card of the page, or is not written as one", () => {
    expect(() => laid([card("other", 1)])).toThrow("not a motorway card");
    expect(() => laid(["<p>x</p>"])).toThrow("not a motorway card");
    const quiet = card("jams", 0);
    for (const broken of [`${quiet}<p>x</p>`, quiet.replace(' aria-labelledby="mwk-jams-t"', ""), quiet.replace("<h3", "<h2")]) expect(() => laid([broken])).toThrow("out of its contract: jams");
  });
});

describe("the drawn signal", () => {
  it("lights the one lamp the answer states, and names it", () => {
    const html = ampelSvgHtml("de", "yellow", "mw", "why");
    expect([...html.matchAll(/ampel__lamp--(\w+) is-on/gu)].map((m) => m[1])).toEqual(["yellow"]);
    expect(html.match(/<text class="ampel__label is-on"/gu)).toHaveLength(1);
    expect([...html.matchAll(/cy="(\d+)"/gu)].map((m) => Number(m[1]))).toEqual([24, 64, 104]);
    expect([...html.matchAll(/ y="(\d+)">/gu)].map((m) => Number(m[1]))).toEqual([29, 69, 109]);
  });
  it("its rule says the figures it is drawn by", () => {
    const rules = each(ampelHowHtml("de"), "li");
    expect(rules).toHaveLength(6);
    expect([rules[0]!.includes("3–4") && rules[0]!.includes("30"), rules[1]!.includes("1–2"), rules[3]!.includes("2,0 km")]).toEqual([true, true, true]);
  });
});
