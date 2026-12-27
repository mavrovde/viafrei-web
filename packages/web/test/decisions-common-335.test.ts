/** What every block shares: which rows and sources an answer still states, how old it is said to be, whether a lamp may be green, and which credits stand in view. */
import { describe, expect, it } from "vitest";
import { esc } from "@viafrei/design";
import { atOf, berlinWhen, berlinWhenDay, blockReadOf, contextOf, creditedFamilies, familiesOfRow, instant, lacksSources, lampOn, leavesOut, mustShow, oldLampsOf, oldWarningsOf, oldWarningsReason, readAt, readBlock, shownOccupancy, sourceNameOf, sourcesFoot, speedRowsOn, staleHtml, staleNote, staleSourcesHtml, withRows, type BlockRead } from "../src/blocks/common.js";
import type { ApiCache } from "../src/api/cache.js";
import { cacheOf, type Row } from "./fixtures/fuel-decisions.js";
import { answer, credit, each, hours, NOON, words } from "./fixtures/motorway-decisions.js";

const DAY_MS = 86_400_000;
/** The read with this in its answer's meta. */
const withMeta = (o: Row, families: readonly string[] = []): BlockRead => answer(null, families, { meta: o });

describe("speed rows across midnight", () => {
  it("an announced check is left out once its last day is over, and only then", () => {
    const check = (o: Row): Row => ({ kind: "mobile_announced", ...o });
    const kept = [check({ lastDay: "2026-12-27" }), check({ firstDay: "2026-12-20", lastDay: "2026-12-28" }), check({ firstDay: "2026-12-27" }), check({}), { kind: "fixed", lastDay: "2026-12-26" }, null];
    const over = [check({ lastDay: "2026-12-26" }), check({ firstDay: "2026-12-26" }), check({ firstDay: "2026-12-28", lastDay: "2026-12-26" })];
    expect(speedRowsOn([...over, ...kept], NOON)).toEqual(kept);
  });
});

describe("whose credit a row owes", () => {
  it("every source it names, each once", () => {
    expect(familiesOfRow({ sourceFamily: "a", alsoFamilies: ["b", "a"], alsoFrom: ["c", 5], alsoSourceFamilies: ["d", ""], occupancy: { sourceFamily: "e" } })).toEqual(["a", "b", "c", "d", "e"]);
    expect(familiesOfRow({ occupancy: 5 })).toEqual([]);
  });
  it("a list whose readings are a feed of their own owes that feed when it has one", () => {
    const row = (occupancy: unknown): Row => ({ sourceFamily: "park_trucklounge_static", occupancy });
    expect([familiesOfRow(row({ observedAt: hours(-1) })), familiesOfRow(row({})), familiesOfRow(row({ observedAt: hours(-1), sourceFamily: "x" })), familiesOfRow({ sourceFamily: "a", occupancy: { observedAt: hours(-1) } })]).toEqual([["park_trucklounge_static", "park_trucklounge_dyn"], ["park_trucklounge_static"], ["park_trucklounge_static", "x"], ["a"]]);
  });
  it("its name is the credit line's own, the whole line where it gives none", () => {
    expect(sourceNameOf(credit("a", "Daten: Stadt Köln, CC BY 4.0") as never)).toBe("Stadt Köln");
    expect(sourceNameOf(credit("a", "Daten: ") as never)).toBe("Daten: ");
  });

  const line = (family: string, domain: string, o: Row = {}) => ({ ...credit(family), domain, ...o });
  const SHARED = { shareAlike: true, licence: "ODbL" };
  const lines = [line("list", "parking"), line("live", "parking"), line("named", "parking"), line("power", "energy"), line("road", "mobility"), line("open", "parking", SHARED)];
  const owed = (shown: readonly unknown[], all: readonly unknown[] = shown, attribution: readonly unknown[] = lines): string[] => [...creditedFamilies({ ...answer(all), meta: { ...answer(null).meta, attribution: attribution as never } }, shown)].sort();
  it("a live part whose source is not named owes the lines of its kind that no row names", () => {
    const named = { sourceFamily: "named", occupancy: { sourceFamily: "named" } };
    expect(owed([{ sourceFamily: "list", occupancy: {} }], [{ sourceFamily: "list", occupancy: {} }, named, null])).toEqual(["list", "live"]);
    expect(owed([{ sourceFamily: "list", occupancy: { sourceFamily: "named" } }])).toEqual(["list", "named"]);
    expect(owed([{ sourceFamily: "list" }, null])).toEqual(["list"]);
    // a list whose readings have a feed of their own names it
    expect(owed([{ sourceFamily: "park_trucklounge_static", occupancy: {} }])).toEqual(["park_trucklounge_static"]);
  });
  it("a charging site's status or bays, unless it says whose they are", () => {
    const site = (o: Row): Row => ({ sourceFamily: "list", chargePoints: [], ...o });
    const all = ["list", "live", "named", "power"];
    expect(owed([site({ bay: {} })])).toEqual(all);
    expect(owed([site({ chargePoints: [null, {}, { availability: {} }] })])).toEqual(all);
    expect([owed([site({ chargePoints: [{}] })]), owed([site({ bay: {}, alsoFamilies: [] })]), owed([site({})])]).toEqual([["list"], ["list"], ["list"]]);
  });
  it("a share-alike line only by a row of a database under the same licence", () => {
    const own = [line("mine", "parking", SHARED), ...lines];
    const [open, plain] = [{ sourceFamily: "mine", occupancy: {} }, { sourceFamily: "list", occupancy: {} }];
    expect(owed([open], [open], own)).toEqual(["list", "live", "mine", "named", "open"]);
    expect(owed([plain], [plain], own)).toEqual(["list", "live", "named"]);
    // a row of that licence that names its source owes no more
    const told = { sourceFamily: "mine", occupancy: { sourceFamily: "mine" } };
    expect(owed([plain, told], [plain, told], own)).toEqual(["list", "live", "mine", "named"]);
    // the row's own line may be of another licence than the shared one
    expect(owed([open], [open], [line("mine", "parking", { licence: "ODbL" }), ...lines])).not.toContain("open");
  });
  it("some rows of an answer keep their own lines and those that credit none", () => {
    const rows = [{ sourceFamily: "a" }, { sourceFamily: "b" }, null];
    const kept = withRows(answer(rows, ["a", "b", "whole"]), [{ sourceFamily: "a" }]);
    expect([kept.data, kept.meta.attribution.map((a) => a.family)]).toEqual([[{ sourceFamily: "a" }], ["a", "whole"]]);
    expect(withRows(answer({}, ["a"]), []).meta.attribution).toHaveLength(1);
  });
});

describe("an answer as a block reads it", () => {
  const { meta } = answer(null, ["a"]);
  it("its data, its age and whether it is an old copy; no answer or no frame is none", () => {
    const read = (o: Row): unknown => blockReadOf({ ageMs: 5, envelope: { data: 1, meta }, ...o } as never);
    expect(read({ state: "fresh" })).toMatchObject({ data: 1, heldMs: 5, stale: false });
    expect(read({ state: "stale" })).toMatchObject({ data: 1, heldMs: 5, stale: true });
    expect([read({ state: "error" }), read({ state: "not-found" }), read({ state: "fresh", envelope: { data: 1 } })]).toEqual([null, null, null]);
  });
  it("it is read as asked", async () => {
    const { cache, asked } = cacheOf(() => answer(7));
    expect((await readBlock(cache, "de", "/v1/location", { at: "1,2" }, { timeoutMs: 3, first: true }))?.data).toBe(7);
    expect(asked[0]).toMatchObject({ path: "/v1/location", params: { at: "1,2" }, opt: { timeoutMs: 3, first: true } });
    expect(await readBlock({ get: () => Promise.resolve({ state: "error" }) } as unknown as ApiCache, "de", "/v1/location", { at: "1,2" })).toBeNull();
  });
  it("whether it lacks a source that did not answer, or leaves one out for whatever reason", () => {
    const warned = (...warnings: readonly unknown[]): BlockRead => withMeta({ warnings });
    const MISSING = { code: "partial", detail: "The entries of these sources may be missing: a" };
    const cases: readonly BlockRead[] = [withMeta({}), warned(null, MISSING), warned({ code: "partial", detail: "Withheld." }), warned({ code: "partial" }), warned({ ...MISSING, code: "x" }), warned({ code: "withheld" }), answer({ roadStatus: { missingSources: ["a"] } }), answer({ roadStatus: { missingSources: [] } })];
    expect(cases.map(lacksSources)).toEqual([false, true, false, false, false, false, true, false]);
    expect(cases.map(leavesOut)).toEqual([false, true, true, true, false, true, false, false]);
    expect(leavesOut(warned(null, "x"))).toBe(false);
  });
});

describe("when it was", () => {
  it("read: the earliest its sources say, else when it was written; the page's own time is later by how long it was kept", () => {
    const at = (freshness?: unknown): string => readAt(withMeta(freshness === undefined ? {} : { freshness })).toISOString();
    expect(at()).toBe(NOON.toISOString());
    expect(at([{ family: "a", dataAsOf: hours(-3), ageS: 3_600 }, { family: "b", dataAsOf: hours(-3), ageS: 7_200 }])).toBe(hours(-2));
    expect(at([{ family: "a", dataAsOf: hours(-3) }, { family: "b", dataAsOf: null, ageS: 5 }])).toBe(NOON.toISOString());
    expect(atOf({ ...answer(null), heldMs: 60_000 }).getTime()).toBe(NOON.getTime() + 60_000);
    expect(contextOf("de", { ...answer(null), heldMs: 1_999 }).heldS).toBe(1);
  });
  it("an instant that is none is left out", () => expect([instant(hours(0)), instant("bald"), instant(5), instant(undefined)]).toEqual([NOON, null, null, null]));
  it("a clock today, a date with it on another day, the year with it in another", () => {
    const at = (iso: string): string => berlinWhen("de", new Date(iso), NOON);
    expect([at("2026-12-26T23:05:00Z"), at("2026-12-26T22:55:00Z"), at("2025-12-27T11:00:00Z")]).toEqual(["00:05", "26. Dez., 23:55", "27. Dez. 2025, 12:00"]);
  });
  it("yesterday by its word, that day alone", () => {
    const at = (days: number): string => berlinWhenDay("de", new Date(NOON.getTime() + days * DAY_MS), NOON);
    expect([at(-1), at(0), at(-2), at(1)]).toEqual(["gestern, 12:00", "12:00", "25. Dez., 12:00", "28. Dez., 12:00"]);
  });
  it("a figure behind the terms is not shown", () => {
    const o = { free: 5 };
    expect([shownOccupancy({ occupancy: o }), shownOccupancy({ occupancy: o, termsRequired: false }), shownOccupancy({ occupancy: o, termsRequired: true }), shownOccupancy({})]).toEqual([o, o, null, null]);
  });
});

describe("old data is called old", () => {
  const age = (family: string, dataAsOf: string | null, stale: unknown = true): Row => ({ family, dataAsOf, stale });
  it("a line: since when, whose, and that nobody knows since when", () => {
    expect([words(staleNote("de", NOON, NOON)), words(staleNote("de", NOON, NOON, "Amt a")), words(staleNote("de", null, NOON))]).toEqual(["Stand 12:00, möglicherweise veraltet", "Amt a · Stand 12:00, möglicherweise veraltet", expect.stringContaining("veraltet") as string]);
    expect(each(staleNote("de", null, NOON), "time")).toEqual([]);
  });
  it("a kept copy, by its data's time, else by when it was written; a current one is not", () => {
    const old = (o: Row): string => words(staleHtml("de", { ...withMeta(o), stale: true }, NOON));
    expect([old({}), old({ asOf: hours(-2) }), staleHtml("de", withMeta({ asOf: hours(-2) }), NOON)]).toEqual(["Stand 12:00, möglicherweise veraltet", "Stand 10:00, möglicherweise veraltet", ""]);
  });

  const [A, B, A2] = [credit("a", "Amt A, CC BY 4.0"), credit("b", "Amt B, CC BY 4.0"), credit("a2", "Amt A, CC BY 4.0")];
  const said = (freshness: unknown, shown: readonly (typeof A)[]): string[] => each(staleSourcesHtml("de", withMeta({ freshness }), shown as never), "p");
  it("the old sources a card shows, by the oldest time of each publisher, named where it shows several", () => {
    expect(said([age("a", hours(-1))], [A])).toEqual(["Stand 11:00, möglicherweise veraltet"]);
    expect(said([age("a", hours(-1)), age("b", hours(-2), false), age("c", hours(-3))], [A, B])).toEqual(["Amt A · Stand 11:00, möglicherweise veraltet"]);
    for (const shown of [[A, A2], [A2, A]]) expect(said([age("a", hours(-1)), age("a2", hours(-2))], shown)).toEqual(["Stand 10:00, möglicherweise veraltet"]);
    expect([said([], [A]), said(undefined, [A]), said([age("a", hours(-1), "yes")], [A])]).toEqual([[], [], []]);
  });
  it("one of no known time stays so, whatever the publisher's other feed says", () => {
    const unknown = said([age("a", null)], [A]);
    expect(unknown).toHaveLength(1);
    expect(unknown[0]).not.toContain("Stand");
    expect(said([age("a", null), age("a2", hours(-2))], [A, A2])).toEqual(unknown);
  });

  it("weather warnings: old by their source or as a kept copy, and since when", () => {
    const of = (freshness: unknown, stale = false) => oldWarningsOf({ ...withMeta({ freshness }), stale });
    expect([of(undefined), of([age("dwd_warnings", hours(-1), false)]), of([age("x", hours(-1))])]).toEqual([null, null, null]);
    expect(of([age("x", hours(-9)), age("dwd_warnings", hours(-1))])).toEqual({ at: new Date(hours(-1)) });
    expect(of([age("dwd_warnings", hours(-1), false)], true)).toEqual({ at: new Date(hours(-1)) });
    expect([of(undefined, true), of([age("dwd_warnings", null)])]).toEqual([{ at: NOON }, { at: null }]);
    expect([words(oldWarningsReason("de", NOON, NOON)), words(oldWarningsReason("de", null, NOON))]).toEqual([expect.stringMatching(/veraltet · .*12:00/u) as string, expect.stringMatching(/veraltet$/u) as string]);
  });
  it("a lamp is green on current data alone, any other as it is", () => {
    const of = (freshness: unknown, stale = false): BlockRead => ({ ...withMeta({ freshness }), stale });
    const [now, kept, old, other] = [of([age("autobahn", null, false)]), of(undefined, true), of([age("x", null, false), age("autobahn", null)]), of([age("x", null)])];
    expect([now, kept, old, other, of(undefined)].map(oldLampsOf)).toEqual([false, true, true, false, false]);
    expect([lampOn(now, "green"), lampOn(old, "green"), lampOn(old, "red"), lampOn(old, null)]).toEqual(["green", null, "red", null]);
  });
});

describe("the credits under a block", () => {
  const p = (text: string, cls = "credit"): string => `<p class="${cls}">${esc(text)}</p>`;
  const NOTE = '<p class="credit credit--note"><span class="credit__note" lang="de">Ein Hinweis</span></p>';
  const [A, B, OSM] = [p("Daten: Amt A, CC BY 4.0"), p("Amt B, CC BY 4.0"), p("© OpenStreetMap, ODbL")];
  /** What stands in view, and what behind the fold. */
  const foot = (lines: string, also?: string): readonly string[] => {
    const [open = "", folded = ""] = sourcesFoot("de", lines, also).split("<details");
    return [words(open), words(`<details${folded}`)];
  };
  it("a line that must be seen: by its mark, its note or its source", () => {
    expect([A, p("x", "credit credit--fuel"), OSM, `<p class="credit">x<span class="credit__note">y</span></p>`, `<p class="tile">class="credit credit--x"</p>`].map(mustShow)).toEqual([false, true, true, true, false]);
  });
  it("one line names every publisher; those that must be seen stand, the rest is folded", () => {
    expect(foot(A + B + OSM)).toEqual(["Daten: Amt A, Amt B, © OpenStreetMap © OpenStreetMap, ODbL", "Quellen und Lizenzen Daten: Amt A, CC BY 4.0 Amt B, CC BY 4.0"]);
    expect(foot(`${A}\n${B}`)[0]).toBe("Daten: Amt A, Amt B");
    expect(foot(A + p("Amt A, dl-de/by-2-0"))[0]).toBe("Daten: Amt A");
  });
  it("nothing to fold, or something that is no line among them: as they are", () => {
    for (const lines of ["", OSM, `lose Worte ${A}`]) expect(sourcesFoot("de", lines)).toBe(lines);
  });
  it("a note names no publisher; what is no credit is folded and names none", () => {
    expect(foot(NOTE + A)).toEqual(["Daten: Amt A Ein Hinweis", "Quellen und Lizenzen Daten: Amt A, CC BY 4.0"]);
    expect(foot(p("Unsere Lizenz", "tile__licence"))).toEqual(["", "Quellen und Lizenzen Unsere Lizenz"]);
    expect(foot(A + p("Unsere Lizenz", "tile__licence"))[0]).toBe("Daten: Amt A");
    expect(foot(p("") + A)[0]).toBe("Daten: Amt A");
    expect(foot(p("Mit OpenStreetMap", "tile__licence") + A)).toEqual(["Daten: Amt A", "Quellen und Lizenzen Mit OpenStreetMap Daten: Amt A, CC BY 4.0"]);
  });
  it("the lines that stand above, in the card, are named first", () => expect(foot(A, `x${B}`)[0]).toBe("Daten: Amt B, Amt A"));
  it("that data is old stands first, in view", () => {
    const old = staleNote("de", NOON, NOON);
    expect(foot(A + old + B)[0]).toBe("Stand 12:00, möglicherweise veraltet Daten: Amt A, Amt B");
    expect(sourcesFoot("de", old + OSM + old)).toBe(old + old + OSM);
  });
});
