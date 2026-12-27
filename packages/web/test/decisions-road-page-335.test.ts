/** A Bundes- or Landesstraße's page: which reports it shows and in what group, what each says, what the head, the first block and the summary say of them, whose they are, and how it is read. */
import { all, first, text } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import type { ApiCache } from "../src/api/cache.js";
import { readRoadPage, resolveRoadPageFromApi, roadKeyOf, roadPageHead, roadPageModel, roadQueryOf } from "../src/blocks/road-page.js";
import { clearHeldRoads } from "../src/lib/road-list.js";
import type { Lang } from "../src/site/pages.js";
import { answer, credit, each, hours, links, NOON, words } from "./fixtures/motorway-decisions.js";

type Row = Readonly<Record<string, unknown>>;
type Call = { readonly path: string; readonly params: Row; readonly opt: Row };
const TOWN = { ags: "05515000", name: "Münster", slug: "muenster" };
/** A roadworks report in force since two days, first read three days ago. */
const report = (o: Row = {}): Row => ({ publicationId: "p1", sourceFamily: "nrw", kind: "roadworks", group: "now", firstSeen: hours(-72), start: hours(-48), end: null, endedAt: null, lat: null, lon: null, gemeinde: null, place: null, detail: null, detourVia: null, closes: false, ...o });
const ended = (h: number, o: Row = {}): Row => report({ group: "ended", endedAt: hours(h), ...o });
const roads = (family: string) => ({ ...credit(family), domain: "roads" });
const FAMILIES = [roads("nrw"), roads("polizei")];
const ROAD = { road: "B51", state: null, more: false };

const model = (rows: readonly unknown[], o: Row = {}, families: Parameters<typeof answer>[1] = FAMILIES) => roadPageModel(answer({ ...ROAD, items: rows, ...o }, families), NOON);
const shown = (...rows: readonly Row[]): string[] => model(rows)!.items.map((i) => i.placeText ?? i.group);

/** One motorway, north to south through the points of the tests. */
const LINES = { features: [{ properties: { road: "A7" }, geometry: { type: "MultiLineString", coordinates: [[[9.5, 51.1], [9.5, 51.5]]] } }] };

type Asked = { readonly lang?: Lang; readonly data?: Row; readonly families?: Parameters<typeof answer>[1]; readonly meta?: Row; readonly state?: string; readonly live?: boolean; readonly o?: Parameters<typeof readRoadPage>[3]; readonly id?: string };
async function read(rows: readonly unknown[], a: Asked = {}): Promise<{ readonly kind: string; readonly html: string; readonly calls: readonly Call[] }> {
  const calls: Call[] = [];
  const own = answer({ ...ROAD, items: rows, ...a.data }, a.families ?? FAMILIES);
  const mapOf = (path: string): Row => (a.live === true && path === "/v1/map/layers/motorways" ? { state: "fresh", ageMs: 0, envelope: { data: LINES, meta: answer(null).meta } } : { state: "error" });
  const cache = {
    get: (path: string, params: Row, opt: Row) => (calls.push({ path, params, opt }), Promise.resolve(path === "/v1/roads/{road}/situations" ? { state: a.state ?? "fresh", ageMs: 3_600_000, envelope: { data: own.data, meta: { ...own.meta, ...a.meta } } } : mapOf(path))),
  } as unknown as ApiCache;
  const r = await readRoadPage(cache, a.lang ?? "de", a.id ?? "b51", a.o ?? { now: () => NOON });
  return { kind: r.kind, html: r.kind === "ok" ? r.html : "", calls };
}
const page = async (rows: readonly unknown[], a?: Asked): Promise<string> => (await read(rows, a)).html;
const attr = (html: string, name: string): string | undefined => first(html, "section")?.attrs[name];
const parts = (html: string, selector: string): string[] => all(html, selector).map((x) => words(text(x)));

describe("the road asked", () => {
  it("by its id: a Bundesstraße, a Land's road, none", () => {
    expect(["b51", "sh/l1", "th/l3004", "xx/l1"].map(roadQueryOf)).toEqual([{ road: "B51", state: null }, { road: "L1", state: "01" }, { road: "L3004", state: "16" }, null]);
  });
  it("a key with blanks around it, and what is none", () => expect([" b96N ", "", "5", "XB51", "B51 x"].map(roadKeyOf)).toEqual(["B96n", null, null, null, null]));
  it("its head names the Land of a Land's road", () => {
    const title = (road: string, land: string | null, lang: Lang = "de"): string => roadPageHead(lang, { road, land }).title;
    expect([title("B 51", null), title("L 249", "05"), title("L 380", "08")]).toEqual(["B 51: Sperrung, Baustelle aktuell – ViaFrei", "L 249 Nordrhein-Westfalen: Sperrung, Baustelle aktuell", "L 380 Baden-Württemberg: Sperrung, Baustelle aktuell"]);
    // too long a name gives way to the Land's short sign
    expect(title("L 3047", "13", "fr")).toMatch(/\(MV\)|Mecklembourg/u);
  });
});

describe("whether the page may be indexed", () => {
  /** The road list as the catalogue answers it. */
  const listOf = (...slugs: readonly string[]): ApiCache =>
    ({ get: () => Promise.resolve(slugs.length === 0 ? { state: "error" } : { state: "fresh", ageMs: 0, envelope: { data: { kind: "roads", total: slugs.length, items: slugs.map((slug) => ({ slug, lastModified: null })) }, meta: {} } }) }) as unknown as ApiCache;
  const robots = async (rows: readonly unknown[], catalogue?: ApiCache): Promise<string | undefined> => attr(await page(rows, { o: { now: () => NOON, ...(catalogue === undefined ? {} : { catalogue }) } }), "data-robots");

  it("as the road list says, which the road sitemap is written from: also with nothing reported now, and not with a report alone", async () => {
    clearHeldRoads();
    expect([await robots([], listOf("b51")), await robots([report()], listOf("b2", "nw/l51"))]).toEqual(["index, follow", "noindex, follow"]);
  });
  it("with no list read, by the list's own rule over the page's reports", async () => {
    clearHeldRoads();
    expect([await robots([report()], listOf()), await robots([], listOf()), await robots([report()]), await robots([report({ group: "soon" })])]).toEqual(["index, follow", "noindex, follow", "index, follow", "noindex, follow"]);
  });
});

describe("the reports shown", () => {
  it("in force, then announced, then ended; the newest begun first, one without a start last, then by their own key", () => {
    const named = (placeText: string, o: Row): Row => report({ publicationId: placeText, place: placeText, ...o });
    expect(shown(ended(-1, { publicationId: "e", place: "ended" }), named("soon", { group: "soon", start: hours(9) }), named("no start", { start: null }), named("old", { start: hours(-90) }), named("new", {}))).toEqual(["new", "old", "no start", "soon", "ended"]);
    const same = ["a", "b", "c", "d"].map((x) => named(x, {}));
    expect(shown(...same)).toEqual(shown(...[...same].reverse()));
    for (const [none, begun] of [["a", "b"], ["b", "a"]] as const) {
      const two = [report({ publicationId: none, place: "none", start: null }), report({ publicationId: begun, place: "begun" })];
      expect([shown(...two), shown(...[...two].reverse())]).toEqual([["begun", "none"], ["begun", "none"]]);
    }
  });
  it("an ended one for seven days, to the minute; of an unknown group none", () => {
    expect([ended(-168), ended(-168 - 1 / 60), report({ group: "later", endedAt: hours(-1) }), ended(0, { endedAt: null })].map((r) => shown(r).length)).toEqual([1, 0, 0, 0]);
  });
  it("one publication of two sources once, as the nearer to now has it, credited to both, each once", () => {
    const [soon, now] = [report({ group: "soon", sourceFamily: "polizei", place: "soon" }), report({ place: "now" })];
    for (const rows of [[soon, now, now], [now, soon, soon]]) {
      const items = model(rows)!.items;
      expect(items.map((i) => [i.placeText, [...i.families].sort((a, b) => a.localeCompare(b))])).toEqual([["now", ["nrw", "polizei"]]]);
    }
    // of two as near the first
    expect(shown(report({ place: "first" }), report({ place: "second" }))).toEqual(["first"]);
  });
  it("an item's address stays the same from release to release", () => {
    expect(model([report()])!.items[0]!.id).toBe("r-a04ed67a5b");
    expect(model([report({ publicationId: "NRW-2026/ä" })])!.items[0]!.id).toBe("r-b3326ff040");
  });
  it("no page of an answer of another shape, or with a row that does not say which, whose or since when", () => {
    expect([model([null]), model([report({ publicationId: null })]), model([report({ sourceFamily: " " })]), model([report({ firstSeen: "bald" })]), model([], { road: "A3" }), model([], { items: null }), roadPageModel(answer(null, []), NOON)]).toEqual(Array.from({ length: 7 }, () => null));
    expect(model([])).toMatchObject({ road: "B 51", items: [], lastmod: null, mainPlace: null });
  });
  it("none of a source the answer does not credit", () => expect(shown(report({ sourceFamily: "zz" }))).toEqual([]));
  it("the Land by its key", () => expect(["05", "16", "17", "5", null].map((state) => model([], { state })!.land)).toEqual(["05", "16", null, null, null]));

  // issue #358 changes this rule: today's in one test
  it("is for the search index with a report in force or ended within the seven days, not with announced ones alone", async () => {
    const robots = async (...rows: readonly Row[]): Promise<string | undefined> => attr(await page(rows), "data-robots");
    const soon = report({ publicationId: "s", group: "soon" });
    expect([await robots(report(), soon), await robots(soon, ended(-1)), await robots(soon), await robots()]).toEqual(["index, follow", "index, follow", "noindex, follow", "noindex, follow"]);
  });
});

describe("the head's facts", () => {
  it("the day of the last change: first read or ended, never one to come", async () => {
    const day = async (...rows: readonly Row[]): Promise<string | undefined> => attr(await page(rows), "data-lastmod");
    expect(await day(report())).toBe("2026-12-24");
    expect(await day(report(), ended(-24, { publicationId: "b" }))).toBe("2026-12-26");
    expect(await day(report({ firstSeen: hours(0) }))).toBe("2026-12-27");
    expect(await day(report(), report({ publicationId: "b", firstSeen: hours(30) }))).toBe("2026-12-24");
    expect(await day(report({ firstSeen: hours(30) }))).toBeUndefined();
    // an end noted of one still in force is none
    expect(await day(report({ endedAt: hours(-1) }))).toBe("2026-12-24");
  });
  it("the main town: the one with the most reports in force, else of all; by name where as many", async () => {
    const at = (name: string, id: string, o: Row = {}): Row => report({ publicationId: id, gemeinde: { ags: name, name, slug: name.toLowerCase() }, ...o });
    const soon = { group: "soon" };
    const main = async (...rows: readonly Row[]): Promise<unknown[]> => {
      const html = await page(rows);
      return [attr(html, "data-place"), attr(html, "data-place-path"), parts(html, "ul.roadpage__places li")];
    };
    expect(await main(at("Bonn", "1"), at("Bonn", "2"), at("Aachen", "3"))).toEqual(["Bonn", "/de/place/bonn", ["Bonn", "Aachen"]]);
    expect(await main(at("Bonn", "1", soon), at("Bonn", "2", soon), at("Aachen", "3"))).toEqual(["Aachen", "/de/place/aachen", ["Bonn", "Aachen"]]);
    expect(await main(at("Bonn", "1", soon), at("Aachen", "3", soon))).toEqual(["Aachen", "/de/place/aachen", ["Aachen", "Bonn"]]);
    expect(await main(report())).toEqual([undefined, undefined, []]);
  });
  it("a town without a page of its own is named without a link, and is no main town of the head", async () => {
    for (const slug of [null, "Nicht so!"]) {
      const html = await page([report({ gemeinde: { ...TOWN, slug } })]);
      expect([attr(html, "data-place"), parts(html, "ul.roadpage__places li"), all(html, "ul.roadpage__places a")]).toEqual([undefined, ["Münster"], []]);
    }
    for (const gone of [{ ags: null }, { name: "" }]) expect(all(await page([report({ gemeinde: { ...TOWN, ...gone } })]), "ul.roadpage__places")).toEqual([]);
  });
});

describe("a report's lines", () => {
  const line = async (o: Row, selector: string, lang: Lang = "de"): Promise<string> => parts(await page([report(o)], { lang }), `li.roadpage__item ${selector}`).join("|");
  it.each<[string, Row, string]>([
    ["what and since when", {}, "Baustelle · seit 25. Dez., 12:00"],
    ["until when", { start: null, end: hours(3) }, "Baustelle · bis 15:00"],
    ["both", { end: hours(3) }, "Baustelle · seit 25. Dez., 12:00 · bis 15:00"],
    ["neither", { start: null }, "Baustelle"],
    ["when it ended", { group: "ended", endedAt: hours(-1), end: hours(5) }, "Baustelle · beendet 11:00"],
    ["one in force with an end already noted is not ended", { endedAt: hours(-1) }, "Baustelle · seit 25. Dez., 12:00"],
    ["a closure, once", { kind: "closure", start: null, closes: true }, "Sperrung"],
    ["works that close the road", { start: null, closes: true }, "Baustelle · Sperrung"],
    ["another kind", { kind: "flood", start: null }, "Meldung"],
    ["no kind", { kind: null, start: null }, "Meldung"],
  ])("%s", async (_, o, said) => expect(await line(o, ".roadpage__what")).toBe(said));

  it("where: its town, its point, both, or that none is given", async () => {
    const point = { lat: 51.9, lon: 7.6 };
    expect([await line({ gemeinde: TOWN }, ".roadpage__where"), await line(point, ".roadpage__where"), await line({ gemeinde: TOWN, ...point }, ".roadpage__where"), await line({}, ".roadpage__where")]).toEqual(["bei Münster", "Karte", "bei Münster · Karte", "Ohne Ortsangabe des Herausgebers."]);
  });
  it("the publisher's words on the German page, elsewhere where they are to be read", async () => {
    expect([await line({ place: "Kreuz", detail: "Fahrbahn" }, ".roadpage__text"), await line({ detail: "Fahrbahn" }, ".roadpage__text"), await line({}, ".roadpage__text")]).toEqual(["Kreuz – Fahrbahn", "Fahrbahn", ""]);
    expect([await line({ detail: "Fahrbahn" }, ".roadpage__text", "en"), await line({ detail: "Fahrbahn" }, ".roadpage__note", "en"), await line({}, ".roadpage__note", "en")]).toEqual(["", "The report's own text is on the German page.", ""]);
  });
  it("its detour where one is named", async () => expect([await line({ detourVia: "B 54" }, ".roadpage__detour"), await line({}, ".roadpage__detour")]).toEqual(["Umleitung über B 54", ""]));
});

describe("the page", () => {
  const closure = report({ publicationId: "c", kind: "closure", gemeinde: TOWN, end: hours(5) });
  const works = report({ publicationId: "w", start: hours(-50) });
  const accident = report({ publicationId: "a", kind: "accident", start: hours(-60) });
  const LACKING = { data: { roadStatus: { missingSources: ["x"] } } };
  const GAP = "Nicht jede Quelle hat gerade geantwortet: Sperrungen und andere Meldungen können hier fehlen.";
  const NONE = "Auf der B 51 ist zurzeit keine Sperrung und keine Baustelle gemeldet.";
  const head = (html: string): string => parts(html, "#road-status")[0] ?? "";
  const lamp = (html: string): string => String(first(html, "#road-status")?.attrs["class"]).replace("statusline statusline--", "");

  it("the lamp and the counts of what is in force", async () => {
    const said = async (...rows: readonly Row[]): Promise<string> => {
      const html = await page(rows);
      return `${lamp(html)} ${head(html)}`;
    };
    expect(await said(works, accident, closure, report({ publicationId: "x", closes: true }))).toMatch(/^red B 51: Sperrungen: 2, Baustellen: 1, Weitere Meldungen: 1.*Stand 12:00/u);
    expect(await said(works)).toMatch(/^amber B 51: Baustellen: 1 /u);
    expect(await said(accident)).toMatch(/^amber B 51: Weitere Meldungen: 1 /u);
    expect(await said(accident, works)).toMatch(/^amber /u);
    expect(await said(ended(-1, { closes: true }), report({ publicationId: "s", group: "soon", closes: true }))).toMatch(new RegExp(`^green ${NONE}`, "u"));
  });
  it("nothing counted while a source has not answered: that, not that there is none", async () => {
    const summary = async (rows: readonly Row[], a?: Asked): Promise<unknown[]> => {
      const html = await page(rows, a);
      const notes = each(html, "p", 'class="roadpage__(?:counts|note|none)"');
      return [head(html).includes(GAP), head(html).includes(NONE), notes, parts(html, ".roadpage__stand")];
    };
    expect(await summary([])).toEqual([false, true, [`${NONE} Stand 12:00`], ["Stand 12:00"]]);
    expect(await summary([], LACKING)).toEqual([true, false, [GAP], ["Stand 12:00"]]);
    expect(await summary([works])).toEqual([false, false, ["Baustellen: 1 · Stand 12:00"], ["Stand 12:00"]]);
    expect(await summary([works], LACKING)).toEqual([false, false, ["Baustellen: 1 · Stand 12:00", GAP], ["Stand 12:00"]]);
  });
  it("the first block: each in force by what it is, its town or its own row, and until when", async () => {
    const html = await page([closure, works, accident, ended(-1)]);
    const id = (i: number): string => all(html, "li.roadpage__item")[i]!.attrs["id"]!;
    const items = all(html, "#page-first li").map((li) => [words(text(li)), all(li, "a").map((a) => a.attrs["href"])]);
    expect(items.slice(0, 3)).toEqual([
      [expect.stringMatching(/Sperrung.*Münster.*bis 17:00/u), ["/de/place/muenster"]],
      [expect.stringMatching(/^Störung.*B 51$/u), [`#${id(2)}`]],
      [expect.stringMatching(/^Baustelle.*B 51$/u), [`#${id(1)}`]],
    ]);
  });
  it("a jump to each group and to the towns, with how many; a group without one has neither head nor jump", async () => {
    const jumps = (html: string): string[] => links(html).filter((l) => l.includes("-> #road-"));
    const all3 = await page([closure, works, report({ publicationId: "s", group: "soon" }), ended(-1)]);
    expect(jumps(all3)).toEqual([expect.stringMatching(/^Jetzt in Kraft.*2.* -> #road-now$/u), expect.stringMatching(/^Angekündigt.*1.* -> #road-soon$/u), expect.stringMatching(/^In den letzten 7 Tagen beendet.*1.* -> #road-ended$/u), expect.stringMatching(/^Orte an der B 51.*1.* -> #road-places$/u)]);
    expect(parts(all3, "h2.roadpage__group")).toEqual(["Jetzt in Kraft", "Angekündigt", "In den letzten 7 Tagen beendet", "Orte an der B 51", "Quellen"]);
    expect(parts(await page([works]), "h2.roadpage__group")).toEqual(["Jetzt in Kraft", "Quellen"]);
    expect(parts(await page([]), "h2.roadpage__group")).toEqual([]);
  });
  it("its lead names the Land of a Land's road", async () => {
    const lead = async (data: Row): Promise<string | undefined> => parts(await page([], { data }), "p.roadpage__intro")[0];
    expect([await lead({}), await lead({ road: "L249", state: "05" })]).toEqual([expect.stringMatching(/^Sperrungen und Baustellen auf der B 51, aus/u), expect.stringMatching(/^Sperrungen und Baustellen auf der L 249 in Nordrhein-Westfalen, aus/u)]);
  });
  it("says that there are more only where the answer does", async () => {
    const more = async (data: Row): Promise<string[]> => parts(await page([works], { data }), ".roadpage__more");
    expect([await more({ more: true }), await more({ more: "yes" })]).toEqual([["Weitere Meldungen: …"], []]);
  });
  it("credits each report's own sources, and below all that are shown, the gazetteer once a town is", async () => {
    const families = [...FAMILIES, { ...credit("bkg"), domain: "places" }];
    const amt = (html: string, selector: string): string[] => all(html, selector).map((x) => [...text(x).matchAll(/Amt (\w+)/gu)].map((m) => m[1]).join(","));
    const without = await page([works, { ...accident, sourceFamily: "polizei" }], { families });
    expect([amt(without, ".roadpage__src"), amt(without, ".roadpage__sources")]).toEqual([["nrw", "polizei"], ["nrw,polizei"]]);
    const withTown = await page([closure], { families });
    expect([amt(withTown, ".roadpage__src"), amt(withTown, ".roadpage__sources")]).toEqual([["nrw"], ["nrw,bkg"]]);
    expect(all(await page([], { families }), ".roadpage__sources")).toEqual([]);
  });
  it("the map of the motorways around its points, with its head; none without a point or without the map", async () => {
    const at = { lat: 51.3, lon: 9.5 };
    const map = async (rows: readonly Row[], live: boolean): Promise<string[]> => parts(await page(rows, { live }), "h2#road-map");
    const drawn = await page([report(at)], { live: true });
    expect(parts(drawn, "h2#road-map")).toHaveLength(1);
    expect(drawn).toMatch(/B 51: \p{Lu}/u);
    // the page has the map's head: the map brings none of its own
    expect(all(drawn, "figure h2")).toEqual([]);
    expect([await map([report(at)], false), await map([report()], true), await map([report({ lat: 51.3 })], true), await map([report({ lon: 9.5 })], true), await map([report({ lat: 20, lon: 9.5 })], true)]).toEqual([[], [], [], [], []]);
  });
});

describe("how it is read", () => {
  it("no such road is not asked; an answer of another state or shape is a failure", async () => {
    const none = await read([], { id: "xx/l1" });
    expect([none.kind, none.calls]).toEqual(["missing", []]);
    expect([(await read([], { state: "error" })).kind, (await read([], { meta: { generatedAt: "bald" } })).kind, (await read([null])).kind, (await read([])).kind, (await read([], { state: "stale" })).kind]).toEqual(["failed", "failed", "failed", "ok", "ok"]);
  });
  it("the page's own read is asked before any card's", async () => expect((await read([])).calls.map((c) => c.opt["first"] === true)).toEqual([true, false, false]));
  it("the Land only for a Land's road, all within the caller's deadline where one is given", async () => {
    const timed = (await read([], { id: "nw/l249", data: { road: "L249" }, o: { timeoutMs: 321 } })).calls;
    expect([timed[0]?.params, timed.map((c) => c.opt["timeoutMs"])]).toEqual([expect.objectContaining({ road: "L249", state: "05" }), timed.map(() => 321)]);
    const open = (await read([])).calls;
    expect([Object.keys(open[0]!.params).includes("state"), open.some((c) => "timeoutMs" in c.opt)]).toEqual([false, false]);
  });
  it("as of the caller's moment, else the answer's own with the time it was kept", async () => {
    const stand = async (a?: Asked): Promise<string | undefined> => parts(await page([], a), ".roadpage__stand")[0];
    expect([await stand(), await stand({ o: {} })]).toEqual(["Stand 12:00", "Stand 13:00"]);
  });
  it("an address that is none, and a page's own", async () => {
    const of = (id: string, own: Row) => resolveRoadPageFromApi("de", id, { get: (path: string) => Promise.resolve(path.startsWith("/v1/roads/") ? own : { state: "error" }) } as unknown as ApiCache);
    const good = { state: "fresh", ageMs: 0, envelope: { data: { ...ROAD, items: [] }, meta: answer(null).meta } };
    expect([await of("xx/l1", good), await of("B51", good), await of("b51", { state: "error" })]).toEqual([{ kind: "missing" }, { kind: "redirect", to: "/de/road/b51" }, { kind: "unavailable" }]);
    expect(await of("b51", good)).toMatchObject({ kind: "page", id: "b51", path: "/de/road/b51", head: { road: "B 51" } });
    // only the API's own word that there is no such road takes the page's kept copy away
    expect([await of("b51", { state: "not-found", said: true }), await of("b51", { state: "not-found" })]).toEqual([{ kind: "missing", gonePath: "/de/road/b51" }, { kind: "missing" }]);
  });
});
