/** A place page's first block: its lamp, its counted sentence or the reason in its place, the rows it links to, its sources and chips. */
import { describe, expect, it } from "vitest";
import type { BlockRead } from "../src/blocks/common.js";
import { creditsIn } from "../src/lib/sources-line.js";
import { shortSource } from "@viafrei/design";
import { placeFirstHtml, rowsCountOf, type CardJump } from "../src/blocks/place-cards.js";
import type { Situation } from "../src/features/situation/situation.js";
import { answer, credit, each, hours, links, NOON, report, words } from "./fixtures/motorway-decisions.js";

type Row = Readonly<Record<string, unknown>>;
const AT = { lat: 51.3, lon: 9.5 };
const row = (kind: string, o: Row = {}): Situation => ({ ...report("closures", { kind, road: "B 3", location: AT, sourceFamily: "polizei", ...o }).s });
const CLOSURE = { kind: "closure", blocked: true };
const LATER = { from: hours(5), until: null };
const read = (situations: readonly unknown[], o: Parameters<typeof answer>[2] = {}): BlockRead => answer({ situations }, ["polizei", "autobahn", "osm"], o);

type Asked = { readonly lamp?: string; readonly reason?: string; readonly cards?: readonly CardJump[]; readonly credits?: readonly string[] };
const first = (r: BlockRead | null, { lamp = "red", reason, cards = [], credits = [] }: Asked = {}): string => placeFirstHtml("de", `<div class="ampel ampel--${lamp}">`, reason, r, cards, NOON, AT, credits);
/** The sentence beside the lamp, without the lamp's own word. */
const status = (html: string): string => (each(html, "p", 'class="statusline[^"]*"')[0] ?? "").replace(/^\S+ /u, "");
const colour = (html: string): string => /statusline--(\w+)/u.exec(html)?.[1] ?? "";
const linked = (html: string): string[] => links(/<ul class="topitems"[\s\S]*?<\/ul>/u.exec(html)?.[0] ?? "");
const items = (html: string): string[] => each(html, "li", 'class="topitems__row[^"]*"');
/** The publishers the block credits. */
const sources = (html: string): string[] => [...new Set(each(creditsIn(html), "p", "credit").map((x) => shortSource(x.split(" · ")[0]!)))];
const DWD = '<p class="credit" lang="de">Quelle: Deutscher Wetterdienst</p>';

describe("the lamp and its sentence", () => {
  it.each([["red", "red"], ["yellow", "amber"], ["green", "green"], ["pink", "unknown"]])("the Ampel's %s", (lamp, shown) => expect(colour(first(read([]), { lamp }))).toBe(shown));
  it.each<[string, BlockRead | null]>([["a read that failed", null], ["an answer that is none", answer([])], ["an answer without its list", answer({})]])("%s: unknown, with no Stand and no reason", (_, r) => {
    const html = first(r, { reason: "Sturm", credits: [DWD] });
    expect([colour(html), status(html), items(html), sources(html)]).toEqual(["unknown", "Lage derzeit unbekannt", [], []]);
  });
  it("each kind counted, in the order of its weight; a kind without a word of its own is a warning", () => {
    const rows = [null, row("roadworks"), row("roadworks"), row("hazard"), row("jam"), row("accident"), row("closure")];
    expect(status(first(read(rows)))).toBe("1 Sperrung, 2 Staus, 1 Warnmeldung, 2 Baustellen · Stand 12:00");
    expect(status(first(read([row("jam")])))).toBe("1 Stau · Stand 12:00");
  });
  it("what is still to come is listed where nothing holds now, and not counted", () => {
    const html = first(read([row("closure", { ...CLOSURE, validity: LATER }), row("roadworks", { validity: LATER })]));
    expect([status(html), items(html).length]).toEqual(["Nach unseren Quellen (Stand 12:00) nichts in Kraft gemeldet — keine Garantie für freie Fahrt. · Stand 12:00", 2]);
  });
  it("no more than the roads card reads", () => expect(status(first(read(Array.from({ length: 25 }, () => row("jam")))))).toContain("20 Staus"));
  it.each<[string, readonly unknown[], Asked, Parameters<typeof answer>[2], string]>([
    ["nothing reported", [], { lamp: "green", reason: "Sturm" }, {}, "Derzeit nichts gemeldet"],
    ["the Ampel's reason under a lamp that is not green", [], { reason: "Sturm" }, {}, "Sturm"],
    ["no reason to name", [], {}, {}, "Derzeit nichts gemeldet"],
    ["rows are counted before a reason", [row("jam")], { reason: "Sturm" }, {}, "1 Stau"],
    ["a source did not answer", [], { lamp: "green" }, { meta: { warnings: [{ code: "partial", detail: "The entries of these sources may be missing: x" }] } }, "Nicht jede Quelle hat gerade geantwortet: Sperrungen und andere Meldungen können hier fehlen."],
    ["only a closure still to come", [row("closure", { ...CLOSURE, validity: LATER })], { lamp: "green" }, {}, "Nach unseren Quellen (Stand 12:00) nichts in Kraft gemeldet — keine Garantie für freie Fahrt."],
  ])("%s", (_, rows, asked, o, sentence) => expect(status(first(read(rows, o), asked))).toBe(`${sentence} · Stand 12:00`));
});

describe("what a report without a road and a stretch is about", () => {
  const named = (place: unknown): string => linked(first(read([row("roadworks", { road: null, position: null, place, title: null })])))[0]!.replace(/ -> .*$/u, "");
  it("the street its publisher names, up to a length; else its kind", () => {
    const long = "S".repeat(80);
    expect([named("Domstraße"), named(long)]).toEqual(["Domstraße", long]);
    const kind = named(null);
    expect(kind).not.toBe("");
    expect([named(" "), named(`${long}S`)]).toEqual([kind, kind]);
  });
});

describe("the rows it lists", () => {
  const at = (junctionFrom: string | null, junctionTo: string | null = null): Row => ({ position: { junctionFrom, junctionTo } });
  it.each<[string, Row, string]>([
    ["the road alone", {}, "B 3"],
    ["the road and its stretch", at("Kassel", "Baunatal"), "B 3 Kassel – Baunatal"],
    ["one end", at(" ", "Baunatal"), "B 3 Baunatal"],
    ["the other end", at("Kassel"), "B 3 Kassel"],
    ["a stretch of no road", { ...at("Kassel"), road: null }, "Kassel"],
    ["neither: what it is", { road: null }, "Verkehrsmeldung"],
  ])("%s", (_, o, where) => expect(linked(first(read([row("jam", o)]))).map((x) => x.split(" -> ")[0]!.replaceAll(" - ", " – "))).toEqual([where]));

  it("each with its word and its time", () => {
    const html = first(read([row("roadworks", { validity: { from: hours(-2), until: hours(3) } }), row("closure"), row("accident"), row("other", { validity: { from: hours(-2), until: hours(3) } })]));
    expect(items(html)).toEqual(["Sperrung B 3", "Stau B 3 · seit 10:00", "Störung B 3 · bis 15:00", "Baustelle B 3 · seit 10:00 · bis 15:00"]);
  });

  it("a row its card lists is linked itself, one it does not list by the card that holds it", () => {
    const jams = Array.from({ length: 5 }, (_, i) => row("jam", { road: `B ${String(i + 1)}`, location: { lat: 51.3 + i / 1000, lon: 9.5 } }));
    expect(linked(first(read(jams)))).toEqual(["B 1 -> #pr-0", "B 2 -> #pr-1", "B 3 -> #pr-2", "B 4 -> #pcard-roads", "B 5 -> #pcard-roads"]);
    // the first block reads the answer's first rows; the motorways card lists those of its own
    const own = [row("jam", { road: "A 7", sourceFamily: "autobahn" }), row("jam", { road: "A7", sourceFamily: "autobahn" })];
    expect(linked(first(read(own)))[1]).toBe("A7 -> #pr-1");
  });
});

describe("its sources", () => {
  const LINE = "Daten: OpenStreetMap, ODbL";
  it("those of the rows shown, or of all where nothing is reported under a green lamp", () => {
    expect(sources(first(read([row("jam", { alsoFrom: ["autobahn"] })])))).toEqual(["Amt polizei", "Amt autobahn"]);
    expect(sources(first(read([row("jam", { sourceFamily: "autobahn" }), row("jam")])))).toEqual(["Amt polizei", "Amt autobahn"]);
    expect(sources(first(read([]), { lamp: "green" }))).toEqual(["Amt polizei", "Amt autobahn", "Amt osm"]);
    expect(sources(first(read([])))).toEqual([]);
    expect(sources(first(read([row("roadworks")]), { lamp: "green" })), "a row under a green lamp is its own source's").toEqual(["Amt polizei"]);
  });
  it("the reason's, where the reason is the sentence", () => {
    const credits = [DWD];
    expect(sources(first(read([]), { reason: "Sturm", credits }))).toEqual(["Deutscher Wetterdienst"]);
    expect(sources(first(read([row("jam")]), { reason: "Sturm", credits }))).toEqual(["Amt polizei"]);
    // a lamp that rests on every source is a figure made of them; a row is its own source's
    expect([first(read([]), { lamp: "green" }), first(read([row("jam")]))].map((x) => x.includes("data-made"))).toEqual([true, false]);
  });
  it("a source its licence keeps in view stands in a box no search engine quotes; without one there is no box", () => {
    const html = first(answer({ situations: [row("jam", { sourceFamily: "osm" })] }, [{ ...credit("osm", LINE), licence: "ODbL 1.0" }]));
    expect(words(html)).toContain(LINE);
    expect(html).toContain("data-nosnippet");
    expect(first(read([row("jam")]))).not.toContain("data-nosnippet");
    // one such source among the rows' is enough, and so is the reason's own
    const mixed = answer({ situations: [row("jam", { sourceFamily: "osm" }), row("jam")] }, [{ ...credit("osm", LINE), licence: "ODbL 1.0" }, credit("polizei")]);
    expect([sources(first(mixed)).length, first(mixed).includes("data-nosnippet")]).toEqual([2, true]);
    expect(first(read([]), { reason: "Sturm", credits: [DWD] })).toContain("data-nosnippet");
  });
});

describe("the chips and the rows a card lists", () => {
  it("one for each card, its number where it has one", () => {
    expect(each(first(read([]), { cards: [{ id: "roads", title: "Straßen", count: 3 }, { id: "fuel", title: "Tanken", count: null }] }), "a", "jumps__chip")).toEqual(["Straßen 3", "Tanken"]);
  });
  it.each<[string, string, number | null]>([
    ["no list", "<p>nichts</p>", null],
    ["its list", '<ul class="pcard__list"><li>1</li><li class="x">2</li></ul>', 2],
    ["an empty list", '<ul class="pcard__list"></ul>', 0],
    ["with the rows behind its fold", '<ul class="pcard__list"><li>1</li></ul><details class="pcard__more pcard__rest"><summary class="pcard__moresum">alle 3</summary><div class="pcard__morebody"><ul id="r" class="pcard__list"><li>2</li><li>3</li></ul></div></details>', 3],
  ])("%s", (_, html, n) => expect(rowsCountOf(html)).toBe(n));
});
