/** The News page's long closures: which one is listed, which copies are one event, in what order, what an entry says, whose it is, and how the pages are read. */
import { all, text } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import type { ApiCache } from "../src/api/cache.js";
import type { BlockRead } from "../src/blocks/common.js";
import { announcementsOf, closuresOf, NEWS_MAX_PAGES, newsTrafficFromApi, readNewsTraffic, renderNewsTraffic, whatOf } from "../src/blocks/news-traffic.js";
import { setLogSink } from "../src/lib/log.js";
import type { Lang } from "../src/site/pages.js";
import { answer, credit, each, hours, links, NOON, words } from "./fixtures/motorway-decisions.js";

type Row = Readonly<Record<string, unknown>>;
/** A closure for ten days on, begun two days ago. */
const closure = (o: Row = {}): Row => ({ kind: "closure", id: "x", road: "A1", sourceFamily: "autobahn", headline: "Sperrung Nord", location: { lat: 51, lon: 9 }, validity: { from: hours(-48), until: hours(240) }, ...o });
const listed = (...rows: readonly Row[]) => announcementsOf(closuresOf({ situations: rows }), NOON);
const ids = (...rows: readonly Row[]): string[] => listed(...rows).map((a) => a.id);

describe("a closure of the answer", () => {
  it("only of a national source, with its id and its source", () => {
    expect(closuresOf({ situations: [null, closure({ kind: "jam" }), closure({ id: " " }), closure({ sourceFamily: "stadt" }), closure({ sourceFamily: null }), closure({ id: "ok" })] }).map((c) => c.id)).toEqual(["ok"]);
    expect([closuresOf(null), closuresOf({ situations: {} })]).toEqual([[], []]);
  });
  it("of works in phases the time of the phase it tells of", () => {
    const [phased, whole] = closuresOf({ situations: [closure({ wordsPhase: { from: hours(-1), until: hours(30), state: "in_force" } }), closure()] });
    expect([phased, whole].map((c) => [c?.since?.toISOString(), c?.until?.toISOString()])).toEqual([[hours(-1), hours(30)], [hours(-48), hours(240)]]);
  });
  it("the further sources that state it, its own not among them", () => {
    expect(closuresOf({ situations: [closure({ alsoFrom: ["nms_events", "autobahn", 5] }), closure()] }).map((c) => c.from)).toEqual([["nms_events"], []]);
  });
});

describe("a long closure", () => {
  it.each<[string, Row, boolean]>([
    ["a day long from its start", { validity: { from: hours(-12), until: hours(12) } }, true],
    ["a minute less", { validity: { from: hours(-12), until: hours(12 - 1 / 60) } }, false],
    ["a day from now where no start is stated", { validity: { from: null, until: hours(24) } }, true],
    ["less than that", { validity: { from: null, until: hours(23) } }, false],
    ["one to come, a day from now", { validity: { from: hours(20), until: hours(25) } }, true],
    ["one that is over", { validity: { from: hours(-48), until: hours(-1) } }, false],
    ["no end", { validity: { from: hours(-48), until: null } }, false],
    ["the end that means none", { validity: { from: hours(-48), until: "2099-12-31T00:00:00Z" } }, false],
    ["the year before it", { validity: { from: hours(-48), until: "2098-12-31T00:00:00Z" } }, true],
  ])("%s: listed %s", (_, o, is) => expect(ids(closure(o))).toEqual(is ? ["x"] : []));
});

describe("one event told twice", () => {
  const other = (o: Row = {}): Row => closure({ id: "y", sourceFamily: "nms_events", headline: "Etwas anderes", ...o });
  it.each<[string, Row, Row, number]>([
    ["another publisher at the same place", {}, {}, 1],
    ["the same publisher, other words", {}, { sourceFamily: "autobahn" }, 2],
    ["the same publisher, the same words", {}, { sourceFamily: "autobahn", headline: "SPERRUNG   nord", location: null }, 1],
    ["on another road", {}, { road: "A2" }, 2],
    ["on no road", { road: null }, { road: null, headline: "Sperrung Nord" }, 2],
    ["ten minutes apart", {}, { validity: { from: hours(-48 + 1 / 6), until: hours(240) } }, 1],
    ["eleven", {}, { validity: { from: hours(-48 + 11 / 60), until: hours(240) } }, 2],
    ["one without a start", {}, { validity: { from: null, until: hours(240) } }, 2],
    ["the first without a start", { validity: { from: null, until: hours(240) } }, {}, 2],
    ["neither of them says a word, at different places", { headline: "" }, { headline: "", location: { lat: 52, lon: 9 } }, 2],
    ["within a kilometre", {}, { location: { lat: 51.0089, lon: 9 } }, 1],
    ["beyond it", {}, { location: { lat: 51.0091, lon: 9 } }, 2],
    ["one without a place", {}, { location: null }, 2],
  ])("%s", (_, a, b, n) => expect(ids(closure(a), other(b))).toHaveLength(n));

  it("the publisher of precedence speaks, whichever came first; of two as good the first", () => {
    const by = (a: string, b: string) => listed(closure({ id: a, sourceFamily: a }), other({ id: b, sourceFamily: b })).map((x) => [x.family, x.also]);
    expect(by("nms_events", "autobahn")).toEqual([["autobahn", ["nms_events"]]]);
    expect(by("autobahn", "nms_events")).toEqual([["autobahn", ["nms_events"]]]);
    expect(by("roadworks_bast", "nms_events")).toEqual([["nms_events", ["roadworks_bast"]]]);
    expect(by("ald_14d", "roadworks_bast")).toEqual([["roadworks_bast", ["ald_14d"]]]);
    expect(by("bab_messages", "ald_14d")).toEqual([["bab_messages", ["ald_14d"]]]);
    expect(by("ald_14d", "bab_messages")).toEqual([["ald_14d", ["bab_messages"]]]);
  });
  it("all the sources of the copies stand beside it, each once, in one order, its own not among them", () => {
    const [a] = listed(closure({ sourceFamily: "nms_events", alsoFrom: ["z", "autobahn", "b"] }), other({ sourceFamily: "autobahn", alsoFrom: ["nms_events", "b", "a"] }));
    expect([a?.family, a?.also, a?.from]).toEqual(["autobahn", ["a", "b", "nms_events", "z"], ["z", "b", "nms_events", "a"]]);
    expect(listed(closure({ alsoFrom: ["z", "b"] }))[0]?.also).toEqual(["b", "z"]);
  });
});

it("the longest first, then by road, then by id; eight at most", () => {
  const long = (id: string, road: string | null, h: number, from: number | null = -48): Row => closure({ id, road, headline: id, validity: { from: from === null ? null : hours(from), until: hours(h) } });
  expect(ids(long("c", "A2", 100), long("b", "A1", 100), long("a", "A2", 100), long("open", "A0", 140, null), long("z", "A9", 200), long("none", null, 100))).toEqual(["z", "none", "b", "a", "c", "open"]);
  expect(ids(...Array.from({ length: 9 }, (_, i) => long(String(i), `A${String(i + 1)}`, 100)))).toHaveLength(8);
});

describe("the publisher's words of a title", () => {
  it.each<[string | null, string | null, string | null]>([
    ["A3", null, null],
    ["A3", " ", null],
    ["A3", " closure ", null],
    ["A3", "roadClosed", null],
    ["A3", "A3 | Leverkusen - Köln", null],
    ["A3", "A 03 Vollsperrung | Leverkusen - Köln", "Vollsperrung"],
    ["A3", "3 Vollsperrung", "Vollsperrung"],
    ["A3", "A31 Vollsperrung", "A31 Vollsperrung"],
    [null, "A3 Vollsperrung", "A3 Vollsperrung"],
    ["Ring", "Ring Vollsperrung", "Ring Vollsperrung"],
    ["A3", "| Vollsperrung", null],
    ["A3", "undefined | Leverkusen", null],
    ["A3", "Sperrung 2026-12345 | ", "Sperrung"],
    ["A3", "Sperrung 2026-12345|", "Sperrung"],
    // a work order goes with its code in capitals; a word before it stays
    ["A3", "Nord 2026-12345", "Nord"],
    ["A3", "AS Hof 2026-12345-ab_ Rampe", "AS Hof Rampe"],
    ["A3", "Sperrung AB_2026-12345 Nord", "Sperrung Nord"],
    ["A3", "Sperrung ABCDEF 2026-12345", "Sperrung"],
    ["A3", "Sperrung ABCDEFG 2026-12345", "Sperrung ABCDEFG"],
    ["A3", "Sperrung 2026-12345 | n/a", "Sperrung | n/a"],
    ["A3", "A3 null", null],
    ["A3", "A3 --", null],
    ["A3", "Sperrung - ", "Sperrung"],
    ["A3", "Sperrung, ", "Sperrung"],
    ["A3", "Sperrung -- Nord", "Sperrung – Nord"],
    ["A3", "Sperrung - Nord", "Sperrung - Nord"],
    ["A3", "Sperrung   Nord", "Sperrung Nord"],
    // a reference at the end: letters and a number, or two numbers
    ["A3", "Sperrung - AB 12", "Sperrung"],
    ["A3", "Sperrung - ABCD 123456 ", "Sperrung"],
    ["A3", "Sperrung – 1-2", "Sperrung"],
    ["A3", "Sperrung – 123-5678", "Sperrung"],
    ["A3", "Sperrung – 1234-567", "Sperrung"],
    ["A3", "Sperrung - A 12", "Sperrung - A 12"],
    ["A3", "Sperrung - ABCDE 12", "Sperrung - ABCDE 12"],
    ["A3", "Sperrung - ab 12", "Sperrung - ab 12"],
    ["A3", "Sperrung - AB 1", "Sperrung - AB 1"],
    ["A3", "Sperrung - AB 1234567", "Sperrung - AB 1234567"],
    ["A3", "Sperrung - AB1234", "Sperrung - AB1234"],
    ["A3", "Sperrung - 12345-1", "Sperrung - 12345-1"],
    ["A3", "Sperrung - 1-12345", "Sperrung - 1-12345"],
    ["A3", "Sperrung - 12-", "Sperrung - 12"],
    ["A3", "Sperrung - -34", "Sperrung – 34"],
    ["A3", "Sperrung bei AB 12", "Sperrung bei AB 12"],
    ["A3", "AB 12", "AB 12"],
  ])("%s: %s", (road, title, what) => expect(whatOf(road, title)).toBe(what));
});

describe("the block", () => {
  const FAMILIES = ["autobahn", "nms_events", { ...credit("roadworks_bast"), licence: "dl-de/by-2-0" }] as const;
  const read = (rows: readonly Row[], o: { readonly families?: Parameters<typeof answer>[1]; readonly data?: Row } = {}): BlockRead => answer({ situations: rows, ...o.data }, o.families ?? FAMILIES);
  const html = (rows: readonly Row[], lang: Lang = "de"): string => renderNewsTraffic(lang, { pages: [read(rows)] }, NOON);
  const line = (o: Row, cls: string, lang?: Lang): string => all(html([closure(o)], lang), `.news-entry__${cls}`).map((x) => words(text(x))).join("|");
  const credited = (h: string): string[] => all(h, ".credit").map((c) => /^Amt (\w+)/u.exec(text(c))?.[1] ?? "");

  it("no answer, no closure, and an answer that lacks a source", () => {
    const lacking = read([], { data: { roadStatus: { missingSources: ["x"] } } });
    const say = (pages: readonly BlockRead[] | null): string => words(renderNewsTraffic("de", { pages }, NOON));
    const NONE = "Zurzeit führen wir keine lange Sperrung mit angegebenem Ende.";
    expect([say(null), say([]), say([read([])])]).toEqual(["Die Verkehrsmeldungen konnten gerade nicht gelesen werden.", "Die Verkehrsmeldungen konnten gerade nicht gelesen werden.", NONE]);
    for (const pages of [[lacking, read([])], [read([]), lacking]]) expect(say(pages)).toMatch(/^Nicht jede Quelle hat gerade geantwortet/u);
    expect(say([read([closure()], { families: ["nms_events"] })])).toBe(NONE);
  });
  it("a list not read to its end says so, with entries and without, and a missing source its own words", () => {
    const CUT = "Diese Liste ist nicht vollständig: Hier können weitere Einträge fehlen.";
    const cut = (rows: readonly Row[], o: Row = {}): string => words(renderNewsTraffic("de", { pages: [read(rows, o)], cut: true }, NOON));
    expect(cut([])).toBe(CUT);
    expect(cut([closure()])).toMatch(/.Diese Liste ist nicht vollständig: Hier können weitere Einträge fehlen.$/u);
    expect(cut([], { data: { roadStatus: { missingSources: ["x"] } } })).toMatch(/^Nicht jede Quelle hat gerade geantwortet/u);
    expect(html([closure()])).not.toContain(CUT);
  });
  it("one event on two pages of the answer is one entry", () => {
    const pages = [read([closure()]), read([closure({ id: "y", sourceFamily: "nms_events" })])];
    expect(all(renderNewsTraffic("de", { pages }, NOON), "li")).toHaveLength(1);
  });

  it.each<[string, Row, string]>([
    ["until when, and since when", {}, "bis 6. Januar 2027, 12:00 Uhr · seit Freitag, 12:00 Uhr"],
    ["one that begins this minute has begun", { validity: { from: hours(0), until: hours(240) } }, "bis 6. Januar 2027, 12:00 Uhr · seit heute, 12:00 Uhr"],
    ["one still to come", { validity: { from: hours(1), until: hours(240) } }, "bis 6. Januar 2027, 12:00 Uhr · ab heute, 13:00 Uhr"],
    ["no start stated", { validity: { from: null, until: hours(240) } }, "bis 6. Januar 2027, 12:00 Uhr"],
    ["a phase that has reached its end", { wordsPhase: { from: hours(-48), until: hours(-1), state: "in_force" } }, "Ende dieses Bauabschnitts erreicht, der nächste ist noch nicht gelesen · seit Freitag, 12:00 Uhr"],
  ])("its time: %s", (_, o, said) => expect(line(o, "when")).toBe(said));

  it("the road with its page where it has one, and the question about it", () => {
    const of = (road: string | null) => {
      const h = html([closure({ road })]);
      return [all(h, "h3 a").map((a) => a.attrs["href"]), words(text(all(h, "h3")[0]!)), each(h, "q")[0]];
    };
    expect(of("A1")).toEqual([["/de/autobahn/a1"], expect.stringMatching(/^A1 .+/u), "Ist die A1 gerade gesperrt?"]);
    expect(of("B51")).toEqual([[], expect.stringMatching(/^B51 .+/u), "Ist die B51 gerade gesperrt?"]);
    expect(of(null)).toEqual([[], expect.not.stringContaining("null"), "Welche langen Sperrungen gibt es gerade auf den Autobahnen?"]);
  });
  it("the publisher's words on the German page alone; elsewhere that they are German", () => {
    expect([line({}, "text"), all(html([closure()]), ".news-entry__note")]).toEqual(["Sperrung Nord", []]);
    expect([line({}, "text", "en"), line({}, "note", "en")]).toEqual(["", expect.stringMatching(/German/u)]);
    expect([line({ headline: "" }, "text"), line({ headline: "" }, "note", "en")]).toEqual(["", ""]);
  });
  it("ViaFrei's own word where the publisher gave none", () => expect(line({ headline: "Hangrutsch", headlineBy: "viafrei" }, "text")).toBe("Hangrutsch"));
  it("a short address of its own, the same for the same event", () => {
    const id = (o: Row): string => all(html([closure(o)]), "li")[0]!.attrs["id"]!;
    expect(id({ eventKey: "k" })).toMatch(/^traffic-[0-9a-f]{12}$/u);
    expect([id({ eventKey: "k", id: "z" }) === id({ eventKey: "k" }), id({}) === id({ id: "z" })]).toEqual([true, false]);
  });
  it("credits its publisher, and another one of a licence of its own or that the API names with it", () => {
    const copy = (family: string): Row => closure({ id: "y", sourceFamily: family });
    expect(credited(html([closure()]))).toEqual(["autobahn"]);
    expect(credited(html([closure(), copy("nms_events")]))).toEqual(["autobahn"]);
    expect(credited(html([closure(), copy("roadworks_bast")]))).toEqual(["autobahn", "roadworks_bast"]);
    expect(credited(html([closure({ alsoFrom: ["nms_events", "gone"] })]))).toEqual(["autobahn", "nms_events"]);
  });
  it("leads to the page that connects an assistant", () => expect(links(html([closure()])).at(-1)).toMatch(/^ViaFrei verbinden -> \/de\/connect$/u));
});

describe("the pages read", () => {
  type Call = { readonly path: string; readonly params: Row; readonly opt: Row };
  const META = { generatedAt: NOON.toISOString(), attribution: [], notes: { condition: [], purpose: [] } };
  const page = (next: unknown, o: { readonly hasMore?: unknown; readonly state?: string; readonly meta?: unknown } = {}): Row => ({ state: o.state ?? "fresh", ageMs: 7, envelope: { data: { next }, meta: "meta" in o ? o.meta : { ...META, page: { hasMore: o.hasMore ?? true, nextCursor: next } } } });
  const told = (...replies: readonly Row[]): { readonly cache: ApiCache; readonly calls: Call[] } => {
    const calls: Call[] = [];
    return { calls, cache: { get: (path: string, params: Row, opt: Row) => (calls.push({ path, params, opt }), Promise.resolve(replies[calls.length - 1] ?? { state: "error" })) } as unknown as ApiCache };
  };
  const reads = async (...replies: readonly Row[]): Promise<readonly [number | null, unknown[]]> => {
    const t = told(...replies);
    const { pages } = await readNewsTraffic(t.cache, "de");
    return [pages?.length ?? null, t.calls.map((c) => ("cursor" in c.params ? c.params["cursor"] : "-"))];
  };
  it("begins with the closures of a day and more in all of Germany, the question the API keeps ready", async () => {
    const t = told(page("b"), page(null, { hasMore: false }));
    await readNewsTraffic(t.cache, "de", { now: () => NOON });
    expect(t.calls.map((c) => c.params)).toEqual([{ state: "de", kinds: "closure", min_duration_h: 24, limit: 100 }, { state: "de", kinds: "closure", min_duration_h: 24, limit: 100, cursor: "b" }]);
    for (const last of [page("b", { hasMore: false }), page(""), page(5), page(null, { meta: META })]) expect((await reads(last, last))[1]).toEqual(["-"]);
    expect((await reads(...Array.from({ length: NEWS_MAX_PAGES + 2 }, () => page("b"))))[0]).toBe(NEWS_MAX_PAGES);
  });
  it("a list not read to its end is cut: in the log, and on the page never as none", async () => {
    const lines: string[] = [];
    const restore = setLogSink((l) => lines.push(l));
    try {
      expect((await readNewsTraffic(told(page(null)).cache, "de")).cut).toBe(false);
      expect(lines).toEqual([]);
      const pages = Array.from({ length: NEWS_MAX_PAGES }, () => page("b"));
      expect(words(await newsTrafficFromApi("de", { cache: told(...pages).cache }))).toBe("Diese Liste ist nicht vollständig: Hier können weitere Einträge fehlen.");
    } finally {
      restore();
    }
    expect(lines.map((l) => JSON.parse(l) as unknown)).toMatchObject([{ level: 40, kind: "list_cut", key: "/v1/states/state/road-conditions", count: NEWS_MAX_PAGES }]);
  });

  /** The API over `rows`: those of at least the hours asked, in the order given, a page at a time; and the hours each read asked. */
  const api = (rows: readonly Row[]): { readonly cache: ApiCache; readonly asked: number[] } => {
    const asked: number[] = [];
    const get = (_: string, q: { readonly min_duration_h: number; readonly limit: number; readonly cursor?: string }): unknown => {
      asked.push(q.min_duration_h);
      const lasts = (x: Row): number => { const v = x["validity"] as { readonly from: string; readonly until: string }; return (Date.parse(v.until) - Date.parse(v.from)) / 3_600_000; };
      const kept = rows.filter((x) => lasts(x) >= q.min_duration_h);
      const [from, to] = [Number(q.cursor ?? 0), Number(q.cursor ?? 0) + q.limit];
      const more = to < kept.length;
      return Promise.resolve({ state: "fresh", ageMs: 0, envelope: { data: { situations: kept.slice(from, to) }, meta: { ...META, attribution: [credit("autobahn")], page: { limit: q.limit, hasMore: more, nextCursor: more ? String(to) : null } } } });
    };
    return { asked, cache: { get } as unknown as ApiCache };
  };
  /** `n` closures in force, by road as the API lists them; how long each lasts has nothing to do with its place, and the longest stand last. */
  const many = (n: number, lasts: (i: number) => number): readonly Row[] => {
    const all = Array.from({ length: n }, (_, i) => ({ i, h: lasts((i * 7919) % n) }));
    const longest = new Set([...all].sort((a, b) => b.h - a.h).slice(0, 8));
    return [...all.filter((x) => !longest.has(x)), ...longest].map(({ i, h }, k) => closure({ id: `c${String(i)}`, road: `A${String(1 + Math.floor(k / 25))}`, headline: `Sperrung ${String(i)}`, validity: { from: hours(-1 - (i % 20)), until: hours(h - 1 - (i % 20)) } }));
  };
  const lengthOf = (x: Row): number => { const v = x["validity"] as { readonly from: string; readonly until: string }; return Date.parse(v.until) - Date.parse(v.from); };
  it.each([
    ["2,000, any length up to a year equally often", 2000, (i: number) => 26 + i * 4.3],
    ["2,000, most of them short", 2000, (i: number) => 26 + 8000 * (i / 2000) ** 6],
    ["900, none of three months", 900, (i: number) => 26 + i * 2],
    ["40", 40, (i: number) => 26 + i * 200],
    ["five", 5, (i: number) => 26 + i * 200],
  ])("of %s: the eight longest, in three reads at most", async (_, n, lasts) => {
    const rows = many(n, lasts);
    const { cache, asked } = api(rows);
    const { pages, cut } = await readNewsTraffic(cache, "de", { now: () => NOON });
    expect(cut).toBe(false);
    expect(asked.length).toBeLessThanOrEqual(3);
    const shown = all(renderNewsTraffic("de", { pages, cut }, NOON), "li.news-entry").map((x) => /Sperrung \d+/u.exec(text(x))?.[0]);
    expect(shown).toEqual([...rows].sort((a, b) => lengthOf(b) - lengthOf(a)).slice(0, 8).map((x) => x["headline"]));
  });
  it("more than can be read of closures that all last a year and more: those shown stand with the note", async () => {
    const { cache } = api(many(2000, (i) => 9000 + i));
    const html = await newsTrafficFromApi("de", { cache, now: () => NOON });
    expect(all(html, "li.news-entry")).toHaveLength(8);
    expect(html).toContain("Diese Liste ist nicht vollständig");
    expect(html).not.toContain("Nicht jede Quelle");
  });
  it("a first page not given is no answer; a later one leaves those read", async () => {
    expect([await reads({ state: "error" }), await reads(page("b", { meta: {} })), await reads(page("b"), { state: "error" })]).toEqual([[null, ["-"]], [null, ["-"]], [1, ["-", "b"]]]);
  });
  it("each says whether it is a kept one, and for how long it was kept", async () => {
    const { pages } = await readNewsTraffic(told(page("b"), page(null, { state: "stale" })).cache, "de");
    expect(pages?.map((p) => [p.stale, p.heldMs])).toEqual([[false, 7], [true, 7]]);
  });
  it("at the moment itself where the caller names none", async () => {
    const t = told({ ...page(null), envelope: { data: { situations: [closure({ validity: { from: null, until: "2098-06-01T10:00:00Z" } })] }, meta: { ...META, attribution: [credit("autobahn")] } } });
    expect(words(await newsTrafficFromApi("de", { cache: t.cache }))).toContain("bis 1. Juni 2098");
  });
  it("within the caller's deadline, and judged at the caller's moment", async () => {
    const none = told();
    const some = told({ ...page(null), envelope: { data: { situations: [closure()] }, meta: { ...META, attribution: [credit("autobahn")] } } });
    expect(words(await newsTrafficFromApi("de", { cache: none.cache }))).toMatch(/^Die Verkehrsmeldungen konnten/u);
    expect(words(await newsTrafficFromApi("de", { cache: some.cache, timeoutMs: 321, now: () => NOON }))).toContain("bis 6. Januar 2027, 12:00 Uhr");
    expect([...none.calls, ...some.calls].map((c) => ("timeoutMs" in c.opt ? c.opt["timeoutMs"] : "-"))).toEqual(["-", 321]);
    expect(Object.keys(some.calls[0]!.opt)).not.toContain("cache");
  });
});
