/**
 * What the API's cache says of itself: which outcome each caller is counted as, when an eviction is told and as whose,
 * and what a page's line names of a refusal. A number that is wrong here sends the search for a fault the wrong way.
 */
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { createCaller, type ReadAsk } from "../src/api/cache/call.js";
import { createApiCache } from "../src/api/cache/create.js";
import type { CacheLines } from "../src/api/cache/lines.js";
import { createStore, type Entry } from "../src/api/cache/store.js";
import { API_KEY_ENV, type ApiGetPath, createApiClient, refreshTarget } from "../src/api/client.js";
import { inApiProblems, newApiProblems } from "../src/lib/api-problems.js";
import { setLogSink } from "../src/lib/log.js";
import { pageTimingOf, readBegins, type ReadMark } from "../src/lib/page-timing.js";
import { api, open, say } from "./fixtures/told-api.js";

beforeEach(() => void vi.useFakeTimers({ now: 1_000_000 }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
const settle = (ms = 0): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);
const AT = { at: "1,2" };

describe("the minute line", () => {
  /** A named cache, with a copy of its one key a minute old or with none, and what it counts for that key's callers from then on. */
  async function named(held: boolean) {
    const said: Record<string, unknown>[] = [];
    const back = setLogSink((l) => void said.push(JSON.parse(l) as Record<string, unknown>));
    onTestFinished(() => void back());
    const a = api();
    const { limiter } = open();
    const site = { refuses: false };
    const c = createApiCache({ baseUrl: "http://api.test", fetchImpl: a.fetchImpl, env: {}, name: "t", routesLine: true, defaultRule: { freshMs: 100, maxStaleMs: 100_000 }, limiter: { ...limiter, acquire: (...x) => (site.refuses ? Promise.resolve(null) : limiter.acquire(...x)) } });
    const read = async (s?: Parameters<(typeof a.calls)[number]["answer"]>[0], path: "/v1/nearby" | "/v1/stations" = "/v1/nearby"): Promise<void> => {
      const n = a.calls.length;
      const r = path === "/v1/nearby" ? c.get(path, AT, {}) : c.get(path, undefined, {});
      await settle();
      if (a.calls.length > n) a.calls.at(-1)!.answer(s);
      await settle();
      await r;
    };
    const counted = async (): Promise<unknown> => {
      await settle(60_000);
      await read({ status: 500 }, "/v1/stations"); // the line is written with the next answer
      return (said.filter((l) => l["kind"] === "api_cache_routes").at(-1)?.["routes"] as Record<string, Record<string, number>>)["/v1/nearby"];
    };
    if (held) {
      await read({ headers: { etag: '"1"' } });
      await counted(); // the copy's own read is told with this line, a minute later
    }
    return { a, c, read, counted, said, site };
  }

  it("a cache with a name says its budget and the heap it is a part of", async () => {
    const { said } = await named(false);
    expect(said.find((l) => l["kind"] === "api_cache_budget")?.["cache"]).toMatchObject({ oldSpaceBytes: expect.any(Number) as number });
  });
  it("a new answer is a read", async () => {
    const t = await named(false);
    await t.read();
    expect(await t.counted()).toMatchObject({ read: 1 });
  });
  it("a held one is fresh", async () => {
    const t = await named(false);
    await t.read();
    await t.read();
    expect(await t.counted()).toMatchObject({ read: 1, fresh: 1 });
  });
  it("a confirmed one is revalidated", async () => {
    const t = await named(true);
    await t.read({ status: 304 });
    expect(await t.counted()).toMatchObject({ revalidated: 1 });
  });
  it("an old one after a failure is stale", async () => {
    const t = await named(true);
    await t.read({ status: 500 });
    expect(await t.counted()).toMatchObject({ stale: 1 });
  });
  it("one that shares a running read is joined", async () => {
    const t = await named(false);
    await Promise.all([t.read(), t.c.get("/v1/nearby", AT, {})]);
    expect(await t.counted()).toMatchObject({ read: 1, joined: 1 });
  });
  it("one answered beside a refresh is fresh", async () => {
    const t = await named(false);
    await t.read();
    void t.c.get("/v1/nearby", AT, { aheadMs: 100 });
    await t.read();
    t.a.calls.at(-1)!.answer();
    expect(await t.counted()).toMatchObject({ read: 2, fresh: 1 });
  });
  it("nothing to answer with is an error, whatever the reason", async () => {
    const t = await named(false);
    for (const status of [404, 500]) await t.read({ status });
    expect(await t.counted()).toEqual({ error: 2 });
  });
  it("so is a confirmation of a copy that left", async () => {
    const t = await named(true);
    const r = t.c.get("/v1/nearby", AT, {});
    await settle();
    t.c.forget("/v1/nearby", AT, {});
    t.a.calls.at(-1)!.answer({ status: 304 });
    await r;
    expect(await t.counted()).toEqual({ error: 1 });
  });
  it("a refusal of the site's own is told beside, with a copy or without one", async () => {
    const cold = await named(false);
    cold.site.refuses = true;
    await cold.read();
    cold.site.refuses = false;
    expect(await cold.counted()).toEqual({ error: 1, refused_cold: 1 });
    const stale = await named(true);
    stale.site.refuses = true;
    await stale.read();
    stale.site.refuses = false;
    expect(await stale.counted()).toMatchObject({ stale: 1, refused_stale: 1 });
  });
});

describe("an eviction", () => {
  const entry = (bytes: number, path: ApiGetPath = "/v1/nearby"): Entry => ({ envelope: { data: 0 }, etag: null, storedAt: 0, bytes, freshMs: 1, path });
  it("is told with the entry that made it, by the quota or by the budget, and nothing is told where none was", () => {
    const told: string[] = [];
    const lines = { evicted: (_: number, byQuota: boolean) => told.push(byQuota ? "quota" : "budget"), evictionsOver: () => told.push("over"), pinRefused: () => told.push("pin") } as unknown as CacheLines;
    const s = createStore({ bounds: { budgetBytes: 100, pinCapBytes: 50, routeQuotaBytes: 40, shelfCapBytes: 0 }, oldSpaceBytes: 1000, shelfStaleMs: () => undefined, now: () => 0, lines });
    for (const k of ["a", "b"]) s.put(k, entry(20));
    expect(told).toEqual([]);
    s.put("c", entry(40));
    expect(told.splice(0)).toEqual(["quota", "quota", "over"]);
    s.put("d", entry(40, "/v1/stations"));
    expect(told).toEqual([]);
    s.put("e", entry(30, "/v1/watch"));
    expect(told).toEqual(["budget", "over"]);
  });
});

describe("a page's line", () => {
  const marks: string[] = [];
  const mark: ReadMark = Object.assign(readBegins(), { called: (ms: number) => marks.push(`called ${String(ms)}`), heldOver: (ms: number) => marks.push(`over ${String(ms)}`), bodyRead: (ms: number) => marks.push(`body ${String(ms)}`) });
  const ASK: ReadAsk = { url: "http://api.test/v1/nearby?at=1,2", path: "/v1/nearby", etag: null, timeoutMs: 1000, lane: "card", permits: 1, callMs: 1000, stop: undefined, gone: undefined, mark };
  beforeEach(() => void (marks.length = 0));
  /** One read of a page, and what the page's line then names. */
  const problems = async (o: { limiter?: null; ask?: Partial<ReadAsk>; status?: number; body?: unknown }): Promise<Record<string, number>> => {
    const { limiter } = open();
    const c = createCaller({ fetchImpl: () => Promise.resolve(say({ status: o.status ?? 200, body: o.body ?? { data: 1 } })), env: {}, limiter: o.limiter === null ? { ...limiter, acquire: () => new Promise((r) => setTimeout(() => r(null), 900)) } : limiter, bodiesOpenMax: 2, trim: undefined });
    const count = newApiProblems();
    void inApiProblems(count, () => c.read({ ...ASK, ...o.ask }));
    await settle(1000);
    return Object.fromEntries(count);
  };

  it("names a refusal of the API's by its problem, and no other answer", async () => {
    expect(Object.keys(await problems({ status: 429, body: { type: "x" } }))[0]).toMatch(/^429 /);
    expect(Object.keys(await problems({ status: 503, body: { type: "x" } }))[0]).toMatch(/^503 /);
    for (const status of [200, 404, 500]) expect(await problems({ status }), String(status)).toEqual({});
  });

  it("says of the site's own refusal whether it waited too long or had no time at all", async () => {
    expect(await problems({ limiter: null })).toMatchObject({ limiter: 1, limiter_late_ms: 100 });
    const none = await problems({ limiter: null, ask: { timeoutMs: 200 } });
    expect([none["limiter_no_time"], none["limiter_late_ms"]]).toEqual([1, undefined]);
  });

  it("times each call once: to its head, or to its end without one, and the permit kept past the head", async () => {
    const run = async (bodiesOpenMax: number, answers: boolean): Promise<string[]> => {
      marks.length = 0;
      const fetchImpl = () => new Promise<never>((yes, no) => setTimeout(() => (answers ? yes({ ...say(), text: () => new Promise((r) => setTimeout(() => r('{"data":1}'), 50)) } as never) : no(new Error("down"))), 300));
      void createCaller({ fetchImpl, env: {}, limiter: open().limiter, bodiesOpenMax, trim: undefined }).read(ASK);
      await settle(1000);
      return [...marks];
    };
    expect([await run(2, true), await run(2, false), await run(0, true)]).toEqual([["called 300", "over 0", "body 50"], ["called 300"], ["called 300", "body 50", "over 50"]]);
  });

  it("the page's own wait ends with its read", async () => {
    const a = api();
    const c = createApiCache({ baseUrl: "http://api.test", fetchImpl: a.fetchImpl, env: {}, limiter: open().limiter });
    const page = newApiProblems();
    const r = inApiProblems(page, () => c.get("/v1/nearby", AT, {}));
    await settle(300);
    a.calls[0]!.answer();
    await r;
    await settle(500);
    expect(pageTimingOf(page)).toMatchObject({ readWaitMs: 300 });
  });
});

describe("what the site's own process gives it", () => {
  const own = (): (string | undefined)[] => {
    const seen: (string | undefined)[] = [];
    vi.stubGlobal("fetch", (_: string, init: { headers: Record<string, string> }) => {
      seen.push(init.headers["authorization"]);
      return Promise.resolve(say());
    });
    vi.stubEnv(API_KEY_ENV, "synthetic");
    return seen;
  };
  it("its fetch and its key, where a read names none", async () => {
    const seen = own();
    expect(await createApiClient({ baseUrl: "http://api.test" }).get("/v1/nearby", AT)).toEqual({ data: "x" });
    expect([seen, vi.getTimerCount()]).toEqual([["Bearer synthetic"], 0]);
  });
  it("and where a cache names none", async () => {
    const seen = own();
    expect(await createApiCache({ baseUrl: "http://api.test" }).get("/v1/nearby", AT, {})).toMatchObject({ state: "fresh" });
    expect(seen).toEqual(["Bearer synthetic"]);
  });

  it("a refresh is asked only of an API that is named, with a key", () => {
    const key = (v?: string) => (v === undefined ? {} : { [API_KEY_ENV]: v });
    expect([refreshTarget("http://api.test", key(" k ")), refreshTarget(undefined, key("k")), refreshTarget("http://api.test", key("  ")), refreshTarget("http://api.test", key())]).toEqual([{ url: "http://api.test", key: "k" }, undefined, undefined, undefined]);
  });
});
