/**
 * The limiter's wide-head bypass (`createApiLimiter`, `WEB_LIMITER_WIDE_BYPASS_MS`). Prod 2026-12-16 11:11–11:41 (web
 * 0.12.13): strictly first in, first out, a place-cards bundle of 8 of 16 permits at the head of the queue waited for
 * 8 free permits while every read behind it waited too: queue median 72 (p90 133), in flight median 13 of 16, 10 684
 * limiter refusals and 2 279 degraded pages in 30 minutes, the API at a mean concurrency of 3.2. Pinned:
 *  - a head that does not fit lets the reads behind it that fit start past it;
 *  - within its bypass time only: past it the permits are reserved, so the wide read starts within the bound however
 *    many narrow reads keep arriving;
 *  - lane order holds for the reads that start past it;
 *  - the default is a validated setting, and 0 is strictly first in, first out (the rollback).
 */
import { describe, expect, it, vi } from "vitest";
import { createApiLimiter, LIMITER_WIDE_BYPASS_MS } from "../src/api/cache.js";
import { readSettings, SETTING_SPECS } from "../src/lib/settings.js";

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

describe("the limiter lets reads that fit start past a wide head that does not, for a bounded time", () => {
  it("is a validated setting of 250 ms by default, 0 to 2000", () => {
    expect(SETTING_SPECS.limiterWideBypassMs).toMatchObject({ env: "WEB_LIMITER_WIDE_BYPASS_MS", def: 250, min: 0, max: 2000 });
    expect(LIMITER_WIDE_BYPASS_MS).toBe(250);
    expect(readSettings({ WEB_LIMITER_WIDE_BYPASS_MS: "0" }).limiterWideBypassMs).toBe(0);
    expect(() => readSettings({ WEB_LIMITER_WIDE_BYPASS_MS: "2001" })).toThrow(/^WEB_LIMITER_WIDE_BYPASS_MS must be an integer between 0 and 2000/u);
  });

  it("a wide head and narrow reads behind it: the narrow ones start in the permits free (the default bypass), the wide one when its permits are back", async () => {
    const l = createApiLimiter(4);
    const order: string[] = [];
    const held = await l.acquire("card", 1_000);
    const bundle = l.acquire("card", 1_000, 4).then((r) => (order.push("bundle"), r));
    const cards = [1, 2, 3].map((n) => l.acquire("card", 1_000).then((r) => (order.push(`card${String(n)}`), r)));
    await sleep(0);
    // three permits were free and the bundle needs four: the three single reads started past it, in their order
    expect(order).toEqual(["card1", "card2", "card3"]);
    expect(l.stats()).toMatchObject({ inFlight: 4, queued: 1 });
    held!();
    for (const r of await Promise.all(cards)) r!();
    const b = await bundle;
    expect(order).toEqual(["card1", "card2", "card3", "bundle"]);
    expect(l.stats()).toMatchObject({ inFlight: 4, queued: 0 });
    b!();
    expect(l.stats()).toMatchObject({ inFlight: 0, queued: 0 });
    // the same on the page's own lane, and with the card lane's fair share off: a read arriving behind a wide head starts
    const f = createApiLimiter(4, { fairShare: false });
    const own = await f.acquire("first", 1_000);
    const wide = f.acquire("first", 1_000, 4);
    const narrow = await f.acquire("first", 1_000);
    expect(narrow).not.toBeNull();
    expect(f.stats()).toMatchObject({ inFlight: 2, queued: 1 });
    own!();
    narrow!();
    (await wide)!();
    expect(f.stats()).toMatchObject({ inFlight: 0, queued: 0 });
  });

  it("the starvation bound: past its bypass time no read starts past the wide head, so it starts as soon as the reads in flight answer", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setImmediate", "performance"] });
    try {
      const BYPASS = 60;
      const HOLD = 30;
      const l = createApiLimiter(4, { wideBypassMs: BYPASS });
      const order: string[] = [];
      const held = await l.acquire("card", 5_000);
      const t0 = performance.now();
      let bundleAt = -1;
      const bundle = l.acquire("card", 5_000, 4).then((r) => ((bundleAt = performance.now() - t0), order.push("bundle"), r));
      // a stream of single reads, one every 10 ms for 400 ms, each answering after HOLD ms: enough to keep the bundle out for ever
      const stream: Promise<void>[] = [];
      for (let n = 0; n < 40; n++) {
        stream.push(
          l.acquire("card", 5_000).then(async (r) => {
            order.push(`card${String(n)}`);
            await new Promise((res) => setTimeout(res, HOLD));
            r?.();
          }),
        );
        if (n === 1) held!();
        await vi.advanceTimersByTimeAsync(10);
      }
      const b = await bundle;
      expect(b).not.toBeNull();
      // the last read let past it started before its bypass time ended and answered HOLD later: the bundle started then
      expect(bundleAt).toBeGreaterThanOrEqual(BYPASS);
      expect(bundleAt).toBeLessThanOrEqual(BYPASS + HOLD);
      // reads did start past it meanwhile
      expect(order.indexOf("bundle")).toBeGreaterThan(0);
      b!();
      await vi.advanceTimersByTimeAsync(2_000);
      await Promise.all(stream);
      // and the stream went on after it: every read started once
      expect(order).toHaveLength(41);
      expect(order.indexOf("bundle")).toBeLessThan(40);
      expect(l.stats()).toMatchObject({ inFlight: 0, queued: 0 });
    } finally {
      vi.useRealTimers();
    }
  });

  it("the bound holds for every wide read past its bypass time, not the head alone: behind a young head of an earlier lane, nothing starts past an aged bundle", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setImmediate", "performance"] });
    try {
      const l = createApiLimiter(4, { wideBypassMs: 50 });
      const order: string[] = [];
      const held = await Promise.all([1, 2, 3, 4].map(() => l.acquire("card", 5_000)));
      const bundle = l.acquire("card", 5_000, 4).then((r) => (order.push("bundle"), r));
      await vi.advanceTimersByTimeAsync(60);
      // the page's own read of two permits, young, heads the queue now; a single card read behind both
      const wide = l.acquire("first", 5_000, 2).then((r) => (order.push("wide"), r));
      const card = l.acquire("card", 5_000).then((r) => (order.push("card"), r));
      held[0]!();
      await vi.advanceTimersByTimeAsync(0);
      // one permit free, the young head needs two: the single card read would fit, but the aged bundle holds it back
      expect(order).toEqual([]);
      expect(l.stats()).toMatchObject({ inFlight: 3, queued: 3 });
      held[1]!();
      const w = await wide;
      held[2]!();
      held[3]!();
      w!();
      const b = await bundle;
      expect(order).toEqual(["wide", "bundle"]);
      b!();
      (await card)!();
      expect(order).toEqual(["wide", "bundle", "card"]);
      expect(l.stats()).toMatchObject({ inFlight: 0, queued: 0 });
    } finally {
      vi.useRealTimers();
    }
  });

  it("the bound holds under the card lane's fair share: an aged bundle the fair share does not make the head is not passed by a single read", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setImmediate", "performance"] });
    try {
      const a = {};
      const b = {};
      const c = {};
      let page: object = a;
      const l = createApiLimiter(4, { wideBypassMs: 50, fairShare: true, ownerOf: () => page });
      const order: string[] = [];
      // page A holds every permit and queues its bundle of three
      const held = await Promise.all([1, 2, 3, 4].map(() => l.acquire("card", 5_000)));
      const aged = l.acquire("card", 5_000, 3).then((r) => (order.push("aged"), r));
      await vi.advanceTimersByTimeAsync(60);
      // page B (holding none) queues a young read of two: the fair share's head; page C a single read behind it
      page = b;
      const young = l.acquire("card", 5_000, 2).then((r) => (order.push("young"), r));
      page = c;
      const single = l.acquire("card", 5_000).then((r) => (order.push("single"), r));
      held[0]!();
      await vi.advanceTimersByTimeAsync(0);
      // one permit free: the single read would fit, but page A's aged bundle holds it back
      expect(order).toEqual([]);
      expect(l.stats()).toMatchObject({ inFlight: 3, queued: 3 });
      for (const r of held.slice(1)) r!();
      await vi.advanceTimersByTimeAsync(0);
      // as the permits come back the fair share's heads go first, as before the bypass (the pages holding fewer card
      // permits: B's, then C's); the aged bundle starts as soon as theirs answer
      expect(order).toEqual(["young", "single"]);
      (await young)!();
      (await single)!();
      (await aged)!();
      expect(order).toEqual(["young", "single", "aged"]);
      expect(l.stats()).toMatchObject({ inFlight: 0, queued: 0 });
    } finally {
      vi.useRealTimers();
    }
  });

  it("refuses a wide bypass that is negative, infinite or not a number", () => {
    expect(() => createApiLimiter(4, { wideBypassMs: -1 })).toThrow(/wide bypass/u);
    expect(() => createApiLimiter(4, { wideBypassMs: Number.NaN })).toThrow(/wide bypass/u);
    expect(() => createApiLimiter(4, { wideBypassMs: Number.POSITIVE_INFINITY })).toThrow(/wide bypass/u);
    expect(createApiLimiter(4, { wideBypassMs: 0 }).stats().max).toBe(4);
  });

  it("lane order holds past a wide head: a card read before a background read queued earlier, then the page's own read, the background read last of them", async () => {
    const l = createApiLimiter(4, { wideBypassMs: 1_000 });
    const order: string[] = [];
    const held = await Promise.all([1, 2, 3, 4].map(() => l.acquire("card", 1_000)));
    // the page's own wide read heads the queue (two permits), a background read and a card read behind it
    const wide = l.acquire("first", 1_000, 2).then((r) => (order.push("wide"), r));
    const background = l.acquire("background", 1_000).then((r) => (order.push("background"), r));
    const card = l.acquire("card", 1_000).then((r) => (order.push("card"), r));
    await sleep(0);
    expect(order).toEqual([]);
    held[0]!();
    await sleep(0);
    // the one permit back went to the card read (lane order), not to the background read queued before it
    expect(order).toEqual(["card"]);
    const own = l.acquire("first", 1_000).then((r) => (order.push("own"), r));
    held[1]!();
    await sleep(0);
    // the next: the page's own read (the first lane, behind the wide one), still before the background read
    expect(order).toEqual(["card", "own"]);
    held[2]!();
    await sleep(0);
    // one permit back, the wide read needs two: the background read, the one left behind it that fits, starts
    expect(order).toEqual(["card", "own", "background"]);
    held[3]!();
    (await card)!();
    (await own)!();
    const w = await wide;
    expect(order).toEqual(["card", "own", "background", "wide"]);
    (await background)!();
    w!();
    expect(l.stats()).toMatchObject({ inFlight: 0, queued: 0 });
  });

  it("0 (the rollback): strictly first in, first out, nothing starts past the wide head", async () => {
    const l = createApiLimiter(4, { wideBypassMs: 0 });
    const order: string[] = [];
    const held = await l.acquire("card", 1_000);
    const bundle = l.acquire("card", 1_000, 4).then((r) => (order.push("bundle"), r));
    const card = l.acquire("card", 1_000).then((r) => (order.push("card"), r));
    await sleep(0);
    expect(order).toEqual([]);
    held!();
    (await bundle)!();
    (await card)!();
    expect(order).toEqual(["bundle", "card"]);
  });
});
