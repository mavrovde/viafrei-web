/**
 * Prod 2026-12-09 (web 0.11.5): the limiter failed a read on nearly every degraded page while the API saw an average
 * concurrency of 1 to 2 of the site's permits (4.3 calls a second, p50 210 ms). A permit is held from the call's start
 * to the moment this process reads its answer: when the event loop stalls (a page's render, a collection), the answer
 * waits in its socket and the permit stays held. After a stall Node runs the expired timers before the I/O, so a queued
 * read's deadline fired first and the read was failed although the permit it waited for was about to be released by
 * an answer already received. The limiter now fails it only after that turn's I/O (`setImmediate`), and the refusal
 * states what the limiter held (`LIMITER_DIAGNOSTICS` on the page's line). A real HTTP server on the loopback, so the
 * answer is socket I/O as in prod (a timer-driven mock would answer in the timers phase and hide the order).
 */
import { createServer, type Server } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { createApiCache, createApiLimiter, LIMITER_LATE_START_MS, LIMITER_MIN_START_MS } from "../src/api/cache.js";
import { apiProblemsNow, withApiProblems } from "../src/lib/api-problems.js";
import type { ApiFetch } from "../src/api/client.js";

let server: Server | null = null;
afterEach(() => {
  server?.close();
  server = null;
});

/** A loopback API that answers each call at once; `served` resolves as each answer is written. */
async function loopbackApi(): Promise<{ readonly base: string; readonly served: () => Promise<void> }> {
  const waiting: (() => void)[] = [];
  server = createServer((_req, res) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ data: [], meta: { generatedAt: "2026-12-09T18:00:00Z", attribution: [], freshness: [] } }));
    waiting.shift()?.();
  });
  await new Promise<void>((r) => server!.listen(0, "127.0.0.1", r));
  const a = server.address();
  if (a === null || typeof a === "string") throw new Error("no port");
  return { base: `http://127.0.0.1:${String(a.port)}`, served: () => new Promise<void>((r) => waiting.push(r)) };
}

/** The event loop held for `ms` (a page's synchronous render). */
const stall = (ms: number): void => {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    /* busy */
  }
};

describe("a stalled event loop does not fail a queued read whose permit an answer already received releases", () => {
  it("one permit, its call answered during a stall past the queued read's deadline: the queued read starts and answers", async () => {
    const api = await loopbackApi();
    const fetchImpl: ApiFetch = (url, init) => fetch(url, init);
    const cache = createApiCache({ baseUrl: api.base, fetchImpl, env: {}, limiter: createApiLimiter(1) });
    await withApiProblems(async () => {
      const served = api.served();
      const first = cache.get("/v1/weather-risk", { at: "1,1" }, { timeoutMs: 2_000 });
      await served;
      // the second read waits for the one permit, its wait 600 - LIMITER_MIN_START_MS; the loop stalls past it while
      // the first call's answer sits in its socket
      const wait = 600 - LIMITER_MIN_START_MS;
      const second = cache.get("/v1/weather-risk", { at: "2,2" }, { timeoutMs: 600 });
      stall(wait + 60);
      expect(await first).toMatchObject({ state: "fresh" });
      expect(await second).toMatchObject({ state: "fresh" });
      expect(apiProblemsNow()).toBeUndefined();
    });
  });

  it("a read refused while the permit is truly held says so: the oldest permit's age and how late the deadline ran", async () => {
    // a call that never answers holds the one permit; the queued read is failed at its deadline, after a stall
    const fetchImpl: ApiFetch = (_u, init) => new Promise((_r, reject) => init.signal.addEventListener("abort", () => reject(new Error("aborted"))));
    const cache = createApiCache({ baseUrl: "http://127.0.0.1:9", fetchImpl, env: {}, limiter: createApiLimiter(1) });
    await withApiProblems(async () => {
      const first = cache.get("/v1/weather-risk", { at: "1,1" }, { timeoutMs: 1_500 });
      await new Promise((r) => setTimeout(r, 0));
      const wait = 500 - LIMITER_MIN_START_MS;
      const second = cache.get("/v1/weather-risk", { at: "2,2" }, { timeoutMs: 500 });
      stall(wait + 100);
      expect(await second).toMatchObject({ state: "error" });
      const p = apiProblemsNow() ?? {};
      expect(p).toMatchObject({ limiter: 1, limiter_in_flight: 1, limiter_queued: 0 });
      expect(p.limiter_late_ms).toBeGreaterThanOrEqual(80);
      expect(p.limiter_oldest_ms).toBeGreaterThanOrEqual(wait + 80);
      expect(await first).toMatchObject({ state: "error" });
    });
  });
  it("a grant delayed so late that LIMITER_LATE_START_MS or less is left is refused unstarted and counted, with no call", async () => {
    const api = await loopbackApi();
    let calls = 0;
    const fetchImpl: ApiFetch = (url, init) => {
      calls++;
      return fetch(url, init);
    };
    const cache = createApiCache({ baseUrl: api.base, fetchImpl, env: {}, limiter: createApiLimiter(1) });
    await withApiProblems(async () => {
      const served = api.served();
      const first = cache.get("/v1/weather-risk", { at: "1,1" }, { timeoutMs: 2_000 });
      await served;
      // the stall runs past the wait and on until less than LIMITER_LATE_START_MS of the 600 ms deadline is left
      const wait = 600 - LIMITER_MIN_START_MS;
      const second = cache.get("/v1/weather-risk", { at: "2,2" }, { timeoutMs: 600 });
      stall(600 - LIMITER_LATE_START_MS + 20);
      expect(await first).toMatchObject({ state: "fresh" });
      expect(await second).toMatchObject({ state: "error" });
      expect(calls).toBe(1);
      const p = apiProblemsNow() ?? {};
      expect(p).toMatchObject({ limiter: 1, limiter_in_flight: 0, limiter_queued: 0 });
      expect(p.limiter_late_ms).toBeGreaterThanOrEqual(600 - LIMITER_LATE_START_MS + 20 - wait);
    });
  });
});
