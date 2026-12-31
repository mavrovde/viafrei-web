/** `lib/failed-reads.ts`: where a read that did not answer is noted, once, and what a reader gets in its place. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApiCache } from "../src/api/cache.js";
import { type ApiFetch, createApiClient } from "../src/api/client.js";
import { blockReadOf } from "../src/blocks/common.js";
import { readRoadPage } from "../src/blocks/road-page.js";
import { inApiProblems, newApiProblems } from "../src/lib/api-problems.js";
import { failedReadsOf, failedReadsWritten, NoAnswer, noteFailedRead, readOrNull, readWithin } from "../src/lib/failed-reads.js";
import { setLogSink } from "../src/lib/log.js";

let lines: Record<string, unknown>[] = [];
let restore = (): void => undefined;
beforeEach(() => {
  lines = [];
  restore = setLogSink((l) => {
    lines.push(JSON.parse(l) as Record<string, unknown>);
  });
});
afterEach(() => restore());

describe("a read that did not answer", () => {
  it("counts against its request by operation and reason, and against no other", () => {
    const [mine, other] = [newApiProblems(), newApiProblems()];
    inApiProblems(mine, () => {
      noteFailedRead("/v1/nearby", "deadline");
      noteFailedRead("/v1/nearby", "deadline");
      noteFailedRead("/v1/nearby", "status 500");
    });
    expect([failedReadsOf(mine), failedReadsOf(other), lines]).toEqual([{ "/v1/nearby": { deadline: 2, "status 500": 1 } }, undefined, []]);
  });
  it("is a line of its own outside a request, and once its request's line is written", () => {
    noteFailedRead("/v1/nearby", "unreachable");
    const request = newApiProblems();
    expect(failedReadsWritten(request)).toBeUndefined();
    inApiProblems(request, () => noteFailedRead("/v1/germany", "deadline"));
    expect(lines).toMatchObject([
      { level: 40, kind: "api_read_failed", key: "/v1/nearby", failed: { "/v1/nearby": { unreachable: 1 } } },
      { level: 40, kind: "api_read_failed", key: "/v1/germany", failed: { "/v1/germany": { deadline: 1 } } },
    ]);
  });
});

describe("a part left out", () => {
  const noted = async (run: () => Promise<unknown>): Promise<readonly unknown[]> => {
    const request = newApiProblems();
    return [await inApiProblems(request, run), failedReadsOf(request)];
  };
  it("past its time it is late; in time it is its value, null among them", async () => {
    expect(await noted(() => readWithin("a", new Promise(() => undefined), 5))).toEqual([null, { a: { late: 1 } }]);
    expect(await noted(() => readWithin("a", Promise.resolve(4), 1000))).toEqual([4, undefined]);
    expect(await noted(() => readWithin("a", Promise.resolve(null), 1000))).toEqual([null, undefined]);
  });
  it("where its reader threw, the error is logged; a read without an answer was noted before", async () => {
    expect(await noted(() => readOrNull("a", Promise.reject(new TypeError("x"))))).toEqual([null, { a: { threw: 1 } }]);
    expect(lines).toMatchObject([{ level: 50, kind: "api_reader_threw", key: "a", err: { name: "TypeError" } }]);
    expect(await noted(() => readOrNull("a", Promise.reject(new NoAnswer())))).toEqual([null, undefined]);
    expect(lines).toHaveLength(1);
  });
});

describe("who notes it", () => {
  /** What a request notes while `run` reads. */
  const notedBy = async (run: () => unknown): Promise<unknown> => {
    const request = newApiProblems();
    await inApiProblems(request, () => Promise.resolve(run()));
    return failedReadsOf(request);
  };
  const says = (status: number, body: unknown = null, type = "application/json"): ApiFetch => () => Promise.resolve({ status, headers: { get: (n) => (n === "content-type" ? type : null) }, json: () => Promise.resolve(body) });
  const unanswered: ApiFetch = (_url, { signal }) => new Promise((_, no) => signal.addEventListener("abort", () => no(new Error("aborted"))));
  const refused: ApiFetch = () => Promise.reject(new Error("ECONNREFUSED"));
  const PATH = "/v1/germany";
  const NOT_FOUND = { type: "https://api.viafrei.de/problems/not-found" };

  it.each<[string, ApiFetch, string | undefined]>([
    ["a status", says(500), "status 500"],
    ["another type", says(200, { data: 1 }, "text/html"), "unreadable"],
    ["another shape", says(200, { nope: 1 }), "unreadable"],
    ["no connection", refused, "unreachable"],
    ["no answer in its time", unanswered, "deadline"],
    ["an answer", says(200, { data: 1 }), undefined],
  ])("the client and the cache alike, with the reason: %s", async (_, fetchImpl, why) => {
    const wanted = why === undefined ? undefined : { [PATH]: { [why]: 1 } };
    const o = { baseUrl: "http://api.test", env: {}, fetchImpl };
    expect(await notedBy(() => createApiClient(o).get(PATH, undefined, { timeoutMs: 250 }))).toEqual(wanted);
    for (const visitor of [false, true]) expect(await notedBy(() => createApiCache(o).get(PATH, undefined, { timeoutMs: 250, visitor }))).toEqual(wanted);
  });
  it("the API's own word that nothing is there is an answer, any other 404 is none", async () => {
    const read = (body: unknown) => notedBy(() => createApiCache({ baseUrl: "http://api.test", env: {}, fetchImpl: says(404, body) }).get(PATH, undefined, {}));
    expect([await read(NOT_FOUND), await read({})]).toEqual([undefined, { [PATH]: { "status 404": 1 } }]);
  });
  it("a read its own caller gave up is no failure", async () => {
    const stop = new AbortController();
    const read = notedBy(() => createApiCache({ baseUrl: "http://api.test", env: {}, fetchImpl: unanswered }).get(PATH, undefined, { timeoutMs: 1000, signal: stop.signal }));
    stop.abort();
    expect(await read).toBeUndefined();
  });
  it("a block whose answer has no meta", async () => {
    expect(await notedBy(() => blockReadOf(PATH, { state: "fresh", ageMs: 0, envelope: { data: 1 } } as unknown as Parameters<typeof blockReadOf>[1]))).toEqual({ [PATH]: { unreadable: 1 } });
  });
  it("a road's page without a road list asks for none, which is no failure", async () => {
    const cache = createApiCache({ baseUrl: "http://api.test", env: {}, fetchImpl: says(404, NOT_FOUND) });
    expect([await notedBy(() => readRoadPage(cache, "de", "b51")), lines]).toEqual([undefined, []]);
  });
});
