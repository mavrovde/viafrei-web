/** Two callers on one running read, where the first read ends in a way that does not serve the second: who asks again, and how often. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApiCache } from "../src/api/cache/create.js";
import type { CachedReadOptions } from "../src/api/cache/types.js";
import { type AgentClass, withAgentClass } from "../src/lib/agent-class.js";
import { api, open, TELL } from "./fixtures/told-api.js";

beforeEach(() => void vi.useFakeTimers({ now: 1_000_000 }));
afterEach(() => void vi.useRealTimers());

const settle = (ms = 0): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);

function shared() {
  const a = api();
  const c = createApiCache({ baseUrl: "http://api.test", fetchImpl: a.fetchImpl, env: {}, limiter: open().limiter, defaultRule: { freshMs: 100, maxStaleMs: 10_000 }, maxTimeoutMs: 2000 });
  const ask = (opt: CachedReadOptions, cls: AgentClass | null) => {
    const said: { at?: string } = {};
    void withAgentClass(cls, () => c.get("/v1/nearby", { at: "1,2" }, opt)).then((r) => (said.at = "envelope" in r ? `${r.state} ${JSON.stringify(r.envelope.data)}` : r.state));
    return said;
  };
  return { ...a, ask };
}

it.each([
  ["before the person's time is up", 1500],
  ["in the moment the person's time is up", 1000],
])("a crawler's read that tells its deadline and ends %s: a cut answer is asked again for the person", async (_, joinsAt) => {
  const t = shared();
  t.ask({ timeoutMs: 3000, tell: TELL }, "search");
  await settle(joinsAt);
  const person = t.ask({ timeoutMs: 2000, tell: TELL }, null);
  await settle(100);
  t.calls[0]!.answer({ body: { data: "cut" } });
  await settle();
  expect([person.at, t.calls.length]).toEqual([undefined, 2]);
  t.calls[1]!.answer({ body: { data: "whole" } });
  await settle();
  expect(person.at).toBe('fresh "whole"');
});

it("two crawlers on a person's read that fails: one asks again, and when that short read fails too nobody asks a third time", async () => {
  const t = shared();
  t.ask({ timeoutMs: 2000 }, null);
  await settle();
  const [short, long] = [t.ask({ timeoutMs: 3000 }, "search"), t.ask({ timeoutMs: 8000 }, "search")];
  await settle(1900);
  t.calls[0]!.fail();
  await settle();
  expect([short.at, long.at, t.calls.length]).toEqual([undefined, undefined, 2]);
  t.calls[1]!.fail();
  await settle();
  expect([short.at, long.at, t.calls.length]).toEqual(["error", "error", 2]);
});
