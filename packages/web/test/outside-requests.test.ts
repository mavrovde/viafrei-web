/**
 * Process-lifetime timers run as no request (`lib/outside-requests.ts`). The national keeper's timer is started by the
 * first home view; a timer keeps the async context it was created in, so before the fix every later tick ran as that
 * view: a verified crawler's class (its longer permit waits) and its count of API problems.
 */
import { afterEach, describe, expect, it } from "vitest";
import type { ApiCache } from "../src/api/cache.js";
import { createNationalKeeper, type NationalKeeper } from "../src/home/national-keeper.js";
import { currentAgentClass, withAgentClass } from "../src/lib/agent-class.js";
import { inApiProblems, newApiProblems, noteApiProblem } from "../src/lib/api-problems.js";
import { outsideRequests } from "../src/lib/outside-requests.js";

const keepers: NationalKeeper[] = [];
afterEach(() => {
  for (const k of keepers.splice(0)) k.stop();
});

/** A cache that holds every path and records the class each keeper ask runs as; each ask notes one problem. */
function recordingCache(seen: (string | null)[]): ApiCache {
  return {
    pin: () => undefined,
    holds: () => true,
    get: () => {
      seen.push(currentAgentClass());
      noteApiProblem("limiter");
      return Promise.resolve({ state: "fresh" });
    },
  } as unknown as ApiCache;
}

const until = async (ok: () => boolean, ms = 2_000): Promise<void> => {
  const end = Date.now() + ms;
  while (!ok() && Date.now() < end) await new Promise((r) => setTimeout(r, 5));
};

describe("process-lifetime timers run outside every request scope", () => {
  it("the keeper's timer, started inside a verified crawler's request and its problem count, ticks as no request", async () => {
    const seen: (string | null)[] = [];
    const count = newApiProblems();
    const keeper = createNationalKeeper(recordingCache(seen), { aheadMs: 2 });
    keepers.push(keeper);
    withAgentClass("search", () => inApiProblems(count, () => keeper.watchHeld("/v1/news" as never, 1_000)));
    await until(() => seen.length > 0);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((c) => c === null)).toBe(true);
    // the request's count is the request's alone: the keeper's asks wrote nothing into it
    expect(count.size).toBe(0);
  });

  it("outsideRequests exits both scopes, and only for what it runs", () => {
    const count = newApiProblems();
    withAgentClass("search", () =>
      inApiProblems(count, () => {
        outsideRequests(() => {
          expect(currentAgentClass()).toBeNull();
          noteApiProblem("limiter");
        });
        expect(currentAgentClass()).toBe("search");
      }),
    );
    expect(count.size).toBe(0);
  });
});
