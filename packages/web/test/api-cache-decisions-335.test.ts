/** The API cache's decisions, each at its exact bound: how long a copy serves, who makes room, who asks again. */
import { describe, expect, it } from "vitest";
import { ESSENTIAL_MIN_ATTEMPT_MS, ESSENTIAL_RETRIES, ESSENTIAL_RETRY_PAUSE_MS, essentialPauseMs, mayAskAgain } from "../src/api/cache/again.js";
import { anyOf, isTooLate, LIMITER_LATE_START_MS, LIMITER_MIN_START_MS, permitWaitMs, withTold } from "../src/api/cache/deadlines.js";
import { afterFailure, answerHoldMs, answersFresh, freshMsOf, holdMsOf, isFresh } from "../src/api/cache/freshness.js";
import { heapBoundsOf, makeRoom } from "../src/api/cache/heap.js";
import { copyAnswer, missedAnswer, partsAfter } from "../src/api/cache/held-answer.js";
import { routeFigures } from "../src/api/cache/lines.js";
import { answerOfGone, readOfStatus, retryAfterMsOf } from "../src/api/cache/outcome.js";
import { type CacheRule, checkRules, DEFAULT_RULE, isVisitorsOwn, policyOf, shelfStaleMsOf } from "../src/api/cache/rule.js";
import { SITE_CACHE_RULES } from "../src/api/cache/site-rules.js";
import { createShelf, withinStale } from "../src/api/cache/shelf.js";

const RULE: CacheRule = { freshMs: 100, maxStaleMs: 1000 };
const COPY = { envelope: { data: "a" }, storedAt: 5000, freshMs: 100 };

describe("which rule a read has", () => {
  it("its path's, unless that one is for other parameters; the national board's is its answer's own", () => {
    const only: CacheRule = { ...RULE, only: { kind: "stations" } };
    const rules = { "/v1/catalogue/{kind}": only, "/v1/location": "never", "/v1/fuel/board": RULE } as const;
    expect(policyOf(rules, DEFAULT_RULE, "/v1/catalogue/{kind}", { kind: "stations" })).toBe(only);
    expect(policyOf(rules, DEFAULT_RULE, "/v1/catalogue/{kind}", { kind: "roads" })).toBe(DEFAULT_RULE);
    expect(policyOf(rules, DEFAULT_RULE, "/v1/catalogue/{kind}", undefined)).toBe(DEFAULT_RULE);
    const both: CacheRule = { ...RULE, only: { kind: "stations", state: "05" } };
    expect([{ kind: "stations" }, { kind: "stations", state: "05" }].map((p) => policyOf({ "/v1/catalogue/{kind}": both }, DEFAULT_RULE, "/v1/catalogue/{kind}", p))).toEqual([DEFAULT_RULE, both]);
    expect(policyOf(rules, DEFAULT_RULE, "/v1/location", undefined)).toBe("never");
    expect(policyOf(rules, DEFAULT_RULE, "/v1/stations", undefined)).toBe(DEFAULT_RULE);
    expect(policyOf(rules, DEFAULT_RULE, "/v1/fuel/board", undefined)).toMatchObject({ holdByAnswer: true });
  });
  it("a read is its visitor's alone when the caller, its consent or its path says so", () => {
    expect(isVisitorsOwn("/v1/parking-options", { at: "50,7" }, undefined)).toBe(false);
    expect(isVisitorsOwn("/v1/parking-options", undefined, true)).toBe(true);
    expect([true, false].map((v) => isVisitorsOwn("/v1/parking-options", { accept_terms: v }, undefined))).toEqual([true, true]);
    expect(isVisitorsOwn("/v1/pressure", undefined, false)).toBe(true);
  });
  it("only a route that keeps its stale copies has a time on the shelf", () => {
    const rules = { "/v1/stations": { ...RULE, keepStale: true }, "/v1/location": "never", "/v1/nearby": RULE } as const;
    expect((["/v1/stations", "/v1/location", "/v1/nearby", "/v1/watch"] as const).map((p) => shelfStaleMsOf(rules, p))).toEqual([1000, undefined, undefined, undefined]);
  });
  it("an evicted copy of a road's facts still answers for its day", () => {
    expect(shelfStaleMsOf(SITE_CACHE_RULES, "/v1/roads/{road}/facts")).toBe(86_400_000);
  });
  it("refuses times that do not fit together, naming the path", () => {
    expect(() => checkRules({ "/v1/nearby": { freshMs: 2, maxStaleMs: 1 } }, RULE)).toThrow(/\/v1\/nearby/u);
    expect(() => checkRules({}, { freshMs: -1, maxStaleMs: 1 })).toThrow(/the default/u);
    expect(() => checkRules({}, { freshMs: 0, maxStaleMs: 1, bareFreshMs: 2 })).toThrow(/the default/u);
    for (const bareFreshMs of [-1, 1001]) expect(() => checkRules({ "/v1/nearby": { ...RULE, bareFreshMs } }, RULE), String(bareFreshMs)).toThrow();
    for (const bareFreshMs of [0, 1000]) expect(() => checkRules({ "/v1/nearby": { ...RULE, bareFreshMs }, "/v1/stations": undefined } as never, RULE), String(bareFreshMs)).not.toThrow();
    expect(() => checkRules({ "/v1/nearby": "never" }, { freshMs: 0, maxStaleMs: 0 })).not.toThrow();
  });
});

it("the site keeps the evicted copies of the motorway reads, and honours the bundle's own time", () => {
  const kept = (["/v1/motorways/{road}/conditions", "/v1/motorways/{road}/exits/{exitId}", "/v1/nearby"] as const).map((p) => shelfStaleMsOf(SITE_CACHE_RULES, p) !== undefined);
  expect(kept).toEqual([true, true, false]);
  const bundle = policyOf(SITE_CACHE_RULES, DEFAULT_RULE, "/v1/place-cards", {}) as CacheRule;
  expect([freshMsOf(bundle, "max-age=1"), freshMsOf(bundle, null)]).toEqual([1000, bundle.bareFreshMs]);
});

describe("how long a copy serves", () => {
  it("fresh to the last millisecond of its time, stale to the last of the rule's, then nothing", () => {
    expect([5100, 5101].map((t) => isFresh(COPY, t))).toEqual([true, false]);
    expect([5100, 6000, 6001].map((t) => afterFailure(COPY, undefined, 1000, t))).toEqual(["stale", "stale", "error"]);
    expect([5100, 5101].map((t) => afterFailure(COPY, 0, 1000, t))).toEqual(["fresh", "stale"]);
  });
  it("an ahead refresh asks when so much or less of the fresh time is left", () => {
    expect([5059, 5060].map((t) => answersFresh(COPY, 40, t))).toEqual([true, false]);
    expect(answersFresh(COPY, undefined, 5100)).toBe(true);
  });
  it("the answer's own max-age is honoured only by a rule that says so, and only downwards", () => {
    const honours: CacheRule = { ...RULE, freshMs: 30_000, maxStaleMs: 60_000, honourCacheControl: true, bareFreshMs: 7 };
    expect([null, "max-age=5", "max-age=600", "no-store, max-age=5"].map((c) => freshMsOf(honours, c))).toEqual([7, 5000, 30_000, 7]);
    expect(freshMsOf(RULE, "max-age=0")).toBe(100);
    expect([["max-age=30", "5"], ["max-age=30", " 5 "], ["max-age=30", "soon"], ["max-age=30", "5s"], ["max-age=30", "0x5"], ["no-store, max-age=30", null], ["public", null], [null, null]].map(([c, a]) => answerHoldMs(c!, a!))).toEqual([25_000, 25_000, null, null, null, null, null, null]);
    const held: CacheRule = { freshMs: 0, maxStaleMs: 0, holdByAnswer: true };
    expect([holdMsOf(held, { cacheControl: "max-age=30", age: "29" }), holdMsOf(held, { cacheControl: "max-age=30", age: "30" }), holdMsOf(RULE, { cacheControl: null, age: null })]).toEqual([1000, null, 100]);
  });
  it("a missed read is answered by the copy within its stale time, with its age", () => {
    expect(missedAnswer(COPY, RULE, 6000)).toEqual({ state: "stale", envelope: { data: "a" }, ageMs: 1000 });
    expect([missedAnswer(COPY, RULE, 6001), missedAnswer(undefined, RULE, 0, "given-up")]).toEqual([{ state: "error", why: "deadline" }, { state: "error", why: "given-up" }]);
  });
  it("a part keeps the time of the answer it came from, and goes one millisecond past the stale time", () => {
    const rule: CacheRule = { ...RULE, partsOf: (e) => e.data as Record<string, unknown> };
    const first = partsAfter(rule, { data: { a: 1, b: 1 } }, 0, undefined)!;
    expect(first.bytes).toBe(0);
    const second = partsAfter(rule, { data: { a: 2 } }, 1000, first.parts)!;
    expect([...second.parts]).toEqual([["a", { value: 2, at: 1000 }], ["b", { value: 1, at: 0 }]]);
    expect(second.bytes).toBe(2);
    expect([...partsAfter(rule, { data: { a: 2 } }, 1001, first.parts)!.parts.keys()]).toEqual(["a"]);
    const at = (t: number) => copyAnswer("fresh", { envelope: { data: 0 }, storedAt: 1000, parts: second.parts }, rule, t);
    expect(at(1000)).toMatchObject({ parts: { a: { value: 2, ageMs: 0 }, b: { value: 1, ageMs: 1000 } } });
    expect(at(1001)).toMatchObject({ ageMs: 1, parts: { a: { ageMs: 1 } } });
    expect(at(1001)).not.toHaveProperty("parts.b");
    expect(partsAfter(RULE, { data: {} }, 0, undefined)).toBeUndefined();
    expect(partsAfter(rule, { data: {} }, 5, new Map([["b", { value: undefined, at: 0 }]]))?.bytes).toBe(0);
  });
});

describe("who makes room", () => {
  const entries = [["a", { bytes: 10 }], ["b", { bytes: 5 }], ["c", { bytes: 10 }]] as const;
  it("the least recently used first, no more than needed, never one that may not go", () => {
    const leaving = (over: number, may: (e: { bytes: number }) => boolean = () => true) => makeRoom(entries, over, may).map(([k]) => k);
    expect([leaving(0), leaving(-5), leaving(10), leaving(11), leaving(99)]).toEqual([[], [], ["a"], ["a", "b"], ["a", "b", "c"]]);
    expect(leaving(11, (e) => e.bytes === 10)).toEqual(["a", "c"]);
  });
  it("the shelf is filled to its last byte, drops its oldest, and takes nothing too old or too large", () => {
    const shelf = createShelf<{ bytes: number; storedAt: number }>(20);
    const copy = (bytes: number) => ({ bytes, storedAt: 0 });
    for (const k of ["a", "b"]) shelf.put(k, copy(10), 100, 100);
    expect(shelf.size()).toEqual({ entries: 2, bytes: 20, capBytes: 20 });
    shelf.put("b", copy(10), 100, 100);
    expect(shelf.size()).toEqual({ entries: 2, bytes: 20, capBytes: 20 });
    shelf.put("c", copy(1), 100, 100);
    shelf.put("late", copy(1), 100, 101);
    shelf.put("large", copy(21), 100, 0);
    shelf.put("other", copy(1), undefined, 0);
    expect([shelf.take("a"), shelf.take("late"), shelf.take("large"), shelf.take("other")]).toEqual([undefined, undefined, undefined, undefined]);
    expect(shelf.size()).toEqual({ entries: 2, bytes: 11, capBytes: 20 });
    expect([shelf.take("b"), shelf.take("b"), shelf.size().bytes]).toEqual([copy(10), undefined, 1]);
    expect([withinStale(copy(1), 100, 100), withinStale(copy(1), 100, 101), withinStale(copy(1), undefined, 0)]).toEqual([true, false, false]);
    expect([150, 151].map((now) => withinStale({ bytes: 1, storedAt: 50 }, 100, now))).toEqual([true, false]);
    const [whole, none] = [createShelf<{ bytes: number; storedAt: number }>(20), createShelf<{ bytes: number; storedAt: number }>(0)];
    whole.put("a", copy(20), 100, 0);
    none.put("a", copy(0), 100, 0);
    expect([whole.size().entries, none.size().entries]).toEqual([1, 0]);
  });
  it("the bounds are whole shares of the budget, each refused outside its range", () => {
    const old = 1_000_000_000;
    expect(heapBoundsOf({ budgetBytes: 999, pinPercent: 10, routeQuotaPercent: 50, staleShelfBytes: 7 }, old)).toEqual({ budgetBytes: 999, pinCapBytes: 99, routeQuotaBytes: 499, shelfCapBytes: 7 });
    for (const o of [{ budgetBytes: 0 }, { pinPercent: 0 }, { pinPercent: 101 }, { routeQuotaPercent: 1.5 }, { routeQuotaPercent: 0 }, { routeQuotaPercent: -1 }, { routeQuotaPercent: 101 }, { staleShelfBytes: 1.5 }, { staleShelfBytes: -1 }, { staleShelfBytes: old }]) expect(() => heapBoundsOf(o, old), JSON.stringify(o)).toThrow();
  });
});

describe("deadlines", () => {
  const tell = { param: "time_budget_ms", minMs: 200, maxMs: 2000, returnMs: 50, cut: () => false };
  it("a read waits for its permit no longer than its call can spare", () => {
    expect([permitWaitMs(1000, undefined), permitWaitMs(1000, tell)]).toEqual([1000 - LIMITER_MIN_START_MS, 750]);
    expect([isTooLate(LIMITER_LATE_START_MS, undefined), isTooLate(LIMITER_LATE_START_MS + 1, undefined), isTooLate(249, tell), isTooLate(250, tell)]).toEqual([true, false, true, false]);
  });
  it("tells the API what is left less the way back, inside its bounds", () => {
    const told = (left: number) => new URL(withTold("http://api.test/v1/place-cards?at=1", tell, left)).searchParams.get("time_budget_ms");
    expect([told(1000.9), told(100), told(9000)]).toEqual(["950", "200", "2000"]);
  });
  it("either signal ends a wait", () => {
    const [a, b] = [new AbortController(), new AbortController()];
    expect([anyOf(undefined, undefined), anyOf(a.signal, undefined), anyOf(undefined, b.signal)]).toEqual([undefined, a.signal, b.signal]);
    const both = anyOf(a.signal, b.signal)!;
    b.abort();
    expect([both.aborted, a.signal.aborted]).toEqual([true, false]);
  });
});

describe("who asks again", () => {
  it("an essential read after its pause or the refusal's own, while a whole attempt still fits", () => {
    const least = ESSENTIAL_RETRY_PAUSE_MS + ESSENTIAL_MIN_ATTEMPT_MS;
    expect([essentialPauseMs(1, {}, least), essentialPauseMs(1, {}, least - 1)]).toEqual([ESSENTIAL_RETRY_PAUSE_MS, null]);
    expect(essentialPauseMs(2, {}, 60_000)).toBe(2 * ESSENTIAL_RETRY_PAUSE_MS);
    expect([essentialPauseMs(1, { retryAfterMs: 1000 }, 60_000), essentialPauseMs(1, { retryAfterMs: 1000 }, 999)]).toEqual([1000, null]);
    expect(essentialPauseMs(1, { retryAfterMs: 1000 }, 1000 + ESSENTIAL_MIN_ATTEMPT_MS - 1)).toBeNull();
    expect(essentialPauseMs(ESSENTIAL_RETRIES + 1, {}, 60_000)).toBeNull();
  });
  it("a verified crawler's read with time for another call, never past people's queued reads", () => {
    const st = { max: 4, inFlight: 4, queued: 0 };
    expect([mayAskAgain(LIMITER_MIN_START_MS + 1, st), mayAskAgain(LIMITER_MIN_START_MS, st)]).toEqual([true, false]);
    expect([mayAskAgain(5000, { ...st, queued: 1 }), mayAskAgain(5000, { ...st, inFlight: 3, queued: 1 })]).toEqual([false, true]);
  });
});

describe("what an answer means", () => {
  const res = (status: number, h: Record<string, string> = {}) => ({ status, headers: { get: (n: string) => h[n] ?? null }, json: () => Promise.resolve(null) });
  it("by its status alone, and a body to read only for a JSON success", () => {
    const json = { "content-type": "application/json" };
    expect(readOfStatus(res(200, json), null, 0)).toBeUndefined();
    expect([readOfStatus(res(200), null, 0), readOfStatus(res(503, json), null, 0), readOfStatus(res(408), null, 0), readOfStatus(res(302), null, 0)]).toEqual(["unreadable", "status 503", "status 408", "status 302"].map((why) => ({ kind: "fail", why })));
    expect([readOfStatus(res(304), "e", 0), readOfStatus(res(304), null, 0)]).toEqual([{ kind: "not-modified", cacheControl: null, age: null }, { kind: "fail", why: "status 304" }]);
    expect([readOfStatus(res(404), null, 0), readOfStatus(res(400), null, 0)]).toEqual([{ kind: "gone", status: 404 }, { kind: "gone", status: 400 }]);
  });
  it("a refusal's Retry-After counts from the time given", () => {
    const at = Date.parse("Fri, 25 Dec 2026 12:00:00 GMT");
    expect(readOfStatus(res(429, { "retry-after": "Fri, 25 Dec 2026 12:00:02 GMT" }), null, at)).toEqual({ kind: "fail", why: "status 429", refused: true, retryAfterMs: 2000 });
    expect(readOfStatus(res(429), null, at)).toEqual({ kind: "fail", why: "status 429", refused: true });
    expect(["", "  ", "soon", " 2 ", "Fri, 25 Dec 2026 11:59:00 GMT"].map((v) => retryAfterMsOf(v, at))).toEqual([undefined, undefined, undefined, 2000, 0]);
    expect("retryAfterMs" in (readOfStatus(res(429), null, at) ?? {})).toBe(false);
  });
  it("gone for good only by the API's own problem", () => {
    const of = (status: number, problem?: string) => answerOfGone({ kind: "gone", status, ...(problem === undefined ? {} : { problem }) });
    expect([of(410, "gone"), of(410), of(404, "not-found"), of(404), of(404, "gone"), of(400)]).toEqual([{ state: "not-found", said: true, gone: true }, { state: "error", why: "status 410" }, { state: "not-found", said: true }, { state: "not-found" }, { state: "not-found" }, { state: "error", why: "status 400" }]);
  });
});

it("the minute line names each route's outcomes above zero and what it holds", () => {
  const zero = { fresh: 0, joined: 0, read: 0, revalidated: 0, stale: 0, error: 0, refused_cold: 0, refused_stale: 0 };
  const held = [{ path: "/v1/nearby", bytes: 3 }, { path: "/v1/nearby", bytes: 4 }, { path: "/v1/stations", bytes: 1 }] as const;
  expect(routeFigures(new Map([["/v1/nearby", { ...zero, read: 2 }]]), held)).toEqual({ "/v1/nearby": { read: 2, entries: 2, bytes: 7 }, "/v1/stations": { entries: 1, bytes: 1 } });
});
