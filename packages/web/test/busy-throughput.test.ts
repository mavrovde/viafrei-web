/**
 * How many pages a site makes under a lasting overload, with the real permits (`createApiLimiter`) and the real judge
 * (`createBusy`) at their defaults, on a clock of the test's own: a gate that is closed too long would leave the permits
 * idle, one that closed too late would start pages that nobody gets. Review of 2026-12-28: 5 s of calm made a fifth
 * fewer pages than no gate at all at 1.3 times the load. A page is made when its five reads have ended within its time.
 * And how many it gives while the API holds some card bundles for good: a page is given once its own read has ended (its
 * late cards say so in their place), so the gate may close only for pages whose own read would wait too long.
 */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApiLimiter } from "../src/api/cache.js";
import { SETTINGS } from "../src/lib/settings.js";
import { createBusy } from "../src/overload/busy.js";

const PERMITS = 15;
const READS = 5;
const SECONDS = 30;
/** The most pages the permits can make in that time. */
const roomFor = (readMs: number): number => (PERMITS * SECONDS * 1000) / (READS * readMs);

/** The pages made of those asked, and those given (all but their last step), at `load` times what there is room for; `steps`: how many reads each step of a page has, one step after the other, the last one its cards. */
async function pagesMade(gated: boolean, load: number, readMs: number, steps: readonly number[]): Promise<{ asked: number; given: number; made: number }> {
  let page: object = {};
  const limiter = createApiLimiter(PERMITS, { ownerOf: () => page });
  const ask = createBusy({ now: () => Date.now() });
  const n = { asked: 0, given: 0, made: 0 };
  const start = async (): Promise<void> => {
    n.asked++;
    if (ask({ loopMs: 0, ...limiter.load() }) !== null && gated) return;
    const me = {};
    const endsAt = Date.now() + SETTINGS.pageBudgetMs;
    const read = async (_: unknown, step: number): Promise<boolean> => {
      page = me;
      const release = await limiter.acquire(steps.length === 1 || step < steps.length - 1 ? "first" : "card", endsAt - Date.now());
      if (release === null) return false;
      await new Promise((done) => setTimeout(done, readMs));
      release();
      return Date.now() <= endsAt;
    };
    for (const [step, reads] of steps.entries()) {
      if ((await Promise.all(Array.from({ length: reads }, () => read(null, step)))).includes(false)) return;
      if (step === steps.length - 2) n.given++;
    }
    n.made++;
  };
  // the asks come at random, the same ones in every run
  let seed = 7;
  const random = (): number => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647;
  const every = (SECONDS * 1000) / (load * roomFor(readMs));
  let t = 0;
  for (let next = 0; next < SECONDS * 1000; next += -Math.log(1 - random()) * every) {
    await vi.advanceTimersByTimeAsync(Math.round(next) - t);
    t = Math.round(next);
    void start();
  }
  await vi.advanceTimersByTimeAsync(SETTINGS.pageBudgetMs + readMs);
  return n;
}

describe("the pages made while more are asked than there is room for", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const ALL_AT_ONCE = [5];
  // an object, where it lies, its cards
  const IN_TURN = [1, 1, 3];
  it.each<[string, readonly number[], number, number, number]>([
    ["a mild overload", ALL_AT_ONCE, 1.3, 100, 0.85],
    ["a strong one", ALL_AT_ONCE, 2, 100, 0.85],
    ["a mild one, slow reads", ALL_AT_ONCE, 1.3, 400, 0.8],
    ["a strong one, slow reads", ALL_AT_ONCE, 2, 400, 0.8],
  ])("%s: most of what there is room for, and never fewer than without the gate", async (_, steps, load, readMs, share) => {
    const { made } = await pagesMade(true, load, readMs, steps);
    expect(made / roomFor(readMs)).toBeGreaterThan(share);
    expect(made).toBeGreaterThanOrEqual((await pagesMade(false, load, readMs, steps)).made);
  }, 30_000);

  // pages all alike: their cards share the queue evenly, so most pages miss one; the real mix is counted below
  it.each<[string, number, number]>([["a mild overload", 1.3, 1], ["a strong one", 2, 0.7]])("%s, the reads in three steps: the pages are given, their cards wait, and never fewer are whole than without the gate", async (_, load, share) => {
    const n = await pagesMade(true, load, 100, IN_TURN);
    expect(n.given / n.asked).toBeGreaterThanOrEqual(share);
    expect(n.made).toBeGreaterThanOrEqual((await pagesMade(false, load, 100, IN_TURN)).made);
  }, 30_000);

  /** `asks(t)` pages at every 100 ms `t`, their five reads of 100 ms at once: the times at which one was refused, and how many reads got no permit in time. */
  async function rushes(asks: (t: number) => number, o: { readonly afterMs?: number; readonly alertMs?: number } = {}): Promise<{ readonly refusedAt: readonly number[]; readonly lateReads: number }> {
    const limiter = createApiLimiter(PERMITS);
    const limits = { pageMs: SETTINGS.pageBudgetMs, readsInTurn: SETTINGS.busyReadsInTurn, afterMs: o.afterMs ?? SETTINGS.busyAfterMs, alertMs: o.alertMs ?? SETTINGS.busyAlertMs, retryAfterMinS: 5, retryAfterMaxS: 60 };
    const ask = createBusy({ limits, now: () => Date.now() });
    const refusedAt: number[] = [];
    let lateReads = 0;
    const read = async (): Promise<void> => {
      const release = await limiter.acquire("first", SETTINGS.pageBudgetMs);
      if (release === null) lateReads++;
      else setTimeout(release, 100);
    };
    for (let t = 0; t < 20_000; t += 100) {
      for (let i = 0; i < asks(t); i++) {
        if (ask({ loopMs: 0, ...limiter.load() }) !== null) refusedAt.push(t);
        else for (let k = 0; k < READS; k++) void read();
      }
      await vi.advanceTimersByTimeAsync(100);
    }
    await vi.advanceTimersByTimeAsync(SETTINGS.pageBudgetMs);
    return { refusedAt, lateReads };
  }

  it("a moment's rush on a site with room refuses nobody, and every page of it is made (first night of 0.34.0)", async () => {
    // a third of the room, and 36 pages more at once every five seconds
    const asks = (t: number): number => (t % 5000 === 0 && t > 0 ? 37 : 1);
    expect((await rushes(asks, { afterMs: 0 })).refusedAt.length).toBeGreaterThan(5);
    expect(await rushes(asks)).toEqual({ refusedAt: [], lateReads: 0 });
  });

  it("a rush that lasted is over: a moment's rush 15 s later refuses nobody", async () => {
    // ten pages every 100 ms for one and a half seconds, more than three times the room; then a rush of one moment
    const asks = (t: number): number => (t >= 2000 && t < 3500 ? 10 : t === 18_000 ? 37 : 1);
    const { refusedAt } = await rushes(asks);
    expect(refusedAt.length).toBeGreaterThan(5);
    expect(Math.max(...refusedAt)).toBeLessThan(6000);
    expect(Math.max(...(await rushes(asks, { alertMs: 30_000 })).refusedAt)).toBeGreaterThanOrEqual(18_000);
  });

  it("where there is room nearly every page is made", async () => {
    for (const steps of [ALL_AT_ONCE, IN_TURN]) expect((await pagesMade(true, 0.8, 100, steps)).made).toBeGreaterThan(0.98 * (await pagesMade(false, 0.8, 100, steps)).made);
  }, 30_000);
});

/**
 * The pages given and the pages whole of those asked, `load` times what there is room for, for `SECONDS` seconds: each
 * its own read, then a card bundle of `bundle` permits and one more card. `hang`: the share of the bundles the API never
 * answers; such a one holds its permits until its page's time is over.
 */
async function pagesGiven(gated: boolean, o: { readonly permits: number; readonly bundle: number; readonly load: number; readonly hang: number }): Promise<{ asked: number; given: number; whole: number }> {
  const READ_MS = 60;
  let page: object = {};
  const limiter = createApiLimiter(o.permits, { ownerOf: () => page });
  const ask = createBusy({ now: () => Date.now() });
  const n = { asked: 0, given: 0, whole: 0 };
  const start = async (hangs: boolean): Promise<void> => {
    n.asked++;
    if (ask({ loopMs: 0, ...limiter.load() }) !== null && gated) return;
    const me = {};
    const endsAt = Date.now() + SETTINGS.pageBudgetMs;
    const read = async (lane: "first" | "card", permits: number, ms: number): Promise<boolean> => {
      page = me;
      const release = await limiter.acquire(lane, endsAt - Date.now(), permits);
      if (release === null) return false;
      const left = endsAt - Date.now();
      await new Promise((done) => setTimeout(done, Math.min(ms, left)));
      release(ms <= left);
      return ms <= left;
    };
    if (!(await read("first", 1, READ_MS))) return;
    n.given++;
    if ((await Promise.all([read("card", o.bundle, hangs ? Number.POSITIVE_INFINITY : READ_MS), read("card", 1, READ_MS)])).every(Boolean)) n.whole++;
  };
  let seed = 7;
  const random = (): number => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647;
  const every = ((o.bundle + 2) * READ_MS) / (o.load * o.permits);
  let t = 0;
  for (let next = 0; next < SECONDS * 1000; next += -Math.log(1 - random()) * every) {
    await vi.advanceTimersByTimeAsync(Math.round(next) - t);
    t = Math.round(next);
    void start(random() < o.hang);
  }
  await vi.advanceTimersByTimeAsync(SETTINGS.pageBudgetMs + READ_MS);
  return n;
}

describe("the pages given while the API holds some card bundles for good", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  // production's permits and bundle: before the late cards were left out, each of these closed the site to pages it had room for
  it.each<[string, number, number]>([
    ["a third of the load there is room for, one bundle in ten", 0.3, 0.1],
    ["a third of the load, three bundles in ten", 0.3, 0.3],
    ["two thirds of the load, one bundle in fifty", 0.7, 0.02],
  ])("%s: every page is given, and none less whole than without the gate", async (_, load, hang) => {
    const o = { permits: 15, bundle: 2, load, hang };
    const n = await pagesGiven(true, o);
    expect(n.given).toBe(n.asked);
    expect(n.whole).toBe((await pagesGiven(false, o)).whole);
  }, 30_000);

  // every permit is held by a hanging card again and again: its queued cards are cut off soon after they got one
  it("two thirds of the load, one bundle in ten: more than four pages in five are given, most of them whole", async () => {
    const n = await pagesGiven(true, { permits: 15, bundle: 2, load: 0.7, hang: 0.1 });
    expect(n.given / n.asked).toBeGreaterThan(0.8);
    expect(n.whole / n.given).toBeGreaterThan(0.85);
  }, 30_000);

  it("every bundle hangs, ten pages a second: every page is given", async () => {
    // 10 pages a second of four permits for 60 ms each, over 15 permits
    const n = await pagesGiven(true, { permits: 15, bundle: 2, load: (10 * 4 * 0.06) / 15, hang: 1 });
    expect(n.given).toBe(n.asked);
  }, 30_000);

  it("more than there is room for, one bundle in ten hanging: the gate still closes, and far more pages are whole than without it", async () => {
    const o = { permits: 15, bundle: 2, load: 1.5, hang: 0.1 };
    const n = await pagesGiven(true, o);
    expect(n.given).toBeLessThan(n.asked);
    expect(n.whole).toBeGreaterThan(3 * (await pagesGiven(false, o)).whole);
  }, 30_000);

  it("one bundle that takes every permit there is: the next page is started", async () => {
    // four permits and a bundle of four, as the shell of `e2e/place-late-cards-1166.e2e.ts` runs
    const limiter = createApiLimiter(4);
    void limiter.acquire("card", 60_000, 4);
    await vi.advanceTimersByTimeAsync(1500);
    void limiter.acquire("card", 60_000, 4);
    await vi.advanceTimersByTimeAsync(0);
    expect(createBusy()({ loopMs: 0, ...limiter.load() })).toBeNull();
  });
});

/**
 * The eight worst half minutes of one pod on production, 2026-12-29 between 05:20 and 05:56, one list each (`fixtures/busy-peaks.json`,
 * from the site's own `page timing` lines: times and counts, no address). A row is a page asked: when it began (ms), its own
 * reads, its cards, its card bundles, and how long one of its reads took (ms). In them the pods refused most of that hour's
 * 234 pages; the asked reads are 0.53 to 0.80 of what the permits can hold.
 */
/** The permits a card bundle asks on production (`WEB_PLACE_CARDS_BUNDLE_PERMITS`). */
const BUNDLE = 2;
type Asked = readonly [atMs: number, own: number, cards: number, bundles: number, readMs: number];
const PEAKS = JSON.parse(readFileSync(new URL("./fixtures/busy-peaks.json", import.meta.url), "utf8")) as readonly (readonly Asked[])[];
type Load = ReturnType<ReturnType<typeof createApiLimiter>["load"]>;
type Played = { asked: number; refused: number; given: number; whole: number; atOnce: number };

/** Those pages against the real permits and the real judge; `seen`: what the judge is told of the queue; null: no gate. */
async function play(rows: readonly Asked[], seen: ((l: Load) => Load) | null = (l) => l): Promise<Played> {
  let page: object = {};
  const limiter = createApiLimiter(PERMITS, { ownerOf: () => page });
  const ask = createBusy({ now: () => Date.now() });
  const n: Played = { asked: 0, refused: 0, given: 0, whole: 0, atOnce: 0 };
  let running = 0;
  const start = async ([, own, cards, bundles, readMs]: Asked): Promise<void> => {
    n.asked++;
    if (seen !== null && ask({ loopMs: 0, ...seen(limiter.load()) }) !== null) return void n.refused++;
    const me = {};
    const endsAt = Date.now() + SETTINGS.pageBudgetMs;
    n.atOnce = Math.max(n.atOnce, ++running);
    const read = async (lane: "first" | "card", permits: number): Promise<boolean> => {
      page = me;
      const release = await limiter.acquire(lane, endsAt - Date.now(), permits);
      if (release === null) return false;
      const left = endsAt - Date.now();
      await new Promise((done) => setTimeout(done, Math.min(readMs, left)));
      release(readMs <= left);
      return readMs <= left;
    };
    let answered = true;
    for (let i = 0; i < own && answered; i++) answered = await read("first", 1);
    if (answered) {
      const got = await Promise.all([...Array.from({ length: cards }, () => read("card", 1)), ...Array.from({ length: bundles }, () => read("card", BUNDLE))]);
      n.given++;
      if (got.every(Boolean)) n.whole++;
    }
    running--;
  };
  let t = 0;
  for (const row of rows) {
    await vi.advanceTimersByTimeAsync(row[0] - t);
    t = row[0];
    void start(row);
  }
  await vi.advanceTimersByTimeAsync(2 * SETTINGS.pageBudgetMs);
  return n;
}

/** `SECONDS` seconds of pages drawn from `mix`, asking `load` times what the permits can hold, each read a quarter as long as at the peak. */
function lasting(load: number, mix: readonly Asked[]): Asked[] {
  const QUICKER = 4;
  const work = mix.reduce((sum, [, own, cards, bundles, readMs]) => sum + (own + cards + BUNDLE * bundles) * readMs, 0) / mix.length / QUICKER;
  let seed = 7;
  const random = (): number => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647;
  const rows: Asked[] = [];
  for (let t = 0; t < SECONDS * 1000; t += (-Math.log(1 - random()) * work) / PERMITS / load) {
    const [, own, cards, bundles, readMs] = mix[Math.floor(random() * mix.length)]!;
    rows.push([Math.round(t), own, cards, bundles, Math.max(20, Math.round(readMs / QUICKER))]);
  }
  return rows;
}

describe("the pages of production's peaks", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const MIX = PEAKS.flat().filter(([, own]) => own > 0);

  it("in the peaks themselves nobody is refused, and as many pages are given and whole as without a gate", async () => {
    let refusedBefore = 0;
    for (const [i, rows] of PEAKS.entries()) {
      const n = await play(rows);
      expect(n.refused, `peak ${String(i)}`).toBe(0);
      expect(n, `peak ${String(i)}`).toEqual(await play(rows, null));
      // the rule of before: the whole queue of cards taken to be in the way of a page's own reads
      refusedBefore += (await play(rows, (l) => ({ ...l, ownMs: l.cardsMs }))).refused;
    }
    expect(refusedBefore).toBeGreaterThan(10);
  }, 60_000);

  it("a mild overload that lasts, 1.3 times the room: nobody is refused, the cards wait", async () => {
    const n = await play(lasting(1.3, MIX));
    expect(n.refused).toBe(0);
    expect(n.given / n.asked).toBeGreaterThan(0.97);
  }, 60_000);

  it("twice the room: nearly every page is given, about as many as without a gate", async () => {
    const rows = lasting(2, MIX);
    const n = await play(rows);
    expect(n.refused / n.asked).toBeLessThan(0.1);
    expect(n.given).toBeGreaterThan(0.95 * (await play(rows, null)).given);
  }, 60_000);

  it("a real overload that lasts, 4 times the room: pages are refused, and far more are given and whole than without the gate, with fewer at once", async () => {
    const rows = lasting(4, MIX);
    const [gated, open] = [await play(rows), await play(rows, null)];
    expect(gated.refused / gated.asked).toBeGreaterThan(0.3);
    expect(gated.given).toBeGreaterThan(1.7 * open.given);
    expect(gated.whole).toBeGreaterThan(1.7 * open.whole);
    // what is held in memory: the pages being made
    expect(gated.atOnce).toBeLessThan(0.7 * open.atOnce);
  }, 60_000);

  it("station pages alone, 4 times the room: their cards fill the queue, and the gate closes for the cards", async () => {
    const rows = lasting(4, MIX.filter(([, , cards]) => cards >= 4));
    const [gated, open] = [await play(rows), await play(rows, null)];
    expect(gated.refused).toBeGreaterThan(0);
    expect(gated.whole).toBeGreaterThan(5 * open.whole);
  }, 60_000);
});
