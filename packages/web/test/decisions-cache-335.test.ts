/**
 * The API cache's parts on their own, at the edges of what each decides: who waits how long, who shares a running read,
 * which copy leaves, which permits are free, and what of an answer is kept.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CRAWLER_READ_RETRIES, crawlerAgain } from "../src/api/cache/again.js";
import { crawlerWaitMs, givenUpBy, LIMITER_MIN_START_MS, storedLane } from "../src/api/cache/deadlines.js";
import { createFlights } from "../src/api/cache/flights.js";
import { cacheControlOf } from "../src/api/cache/freshness.js";
import { ENTRY_OVERHEAD_BYTES, heapBoundsOf, heldBytesOf } from "../src/api/cache/heap.js";
import { BACKGROUND_MAX_IN_FLIGHT, createApiLimiter } from "../src/api/cache/limiter.js";
import { type ApiLane, nextStart, type Queued } from "../src/api/cache/limiter-queue.js";
import { createCacheLines } from "../src/api/cache/lines.js";
import { isDefinitive4xx, readOfStatus, type Read } from "../src/api/cache/outcome.js";
import { createStore, type Entry } from "../src/api/cache/store.js";
import type { CachedAnswer } from "../src/api/cache/types.js";
import type { ApiGetPath } from "../src/api/client.js";
import { answeredCards, cardsCut, offersCard } from "../src/api/place-cards.js";
import { ROAD_FORECAST_READ, trimSiteAnswer } from "../src/api/trim.js";
import { withAgentClass } from "../src/lib/agent-class.js";

const crawler = <T>(fn: () => T, signal?: AbortSignal): T => withAgentClass("search", fn, signal);
const person = <T>(fn: () => T, signal?: AbortSignal): T => withAgentClass(null, fn, signal);

describe("how long a read may wait", () => {
  it("a verified crawler as long as its page, a person as long as the call, a long list as long as it asks", () => {
    const waits = (timeoutMs: number | undefined, waitMs?: number): number[] => [crawler(() => crawlerWaitMs(timeoutMs, 2000, waitMs)), person(() => crawlerWaitMs(timeoutMs, 2000, waitMs))];
    expect([waits(8000), waits(1000), waits(undefined), waits(undefined, 5000), waits(undefined, 1000), waits(1000, 5000), waits(2000, 5000)]).toEqual([[8000, 2000], [2000, 2000], [2000, 2000], [5000, 5000], [2000, 2000], [5000, 5000], [5000, 5000]]);
  });

  it("only one that may wait longer than its call is given up with its client", () => {
    const { signal } = new AbortController();
    expect(crawler(() => givenUpBy(2000, 2000), signal)).toBe(signal);
    expect(person(() => givenUpBy(2001, 2000), signal)).toBe(signal);
    expect(person(() => givenUpBy(2000, 2000), signal)).toBeUndefined();
  });

  it("in the lane of the page, of its cards, or of the lists nobody waits on", () => {
    expect([storedLane(true, false, true, null), storedLane(false, true, true, null), storedLane(false, false, false, null), storedLane(false, false, true, null), storedLane(false, false, true, "search")]).toEqual(["first", "first", "card", "background", "first"]);
  });
});

describe("a verified crawler's own read that got no answer", () => {
  const missed: Read = { kind: "fail", why: "deadline", unanswered: true };
  const idle = { max: 4, inFlight: 0, queued: 0 };
  const asks = async (o: Partial<Parameters<typeof crawlerAgain>[1]> = {}, cls: "search" | null = "search", then: Read = { kind: "gone", status: 404 }, first: Read = missed): Promise<number[]> => {
    const left: number[] = [];
    const ask = (ms: number): Promise<Read> => {
      left.push(ms);
      return Promise.resolve(then);
    };
    await withAgentClass(cls, () => crawlerAgain(first, { path: "/v1/nearby", own: true, started: 0, timeoutMs: 8000, callMs: 2000, stop: undefined, ask, ...o }, { stats: () => ({ ...idle, background: 0 }), acquire: () => Promise.resolve(null) }, () => 2000));
    return left;
  };

  it("is asked again with what is left; a card's, one without more time than its call, and anyone else's are not", async () => {
    expect(await asks()).toEqual([6000]);
    expect([await asks({ own: false }), await asks({ timeoutMs: 2000, started: 1999 }), await asks({ timeoutMs: 1000, started: 1999 }), await asks({}, null)]).toEqual([[], [], [], []]);
  });

  it("so often and no more, while nobody gave it up, there is time for a call, and it had no answer at all", async () => {
    expect(await asks({}, "search", missed)).toEqual(Array(CRAWLER_READ_RETRIES).fill(6000));
    expect([await asks({ stop: AbortSignal.abort() }), await asks({ timeoutMs: 2000 + LIMITER_MIN_START_MS, callMs: 2000 })]).toEqual([[], []]);
    for (const answered of [{ kind: "fail", why: "unreadable" }, { kind: "fail", why: "status 429", refused: true }, { kind: "gone", status: 404 }] as const) expect(await asks({}, "search", missed, answered), JSON.stringify(answered)).toEqual([]);
  });
});

describe("the reads that run", () => {
  const answer = (v: string): CachedAnswer<unknown> => ({ state: "fresh", envelope: { data: v }, ageMs: 0 });
  const missed = (): CachedAnswer<unknown> => ({ state: "error", why: "deadline" });
  const flight = { ahead: false, endsAt: 0, crawler: false, slot: "k" };
  const started = () => {
    const flights = createFlights();
    let land: (a: CachedAnswer<unknown>) => void = () => undefined;
    const run = flights.start(flight, () => new Promise((resolve) => (land = resolve)));
    return { flights, run, land: (v: string) => land(answer(v)) };
  };

  it("a caller that gives up is answered at once, and the read ends with its last caller", async () => {
    const { flights, run } = started();
    const [a, b] = [new AbortController(), new AbortController()];
    const [first, second] = [flights.wait(run, a.signal, missed), flights.wait(run, b.signal, missed)];
    a.abort();
    expect([await first, run.stop.signal.aborted, flights.of("k")]).toEqual([missed(), false, run]);
    b.abort();
    expect([await second, run.stop.signal.aborted, flights.of("k")]).toEqual([missed(), true, undefined]);
  });

  it("a caller that never gives up keeps it for everyone", async () => {
    const { flights, run, land } = started();
    const a = new AbortController();
    const [kept, left] = [flights.wait(run, undefined, missed), flights.wait(run, a.signal, missed)];
    a.abort();
    expect([await left, run.stop.signal.aborted]).toEqual([missed(), false]);
    land("x");
    expect(await kept).toEqual(answer("x"));
    expect(flights.of("k")).toBeUndefined();
  });

  it("a caller that gave up before it waits is answered as missed, and one that was answered no longer counts", async () => {
    const { flights, run, land } = started();
    const a = new AbortController();
    const waits = flights.wait(run, a.signal, missed);
    land("x");
    expect(await waits).toEqual(answer("x"));
    a.abort();
    expect([run.waiting, run.stop.signal.aborted]).toEqual([1, false]);
    const second = started();
    expect(await second.flights.wait(second.run, AbortSignal.abort(), missed)).toEqual(missed());
    expect(second.run.stop.signal.aborted).toBe(true);
  });

  it("a dropped read that lands late does not remove the one that took its place", async () => {
    const { flights, run, land } = started();
    const gone = new AbortController();
    const waits = flights.wait(run, gone.signal, missed);
    gone.abort();
    await waits;
    const next = flights.start(flight, () => new Promise(() => undefined));
    land("late");
    await run.p;
    expect(flights.of("k")).toBe(next);
  });
});

describe("the copies held", () => {
  const PATH: ApiGetPath = "/v1/nearby";
  const OTHER: ApiGetPath = "/v1/stations";
  const entry = (bytes: number, path: ApiGetPath = PATH, storedAt = 0): Entry => ({ envelope: { data: bytes }, etag: null, storedAt, bytes, freshMs: 10, path });
  const store = (o: { budget?: number; pin?: number; quota?: number; shelf?: number; now?: () => number } = {}) => {
    const budgetBytes = o.budget ?? 100;
    const bounds = { budgetBytes, pinCapBytes: o.pin ?? 50, routeQuotaBytes: o.quota ?? budgetBytes, shelfCapBytes: o.shelf ?? 0 };
    return createStore({ bounds, oldSpaceBytes: 1000, shelfStaleMs: () => 1000, now: o.now ?? (() => 0), lines: createCacheLines({ name: undefined, routesLine: false, heapUsed: () => 0, now: () => 0 }) });
  };
  const holds = (s: ReturnType<typeof store>, keys: string): string => [...keys].filter((k) => s.peek(k) !== undefined).join("");

  it("fill the budget to its last byte, and one larger than all of it ends the copy it replaces", () => {
    const s = store();
    s.put("a", entry(100));
    expect(holds(s, "a")).toBe("a");
    s.put("a", entry(101));
    expect([holds(s, "a"), s.view.cache().bytes]).toEqual(["", 0]);
  });

  it("a replaced copy's bytes are its successor's alone; a drop of nothing is nothing", () => {
    const s = store();
    for (const n of [30, 40]) s.put("a", entry(n));
    s.drop("b");
    expect([s.view.cache().bytes, s.view.cache().entries]).toEqual([40, 1]);
    s.drop("a");
    expect(s.view.cache().bytes).toBe(0);
  });

  it("the one used longest ago leaves first, whether it was read or confirmed", () => {
    const s = store();
    for (const k of "abc") s.put(k, entry(30));
    s.touch("a");
    s.confirm("b", 5, 7);
    s.touch("none");
    s.confirm("none", 5, 7);
    s.put("d", entry(30));
    expect(s.view.cache().entries).toBe(3);
    expect([holds(s, "abcd"), s.peek("b")?.storedAt, s.peek("b")?.freshMs]).toEqual(["abd", 5, 7]);
  });

  it("a pinned one stays, up to the share of the pinned, and gives its share back", () => {
    const s = store();
    for (const k of "ab") s.pin(k);
    s.put("a", entry(50));
    s.put("b", entry(30));
    expect([s.pinned(), s.view.pin().pinnedBytes]).toEqual([1, 50]);
    s.put("c", entry(50));
    expect(holds(s, "abc")).toBe("ac");
    s.drop("a");
    expect([s.pinned(), s.view.pin().pinnedBytes]).toEqual([0, 0]);
    s.put("b", entry(50));
    expect(s.pinned()).toBe(1);
  });

  it("a route over its quota makes room among its own, and not for one larger than the quota", () => {
    const s = store({ quota: 40 });
    s.put("o", entry(30, OTHER));
    for (const k of "ab") s.put(k, entry(20));
    s.put("c", entry(10));
    expect(holds(s, "oabc")).toBe("obc");
    s.put("d", entry(41));
    expect(holds(s, "obcd")).toBe("obc");
    s.put("e", entry(40));
    expect(holds(s, "obce")).toBe("oe");
    s.pin("p");
    s.put("p", entry(41, OTHER));
    expect(holds(s, "p")).toBe("p");
    // a pinned one of the route does not make room for its next
    s.put("q", entry(10, OTHER));
    expect(holds(s, "pq")).toBe("pq");
    const first = store({ quota: 40 });
    first.put("a", entry(40));
    expect(holds(first, "a")).toBe("a");
  });

  it("without a quota below the budget, the one used longest ago leaves whatever its route", () => {
    const s = store();
    s.put("o", entry(30, OTHER));
    s.put("a", entry(60));
    s.put("b", entry(50));
    expect(holds(s, "oab")).toBe("b");
  });

  it("an evicted one comes back from the shelf within its stale time, and is there once", () => {
    let now = 0;
    const s = store({ shelf: 200, now: () => now });
    s.put("a", entry(60));
    s.put("b", entry(60));
    expect([holds(s, "ab"), s.view.shelf().entries]).toEqual(["b", 1]);
    now = 1000;
    expect([s.held("a")?.bytes, s.view.shelf().entries, holds(s, "ab")]).toEqual([60, 1, "a"]);
    // a new answer takes the place of the shelved one
    s.put("b", entry(10));
    expect(s.view.shelf().entries).toBe(0);
    s.put("c", entry(95));
    now = 1001;
    expect([s.held("a"), s.held("b"), s.held("none")]).toEqual([undefined, undefined, undefined]);
  });

  it("each costs its body, its key and its slot, and the shares are up to all of the budget", () => {
    expect([heldBytesOf("ab", 3), heldBytesOf("", 0)]).toEqual([5 + 4 + ENTRY_OVERHEAD_BYTES, ENTRY_OVERHEAD_BYTES]);
    expect(heapBoundsOf({ budgetBytes: 100, pinPercent: 100, routeQuotaPercent: 100, staleShelfBytes: 0 }, 1_000_000_000)).toEqual({ budgetBytes: 100, pinCapBytes: 100, routeQuotaBytes: 100, shelfCapBytes: 0 });
  });
});

describe("the permits", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const [mine, yours] = [{}, {}];
  /** A limiter whose reads name, by letters, the order they were granted in. */
  const limiter = (max: number, wideBypassMs?: number) => {
    let owner: object | undefined = mine;
    const granted: string[] = [];
    const release = new Map<string, () => void>();
    const l = createApiLimiter(max, { ownerOf: () => owner, ...(wideBypassMs === undefined ? {} : { wideBypassMs }) });
    const ask = async (name: string, lane: ApiLane = "card", o: { n?: number; of?: object; waitMs?: number; signal?: AbortSignal } = {}): Promise<void> => {
      owner = o.of;
      const r = await l.acquire(lane, o.waitMs ?? 1000, o.n ?? 1, o.signal);
      granted.push(r === null ? `${name}:none` : name);
      if (r !== null) release.set(name, r);
    };
    const settle = () => vi.advanceTimersByTimeAsync(0);
    return { l, granted, ask, settle, done: async (name: string) => (release.get(name)!(), settle()) };
  };

  it("a limiter is of a positive whole number, and leaves the background one permit fewer than all", () => {
    for (const bad of [0, -1, 1.5, Number.NaN]) expect(() => createApiLimiter(bad), String(bad)).toThrow("positive integer");
    for (const bad of [-1, Number.NaN, Number.POSITIVE_INFINITY]) expect(() => createApiLimiter(1, { wideBypassMs: bad }), String(bad)).toThrow("wide bypass");
    expect(() => createApiLimiter(1, { wideBypassMs: 0 })).not.toThrow();
  });

  it("a read of more permits than its lane holds, of none or of a part is refused, not queued", async () => {
    const { l } = limiter(8);
    for (const n of [0, 9, 1.5, -1]) await expect(l.acquire("card", 10, n), String(n)).rejects.toThrow(RangeError);
    await expect(l.acquire("background", 10, BACKGROUND_MAX_IN_FLIGHT + 1)).rejects.toThrow(`holds at most ${String(BACKGROUND_MAX_IN_FLIGHT)}`);
    expect(await l.acquire("card", 10, 8)).not.toBeNull();
    const two = limiter(BACKGROUND_MAX_IN_FLIGHT);
    if (BACKGROUND_MAX_IN_FLIGHT > 1) await expect(two.l.acquire("background", 10, BACKGROUND_MAX_IN_FLIGHT)).rejects.toThrow(RangeError);
  });

  it("without time left, or with its caller gone, a read is refused though a permit is free", async () => {
    const { l } = limiter(1);
    expect([await l.acquire("first", 0), await l.acquire("first", -1), await l.acquire("first", 10, 1, AbortSignal.abort())]).toEqual([null, null, null]);
    expect(l.stats()).toEqual({ max: 1, inFlight: 0, background: 0, queued: 0 });
  });

  it("the permits are counted in and out once, those of the background beside", async () => {
    const { l } = limiter(4);
    const [card, back] = [await l.acquire("card", 10, 2), await l.acquire("background", 10)];
    vi.advanceTimersByTime(30);
    const late = await l.acquire("first", 10);
    expect([l.stats(), l.oldestHeldMs?.()]).toEqual([{ max: 4, inFlight: 4, background: 1, queued: 0 }, 30]);
    for (const r of [card, card, back]) r!();
    expect([l.stats().inFlight, l.stats().background, l.oldestHeldMs?.()]).toEqual([1, 0, 0]);
    late!();
    expect([l.stats().inFlight, l.oldestHeldMs?.()]).toEqual([0, 0]);
  });

  it("queued cards start by the page that holds the fewest; a page's own read is not charged to it", async () => {
    const q = limiter(3);
    await q.ask("m1", "card", { of: mine });
    await q.ask("own", "first", { of: yours });
    await q.ask("other", "first", { of: {} });
    for (const [name, of] of [["m2", mine], ["y1", yours]] as const) void q.ask(name, "card", { of });
    await q.done("other");
    expect(q.granted.slice(3)).toEqual(["y1"]);
    await q.done("m1");
    expect(q.granted.slice(3)).toEqual(["y1", "m2"]);
  });

  it("a card returned is no longer counted to its page", async () => {
    const q = limiter(2);
    await q.ask("m1", "card", { of: mine });
    await q.ask("own", "first", { of: {} });
    await q.done("m1");
    await q.ask("own2", "first", { of: {} });
    for (const [name, of] of [["m2", mine], ["y1", yours]] as const) void q.ask(name, "card", { of });
    await q.done("own");
    expect(q.granted.at(-1)).toBe("m2");
  });

  it("the one permit there is may be the background's, a larger share never all of them", async () => {
    expect(await limiter(1).l.acquire("background", 10)).not.toBeNull();
    vi.stubEnv("WEB_BACKGROUND_MAX_IN_FLIGHT", "3");
    vi.resetModules();
    const { createApiLimiter: larger } = await import("../src/api/cache/limiter.js");
    vi.unstubAllEnvs();
    vi.resetModules();
    expect(await larger(3).acquire("background", 10, 2)).not.toBeNull();
    await expect(larger(3).acquire("background", 10, 3)).rejects.toThrow("at most 2");
  });

  it("one that fits starts past a wide one that is young, and each lane's queue is counted", async () => {
    const q = limiter(4, 250);
    await q.ask("a", "card", { n: 2 });
    void q.ask("wide", "card", { n: 4 });
    void q.ask("small", "card");
    await q.settle();
    expect(q.granted).toEqual(["a", "small"]);
    void q.ask("w1", "first", { n: 4 });
    void q.ask("w2", "background", { n: 1 });
    await q.settle();
    void q.ask("w3", "background", { n: 1 });
    await q.settle();
    expect(q.l.stats().queued).toBe(3);
  });

  it("a deadline that passes as the read is started takes no other read's place", async () => {
    const q = limiter(1);
    await q.ask("a", "card");
    void q.ask("b", "card", { waitMs: 100 });
    void q.ask("c", "card");
    vi.advanceTimersToNextTimer(); // b's time is up, and its leaving waits for the answers read meanwhile
    await q.done("a");
    await vi.advanceTimersByTimeAsync(1);
    expect([q.granted, q.l.stats().queued]).toEqual([["a", "b"], 1]);
  });

  it("reads outside any request are one page together", async () => {
    const q = limiter(2);
    await q.ask("none1");
    await q.ask("page", "first", { of: mine });
    void q.ask("none2");
    void q.ask("mine", "card", { of: mine });
    await q.done("page");
    expect(q.granted).toEqual(["none1", "page", "mine"]);
  });

  it("a new read does not start past one of its lane that waits, though it fits", async () => {
    const q = limiter(4, 0);
    await q.ask("a", "card", { n: 2 });
    void q.ask("wide", "card", { n: 4 });
    void q.ask("small", "card");
    await q.settle();
    expect(q.granted).toEqual(["a"]);
    await q.done("a");
    expect(q.granted).toEqual(["a", "wide"]);
  });

  it("a queued read leaves at its deadline or with its caller, and what it held back starts", async () => {
    const q = limiter(4, 0);
    const gone = new AbortController();
    await q.ask("a", "card", { n: 2 });
    void q.ask("wide", "card", { n: 4, waitMs: 100, signal: gone.signal });
    void q.ask("small", "card");
    gone.abort();
    await q.settle();
    expect([q.granted, q.l.stats().queued, vi.getTimerCount()]).toEqual([["a", "wide:none", "small"], 0, 0]);
    void q.ask("late", "card", { n: 4, waitMs: 100 });
    await vi.advanceTimersByTimeAsync(99);
    expect(q.granted).toHaveLength(3);
    await vi.advanceTimersByTimeAsync(2);
    expect(q.granted.at(-1)).toBe("late:none");
  });

  it("a read that started is not touched by its old deadline or by its caller leaving", async () => {
    const q = limiter(1);
    const gone = new AbortController();
    await q.ask("a", "card");
    void q.ask("b", "card", { waitMs: 100, signal: gone.signal });
    await q.done("a");
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(200);
    gone.abort();
    await q.settle();
    expect([q.granted, q.l.stats().inFlight]).toEqual([["a", "b"], 1]);
  });

  it("only the cards are shared out by page, and a wide head's own time is not over a moment early", () => {
    const read = (permits: number, owner: object, queuedAt = 0): Queued => ({ permits, owner, queuedAt });
    const held = (o: object): number => (o === mine ? 1 : 0);
    const free = { max: 4, backgroundMax: 2, inFlight: 1, background: 0 };
    expect(nextStart({ first: [read(1, mine), read(1, yours)], card: [], background: [] }, free, held, 0, 0)).toEqual({ lane: "first", i: 0 });
    expect(nextStart({ first: [read(4, mine)], card: [read(1, mine)], background: [] }, free, held, 250, 250)).toBeUndefined();
    // the card head is the other page's wide one: past its time it is waited for, not passed by the earlier card
    const cards = { first: [], card: [read(1, mine), read(4, yours)], background: [] };
    expect([249, 250].map((at) => nextStart(cards, free, held, 250, at))).toEqual([{ lane: "card", i: 0 }, undefined]);
  });
});

describe("what a status and a header say", () => {
  it("each at the edges of its range", () => {
    expect([399, 400, 407, 408, 409, 428, 429, 499, 500].map(isDefinitive4xx)).toEqual([false, true, true, false, true, true, false, true, false]);
    const res = (status: number) => ({ status, headers: { get: () => "application/json" }, json: () => Promise.resolve(null) });
    expect([199, 200, 299, 300].map((s) => readOfStatus(res(s), null, 0)?.kind)).toEqual(["fail", undefined, undefined, "fail"]);
    expect([cacheControlOf("Public, Max-Age=5"), cacheControlOf("NO-STORE"), cacheControlOf("public"), cacheControlOf(null)]).toEqual([{ noStore: false, maxAgeMs: 5000 }, { noStore: true }, { noStore: false }, { noStore: false }]);
  });
});

describe("what of an answer is kept", () => {
  const meta = { generatedAt: "t", query: { a: 1 }, terms: "long", attribution: [] };
  const bareMeta = { generatedAt: "t", attribution: [] };
  const trim = (path: ApiGetPath, data: unknown): unknown => trimSiteAnswer(path, { data, links: { self: "x" }, meta } as never);

  it("all but its links and what no page reads of its meta", () => {
    expect(trim("/v1/nearby", { sight: 1, roadForecast: [1, 2, 3] })).toEqual({ data: { sight: 1, roadForecast: [1, 2, 3] }, meta: bareMeta });
    expect(trimSiteAnswer("/v1/nearby", { data: 1 })).toEqual({ data: 1 });
  });

  it("a road answer less its coverage list, a forecast to what the card reads, whatever form the data has", () => {
    for (const path of ["/v1/road-conditions", "/v1/states/{state}/road-conditions"] as const) expect(trim(path, { sight: 1, items: [] }), path).toEqual({ data: { items: [] }, meta: bareMeta });
    const rows = Array.from({ length: ROAD_FORECAST_READ + 1 }, (_, i) => ({ i }));
    expect(trim("/v1/weather-risk", { roadForecast: [null, ...rows], risk: 1 })).toEqual({ data: { roadForecast: rows.slice(0, ROAD_FORECAST_READ), risk: 1 }, meta: bareMeta });
    for (const path of ["/v1/weather-risk", "/v1/road-conditions", "/v1/place-cards"] as const) for (const data of [null, "text", [1]]) expect(trim(path, data), path).toEqual({ data, meta: bareMeta });
    expect(trim("/v1/weather-risk", { roadForecast: "none" })).toEqual({ data: { roadForecast: "none" }, meta: bareMeta });
  });

  it("each card of a bundle as its own answer would be; one that failed or that nobody knows as it came", () => {
    const answer = { data: { roadForecast: [{ i: 1 }, { i: 2 }, { i: 3 }] }, links: 1, meta };
    const [failed, unknown] = [{ status: 500, answer }, { status: 200, answer }];
    const data = trim("/v1/place-cards", { weather: { status: 200, answer }, coaches: { status: 200, answer }, roads: failed, later: unknown, broken: "text", none: null, nearby: { status: 200, answer: "text" }, stops: null });
    const kept = { status: 200, answer: { data: answer.data, meta: bareMeta } };
    expect(data).toEqual({ data: { weather: { status: 200, answer: { data: { roadForecast: [{ i: 1 }, { i: 2 }] }, meta: bareMeta } }, coaches: kept, roads: failed, later: unknown, broken: "text", none: null, nearby: { status: 200, answer: "text" }, stops: null }, meta: bareMeta });
    // another answer may have a part of such a name, and it is no card
    expect(trim("/v1/nearby", { weather: { status: 200, answer } })).toEqual({ data: { weather: { status: 200, answer } }, meta: bareMeta });
  });
});

describe("the cards of a bundle", () => {
  it("answered with a 200 and an answer; offered unless not named, switched off or not ours", () => {
    const good = { status: 200, answer: {} };
    expect(answeredCards({ data: { good, failed: { status: 500, answer: {} }, empty: { status: 200, answer: "x" }, text: "x", none: null } })).toEqual({ good });
    for (const data of [null, "text", [good]]) expect(answeredCards({ data }), JSON.stringify(data)).toEqual({});
    const offered = (coaches: unknown): boolean => offersCard({ coaches }, "coaches");
    expect([good, { status: 500 }, { status: 401 }, { status: 403 }, { status: 404 }, "text", undefined].map(offered)).toEqual([true, true, false, false, false, false, false]);
    expect([offersCard(null, "coaches"), offersCard(undefined, "coaches")]).toEqual([false, false]);
  });

  it("cut to a deadline only by the problem that says so, on a card that did not answer", () => {
    const card = (status: number, type: unknown) => ({ data: { a: "text", c: null, d: { status: 503, answer: null }, b: { status, answer: { type } } } });
    const type = "https://example.org/problems/deadline-exhausted";
    expect([cardsCut(card(503, type)), cardsCut(card(200, type)), cardsCut(card(503, `${type}-x`)), cardsCut(card(503, 5)), cardsCut({ data: null })]).toEqual([true, false, false, false, false]);
  });
});
