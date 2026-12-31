/**
 * Prod 2026-12-16 on 0.12.14: a read held its limiter permit through this process's own work on the answer, its JSON
 * parse, its trim and the byte count's stringify, some 100 ms a call on a busy loop (about 4.7 of the 16 permits at the
 * peak). The permit now holds the API's call alone: it is released once the body's bytes are in, before they are parsed.
 * An answer kept whole is measured by its own bytes, never written again; only a trimmed one is.
 */
import { describe, expect, it } from "vitest";
import { createApiCache, createApiLimiter, ENTRY_OVERHEAD_BYTES, HEAP_FACTOR } from "../src/api/cache.js";
import type { ApiLimiter } from "../src/api/cache/limiter.js";
import type { ApiEnvelope, ApiFetch, ApiGetPath, ApiResponse } from "../src/api/client.js";

const BASE = "http://api.test";
const BODY = { data: { rows: [{ name: "Rasthof", free: 12 }], unread: "x".repeat(200) }, meta: { generatedAt: "2026-12-16T12:00:00Z" } };
// the API's own spelling, with white space: its bytes differ from the body written again
const TEXT = JSON.stringify(BODY, null, 2);

const answer = (o: { readonly text?: boolean } = {}): ApiResponse => ({
  status: 200,
  headers: { get: (n: string) => (n === "content-type" ? "application/json" : null) },
  json: () => Promise.resolve(JSON.parse(TEXT) as unknown),
  ...(o.text === false ? {} : { text: () => Promise.resolve(TEXT) }),
});

describe("a read's permit is released once its body's bytes are in", () => {
  it("the trim (and the parse before it) runs with the permit already free", async () => {
    const limiter = createApiLimiter(1);
    const seen: number[] = [];
    const trim = (_p: ApiGetPath, e: ApiEnvelope<unknown>): ApiEnvelope<unknown> => {
      seen.push(limiter.stats().inFlight);
      return e;
    };
    const fetchImpl: ApiFetch = () => Promise.resolve(answer());
    const cache = createApiCache({ baseUrl: BASE, fetchImpl, env: {}, limiter, trim });
    const r = await cache.get("/v1/weather-risk", { at: "1,1" }, {});
    expect(r.state).toBe("fresh");
    expect(seen).toEqual([0]);
    expect(limiter.stats().inFlight).toBe(0);
  });

  it("a response without text() (a test's fake) is read by json(), and its permit is released before the trim too", async () => {
    const limiter = createApiLimiter(1);
    const seen: number[] = [];
    const trim = (_p: ApiGetPath, e: ApiEnvelope<unknown>): ApiEnvelope<unknown> => (seen.push(limiter.stats().inFlight), e);
    const cache = createApiCache({ baseUrl: BASE, fetchImpl: () => Promise.resolve(answer({ text: false })), env: {}, limiter, trim });
    expect((await cache.get("/v1/weather-risk", { at: "1,1" }, {})).state).toBe("fresh");
    expect(seen).toEqual([0]);
  });

  it("an answer kept whole is measured by its own bytes; a trimmed one by the trimmed answer written again", async () => {
    const held = async (o: { readonly text?: boolean; readonly trim?: () => ApiEnvelope<unknown> }): Promise<number> => {
      const cache = createApiCache({ baseUrl: BASE, fetchImpl: () => Promise.resolve(answer(o)), env: {}, ...(o.trim === undefined ? {} : { trim: o.trim }) });
      expect((await cache.get("/v1/weather-risk", { at: "1,1" }, {})).state).toBe("fresh");
      return cache.stats().bytes;
    };
    const heap = (s: string): number => Math.ceil(Buffer.byteLength(s) * HEAP_FACTOR);
    // a fake without text(): its body written again, as before; what is beyond the body is the key and the entry
    const beyond = (await held({ text: false })) - heap(JSON.stringify(BODY));
    expect(beyond).toBeGreaterThan(ENTRY_OVERHEAD_BYTES);
    // the API's own text, its white space and all, kept whole
    expect(await held({})).toBe(heap(TEXT) + beyond);
    // a trim that leaves out what no renderer reads: the trimmed answer is what is held, so what is measured
    const trimmed = { data: { rows: BODY.data.rows }, meta: BODY.meta };
    expect(await held({ trim: () => trimmed })).toBe(heap(JSON.stringify(trimmed)) + beyond);
  });

  it("a body that is no JSON fails the read, its permit released", async () => {
    const limiter = createApiLimiter(1);
    const bad: ApiResponse = { ...answer(), text: () => Promise.resolve("{not json") };
    const cache = createApiCache({ baseUrl: BASE, fetchImpl: () => Promise.resolve(bad), env: {}, limiter });
    expect(await cache.get("/v1/weather-risk", { at: "1,1" }, {})).toMatchObject({ state: "error" });
    expect(limiter.stats().inFlight).toBe(0);
  });
  it("a body whose read throws (text() or, without it, json()) fails the read, its permit released and nothing held", async () => {
    for (const bad of [
      { ...answer(), text: () => Promise.reject(new Error("socket hang up")) },
      { ...answer({ text: false }), json: () => Promise.reject(new Error("socket hang up")) },
    ] satisfies ApiResponse[]) {
      const limiter = createApiLimiter(1);
      const cache = createApiCache({ baseUrl: BASE, fetchImpl: () => Promise.resolve(bad), env: {}, limiter });
      expect(await cache.get("/v1/weather-risk", { at: "1,1" }, {})).toMatchObject({ state: "error" });
      expect(limiter.stats().inFlight).toBe(0);
      expect(cache.stats().bytes).toBe(0);
      // the permit is truly free: a second read is granted it and answers
      const ok = createApiCache({ baseUrl: BASE, fetchImpl: () => Promise.resolve(answer()), env: {}, limiter });
      expect((await ok.get("/v1/weather-risk", { at: "1,1" }, {})).state).toBe("fresh");
      expect(limiter.stats().inFlight).toBe(0);
    }
  });
});

describe("a read's release says whether the API answered", () => {
  /** What each release of one read's permit said, the first of them. */
  const told = async (fetchImpl: ApiFetch, timeoutMs = 1000): Promise<boolean | undefined> => {
    const limiter = createApiLimiter(1);
    const said: (boolean | undefined)[] = [];
    const listening: ApiLimiter = {
      ...limiter,
      acquire: async (...a) => {
        const release = await limiter.acquire(...a);
        return release === null ? null : (answered) => (said.push(answered ?? true), release(answered));
      },
    };
    await createApiCache({ baseUrl: BASE, fetchImpl, env: {}, limiter: listening }).get("/v1/weather-risk", { at: "1,1" }, { timeoutMs });
    expect(limiter.stats().inFlight).toBe(0);
    return said[0];
  };

  it("an answer, a refusal of the API's too: yes; none before the deadline, or no connection: no", async () => {
    expect(await told(() => Promise.resolve(answer()))).toBe(true);
    expect(await told(() => Promise.resolve({ ...answer(), status: 503 }))).toBe(true);
    expect(await told((_, init) => new Promise((_ok, no) => void init.signal!.addEventListener("abort", () => no(new Error("aborted")))), 300)).toBe(false);
    expect(await told(() => Promise.reject(new Error("ECONNREFUSED")))).toBe(false);
  });
});
