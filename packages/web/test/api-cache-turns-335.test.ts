/** Whose turn it is at the API limiter: the lanes, the pages' fair share, and how long a wide read is passed. */
import { describe, expect, it } from "vitest";
import { type ApiLane, fits, isBehind, nextStart, type Permits, type Queued, type Queues } from "../src/api/cache/limiter-queue.js";

describe("whose turn it is at the limiter", () => {
  const permits = (inFlight: number, background = 0): Permits => ({ max: 4, backgroundMax: 1, inFlight, background });
  const [mine, yours] = [{}, {}];
  const read = (n: number, owner: object = mine, queuedAt = 0): Queued => ({ permits: n, owner, queuedAt });
  const queues = (q: Partial<Record<ApiLane, Queued[]>>): Queues<Queued> => ({ first: [], card: [], background: [], ...q });
  const none = (): number => 0;
  it("the lanes in order, a new read behind every queued one of its lane or an earlier one", () => {
    const q = queues({ card: [read(1)], background: [read(1)] });
    expect(nextStart(q, permits(0), none, 0, 0)).toEqual({ lane: "card", i: 0 });
    expect((["first", "card", "background"] as const).map((l) => isBehind(q, l))).toEqual([false, true, true]);
    expect(isBehind(queues({ background: [read(1)] }), "card")).toBe(false);
    expect(nextStart(queues({}), permits(0), none, 0, 0)).toBeUndefined();
  });
  it("the background lists hold their own share at most", () => {
    expect([fits(permits(1), "background", 1), fits(permits(1, 1), "background", 1), fits(permits(3), "card", 1), fits(permits(4), "card", 1)]).toEqual([true, false, true, false]);
  });
  it("the card of the page holding the fewest permits first, the earliest of those", () => {
    const q = queues({ card: [read(1, mine), read(1, yours), read(1, yours)] });
    expect(nextStart(q, permits(1), (o) => (o === mine ? 1 : 0), 0, 0)).toEqual({ lane: "card", i: 1 });
    expect(nextStart(q, permits(0), none, 0, 0)).toEqual({ lane: "card", i: 0 });
  });
  it("a wide read is passed only within its bypass time, the head or not", () => {
    const q = queues({ first: [read(4)], card: [read(1)] });
    expect([249, 250].map((t) => nextStart(q, permits(1), none, 250, t))).toEqual([{ lane: "card", i: 0 }, undefined]);
    // a young head, and behind it a wide read that waited its time out: the permits are kept for that one too
    const behind = queues({ first: [read(4, mine, 200)], card: [read(4, mine, 0), read(1)] });
    expect([249, 250].map((t) => nextStart(behind, permits(1), none, 250, t))).toEqual([{ lane: "card", i: 1 }, undefined]);
  });
});
