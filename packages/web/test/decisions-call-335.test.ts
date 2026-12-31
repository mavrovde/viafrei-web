/** One call to the API: its time, its permit, its body, and what it comes to. The API and the clock are the test's own. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiBodiesOpen, createCaller, type ReadAsk } from "../src/api/cache/call.js";
import { LIMITER_LATE_START_MS } from "../src/api/cache/deadlines.js";
import { API_MAX_TIMEOUT_MS, apiUrlOf, type ApiEnvelope, type ApiResponse, createApiClient } from "../src/api/client.js";
import { readBegins, type ReadMark } from "../src/lib/page-timing.js";
import { api, type Call, open, type Said, say, TELL } from "./fixtures/told-api.js";

beforeEach(() => void vi.useFakeTimers({ now: 1_000_000 }));
afterEach(() => void vi.useRealTimers());

const settle = (ms = 0): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);

describe("one call", () => {
  const waited: string[] = [];
  const mark: ReadMark = Object.assign(readBegins(), { called: (ms: number) => waited.push(`called ${String(ms)}`), bodyRead: (ms: number) => waited.push(`body ${String(ms)}`), heldOver: (ms: number) => waited.push(`over ${String(ms)}`) });
  const ASK: ReadAsk = { url: "http://api.test/v1/nearby?at=1,2", path: "/v1/nearby", etag: null, timeoutMs: 1000, lane: "card", permits: 1, callMs: 1000, stop: undefined, gone: undefined, mark };
  const caller = (o: { waits?: number; bodies?: number; trim?: (e: ApiEnvelope<unknown>) => ApiEnvelope<unknown> } = {}) => {
    const a = api();
    const l = open(o.waits);
    const c = createCaller({ fetchImpl: a.fetchImpl, env: {}, limiter: l.limiter, bodiesOpenMax: o.bodies ?? 2, trim: o.trim === undefined ? undefined : (_, e) => o.trim!(e) });
    return { ...a, ...l, c };
  };

  it("ends at what the wait for its permit left of its time, or at its own most", async () => {
    const ends = async (waits: number, ask: Partial<ReadAsk>): Promise<number> => {
      const t = caller({ waits });
      const from = Date.now();
      let at = 0;
      void t.c.read({ ...ASK, ...ask }).then(() => (at = Date.now() - from));
      await settle(5000);
      return at;
    };
    expect([await ends(300, {}), await ends(300, { callMs: 500 }), await ends(0, { timeoutMs: 100.5 })]).toEqual([1000, 800, 101]);
  });

  it("does not start with too little left, and gives its permit back as one without an answer", async () => {
    const t = caller({ waits: 1000 - LIMITER_LATE_START_MS });
    const r = t.c.read(ASK);
    await settle(1000);
    expect([await r, t.c.calls(), t.held(), t.answers]).toEqual([{ kind: "fail", why: "limiter", limiter: true }, 0, 0, [false]]);
    const intime = caller({ waits: 999 - LIMITER_LATE_START_MS });
    void intime.c.read(ASK);
    await settle(960);
    expect(intime.c.calls()).toBe(1);
  });

  it("given up while it waited is not sent; given up on its way it ends, and is no missed answer", async () => {
    const stop = new AbortController();
    const t = caller({ waits: 100 });
    const r = t.c.read({ ...ASK, stop: stop.signal });
    await settle(50);
    stop.abort();
    await settle(50);
    expect([await r, t.c.calls(), t.held(), t.answers]).toEqual([{ kind: "fail", why: "given-up" }, 0, 0, [false]]);
    const sent = caller();
    const later = new AbortController();
    const s = sent.c.read({ ...ASK, stop: later.signal });
    await settle();
    later.abort();
    await settle();
    expect([await s, sent.held()]).toEqual([{ kind: "fail", why: "given-up" }, 0]);
  });

  it("reads a body once, as fetch lets it, and keeps the length it came in", async () => {
    const said = '{ "data": 1 }';
    const c = createCaller({ fetchImpl: () => Promise.resolve(new Response(said, { headers: { "content-type": "application/json" } })), env: {}, limiter: open().limiter, bodiesOpenMax: 2, trim: undefined });
    vi.useRealTimers();
    expect(await c.read(ASK)).toMatchObject({ kind: "ok", envelope: { data: 1 }, bytes: said.length });
  });

  it("a call that failed before its head had no body open", async () => {
    const t = caller();
    const before = apiBodiesOpen();
    const r = t.c.read(ASK);
    await settle();
    t.calls[0]!.fail();
    await r;
    expect(apiBodiesOpen()).toBe(before);
  });

  it("sends the tag it is given, and no other", async () => {
    const t = caller();
    void t.c.read({ ...ASK, etag: '"1"' });
    void t.c.read(ASK);
    await settle();
    expect(t.calls.map((c) => c.headers["if-none-match"])).toEqual(['"1"', undefined]);
    expect("if-none-match" in t.calls[1]!.headers).toBe(false);
    for (const c of t.calls) c.answer();
    await settle();
  });

  it("one refused by the limiter is never sent", async () => {
    const t = caller();
    const c = createCaller({ fetchImpl: t.fetchImpl, env: {}, limiter: { ...t.limiter, acquire: () => Promise.resolve(null) }, bodiesOpenMax: 2, trim: undefined });
    expect([await c.read(ASK), c.calls()]).toEqual([{ kind: "fail", why: "limiter", limiter: true }, 0]);
  });

  it("no answer by its deadline is a missed one, before the head or in the body; an answer that cannot be read is none", async () => {
    const late = caller();
    const r = late.c.read(ASK);
    await settle(1000);
    expect(await r).toEqual({ kind: "fail", why: "deadline", unanswered: true });
    const refused = caller();
    const f = refused.c.read(ASK);
    await settle();
    refused.calls[0]!.fail();
    expect(await f).toEqual({ kind: "fail", why: "unreachable", unanswered: true });
    const body = async (text: () => Promise<string>, ms: number): Promise<unknown> => {
      const c = createCaller({ fetchImpl: () => Promise.resolve({ ...say(), text }), env: {}, limiter: open().limiter, bodiesOpenMax: 2, trim: undefined });
      const read = c.read(ASK);
      await settle(ms);
      return read;
    };
    expect(await body(() => new Promise((_, no) => setTimeout(() => no(new Error("aborted")), 1001)), 1001)).toEqual({ kind: "fail", why: "deadline", unanswered: true });
    expect(await body(() => Promise.resolve("<html>"), 0)).toEqual({ kind: "fail", why: "unreadable" });
  });

  it("tells its deadline when it has one to tell, and leaves no timer behind", async () => {
    const t = caller();
    const reads = [t.c.read(ASK), t.c.read({ ...ASK, tell: TELL })];
    await settle();
    expect(t.calls.map((c) => new URL(c.url).searchParams.get("time_budget_ms"))).toEqual([null, "900"]);
    for (const c of t.calls) c.answer();
    await settle();
    await Promise.all(reads);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("only a 404 or a 410 is asked for its problem, and only in JSON; a body without data is a failure", async () => {
    const said = async (s: Said): Promise<unknown> => {
      const t = caller();
      const r = t.c.read(ASK);
      await settle();
      t.calls[0]!.answer(s);
      await settle();
      return r;
    };
    const body = { type: "https://viafrei.de/problems/not-found" };
    expect([await said({ status: 404, body }), await said({ status: 410, body: {} }), await said({ status: 400, body }), await said({ status: 404, body, headers: { "content-type": "text/html" } })]).toEqual([{ kind: "gone", status: 404, problem: "not-found" }, { kind: "gone", status: 410, problem: null }, { kind: "gone", status: 400 }, { kind: "gone", status: 404 }]);
    // the API's refusal is no 404, so it names no problem of the read's
    expect(await said({ status: 503, body })).toEqual({ kind: "fail", why: "status 503" });
    for (const none of [null, "text", 5, {}, []]) expect(await said({ body: none }), JSON.stringify(none)).toEqual({ kind: "fail", why: "unreadable" });
  });

  it("an answer is measured by its own bytes, a trimmed one by what is left of it", async () => {
    const bytes = async (o: Parameters<typeof caller>[0], s: Said): Promise<unknown> => {
      const t = caller(o);
      const r = t.c.read(ASK);
      await settle();
      t.calls[0]!.answer(s);
      await settle();
      const got = await r;
      return got.kind === "ok" ? got.bytes : got;
    };
    const s = { body: { data: "äb", links: 1 } };
    const whole = Buffer.byteLength(JSON.stringify(s.body));
    expect([await bytes({}, s), await bytes({}, { ...s, noText: true }), await bytes({ trim: (e) => ({ data: e.data }) }, s)]).toEqual([whole, whole, Buffer.byteLength('{"data":"äb"}')]);
  });

  it("gives its permit back at the answer's head, up to the bodies that may be open at once", async () => {
    const t = caller({ bodies: 1 });
    let body: (v: string) => void = () => undefined;
    const slow = (): ApiResponse => ({ ...say(), text: () => new Promise((r) => (body = r)) });
    const c = createCaller({ fetchImpl: () => Promise.resolve(slow()), env: {}, limiter: t.limiter, bodiesOpenMax: 1, trim: undefined });
    const first = c.read(ASK);
    await settle();
    expect(t.held()).toBe(0);
    const land = body;
    const second = c.read(ASK);
    await settle();
    expect(t.held()).toBe(1);
    land('{"data":1}');
    body('{"data":1}');
    await settle();
    expect([(await first).kind, (await second).kind, t.held()]).toEqual(["ok", "ok", 0]);
    void c.read(ASK);
    await settle();
    expect(t.held()).toBe(0);
    body("");
    await settle();
  });
});

describe("a read without a cache", () => {
  it("ends at its own time or at the most there is, and only a 2xx with data is an answer", async () => {
    const got = async (o: { timeoutMs?: number }, s?: Parameters<Call["answer"]>[0]): Promise<unknown> => {
      const a = api();
      const from = Date.now();
      let said: unknown;
      void createApiClient({ baseUrl: "http://api.test", env: {}, fetchImpl: a.fetchImpl }).get("/v1/nearby", { at: "1,2" }, o).then((r) => (said = r ?? Date.now() - from));
      await settle();
      if (s !== undefined) a.calls[0]!.answer(s);
      await settle(API_MAX_TIMEOUT_MS * 2);
      return said;
    };
    expect([await got({}), await got({ timeoutMs: 500 }), await got({ timeoutMs: API_MAX_TIMEOUT_MS + 1 })]).toEqual([API_MAX_TIMEOUT_MS, 500, API_MAX_TIMEOUT_MS]);
    expect([await got({}, { status: 299 }), await got({}, { status: 199 }), await got({}, { status: 300 }), await got({}, { body: "text" })]).toEqual([{ data: "x" }, 0, 0, 0]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("needs each parameter of its path", () => {
    for (const road of ["", undefined]) expect(() => apiUrlOf("http://api.test", "/v1/motorways/{road}/conditions", { road }), String(road)).toThrow("needs its path parameter road");
  });
});
