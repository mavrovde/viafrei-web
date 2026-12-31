/** The pages of a motorway's conditions: how far the list is read, which pages are asked ahead, and when it ends. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LIMITER_MIN_START_MS, type ApiCache } from "../src/api/cache.js";
import { chargingAskOf, MOTORWAY_WHOLE_LIST_BUDGET_MS, readConditionsPages, wholeListEndsAt } from "../src/blocks/motorway-pager.js";
import { answer } from "./fixtures/motorway-decisions.js";

const NOW = 1_000_000;
beforeEach(() => void vi.useFakeTimers({ now: NOW }));
afterEach(() => void vi.useRealTimers());

type Row = Readonly<Record<string, unknown>>;
type Page = { readonly rows?: unknown; readonly next?: unknown; readonly more?: boolean; readonly counts?: unknown; readonly takesMs?: number; readonly fails?: "error" | "throws"; readonly old?: boolean; readonly data?: unknown };
type Opts = { readonly timeoutMs?: number; readonly waitMs?: number; readonly signal?: AbortSignal; readonly apiLang?: string };
const ids = (...xs: readonly string[]): Row[] => xs.map((id) => ({ id }));

/** An API of these pages by their cursor ("" the first); a list gives one answer after another. */
function told(pages: Readonly<Record<string, Page | readonly Page[]>>) {
  const asked: { readonly cursor: string; readonly opts: Opts }[] = [];
  const seen = new Map<string, number>();
  const get = (_path: string, q: { readonly cursor?: string }, opts: Opts): Promise<unknown> => {
    const cursor = q.cursor ?? "";
    asked.push({ cursor, opts });
    const n = seen.get(cursor) ?? 0;
    seen.set(cursor, n + 1);
    const those = pages[cursor];
    const p = Array.isArray(those) ? (those as readonly Page[])[n] : (those as Page | undefined);
    if (p?.takesMs !== undefined) vi.setSystemTime(Date.now() + p.takesMs);
    if (p === undefined || p.fails === "error") return Promise.resolve({ state: "error" });
    if (p.fails === "throws") return Promise.reject(new Error("given up"));
    const meta = { ...answer(null).meta, page: { hasMore: p.more ?? p.next !== undefined, nextCursor: p.next ?? null } };
    return Promise.resolve({ state: p.old === true ? "stale" : "fresh", ageMs: 0, envelope: { data: "data" in p ? p.data : { situations: p.rows ?? [], ...(p.counts === undefined ? {} : { counts: p.counts }), kept: 1 }, meta } });
  };
  return { cache: { get } as unknown as ApiCache, asked, cursors: () => asked.map((a) => a.cursor) };
}
const kept = (...n: readonly unknown[]): Row[] => n.map((situations) => ({ situations }));
type Ask = Parameters<typeof readConditionsPages>[4];
/** The rows read and whether there are more, as "a b +". */
async function read(t: ReturnType<typeof told>, pages: number, o: Ask = {}, limit: unknown = 2): Promise<string | null> {
  const r = await readConditionsPages(t.cache, "de", { road: "A7", limit } as Parameters<typeof readConditionsPages>[2], pages, o);
  if (r === null) return null;
  const rows = (r.data as { situations?: readonly { id?: string }[] } | null)?.situations ?? [];
  return [...rows.map((x) => x.id ?? "?"), ...(r.more ? ["+"] : [])].join(" ");
}
const CHAIN = { "": { rows: ids("a", "b"), next: "2" }, "2": { rows: ids("c", "d"), next: "4" }, "4": { rows: ids("e") } };

describe("one page after another", () => {
  it.each<[string, number, string, string[]]>([
    ["one page, and that there are more", 1, "a b +", [""]],
    ["two of them", 2, "a b c d +", ["", "2"]],
    ["to the end", 9, "a b c d e", ["", "2", "4"]],
  ])("%s", async (_, pages, rows, cursors) => {
    const t = told(CHAIN);
    expect(await read(t, pages, { concurrency: 1 })).toBe(rows);
    expect(t.cursors()).toEqual(cursors);
  });

  it.each<[string, Readonly<Record<string, Page | readonly Page[]>>, string | null]>([
    ["no first page, no list", { "": { fails: "error" } }, null],
    ["a kept copy of a page is read on from", { "": { rows: ids("a"), next: "2", old: true }, "2": { rows: ids("b"), old: true } }, "a b"],
    ["a page that fails ends the list there", { ...CHAIN, "2": { fails: "error" } }, "a b +"],
    ["a page that adds no row ends it", { ...CHAIN, "2": { rows: ids("a", "b"), next: "4" } }, "a b +"],
    ["a row on two pages stands once", { ...CHAIN, "2": { rows: ids("b", "c"), next: "4" }, "4": { rows: ids("c", "d") } }, "a b c d"],
    ["rows without an id are never taken for each other", { "": { rows: [{}, {}], next: "2" }, "2": { rows: [{}] } }, "? ? ?"],
    ["a cursor without more pages is none", { "": { rows: ids("a"), next: "2", more: false } }, "a"],
    ["a cursor that is no offset is none", { "": { rows: ids("a"), next: "x2" } }, "a"],
    ["one of five digits is none", { "": { rows: ids("a"), next: "12345" } }, "a"],
    ["one that is no text is none", { "": { rows: ids("a"), next: 2 } }, "a"],
    ["a first page without a list", { "": { data: { kept: 1 }, next: "2" }, "2": { rows: ids("b") } }, "b"],
    ["a later page of another shape", { "": { rows: ids("a"), next: "2" }, "2": { data: null } }, "a +"],
    ["a later page without a list", { "": { rows: ids("a"), next: "2" }, "2": { data: { situations: null } } }, "a +"],
    ["a first answer that is no object is handed on", { "": { data: null, next: "2" }, "2": { rows: ids("b") } }, "+"],
  ])("%s", async (_, pages, rows) => expect(await read(told(pages), 9, { concurrency: 1 })).toBe(rows));
});

it("one page is handed on as it was answered", async () => {
  const r = await readConditionsPages(told({ "": { data: { kept: 1 } } }).cache, "de", { road: "A7" } as Parameters<typeof readConditionsPages>[2], 1);
  expect(r).toMatchObject({ more: false, stale: false });
  expect(r?.data).toEqual({ kept: 1 });
});

describe("the pages asked ahead", () => {
  const many = (n: number, counts: unknown, o: Readonly<Record<string, Page | readonly Page[]>> = {}) => {
    const pages: Record<string, Page | readonly Page[]> = {};
    for (let i = 0; i < n; i += 1) pages[i === 0 ? "" : String(2 * i)] = { rows: ids(`${String(i)}x`, `${String(i)}y`), ...(i + 1 < n ? { next: String(2 * i + 2) } : {}), ...(i === 0 ? { counts } : {}) };
    return told({ ...pages, ...o });
  };
  /** The cursors asked before the first of the later pages is answered. */
  const atOnce = async (counts: unknown, o: { readonly pages?: number; readonly concurrency?: number; readonly limit?: unknown; readonly first?: Page } = {}): Promise<string[]> => {
    const asked: string[] = [];
    const t = many(9, counts, o.first === undefined ? {} : { "": o.first });
    const get = (path: string, q: { readonly cursor?: string }, opts: Opts): Promise<unknown> => {
      asked.push(q.cursor ?? "");
      return q.cursor === undefined ? (t.cache.get as unknown as (p: string, q: unknown, o: Opts) => Promise<unknown>)(path, q, opts) : new Promise(() => undefined);
    };
    void readConditionsPages({ get } as unknown as ApiCache, "de", { road: "A7", limit: "limit" in o ? o.limit : 2 } as Parameters<typeof readConditionsPages>[2], o.pages ?? 9, { concurrency: o.concurrency ?? 9 });
    await vi.advanceTimersByTimeAsync(0);
    return asked.slice(1);
  };
  it.each<[string, unknown, Parameters<typeof atOnce>[1], string[]]>([
    ["as far as the counts of all sources reach", kept(3, 4), {}, ["2", "4", "6"]],
    ["not a page past a count that ends with a page", kept(6), {}, ["2", "4"]],
    ["at most the pages asked for", kept(99), { pages: 3 }, ["2", "4"]],
    ["at most so many at once", kept(99), { concurrency: 2 }, ["2", "4"]],
    ["one at a time: the next alone", kept(99), { concurrency: 1 }, ["2"]],
    ["a limit written as a text", kept(5), { limit: "2" }, ["2", "4"]],
    ["without a limit no guess", kept(99), { limit: undefined }, ["2"]],
    ["nor with one that is no number", kept(99), { limit: "2x" }, ["2"]],
    ["nor where the cursor is not the offset", kept(99), { limit: 3 }, ["2"]],
    ["nor with a cursor and a limit of nothing", kept(99), { limit: 0, first: { rows: ids("a"), next: "0", counts: kept(99) } }, ["0"]],
    ["nor without counts", undefined, {}, ["2"]],
    ["nor with none in the list", [], {}, ["2"]],
    ["nor with a count that is none", kept(99, null), {}, ["2"]],
    ["nor with a part of one", kept(99, 1.5), {}, ["2"]],
    ["nor with one below nothing", kept(99, -1), {}, ["2"]],
    ["a source that counts nothing is no reason against it", kept(5, 0), {}, ["2", "4"]],
  ])("%s", async (_, counts, o, cursors) => expect(await atOnce(counts, o)).toEqual(cursors));

  it("each is asked once, and the next guess goes out as one is taken", async () => {
    const t = many(5, kept(10));
    expect(await read(t, 9, { concurrency: 2 })).toBe("0x 0y 1x 1y 2x 2y 3x 3y 4x 4y");
    expect(t.cursors()).toEqual(["", "2", "4", "6", "8"]);
    expect(t.asked.slice(1).map((a) => a.opts.signal?.aborted)).toEqual([false, false, false, false]);
  });
  it("read one after another, no page is asked that the answers do not name", async () => {
    const t = many(3, kept(6), { "2": { rows: ids("c"), next: "3" }, "3": { rows: ids("d") } });
    expect([await read(t, 9, { concurrency: 1 }), t.cursors()]).toEqual(["0x 0y c d", ["", "2", "3"]]);
  });
  it.each<["error" | "throws"]>([["error"], ["throws"]])("a guess that ends with %s is read again", async (fails) => {
    const t = many(3, kept(6), { "2": [{ fails }, { rows: ids("again"), next: "4" }] });
    expect(await read(t, 9, { concurrency: 9 })).toBe("0x 0y again 2x 2y");
    expect(t.cursors()).toEqual(["", "2", "4", "2"]);
  });
  it("a kept copy of a guessed page is taken", async () => {
    const t = many(2, kept(4), { "2": { rows: ids("old"), old: true } });
    expect([await read(t, 9, { concurrency: 9 }), t.cursors()]).toEqual(["0x 0y old", ["", "2"]]);
  });
  it("a guess the answers do not name is given up, not listed", async () => {
    const t = many(3, kept(6), { "2": { rows: ids("c"), next: "3" }, "3": { rows: ids("d") } });
    expect(await read(t, 9, { concurrency: 9 })).toBe("0x 0y c d");
    expect(t.asked.filter((a) => a.opts.signal !== undefined).map((a) => [a.cursor, a.opts.signal!.aborted])).toEqual([["2", false], ["4", true]]);
  });
});

describe("a page that repeats a later one", () => {
  it("ends the list, though the API names one more", async () => {
    const t = told({ "": { rows: ids("a"), next: "2" }, "2": { rows: ids("b"), next: "3" }, "3": { rows: ids("b"), next: "4" }, "4": { rows: ids("c") } });
    expect([await read(t, 9, { concurrency: 1 }), t.cursors()]).toEqual(["a b +", ["", "2", "3"]]);
  });
});

describe("the time the list has", () => {
  const MIN = LIMITER_MIN_START_MS;
  it("one deadline for all pages: each gets what is left of it, none is asked when too little is", async () => {
    const t = told({ ...CHAIN, "": { ...CHAIN[""], takesMs: 100 }, "2": { ...CHAIN["2"], takesMs: 300 } });
    expect(await read(t, 9, { concurrency: 1, endsAt: NOW + 400 + MIN + 1, timeoutMs: 9_000 })).toBe("a b c d e");
    expect(t.asked.map((a) => [a.opts.timeoutMs, a.opts.waitMs])).toEqual([[9_000, 401 + MIN], [301 + MIN, 301 + MIN], [MIN + 1, MIN + 1]]);
    vi.setSystemTime(NOW);
    const late = told({ ...CHAIN, "": { ...CHAIN[""], takesMs: 100 }, "2": { ...CHAIN["2"], takesMs: 300 } });
    expect(await read(late, 9, { concurrency: 1, endsAt: NOW + 400 + MIN })).toBe("a b c d +");
  });
  it("nor is a page asked ahead then", async () => {
    const pages = (takesMs: number) => told({ "": { rows: ids("a", "b"), next: "2", counts: kept(6), takesMs }, "2": { rows: ids("c", "d"), next: "4" }, "4": { rows: ids("e") } });
    const [spent, enough] = [pages(100), pages(99)];
    expect([await read(spent, 9, { concurrency: 9, endsAt: NOW + 100 + MIN }), spent.cursors()]).toEqual(["a b +", [""]]);
    vi.setSystemTime(NOW);
    expect([await read(enough, 9, { concurrency: 9, endsAt: NOW + 100 + MIN }), enough.cursors()]).toEqual(["a b c d e", ["", "2", "4"]]);
  });
  it("a read's own time is never longer than its limit, and counts from the first read without a deadline", async () => {
    const t = told({ ...CHAIN, "": { ...CHAIN[""], takesMs: 100 } });
    await read(t, 2, { concurrency: 1, endsAt: NOW + 50_000, timeoutMs: 700 });
    expect(t.asked[1]!.opts).toMatchObject({ timeoutMs: 700, waitMs: 49_900 });
    vi.setSystemTime(NOW);
    const own = told({ ...CHAIN, "": { ...CHAIN[""], takesMs: 100 } });
    await read(own, 2, { concurrency: 1, timeoutMs: 700 });
    expect(own.asked.map((a) => a.opts.timeoutMs)).toEqual([700, 600]);
  });
  it("without any limit the reads say none; one page alone waits no longer than any read", async () => {
    const t = told(CHAIN);
    await read(t, 2, { concurrency: 1 });
    for (const a of t.asked) expect([a.opts.timeoutMs, a.opts.waitMs]).toEqual([undefined, undefined]);
    const one = told(CHAIN);
    await read(one, 1, { endsAt: NOW + 5_000 });
    expect(one.asked[0]!.opts.waitMs).toBeUndefined();
    const only = told({ ...CHAIN });
    await read(only, 2, { concurrency: 1, endsAt: NOW + 5_000 });
    expect(only.asked.map((a) => a.opts.timeoutMs)).toEqual([undefined, 5_000]);
  });
  it.each<[string, number | undefined, number, number | undefined]>([
    ["one page keeps the request's end", NOW + 5, 1, NOW + 5],
    ["the whole list has its own, the later of the two", NOW + 5, 2, NOW + MOTORWAY_WHOLE_LIST_BUDGET_MS],
    ["a later end stays", NOW + 99_999, 2, NOW + 99_999],
    ["none stays none", undefined, 2, undefined],
  ])("%s", (_, endsAt, pages, ends) => expect(wholeListEndsAt(endsAt, pages, NOW)).toBe(ends));
});

describe("the charging filter an address asks for", () => {
  it.each<[string, Row]>([
    ["", {}],
    ["ev_op=EnBW,ionity&ev_kw=hpc,AC&ev_kw=fast&ev_plug= ccs2 ,type2&ev_term=free,card&ev_free=1", { operator: "enbw", power_bands: "hpc,ac,fast", connector: "ccs2,type2", conditions: "free,card", only_available: true }],
    ["ev_op=a b&ev_kw=x&ev_plug=x&ev_term=x&ev_free=0", {}],
    ["ev_kw=ac,ac&ev_op=!,ok", { power_bands: "ac", operator: "ok" }],
  ])("'%s'", (q, ask) => expect(chargingAskOf(new URLSearchParams(q))).toStrictEqual(ask));
});
