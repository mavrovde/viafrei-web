/** The motorway index: which motorways a query lists and in what order, what each line and the summary say, when figures are given at all, and what is read. */
import { all, first, text } from "@viafrei/design/testing";
import { describe, expect, it, vi } from "vitest";
import type { ApiCache } from "../src/api/cache.js";
import { fetchMotorwayIndexFromApi, type IndexQuery, indexQueryOf, searchByNumber, SUMMARY_ROADS_MAX } from "../src/blocks/motorway-index.js";
import type { Lang } from "../src/site/pages.js";
import { credit, each, hours, links, NOON, words } from "./fixtures/motorway-decisions.js";

type Row = Readonly<Record<string, unknown>>;
type Call = { readonly path: string; readonly params: Row | undefined; readonly opt: Row };
const NONE = { closures: 0, jams: 0, warnings: 0, roadworks: 0 };
const road = (name: string, counts: Row | null = {}, o: Row = {}): Row => ({ road: name, counts: counts === null ? null : { ...NONE, ...counts }, worstDelayS: null, lamp: "green", meets: [], ...o });
const META = { generatedAt: NOON.toISOString(), asOf: hours(0), attribution: [credit("autobahn")], notes: { condition: [], purpose: [] } };

/** Two motorways' lines. */
const LINES = { features: ["A1", "A7"].map((name) => ({ properties: { road: name }, geometry: { type: "MultiLineString", coordinates: [[[9.5, 51.1], [9.5, 51.5]]] } })) };

type Asked = { readonly live?: boolean; readonly lang?: Lang; readonly q?: string; readonly sort?: IndexQuery["sort"]; readonly meta?: Row; readonly state?: string; readonly timeoutMs?: number; readonly read?: typeof fetchMotorwayIndexFromApi };
async function index(data: unknown, o: Asked = {}): Promise<{ readonly html: string | null; readonly calls: readonly Call[] }> {
  const calls: Call[] = [];
  const reply = { state: o.state ?? "fresh", envelope: { data, meta: { ...META, ...o.meta } }, ageMs: 0 };
  const answers: Readonly<Record<string, unknown>> = { ...(data === undefined ? {} : { "/v1/motorways": reply }), ...(o.live === true ? { "/v1/map/layers/motorways": { ...reply, envelope: { data: LINES, meta: META } } } : {}) };
  const cache = { get: (path: string, params: Row | undefined, opt: Row) => (calls.push({ path, params, opt }), Promise.resolve(answers[path] ?? { state: "error" })) } as unknown as ApiCache;
  const html = await (o.read ?? fetchMotorwayIndexFromApi)(o.lang ?? "de", cache, { q: o.q ?? "", sort: o.sort ?? "number" }, o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs });
  return { html, calls };
}
const page = async (data: unknown, o: Asked = {}): Promise<string> => (await index(data, o)).html ?? "none";
const items = (html: string, selector: string): string[] => all(html, `${selector} li`).map((li) => words(text(li)));
const list = async (data: unknown, o: Asked = {}): Promise<string[]> => items(await page(data, o), "ul.motorway-index");
const roads = async (data: unknown, o: Asked = {}): Promise<string[]> => (await list(data, o)).map((l) => /^A\d+/u.exec(l)?.[0] ?? l);
const notes = (html: string): string[] => each(html, "p", 'class="motorway__(?:note|none|error|stale)"').filter((n) => !n.startsWith("Nach Nummer"));

describe("the address's choice", () => {
  it.each<[string, IndexQuery]>([
    ["", { q: "", sort: "worst" }],
    ["sort=number&q=Kassel", { q: "Kassel", sort: "number" }],
    ["sort=x", { q: "", sort: "worst" }],
  ])("%s", (params, query) => expect(indexQueryOf(new URLSearchParams(params))).toEqual(query));
});

describe("the motorways listed", () => {
  const ALL = [road("A30"), road("A3", { closures: 1 }), road("A7", { jams: 2 }), road("A1")];
  it("by number, or the most affected first", async () => {
    expect(await roads(ALL)).toEqual(["A1", "A3", "A7", "A30"]);
    expect(await roads(ALL, { sort: "worst" })).toEqual(["A7", "A3", "A1", "A30"]);
  });
  it("a delay that is not stated, or is none, ranks as no delay", async () => {
    expect(await roads([road("A1", { jams: 1 }, { worstDelayS: -5 }), road("A2", { jams: 1 }), road("A3", { jams: 1 }, { worstDelayS: 60 })], { sort: "worst" })).toEqual(["A3", "A1", "A2"]);
  });
  it("of a number: that one first, then those that start with it", async () => {
    expect([searchByNumber(["A3", "A30", "A33", "A13"], "A 03"), searchByNumber(["A30", "A3"], "3"), searchByNumber(["A30"], "3"), searchByNumber(["A1"], "x")]).toEqual([["A3", "A30", "A33"], ["A3", "A30"], ["A30"], []]);
    expect(await roads(ALL, { q: "3" })).toEqual(["A3", "A30"]);
    expect(await roads(ALL, { q: "3", sort: "worst" })).toEqual(["A3", "A30"]);
    expect(await roads([road("A30", { jams: 1 }), road("A3")], { q: "3", sort: "worst" })).toEqual(["A30", "A3"]);
  });
  it("nothing is said to be reported only under a green lamp or none, and while every source answers", async () => {
    const line = async (lamp: string | null, meta: Row = {}): Promise<string> => (await page([road("A1", {}, { lamp })], { meta })).match(/<ul class="motorway-index">[\s\S]*?<\/ul>/u)?.[0] ?? "none";
    const partial = { warnings: [{ code: "partial", detail: "The entries of these sources may be missing: x" }] };
    expect([(await line("green")).includes("nichts gemeldet"), (await line(null)).includes("nichts gemeldet")]).toEqual([true, true]);
    // no empty element in its place either
    for (const html of [await line("red"), await line("amber"), await line("green", partial), await line(null, partial)]) expect(html).not.toContain("motorway-index__n");
    // the sums say "none" of a kind as well
    expect([await page([road("A1")]), await page([road("A1")], { meta: partial })].map((html) => all(html, ".motorway-summary").length)).toEqual([1, 0]);
  });
  it("its sources are those of an overview, which may be counted", async () => {
    expect(all(await page([road("A1")], { meta: { attribution: [credit("autobahn"), { ...credit("stadt"), licence: "CC BY 4.0" }] } }), "footer.motorway__foot .credit").filter((x) => text(x).startsWith("Amt ")).map((x) => "data-overview" in x.attrs)).toEqual([true, true]);
  });
  it("of a town: all that the API matched", async () => expect(await roads(ALL, { q: "Kassel" })).toEqual(["A1", "A3", "A7", "A30"]));

  it.each<[string, Row, string]>([
    ["nothing reported", road("A1"), "A1 Ampel dort: Grün nichts gemeldet"],
    ["its counts, the warnings only where there are any", road("A1", { closures: 1, roadworks: 3 }), "A1 Ampel dort: Grün 1 Sperrung · 0 Staus · 3 Baustellen"],
    ["with warnings", road("A1", { warnings: 2 }), "A1 Ampel dort: Grün 0 Sperrungen · 0 Staus · 2 Warnmeldungen · 0 Baustellen"],
    ["one jam alone is something", road("A1", { jams: 1 }), "A1 Ampel dort: Grün 0 Sperrungen · 1 Stau · 0 Baustellen"],
    ["one of the works alone", road("A1", { roadworks: 1 }), "A1 Ampel dort: Grün 0 Sperrungen · 0 Staus · 1 Baustelle"],
    ["no counts", road("A1", null), "A1 Ampel dort: Grün"],
    ["a lamp that is none", road("A1", null, { lamp: "blue" }), "A1"],
    ["what it meets, by its number or as a row", road("A1", null, { lamp: null, meets: ["A2", { road: "A3" }, 5, null, {}] }), "A1 verbunden mit A2 A3"],
  ])("a line: %s", async (_, r, said) => {
    const [line] = await list([r]);
    expect(line).toBe(said);
  });
  it.each(["red", "amber", "green"])("the %s lamp is shown", async (lamp) => {
    expect(all(await page([road("A1", {}, { lamp })]), "ul.motorway-index .mw-lamp")).toHaveLength(1);
  });
  it("what is no list of motorways it meets, says none", async () => {
    for (const meets of ["A2", undefined, null]) expect(await list([road("A1", null, { lamp: null, meets })])).toEqual(["A1"]);
  });
  it("a motorway of the register has its page, another none", async () => {
    expect(all(await page([road("A1"), road("A999")]), "ul.motorway-index a").map((a) => a.attrs["href"])).toEqual(["/de/autobahn/a1"]);
  });
});

describe("the live map", () => {
  it("under its own head, small in the summary with a jump to it, its motorways in the list's order; nothing of it where it was not read", async () => {
    const [drawn, none] = [await page([road("A1"), road("A7", { jams: 1 })], { live: true, sort: "worst" }), await page([road("A1")])];
    const jump = (html: string): unknown[] => all(html, ".motorway-summary a.motorway__thumb").map((a) => a.attrs["href"]);
    expect([each(drawn, "h2"), jump(drawn), all(drawn, "figure.lmap")]).toEqual([["Jetzt auf den Autobahnen", "Übersicht", "Wie die Ampel entsteht", "Auf jeder Autobahn"], ["#mw-ov-h"], [expect.anything()]]);
    expect(first(drawn, "h2#mw-ov-h")).toBeDefined();
    expect([jump(none), all(none, "figure.lmap")]).toEqual([[], []]);
  });
});

describe("what a search says", () => {
  it("how many it found, or that it found none, with the way back", async () => {
    const said = async (data: unknown, q: string): Promise<string | undefined> => notes(await page(data, { q, state: "stale" })).filter((n) => !n.startsWith("Geprüft"))[1];
    expect(await said([road("A3"), road("A30")], "3")).toBe("2 Autobahnen zu „3“ · Alle zeigen");
    expect(await said([road("A1")], "3")).toBe("Keine Autobahn mit der Nummer „3“. Alle zeigen");
    expect(await said([], "Ort")).toBe("Keine Autobahn, Anschlussstelle oder Ort „Ort“ gefunden. Alle zeigen");
    expect(await said([road("A1")], "")).toBeUndefined();
    expect(links(await page([road("A1")], { q: "3" })).find((l) => l.startsWith("Alle"))).toBe("Alle zeigen -> /de/autobahn");
  });
  it("its form keeps the text and the order asked", async () => {
    const form = async (o: Asked): Promise<unknown[]> => {
      const html = await page([], o);
      return [first(html, "#mw-q")?.attrs["value"], all(html, "option[selected]").map((x) => x.attrs["value"])];
    };
    expect([await form({ q: "Kassel", sort: "worst" }), await form({})]).toEqual([["Kassel", ["worst"]], ["", ["number"]]]);
  });
  const HIT = { name: "Kassel-Nord", number: "77", kind: "junction" };
  const HITS = [road("A7", null, { hits: [HIT, { ...HIT, name: "Kassel-Mitte", kind: "interchange", number: null }, { ...HIT, name: "Kassel-Süd", kind: "triangle" }, null, { ...HIT, name: "" }, { ...HIT, kind: null }] }), road("A44"), road("A49", null, { hits: [] })];
  it("a town's junctions by motorway, each with its page; a motorway without one is not among them", async () => {
    const html = await page(HITS, { q: "Kassel" });
    expect(items(html, "ul.motorway-index__towns")).toEqual(["A7 bei AS Kassel-Nord, AK Kassel-Mitte, AD Kassel-Süd"]);
    expect(links(html).filter((l) => l.includes("Kassel-Nord"))).toEqual(["AS Kassel-Nord -> /de/autobahn/a7/exit-77-kassel-nord"]);
    expect(each(html, "h2")).toEqual(["„Kassel“ an diesen Autobahnen"]);
  });
  it("on another page in its words, the name untranslated", async () => {
    const html = await page(HITS, { q: "Kassel", lang: "en" });
    const names = all(html, "ul.motorway-index__towns li a").slice(1);
    expect(names.map((a) => words(text(a)))).toEqual([expect.stringMatching(/exit|junction/iu), expect.stringMatching(/interchange/iu), expect.stringMatching(/interchange/iu)]);
    expect(names.map((a) => text(all(a, 'span[translate="no"]')[0]!))).toEqual(["Kassel-Nord", "Kassel-Mitte", "Kassel-Süd"]);
  });
  it("no such list for a number, for no text, and where no motorway was found", async () => {
    for (const html of [await page(HITS, { q: "7" }), await page(HITS), await page([], { q: "Kassel" })]) expect(all(html, "ul.motorway-index__towns")).toEqual([]);
    expect(all(await page([], { q: "Kassel" }), "ul.motorway-index")).toEqual([]);
  });
});

describe("the summary", () => {
  const summary = async (data: unknown, o: Asked = {}): Promise<string[]> => items(await page(data, o), ".motorway-summary");
  it("the sums of the list and where they are; what is none, and which motorway has no figures", async () => {
    expect(await summary([road("A1", { closures: 2, roadworks: 1 }), road("A2", { closures: 1 }), road("A3", null)])).toEqual(["3 Sperrungen auf A1 A2", "kein Stau", "1 Baustelle auf A1", "Ohne aktuelle Zahlen: A3"]);
    expect(await summary([road("A1")])).toEqual(["keine Sperrung", "kein Stau", "keine Baustelle"]);
  });
  it("only so many motorways by name, the rest as a number", async () => {
    const of = async (n: number): Promise<string | undefined> => (await summary(Array.from({ length: n }, (_, i) => road(`A${String(i + 1)}`, { jams: 1 }))))[1];
    const named = Array.from({ length: SUMMARY_ROADS_MAX }, (_, i) => `A${String(i + 1)}`).join(" ");
    expect(await of(SUMMARY_ROADS_MAX)).toBe(`${String(SUMMARY_ROADS_MAX)} Staus auf ${named}`);
    expect(await of(SUMMARY_ROADS_MAX + 2)).toBe(`${String(SUMMARY_ROADS_MAX + 2)} Staus auf ${named} +2`);
  });
  it("none for a search, nor of figures that are not current", async () => {
    expect([await summary([road("A1")], { q: "1" }), await summary([road("A1")], { state: "stale" })]).toEqual([[], []]);
  });

  it("is the page's description: whole, else without the part after its dash, else none", async () => {
    const at = async (max: number): Promise<Record<"whole" | "short" | "none", Set<number>>> => {
      vi.stubEnv("WEB_MOTORWAY_INDEX_DESCRIPTION_MAX", String(max));
      vi.resetModules();
      const fresh = await import("../src/blocks/motorway-index.js");
      expect(fresh.INDEX_DESCRIPTION_MAX).toBe(max);
      const seen = { whole: new Set<number>(), short: new Set<number>(), none: new Set<number>() };
      for (let digits = 2; digits <= 15; digits++) {
        const n = "1".repeat(digits);
        const short = `Autobahn-Baustellen und Sperrungen in Deutschland jetzt: ${n} Sperrungen, 1 Stau und keine Baustelle gemeldet`;
        const whole = `${short} – jede Autobahn mit Karte, live von der Autobahn GmbH.`;
        const html = await page([road("A1", { closures: Number(n), jams: 1 })], { read: fresh.fetchMotorwayIndexFromApi });
        const said = first(html, "section")?.attrs["data-description"];
        if (said === undefined) seen.none.add(short.length + 1);
        else if (said === whole) seen.whole.add(whole.length);
        else {
          expect(said).toBe(`${short}.`);
          seen.short.add(whole.length);
        }
      }
      return seen;
    };
    try {
      const wide = await at(170);
      expect([Math.max(...wide.whole), Math.min(...wide.short), wide.none.size]).toEqual([170, 171, 0]);
      const tight = await at(115);
      expect([tight.whole.size, Math.max(...tight.short) - " – jede Autobahn mit Karte, live von der Autobahn GmbH".length, Math.min(...tight.none)]).toEqual([0, 115, 116]);
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });
});

describe("how old the figures are", () => {
  const STALE = { freshness: [{ family: "autobahn", dataAsOf: hours(-3), stale: true }] };
  const WORST = "Zuerst die Autobahnen mit den meisten Sperrungen";
  const COUNTS = "Die Zahlen rechnen wir";
  const of = async (o: Asked): Promise<string[]> => notes(await page([road("A1", { jams: 1 })], o)).filter((n) => !n.startsWith("Geprüft")).map((n) => /^(?:Stand der Zahlen [\d:]+|Die Live-Zahlen|Zuerst die Autobahnen mit den meisten Sperrungen|Die Zahlen rechnen wir)/u.exec(n)?.[0] ?? n);
  it("current: how they are ordered and where they come from", async () => {
    expect(await of({ sort: "worst" })).toEqual([WORST, COUNTS]);
    expect(await of({})).toEqual([COUNTS]);
  });
  it("old, by the source's own word or as a kept answer: as of when, and no more said of them", async () => {
    expect(await of({ sort: "worst", meta: STALE })).toEqual(["Stand der Zahlen 09:00"]);
    expect(await of({ sort: "worst", state: "stale" })).toEqual(["Stand der Zahlen 12:00"]);
  });
  it("without any time: that they cannot be read", async () => {
    const html = await page([road("A1")], { sort: "worst", meta: { asOf: null } });
    expect(notes(html).filter((n) => !n.startsWith("Geprüft")).map((n) => n.slice(0, 15))).toEqual(["Die Live-Zahlen"]);
    expect([all(html, ".motorway-summary"), all(html, "section[data-description]")]).toEqual([[], []]);
  });
  it("the sign of the source's time stands in every case, and its credit", async () => {
    for (const o of [{}, { meta: STALE }, { state: "stale" }, { meta: { asOf: null } }]) {
      const html = await page([road("A1")], o);
      expect(all(html, ".fresh")).toHaveLength(1);
      expect(words(html)).toContain("Amt autobahn");
    }
  });
});

describe("what is read", () => {
  it("nothing to show without an answer, or for one of another shape", async () => {
    expect([(await index(undefined)).html, (await index({})).html, (await index([road("A1"), null])).html, (await index([{ road: 5 }])).html]).toEqual([null, null, null, null]);
  });
  it("a town is asked of the API, a number not; the live map only without a search", async () => {
    const asked = async (q: string): Promise<unknown[]> => {
      const { calls } = await index([], { q });
      return [calls[0]?.path, calls[0]?.params?.["q"], calls.length > 1];
    };
    expect([await asked(""), await asked("7"), await asked("Kassel")]).toEqual([["/v1/motorways", undefined, true], ["/v1/motorways", undefined, false], ["/v1/motorways", "Kassel", false]]);
  });
  it("the page's own read first, each within the caller's deadline", async () => {
    const { calls } = await index([], { timeoutMs: 321 });
    expect(calls.map((c) => [c.opt["first"] === true, c.opt["timeoutMs"]])).toEqual(calls.map((_, i) => [i === 0, 321]));
  });
});
