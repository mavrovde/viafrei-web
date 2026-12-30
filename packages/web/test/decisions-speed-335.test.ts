/** A town's own list of speed checks: which rows stand, how many are said to be missing, what a row states of itself, and how the list goes on. Every row is SYNTHETIC. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { checkWordsOf, countsText, ownPageOf, speedFactsHtml, speedFactsOf, speedNotesHtml } from "../src/blocks/speed-facts.js";
import { checkDays, checkedDirection, checkPlace, heldPast, oldListOf, PLACE_SPEED_TOWN_ROWS, PLACE_SPEED_TOWN_WAIT_MS, readTownMore, readTownSpeed, townFold, townMoreAskOf, townNextOf, townPartRows, townSizes, townSpeedRows, withTownRead, type TownNext, type TownRead } from "../src/blocks/speed-town.js";
import type { ApiCache } from "../src/api/cache.js";
import { cacheOf, type Row } from "./fixtures/fuel-decisions.js";
import { answer, credit, each, links, NOON, words } from "./fixtures/motorway-decisions.js";

const YEAR = { from: "2024-01-01", to: "2024-12-31" };

describe("what a town counted", () => {
  const said = (v: unknown): string | null => countsText("de", v);
  it("each figure stated, and the time it is of: a whole year, a day, or both ends", () => {
    expect(said({ ...YEAR, checks: 12, vehicles: 5_000, violations: 0, cases: 7 })).toBe("Kontrollen: 12, gemessene Fahrzeuge: 5.000, Verstöße: 0, Fälle: 7 (2024)");
    expect(said({ from: "2024-03-01", to: "2024-03-01", cases: 7 })).toBe("Fälle: 7 (1. März 2024)");
    expect(said({ ...YEAR, to: "2024-06-30", cases: 7 })).toBe("Fälle: 7 (1. Januar 2024 – 30. Juni 2024)");
    expect(said({ ...YEAR, from: "2024-07-01", cases: 7 })).toBe("Fälle: 7 (1. Juli 2024 – 31. Dezember 2024)");
    expect(said({ ...YEAR, to: "2025-12-31", cases: 7 })).toBe("Fälle: 7 (1. Januar 2024 – 31. Dezember 2025)");
  });
  it("nothing without a figure or the whole time", () => {
    for (const v of [null, YEAR, { ...YEAR, cases: "7" }, { cases: 7, from: "2024-01-01" }, { cases: 7, to: "2024-01-01" }, { ...YEAR, cases: 7, from: "2024" }, { ...YEAR, cases: 7, to: "2024" }]) expect(said(v)).toBeNull();
  });
});

describe("the town's pages and offices", () => {
  const [A, B] = ["https://a.example/x", "https://b.example/y"];
  it("one page for all of a town's rows stands below the list, not on each row", () => {
    const rows = [{ municipality: "Alt", publisherUrl: A }, { municipality: "Alt", publisherUrl: A }, { municipality: "Alt" }, { publisherUrl: B }];
    expect(rows.map(ownPageOf(rows))).toEqual([null, null, null, null]);
    expect(each(speedNotesHtml("de", rows), "p")).toEqual(["Seite der Stadt (Alt)", "Seite der Stadt"]);
    expect(links(speedNotesHtml("de", rows))).toEqual([`Seite der Stadt -> ${A}`, `Seite der Stadt -> ${B}`]);
  });
  it("of several, each row has its own; an address that is no web address is none", () => {
    const rows = [{ municipality: "Alt", publisherUrl: A }, { municipality: "Alt", publisherUrl: B }, { municipality: "Alt", publisherUrl: "javascript:x" }, { municipality: "Alt" }];
    expect(rows.map(ownPageOf(rows))).toEqual([A, B, null, null]);
    expect(speedNotesHtml("de", rows)).toBe("");
    expect(ownPageOf([])({ publisherUrl: "HTTP://a.example" })).toBe("HTTP://a.example");
  });
  it("whom to ask, once; that a count is of the past, where a row is one", () => {
    const office = { phone: "0221 1", email: "a@b.example" };
    const rows = [{ municipality: "Alt", office }, { municipality: "Alt", office }, { office: { phone: "0221 1" } }, { office: { email: "c@d.example" } }, { office: {} }, { office: "x" }];
    expect(each(speedNotesHtml("de", rows), "p")).toEqual(["Auskunft der Stadt (Alt): 0221 1, a@b.example", "Auskunft der Stadt: 0221 1", "Auskunft der Stadt: c@d.example"]);
    const past = /^Einträge mit Zahlen sind Orte/u;
    expect(["yearly_statistic", "check_log", "list"].map((basis) => past.test(words(speedNotesHtml("de", [{ basis: "x" }, { basis }]))))).toEqual([true, true, false]);
  });
  it("what a row states, in one order", () => {
    const f = speedFactsOf("de", { counts: { ...YEAR, cases: 7 }, reason: "Schulweg" }, A);
    expect(speedFactsHtml("de", f).map(words)).toEqual(["Fälle: 7 (2024)", "Grund laut Stadt: „Schulweg“", "Seite der Stadt"]);
    expect(speedFactsHtml("de", speedFactsOf("de", {}, null))).toEqual([]);
  });
});

describe("what checks, and what of", () => {
  it.each<[string, Row, string | null, string[]]>([
    ["all of it", { kind: "fixed", enforces: "speed_red_light", limitKmh: 50, lorryLimitKmh: 30 }, "Feste Anlage", ["Geschwindigkeit und Rotlicht", "50 km/h", "Lkw 30 km/h"]],
    ["the speed alone, which the title says", { kind: "fixed", enforces: "speed", limitKmh: 50 }, "Feste Anlage", ["50 km/h"]],
    ["none stated", {}, null, []],
    ["a word we do not have", { kind: "toString", enforces: "new", limitKmh: "50" }, null, []],
  ])("%s", (_, x, kind, facts) => expect(checkWordsOf("de", x)).toEqual({ kind, facts }));
});

const list = (official: readonly unknown[], o: Row = {}, more: Row = {}): TownRead => ({ ...answer({ official, officialTotal: official.length, ...o }), list: { at: "1,2", ags: "05315000", next: "n" }, ...more });
const announced = (id: string, lastDay: string, o: Row = {}): Row => ({ id, kind: "mobile_announced", firstDay: "2026-12-01", lastDay, ...o });
const row = (id: string, o: Row = {}): Row => ({ id, kind: "measuring_site", ...o });

describe("the rows of a list", () => {
  const at = { lat: 50.9, lon: 6.9 };
  const of = (r: Parameters<typeof townSpeedRows>[0], ring: readonly Row[] = []) => {
    const { rows, more } = townSpeedRows(r, ring, NOON);
    return [rows.map((x) => x["id"]), more];
  };
  it("those without a place of their own; how many of the list are not among them", () => {
    expect(of(list([row("a"), row("b", { location: at }), row("c"), announced("d", "2026-12-26"), announced("e", "2026-12-27"), null], { officialTotal: 9 }), [row("c")])).toEqual([["a", "e"], 4]);
    expect(of(list([row("a")]))).toEqual([["a"], 0]);
    // fewer said than are there
    expect(of(list([row("a"), row("b")], { officialTotal: 1 }))).toEqual([["a", "b"], 0]);
  });
  it("none to count beside: no row of it, no whole number, no list, no answer", () => {
    expect(of(list([row("b", { location: at })], { officialTotal: 9 }))).toEqual([[], 0]);
    expect(of(list([row("a")], { officialTotal: "9" }))).toEqual([["a"], 0]);
    for (const r of [null, undefined, answer(null), answer({ official: null, officialTotal: 5 })]) expect(of(r)).toEqual([[], 0]);
  });
  it("a further part: every row but those over and those the card has, and how many those are", () => {
    const part = (data: unknown, held: readonly string[] = []) => {
      const { rows, past } = townPartRows({ ...list([]), data }, held, NOON);
      return [rows.map((x) => x["id"]), past];
    };
    expect(part({ official: [row("a"), row("b", { location: at }), row("c"), announced("d", "2026-12-26"), null] }, ["c"])).toEqual([["a", "b"], 3]);
    for (const x of [null, { official: null }]) expect(part(x)).toEqual([[], 0]);
  });
  it("the card's own rows a later part may hold: those not in this one, of a length an address can carry, at most fifty", () => {
    const long = "x".repeat(128);
    expect(heldPast(list([row("a"), null]), ["a", "b", long, `${long}x`])).toEqual(["b", long]);
    expect(heldPast(null, Array.from({ length: 51 }, (_, i) => String(i)))).toHaveLength(50);
    expect(heldPast(answer({ official: null }), ["a"])).toEqual(["a"]);
  });
  it("how many a read holds and how many there are", () => {
    expect([townSizes(list([1, 2], { officialTotal: 5 })), townSizes(null), townSizes(answer({ official: null, officialTotal: "5" }))]).toEqual([{ here: 2, total: 5 }, { here: 0, total: 0 }, { here: 0, total: 0 }]);
  });
});

describe("how the list goes on", () => {
  const next = (r: Parameters<typeof townNextOf>[0], from = 1): TownNext | null => townNextOf(r, from, ["h"]);
  it("where the API gives a cursor and more are left", () => {
    const more = list([row("a")], { officialTotal: 5 });
    expect(next(more)).toEqual({ at: "1,2", ags: "05315000", after: "n", from: 1, total: 5, held: ["h"] });
    expect([next(more, 4)?.from, next(more, 5), next(null), next(undefined), next(answer({ official: [1], officialTotal: 5 })), next({ ...more, list: { ...more.list, next: null } } as TownRead)]).toEqual([4, null, null, null, null, null]);
  });
  it("the fold names the entries it opens, the last one what is left", () => {
    expect(townFold("de", null)).toBe("");
    const total = PLACE_SPEED_TOWN_ROWS + 11;
    const html = townFold("de", { at: "1,2", ags: "05315000", after: "n", from: 10, total, held: ["h", "i"] });
    expect(words(html)).toContain(`Nächste ${String(PLACE_SPEED_TOWN_ROWS)} (11–${String(total - 1)} von ${String(total)})`);
    expect(html).toContain("held=h&amp;held=i");
    expect(words(townFold("de", { at: "1,2", ags: "05315000", after: "n", from: 200, total, held: [] }))).toContain(`Nächste 11 (201–211 von 211)`);
  });
  const Q = { card: "speed", lang: "de", at: "50.94,6.96", ags: "05315000", after: "n.1", from: "200" };
  const ask = (o: Row = {}, held: readonly string[] = []) => {
    const p = new URLSearchParams({ ...Q, ...(o as Record<string, string>) });
    for (const id of held) p.append("held", id);
    return townMoreAskOf(p);
  };
  it("a further part is asked by an address of its shape alone", () => {
    expect(ask({}, ["h"])).toEqual({ lang: "de", at: "50.94,6.96", ags: "05315000", after: "n.1", from: 200, held: ["h"] });
    for (const o of [{ card: "x" }, { lang: "xx" }, { at: "x" }, { ags: "05315" }, { after: "n 1" }, { after: "" }, { from: "0" }, { from: "" }]) expect(ask(o)).toBeNull();
    expect(townMoreAskOf(new URLSearchParams())).toBeNull();
    const long = "x".repeat(128);
    expect([ask({}, [long])?.held, ask({}, [`${long}x`]), ask({}, ["a", ""]), ask({}, Array(50).fill("a") as string[])?.held.length, ask({}, Array(51).fill("a") as string[])]).toEqual([[long], null, null, 50, null]);
  });
});

describe("what is read", () => {
  afterEach(() => vi.useRealTimers());
  const page = (nextCursor: unknown) => ({ ...answer({ official: [] }), meta: { ...answer(null).meta, page: { nextCursor } } });
  /** `cacheOf` drops nothing of the meta: the cursor stands in it. */
  it("the town's list from its beginning, or on from a cursor; a cursor that is none ends it", async () => {
    const { cache, asked } = cacheOf(() => page("abc.1"));
    expect((await readTownSpeed(cache, "de", "1,2", "05315000", { timeoutMs: 5 }))?.list).toEqual({ at: "1,2", ags: "05315000", next: "abc.1" });
    await readTownMore(cache, { lang: "de", at: "1,2", ags: "05315000", after: "c", from: 1, held: [] }, { timeoutMs: 6 });
    expect(asked.map((a) => [a.params["cursor"], a.params["limit"], a.opt["timeoutMs"]])).toEqual([[undefined, PLACE_SPEED_TOWN_ROWS, 5], ["c", PLACE_SPEED_TOWN_ROWS, 6]]);
    expect(asked[0]?.params).not.toHaveProperty("cursor");
    for (const bad of [5, "a b", null]) expect((await readTownSpeed(cacheOf(() => page(bad)).cache, "de", "1,2", "05315000"))?.list.next).toBeNull();
    expect((await readTownSpeed(cacheOf(() => answer({})).cache, "de", "1,2", "05315000"))?.list.next).toBeNull();
    expect(await readTownSpeed(cacheOf(() => "error").cache, "de", "1,2", "05315000")).toBeNull();
  });
  it("only for a municipality's whole key", async () => {
    const { cache, asked } = cacheOf(() => page(null));
    for (const ags of [null, undefined, "0531500", "053150000", "0531500x"]) expect(await readTownSpeed(cache, "de", "1,2", ags)).toBeUndefined();
    expect(asked).toEqual([]);
  });
  it("one that does not come within its time is none", async () => {
    vi.useFakeTimers();
    const slow = readTownSpeed({ get: () => new Promise(() => undefined) } as unknown as ApiCache, "de", "1,2", "05315000");
    await vi.advanceTimersByTimeAsync(PLACE_SPEED_TOWN_WAIT_MS);
    expect(await slow).toBeNull();
  });
});

describe("the card's read with the town's", () => {
  const [OLD, NEW] = ["2026-12-27T08:00:00.000Z", "2026-12-27T10:00:00.000Z"];
  const age = (family: string, stale: boolean) => ({ family, dataAsOf: OLD, ageS: 1, stale });
  const ring = answer({ ring: 1 }, ["a", "b"], { meta: { generatedAt: NEW, freshness: [age("a", true)], notes: { condition: ["1", "2"], purpose: ["p"] }, notesByFamily: { a: "ring" } } });
  const town = answer({ town: 1 }, ["b", credit("b", "Zweite Zeile"), credit("c", "Amt a, CC BY 4.0")], { meta: { generatedAt: OLD, freshness: [age("a", false), age("c", false)], notes: { condition: ["2", "3"], purpose: ["p", "q"] }, notesByFamily: { a: "town", c: "town" } } });
  it("the ring's own rows, with the credits, notes and ages of both, each once", () => {
    const both = withTownRead(ring, { ...town, heldMs: 9 });
    expect(both.heldMs).toBe(0);
    expect(both.data).toEqual({ ring: 1 });
    expect(both.meta.attribution.map((a) => `${a.family}: ${a.text}`)).toEqual(["a: Amt a, CC BY 4.0", "b: Amt b, CC BY 4.0", "b: Zweite Zeile", "c: Amt a, CC BY 4.0"]);
    expect(both.meta.notes).toEqual({ condition: ["1", "2", "3"], purpose: ["p", "q"] });
    expect(both.meta.notesByFamily).toEqual({ a: "ring", c: "town" });
    expect(both.meta.freshness?.map((f) => [f.family, f.stale])).toEqual([["a", true], ["c", false]]);
    expect([both.stale, both.meta.generatedAt]).toEqual([false, NEW]);
    expect(withTownRead(answer(1), answer(2)).meta.freshness).toEqual([]);
  });
  it("without the town's it is the ring's; an old copy of either makes it old, by the older one's time", () => {
    expect([withTownRead(ring, null), withTownRead(ring, undefined)]).toEqual([ring, ring]);
    const old = { ...town, stale: true, heldMs: 9 };
    expect(withTownRead(ring, old)).toMatchObject({ stale: true, heldMs: 9, data: { ring: 1 }, meta: { generatedAt: OLD } });
    expect(withTownRead({ ...ring, stale: true, heldMs: 5 }, old)).toMatchObject({ stale: true, heldMs: 5, meta: { generatedAt: NEW } });
    expect(withTownRead({ ...ring, stale: true, heldMs: 5 }, town)).toMatchObject({ stale: true, heldMs: 5, meta: { generatedAt: NEW } });
  });
});

describe("a row's days, age, direction and place", () => {
  it("the days an announced check is valid on", () => {
    const days = (o: Row): string | null => checkDays("de", { kind: "mobile_announced", ...o }, NOON);
    expect([days({ firstDay: "2026-12-28", lastDay: "2026-12-29" }), days({ firstDay: "2026-12-28", lastDay: "2026-12-28" }), days({ firstDay: "2026-12-28" }), days({ lastDay: "2027-01-02T00:00:00Z" })]).toEqual(["Mo., 28. Dez. – Di., 29. Dez.", "Mo., 28. Dez.", "Mo., 28. Dez.", "Sa., 2. Jan. 2027"]);
    expect([days({}), days({ firstDay: 5, lastDay: "bald" }), days({ kind: "fixed", firstDay: "2026-12-28" })]).toEqual([null, null, null]);
  });
  it("a list older than a year by its own year, told as a year's when it is of its last day", () => {
    const old = (o: Row) => oldListOf(o, NOON);
    expect(old({ staleYear: 2023, dataAsOf: "2023-12-31" })).toEqual({ year: "2023", yearly: true });
    expect(old({ staleYear: 2024 })).toEqual({ year: "2024", yearly: false });
    expect(old({ dataAsOf: "2025-12-26" })).toEqual({ year: "2025", yearly: false });
    expect([old({ dataAsOf: "2025-12-27" }), old({ dataAsOf: "gestern" }), old({})]).toEqual([null, null, null]);
  });
  it("the direction without the list's own word for it, none for bare degrees", () => {
    expect(["in Fahrtrichtung Deutz", "Fahrtr. Deutz", "FR. Deutz", " Deutz "].map((direction) => checkedDirection({ direction }))).toEqual(Array(4).fill("Deutz"));
    expect(["90°", "", "FR. ", 90].map((direction) => checkedDirection({ direction }))).toEqual([null, null, null, null]);
  });
  it("the street and the place text beside it, each once", () => {
    const place = (street: unknown, locationLabel: unknown) => checkPlace({ street, locationLabel });
    expect([place(" Weg ", "Deutz"), place("Weg", "Weg 5"), place("Weg", " "), place(null, "Deutz"), place("", null), place(5, 5)]).toEqual(["Weg, Deutz", "Weg 5", "Weg", "Deutz", null, null]);
  });
});
