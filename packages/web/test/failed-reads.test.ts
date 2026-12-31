/** `lib/failed-reads.ts`: where a read that did not answer is noted, once, and what a reader gets in its place. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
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
