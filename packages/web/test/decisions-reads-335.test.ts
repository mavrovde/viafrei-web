/**
 * One read of the API's cache from its question to what is handed on and kept: who shares it, how long each caller
 * waits, and which copy answers when it fails. The API is a
 * function of the test's own; the time is the test's too.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApiCache } from "../src/api/cache/create.js";
import { LIMITER_MIN_START_MS } from "../src/api/cache/deadlines.js";
import type { ApiCacheOptions, CachedReadOptions } from "../src/api/cache/types.js";
import { type AgentClass, withAgentClass } from "../src/lib/agent-class.js";
import { api, open, TELL } from "./fixtures/told-api.js";

beforeEach(() => void vi.useFakeTimers({ now: 1_000_000 }));
afterEach(() => void vi.useRealTimers());

const settle = (ms = 0): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);
const RULE = { freshMs: 100, maxStaleMs: 10_000 };

function cache(o: Partial<ApiCacheOptions> = {}, waits = 0) {
  const a = api();
  const l = open(waits);
  const c = createApiCache({ baseUrl: "http://api.test", fetchImpl: a.fetchImpl, env: {}, limiter: l.limiter, defaultRule: RULE, maxTimeoutMs: 2000, ...o });
  /** A read, as `cls`; what it came to is read as state and data. */
  const ask = (opt: CachedReadOptions = {}, cls: AgentClass | null = null) => {
    const said: { at?: string } = {};
    void withAgentClass(cls, () => c.get("/v1/nearby", { at: "1,2" }, opt)).then((r) => (said.at = "envelope" in r ? `${r.state} ${JSON.stringify(r.envelope.data)} ${String(r.ageMs)}` : r.state));
    return said;
  };
  /** Holds a copy of `data`, `ago` ms old. */
  const hold = async (data: unknown, ago: number, headers: Readonly<Record<string, string>> = {}): Promise<void> => {
    const r = ask();
    await settle(waits);
    a.calls.at(-1)!.answer({ body: { data }, headers });
    await settle(ago);
    expect(r.at).toBeDefined();
    a.calls.length = 0;
    l.asked.length = 0;
  };
  return { ...a, ...l, c, ask, hold };
}

describe("a stored read", () => {
  it("asks with the held copy's tag; its confirmation is dated anew, its replacement takes its place", async () => {
    const t = cache();
    await t.hold("old", 101, { etag: '"1"' });
    const r = t.ask();
    await settle();
    expect(t.calls[0]!.headers["if-none-match"]).toBe('"1"');
    t.calls[0]!.answer({ status: 304 });
    await settle(100);
    expect(r.at).toBe('fresh "old" 0');
    expect((await t.c.get("/v1/nearby", { at: "1,2" }, {})).state).toBe("fresh");
    expect(t.calls).toHaveLength(1);
    await settle(1);
    const next = t.ask();
    await settle();
    t.calls[1]!.answer({ body: { data: "new" } });
    await settle();
    expect([next.at, t.calls[1]!.headers["if-none-match"]]).toEqual(['fresh "new" 0', '"1"']);
  });

  it("without a copy sends no tag, and a 304 then is an error", async () => {
    const t = cache();
    const r = t.ask();
    await settle();
    expect("if-none-match" in t.calls[0]!.headers).toBe(false);
    t.calls[0]!.answer({ status: 304 });
    await settle();
    expect(r.at).toBe("error");
  });

  it("failed, is answered by the copy within its stale time; gone, ends the copy", async () => {
    const t = cache();
    await t.hold("old", 10_000);
    const r = t.ask();
    await settle();
    t.calls[0]!.fail();
    await settle(1);
    expect(r.at).toBe('stale "old" 10000');
    const late = t.ask();
    await settle();
    t.calls[1]!.answer({ status: 500 });
    await settle();
    expect(late.at).toBe("error");
    const gone = t.ask();
    await settle();
    t.calls[2]!.answer({ status: 404, body: { type: "https://viafrei.de/problems/not-found" } });
    await settle();
    expect([gone.at, t.c.stats().entries]).toEqual(["not-found", 0]);
  });

  it("a page's essential read refused is asked again without the tag, in the page's lane, with what is left", async () => {
    const t = cache();
    const r = t.ask({ essential: true });
    await settle(300);
    t.calls[0]!.answer({ status: 429, headers: { "retry-after": "1" } });
    await settle(999);
    expect(t.calls).toHaveLength(1);
    await settle(1);
    expect(t.asked.map((a) => [a.lane, a.waitMs])).toEqual([["first", 2000 - LIMITER_MIN_START_MS], ["first", 700 - LIMITER_MIN_START_MS]]);
    t.calls[1]!.answer();
    await settle();
    expect(r.at).toBe('fresh "x" 0');
  });

  it("is not asked again beside a copy, when it is no essential one, for another failure, or when nobody waits", async () => {
    const refused = { status: 429 };
    const t = cache();
    await t.hold("old", 200);
    const beside = t.ask({ essential: true });
    await settle();
    t.calls[0]!.answer(refused);
    await settle(1500);
    expect([beside.at, t.calls.length]).toEqual(['stale "old" 200', 1]);
    for (const [opt, said] of [[{}, refused], [{ first: true }, refused], [{ essential: true }, { status: 500 }]] as const) {
      const f = cache();
      const r = f.ask(opt);
      await settle();
      f.calls[0]!.answer(said);
      await settle(1500);
      expect([r.at, f.calls.length], JSON.stringify(opt)).toEqual(["error", 1]);
    }
    const long = cache();
    const refusedLong = long.ask({ essential: true });
    await settle();
    long.calls[0]!.answer({ status: 429, headers: { "retry-after": "5" } });
    await settle(6000);
    expect([refusedLong.at, long.calls.length]).toEqual(["error", 1]);
    const g = cache();
    const gone = new AbortController();
    g.ask({ essential: true, signal: gone.signal });
    await settle();
    g.calls[0]!.answer(refused);
    await settle(10);
    gone.abort();
    await settle(1500);
    expect(g.calls).toHaveLength(1);
  });

  it("a verified crawler's own one unanswered is asked again; not a card's, and not beside a copy in its stale time", async () => {
    const run = async (opt: CachedReadOptions, held?: number): Promise<number> => {
      const t = cache();
      if (held !== undefined) await t.hold("old", held);
      t.ask({ timeoutMs: 8000, ...opt }, "search");
      await settle(2001);
      return t.calls.length;
    };
    expect([await run({ first: true }), await run({ essential: true }), await run({}), await run({ first: true }, 200), await run({ first: true }, 8000)]).toEqual([2, 2, 1, 1, 1]);
    const old = cache();
    await old.hold("old", 10_001);
    old.ask({ timeoutMs: 8000, first: true }, "search");
    await settle(2001);
    expect(old.calls).toHaveLength(2);
  });

  it("a confirmation of a copy that left meanwhile confirms nothing", async () => {
    const t = cache();
    await t.hold("old", 101, { etag: '"1"' });
    const r = t.ask();
    await settle();
    t.c.forget("/v1/nearby", { at: "1,2" }, {});
    t.calls[0]!.answer({ status: 304 });
    await settle();
    expect([r.at, t.c.stats().entries]).toEqual(["error", 0]);
  });

  it("a copy read is used: the other one leaves first", async () => {
    const t = cache({ budgetBytes: 1000, routeQuotaPercent: 100 });
    const read = async (at: string): Promise<void> => {
      const r = t.c.get("/v1/nearby", { at }, {});
      await settle();
      t.calls.at(-1)!.answer({ body: { data: "y".repeat(50) } });
      await settle();
      await r;
    };
    for (const at of ["1,2", "2,2", "1,2", "3,3"]) await read(at);
    expect(["1,2", "2,2", "3,3"].map((at) => t.c.holds("/v1/nearby", { at }, {}))).toEqual([true, false, true]);
  });

  it("no-store counts only under a rule that honours it, and a path ruled never is never kept", async () => {
    const kept = async (o: Partial<ApiCacheOptions>): Promise<unknown> => {
      const t = cache(o);
      const r = t.ask();
      await settle();
      t.calls[0]!.answer({ headers: { "cache-control": "no-store" } });
      await settle();
      return [r.at, t.c.stats().entries];
    };
    expect([await kept({}), await kept({ rules: { "/v1/nearby": "never" } })]).toEqual([['fresh "x" 0', 1], ['fresh "x" 0', 0]]);
  });

  it("an answer that is one reader's alone leaves the copy as it was: cut to a deadline, or not to be kept", async () => {
    const t = cache({ rules: { "/v1/nearby": { ...RULE, honourCacheControl: true } } });
    await t.hold("old", 200);
    const cut = t.ask({ tell: TELL });
    await settle();
    t.calls[0]!.answer({ body: { data: "cut" } });
    await settle();
    const noStore = t.ask();
    await settle();
    t.calls[1]!.answer({ body: { data: "own" }, headers: { "cache-control": "no-store" } });
    await settle();
    expect([cut.at, noStore.at]).toEqual(['fresh "cut" 0', 'fresh "own" 0']);
    const failed = t.ask();
    await settle();
    t.calls[2]!.fail();
    await settle();
    expect(failed.at).toBe('stale "old" 200');
  });

  it("an answer held by its own word replaces the copy or ends it, keeps no parts, and counts the parts of others", async () => {
    const board = createBoard();
    expect(await board("max-age=5")).toEqual(["fresh", 1]);
    expect(await board("no-store")).toEqual(["fresh", 0]);
    expect(await board("max-age=5")).toEqual(["fresh", 1]);
    expect(await board("no-store", 304)).toEqual(["fresh", 0]);
    const parts = cache({ rules: { "/v1/nearby": { ...RULE, partsOf: (e) => ("part" in (e.data as object) ? { p: "a part of some length" } : {}) } } });
    await parts.hold({ part: 1 }, 101);
    const whole = parts.c.stats().bytes;
    const r = parts.c.get("/v1/nearby", { at: "1,2" }, {});
    await settle();
    parts.calls[0]!.answer({ body: { data: { none: 1 } } });
    await settle();
    expect(await r).toMatchObject({ state: "fresh", parts: { p: { value: "a part of some length", ageMs: 101 } } });
    // the part of the answer before is held beside the new one, so it is counted
    expect(parts.c.stats().bytes).toBeGreaterThan(whole);
  });

  it("a no-store answer with a part that answered is kept, one without any is not; a 304 that says no-store ends a held one", async () => {
    const t = cache({ rules: { "/v1/nearby": { ...RULE, honourCacheControl: true, partsOf: (e) => e.data as Record<string, unknown> } } });
    const read = async (data: unknown): Promise<number> => {
      t.ask();
      await settle();
      t.calls.at(-1)!.answer({ body: { data }, headers: { "cache-control": "no-store" } });
      await settle();
      return t.c.stats().entries;
    };
    expect([await read({}), await read({ a: 1 })]).toEqual([0, 1]);
  });

  /** One read of the national board, whose answers are held as they say (`ANSWER_HELD`), and what is held after it. */
  function createBoard() {
    const t = cache();
    return async (cacheControl: string, status = 200): Promise<[string, number]> => {
      const r = t.c.get("/v1/fuel/board", undefined, {});
      await settle();
      t.calls.at(-1)!.answer({ status, headers: { "cache-control": cacheControl, etag: '"1"' } });
      await settle();
      const [{ state }, { entries }] = [await r, t.c.stats()];
      await settle(5001);
      return [state, entries];
    };
  }
});

describe("callers of one key", () => {
  it("share one call; one with less time leaves a crawler's longer read at its own deadline", async () => {
    const t = cache({}, 3000);
    const bot = t.ask({ timeoutMs: 8000 }, "search");
    await settle(10);
    const person = t.ask({ timeoutMs: 500.5 });
    await settle(500);
    expect(person.at).toBeUndefined();
    await settle(1);
    expect([person.at, bot.at]).toEqual(["error", undefined]);
    await settle(800);
    const patient = t.ask();
    await settle(1800);
    expect(t.calls).toHaveLength(1);
    t.calls[0]!.answer();
    await settle();
    expect([bot.at, patient.at, vi.getTimerCount()]).toEqual(['fresh "x" 0', 'fresh "x" 0', 0]);
  });

  it("a crawler does not ask again after another crawler's read failed", async () => {
    const t = cache();
    const bots = [t.ask({ timeoutMs: 8000 }, "search"), t.ask({ timeoutMs: 8000 }, "search")];
    await settle();
    t.calls[0]!.answer({ status: 500 });
    await settle();
    expect([...bots.map((b) => b.at), t.calls.length]).toEqual(["error", "error", 1]);
  });

  it("an answer nobody may keep is still the answer of all who waited for it", async () => {
    const t = cache({ rules: { "/v1/nearby": { ...RULE, honourCacheControl: true } } });
    const [a, bot] = [t.ask({ timeoutMs: 1000 }), t.ask({ timeoutMs: 8000 }, "search")];
    const [c, d] = [t.ask({ tell: TELL, timeoutMs: 1000 }), t.ask({ tell: TELL })];
    await settle();
    for (const call of t.calls) call.answer({ headers: { "cache-control": "no-store" } });
    await settle();
    expect([a.at, bot.at, c.at, d.at, t.calls.length]).toEqual([...Array(4).fill('fresh "x" 0'), 2]);
  });

  it("a person who joins near the end of a crawler's read has it to its end", async () => {
    const t = cache({}, 3000);
    t.ask({ timeoutMs: 4000 }, "search");
    await settle(2500);
    const person = t.ask({ timeoutMs: 1600 });
    await settle(600);
    t.calls[0]!.answer();
    await settle();
    expect(person.at).toBe('fresh "x" 0');
  });

  it("a crawler that joined a person's read reads for itself when that one failed, once, with time for it", async () => {
    const t = cache();
    const person = t.ask({ timeoutMs: 1000 });
    const bot = t.ask({ timeoutMs: 8000 }, "search");
    const another = t.ask({ timeoutMs: 1000 });
    await settle();
    t.calls[0]!.answer({ status: 500 });
    await settle();
    expect([person.at, another.at, bot.at, t.calls.length]).toEqual(["error", "error", undefined, 2]);
    t.calls[1]!.answer({ status: 500 });
    await settle();
    expect([bot.at, t.calls.length]).toEqual(["error", 2]);
  });

  it("a crawler's joined read that was answered stands, and so does a miss with no time left", async () => {
    const t = cache();
    t.ask({ timeoutMs: 1000 });
    const bot = t.ask({ timeoutMs: 8000 }, "search");
    await settle();
    t.calls[0]!.answer();
    await settle();
    expect([bot.at, t.calls.length]).toEqual(['fresh "x" 0', 1]);
    const late = cache();
    late.ask({ timeoutMs: 2000 });
    const short = late.ask({ timeoutMs: 2001 + LIMITER_MIN_START_MS - 1 }, "search");
    await settle(2000);
    expect([short.at, late.calls.length]).toEqual(["error", 1]);
  });

  it("a crawler that joined a read answered stale reads for itself too", async () => {
    const t = cache();
    await t.hold("old", 200);
    t.ask({ timeoutMs: 1000 });
    const bot = t.ask({ timeoutMs: 8000 }, "search");
    await settle();
    t.calls[0]!.answer({ status: 500 });
    await settle();
    expect([bot.at, t.calls.length]).toEqual([undefined, 2]);
  });

  it("one that tells its deadline runs beside the others, and asks again when it joined an answer cut to another's", async () => {
    const t = cache();
    const plain = t.ask();
    const told = t.ask({ tell: TELL, timeoutMs: 1000 });
    const longer = t.ask({ tell: TELL });
    const beside = t.ask({ tell: TELL });
    await settle();
    expect(t.calls.map((c) => new URL(c.url).searchParams.get("time_budget_ms"))).toEqual([null, "900"]);
    t.calls[1]!.answer({ body: { data: "cut" } });
    await settle();
    expect([plain.at, told.at, longer.at, t.calls.length]).toEqual([undefined, 'fresh "cut" 0', undefined, 3]);
    t.calls[2]!.answer({ body: { data: "cut" } });
    await settle();
    // once: the second of the two shared the first one's call, and takes what it brought
    expect([longer.at, beside.at, t.calls.length]).toEqual(['fresh "cut" 0', 'fresh "cut" 0', 3]);
  });

  it("asks again after a cut answer only with the least a call needs, and never after a whole one", async () => {
    const joined = async (data: string, after: number, status = 200): Promise<unknown> => {
      const t = cache();
      t.ask({ tell: TELL, timeoutMs: 2000 });
      const second = t.ask({ tell: TELL, timeoutMs: 1000 });
      await settle(after);
      t.calls[0]!.answer({ body: { data }, status });
      await settle();
      return [t.calls.length, second.at];
    };
    const least = TELL.minMs + TELL.returnMs;
    expect([await joined("cut", 1000 - least), await joined("cut", 1001 - least), await joined("whole", 0), await joined("cut", 0, 500)]).toEqual([[2, undefined], [1, 'fresh "cut" 0'], [1, 'fresh "whole" 0'], [1, "error"]]);
  });

  it("nobody waits on a refresh ahead of time while the copy is fresh, but the next such refresh joins it", async () => {
    const t = cache();
    await t.hold("old", 60);
    const ahead = t.ask({ aheadMs: 50 });
    await settle();
    const visitor = t.ask();
    const second = t.ask({ aheadMs: 50 });
    await settle(40);
    expect([visitor.at, second.at, ahead.at, t.calls.length]).toEqual(['fresh "old" 60', undefined, undefined, 1]);
    // past its fresh time the copy no longer answers for the read that runs
    await settle(1);
    const late = t.ask();
    await settle();
    expect(late.at).toBeUndefined();
    t.calls[0]!.answer({ body: { data: "new" } });
    await settle();
    expect([ahead.at, second.at, late.at, t.calls.length]).toEqual(['fresh "new" 0', 'fresh "new" 0', 'fresh "new" 0', 1]);
  });

  it("a refresh that a visitor joins with no copy held, or whose copy is forgotten, is waited for", async () => {
    const t = cache();
    t.ask({ aheadMs: 50 });
    const joined = t.ask();
    await settle();
    t.calls[0]!.answer();
    await settle();
    const at = { at: "1,2" };
    expect([joined.at, t.c.holds("/v1/nearby", at, {}), t.c.holds("/v1/stations", undefined, {})]).toEqual(['fresh "x" 0', true, false]);
    await settle(101);
    expect(t.c.holds("/v1/nearby", at, {})).toBe(false);
    t.c.forget("/v1/nearby", at, {});
    expect(t.c.stats().entries).toBe(0);
  });

  it("the copy a visitor took from a running refresh is the last to be evicted", async () => {
    const t = cache({ budgetBytes: 1000, routeQuotaPercent: 100 });
    const read = async (at: string): Promise<void> => {
      const r = t.c.get("/v1/nearby", { at }, {});
      await settle();
      t.calls.at(-1)!.answer({ body: { data: "y".repeat(50) } });
      await settle();
      await r;
    };
    await t.hold("x".repeat(50), 0);
    await read("2,2");
    const before = t.c.stats().entries;
    void t.c.get("/v1/nearby", { at: "1,2" }, { aheadMs: 100 });
    await t.c.get("/v1/nearby", { at: "1,2" }, {});
    await read("3,3");
    expect([before, t.c.stats().entries, t.c.holds("/v1/nearby", { at: "1,2" }, {}), t.c.holds("/v1/nearby", { at: "2,2" }, {})]).toEqual([2, 2, true, false]);
  });

  it("a longer wait of its own goes on with what is left of it", async () => {
    const t = cache();
    t.ask({ timeoutMs: 1000 });
    t.ask({ timeoutMs: 1000, waitMs: 6000 });
    await settle(500);
    t.calls[0]!.answer({ status: 500 });
    await settle();
    expect(t.asked.map((a) => a.waitMs)).toEqual([1000, 5500].map((ms) => ms - LIMITER_MIN_START_MS));
  });

  it("a person waits to the last moment both reads end in", async () => {
    const t = cache({}, 3000);
    t.ask({ timeoutMs: 3500 }, "search");
    await settle(1500);
    const person = t.ask({ timeoutMs: 2000 });
    await settle(1500);
    t.calls[0]!.answer();
    await settle();
    expect([person.at, vi.getTimerCount()]).toEqual(['fresh "x" 0', 0]);
  });

  it("a visitor joins an ordinary read though a copy is fresh by then", async () => {
    const t = cache();
    await t.hold("old", 101);
    t.ask();
    t.ask({ tell: TELL });
    await settle();
    t.calls[1]!.answer({ body: { data: "new" } });
    await settle();
    const joined = t.ask();
    await settle();
    expect([joined.at, t.c.holds("/v1/nearby", { at: "1,2" }, {})]).toEqual([undefined, true]);
  });
});

describe("the lane and the permits a read asks for", () => {
  it("are its page's or its card's, one permit unless it says more", async () => {
    const lanes = async (opt: CachedReadOptions, o: Partial<ApiCacheOptions> = {}): Promise<unknown> => {
      const t = cache(o);
      t.ask(opt);
      await settle();
      return [t.asked[0]!.lane, t.asked[0]!.permits];
    };
    const own = [{ first: true }, { essential: true }];
    for (const visitor of [true, false]) {
      expect(await lanes({ visitor }), String(visitor)).toEqual(["card", 1]);
      for (const o of own) expect(await lanes({ visitor, ...o }), JSON.stringify(o)).toEqual(["first", 1]);
      expect(await lanes({ visitor, permits: 3 })).toEqual(["card", 3]);
    }
    expect(await lanes({ aheadMs: 5 })).toEqual(["first", 1]);
    expect([await lanes({}, { background: true }), await lanes({ visitor: true }, { background: true })]).toEqual([["background", 1], ["card", 1]]);
  });

  it("a visitor's own read is answered to the visitor alone, and by the API's word when there is nothing", async () => {
    const t = cache();
    const [a, b, c] = [t.ask({ visitor: true }), t.ask({ visitor: true }), t.ask({ visitor: true })];
    await settle();
    t.calls[0]!.answer({ body: { data: "mine" } });
    t.calls[1]!.answer({ status: 404 });
    t.calls[2]!.answer({ status: 500 });
    await settle();
    expect([a.at, b.at, c.at, t.c.stats().entries]).toEqual(['fresh "mine" 0', "not-found", "error", 0]);
  });

  it("a verified crawler's own visitor read is asked again too, its card's is not", async () => {
    const calls = async (opt: CachedReadOptions): Promise<number> => {
      const t = cache();
      t.ask({ visitor: true, timeoutMs: 8000, ...opt }, "search");
      await settle(2001);
      return t.calls.length;
    };
    expect([await calls({ first: true }), await calls({ essential: true }), await calls({})]).toEqual([2, 2, 1]);
  });
});

it("a cache whose rules do not hold together is not made", () => {
  expect(() => createApiCache({ baseUrl: "http://api.test", env: {}, rules: { "/v1/nearby": { freshMs: 2, maxStaleMs: 1 } } })).toThrow("/v1/nearby");
});

it("a read deadline must be above zero", () => {
  const made = (maxTimeoutMs: number) => createApiCache({ baseUrl: "http://api.test", env: {}, maxTimeoutMs });
  for (const bad of [0, -1, Number.NaN]) expect(() => made(bad), String(bad)).toThrow("above zero");
  expect(() => made(1)).not.toThrow();
});
