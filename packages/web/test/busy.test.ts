/**
 * "If the server is busy, it is busy" (owner 2026-12-28): the waits this process measures, the one judgement made of
 * them, and what is answered. Every clock here is a fake one: no test waits, and none depends on the machine's speed.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { first, text } from "@viafrei/design/testing";
import { createApiLimiter } from "../src/api/cache.js";
import { CARD_RETRY_ROUTE } from "../src/lib/motorway-retry-href.js";
import { type Busy, busyAnswer, createBusy, createLoopDelay, type Load, readsDatabase } from "../src/overload/busy.js";
import { apiWaitMs, createPressure } from "../src/overload/pressure.js";

const LIMITS = { pageMs: 1000, readsInTurn: 1, afterMs: 0, alertMs: 60_000, calmMs: 5000, retryAfterMinS: 2, retryAfterMaxS: 30 };
const load = (o: Partial<Load> = {}): Load => ({ loopMs: 0, queueMs: 0, apiMs: 0, readMs: 50, ...o });
/** A judge on a clock of its own: `at(ms, load)` moves the clock there and asks. */
function judge() {
  let t = 0;
  const ask = createBusy({ limits: LIMITS, now: () => t });
  return (ms: number, l: Load): Busy | null => ((t = ms), ask(l));
}

describe("whether the server is busy", () => {
  it.each<[string, Partial<Load>, boolean]>([
    ["nothing waits", {}, false],
    ["the wait and a read fill a page's time to the last ms", { queueMs: 950 }, false],
    ["one ms more", { queueMs: 951 }, true],
    ["the event loop alone", { loopMs: 951 }, true],
    ["the API alone", { apiMs: 1001 }, true],
    ["the API's wait is a part of the time its reads take, not added to it", { apiMs: 600, readMs: 700 }, false],
    ["three waits, each short, that are long together", { loopMs: 350, queueMs: 350, apiMs: 350 }, true],
    ["reads that take longer than a page has, with nothing that waits: slow is not busy", { readMs: 5000 }, false],
    ["such reads count for half a page's time", { queueMs: 500, readMs: 5000 }, false],
    ["and one ms of waiting more is too much", { queueMs: 501, readMs: 5000 }, true],
  ])("%s", (_, l, busy) => {
    expect(judge()(1, load(l)) !== null).toBe(busy);
  });

  it.each<[string, Partial<Load>, boolean]>([
    ["fills a page's time to the last ms", { loopMs: 100, queueMs: 200, readMs: 33 }, false],
    ["and one ms more in each read is too much", { loopMs: 101, queueMs: 200, readMs: 33 }, true],
    ["the API's own wait counts for each read too", { apiMs: 334 }, true],
    ["and is a part of the reads' time, not added to it", { apiMs: 333, readMs: 100 }, false],
    ["three slow reads, with nothing that waits: slow is not busy", { readMs: 5000 }, false],
    ["they count for half a page's time together", { queueMs: 166, readMs: 170 }, false],
    ["and the wait beside them for the other half", { queueMs: 167, readMs: 170 }, true],
  ])("a page's three reads wait one after the other: %s", (_, l, busy) => {
    expect(createBusy({ limits: { ...LIMITS, readsInTurn: 3 }, now: () => 1 })(load(l)) !== null).toBe(busy);
  });

  it("is calm when what a page would wait is under half its time, every read of it counted", () => {
    let t = 0;
    const ask = createBusy({ limits: { ...LIMITS, readsInTurn: 3 }, now: () => t });
    expect(ask(load({ queueMs: 900 }))).toEqual({ expectedWaitMs: 900, retryAfterS: 6 });
    t = 100;
    expect(ask(load({ queueMs: 167 }))).not.toBeNull();
    t = 5099;
    expect(ask(load({ queueMs: 166 }))).not.toBeNull();
    t = 5100;
    expect(ask(load({ queueMs: 166 }))).toBeNull();
  });

  it("refuses only once the wait has been too long for the whole time set, and one measurement that fits begins it anew", () => {
    let t = 0;
    const ask = createBusy({ limits: { ...LIMITS, afterMs: 500, alertMs: 1000 }, now: () => t });
    const at = (ms: number, queueMs: number): boolean => ((t = ms), ask(load({ queueMs })) !== null);
    expect([at(1000, 2000), at(1499, 2000), at(1500, 100), at(1501, 2000), at(2000, 2000)]).toEqual([false, false, false, false, false]);
    expect([at(2001, 2000), at(2002, 100)]).toEqual([true, true]);
  });

  it("a measurement of long ago says nothing of now: after a quiet time the wait has to last anew", () => {
    let t = 0;
    const ask = createBusy({ limits: { ...LIMITS, afterMs: 500, alertMs: 10_000 }, now: () => t });
    const at = (ms: number): boolean => ((t = ms), ask(load({ queueMs: 2000 })) !== null);
    expect([at(20_000), at(30_001), at(30_501)]).toEqual([false, false, true]);
    // it was busy, and nobody asked for longer than it stays alert
    expect([at(40_502), at(41_002)]).toEqual([false, true]);
    const seldom = createBusy({ limits: { ...LIMITS, afterMs: 500, alertMs: 10_000 }, now: () => t });
    t = 50_000;
    expect(seldom(load({ queueMs: 2000 }))).toBeNull();
    t = 60_000;
    expect(seldom(load({ queueMs: 2000 }))).not.toBeNull();
  });

  it("refuses at once for a time after it was busy, and waits again when that is over", () => {
    let t = 0;
    const ask = createBusy({ limits: { ...LIMITS, afterMs: 500, alertMs: 10_000, calmMs: 100 }, now: () => t });
    const at = (ms: number, queueMs: number): boolean => ((t = ms), ask(load({ queueMs })) !== null);
    expect([at(1000, 2000), at(1500, 2000), at(1600, 0), at(11_499, 2000)]).toEqual([false, true, false, true]);
    // the last refusal counts: alert until 21 499
    expect([at(11_600, 0), at(21_499, 2000), at(21_998, 2000), at(21_999, 2000)]).toEqual([false, false, false, true]);
  });

  it("tightens at once and loosens only when the wait stayed under half a page's time for the whole calm time", () => {
    const at = judge();
    expect(at(0, load())).toBeNull();
    expect(at(1000, load({ queueMs: 2000 }))).not.toBeNull();
    // room for a page again, but not calm: half a page's time is 500 ms
    expect(at(4000, load({ loopMs: 100, queueMs: 200, apiMs: 200 }))).not.toBeNull();
    // under half from here on, however slow the reads: calm at 4000 + 5000
    expect(at(4001, load({ queueMs: 499, readMs: 5000 }))).not.toBeNull();
    expect(at(8999, load({ readMs: 5000 }))).not.toBeNull();
    expect(at(9000, load())).toBeNull();
    // open again: a wait that is long but fits is no reason to close
    expect(at(9001, load({ queueMs: 900 }))).toBeNull();
  });

  it("is open to the first who asks after a quiet time: nothing was measured in between, and nothing waits now", () => {
    const at = judge();
    at(0, load({ apiMs: 5000 }));
    expect(at(60_000, load())).toBeNull();
  });

  it("says the expected wait, and when to come back: the queue's time and the calm after it, within the two bounds", () => {
    const at = judge();
    expect(at(0, load({ loopMs: 100.4, queueMs: 3000, apiMs: 900 }))).toEqual({ expectedWaitMs: 4000, retryAfterS: 10 });
    expect(at(1, load({ queueMs: 90_000 }))).toEqual({ expectedWaitMs: 90_000, retryAfterS: 30 });
    // calm since 1 ms: 0.9 s are left of it, and nobody is told less than the lower bound
    expect(at(4101, load())).toEqual({ expectedWaitMs: 0, retryAfterS: 2 });
  });
});

describe("the event loop's delay", () => {
  it("is the mean lateness of the last samples: one long render is not a busy process, one that is always late is", () => {
    vi.useFakeTimers();
    let clock = 0;
    const loop = createLoopDelay({ everyMs: 100, samples: 4, now: () => clock });
    const tick = (tookMs: number): void => {
      clock += tookMs;
      vi.advanceTimersByTime(100);
    };
    try {
      expect(loop.delayMs()).toBe(0);
      // the cold start's long first render: one sample of four, though the only one yet
      tick(900);
      expect(loop.delayMs()).toBe(200);
      for (let i = 0; i < 4; i++) tick(100);
      expect(loop.delayMs()).toBe(0);
      tick(900);
      expect(loop.delayMs()).toBe(200);
      for (let i = 0; i < 4; i++) tick(700);
      expect(loop.delayMs()).toBe(600);
      // a timer that ran early makes up for nothing
      for (let i = 0; i < 4; i++) tick(90);
      expect(loop.delayMs()).toBe(0);
      loop.stop();
      tick(5000);
      expect(loop.delayMs()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("the event loop's delay, as the process measures it", () => {
  it("by its settings: every 100 ms, the mean of ten, and the timer holds no process open", () => {
    vi.useFakeTimers();
    const timers = vi.spyOn(globalThis, "setInterval");
    let clock = 0;
    const loop = createLoopDelay({ now: () => clock });
    try {
      expect(timers.mock.calls.map((c) => c[1])).toEqual([100]);
      expect((timers.mock.results[0]!.value as NodeJS.Timeout).hasRef()).toBe(false);
      for (let i = 0; i < 11; i++) {
        clock += i === 0 ? 1100 : 200;
        vi.advanceTimersByTime(100);
        if (i === 9) expect(loop.delayMs()).toBe(190);
      }
      expect(loop.delayMs()).toBe(100);
    } finally {
      loop.stop();
      timers.mockRestore();
      vi.useRealTimers();
    }
  });
});

describe("the site's own queue", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  /** Reads of `ms` each, started now; resolves with nothing to wait for. */
  const reads = (l: ReturnType<typeof createApiLimiter>, n: number, ms: number, lane: "first" | "card" | "background" = "card", permits = 1): void => {
    for (let i = 0; i < n; i++) void l.acquire(lane, 60_000, permits).then((release) => void setTimeout(() => release?.(), ms));
  };

  it("nothing asked yet: no wait, no time known", () => {
    expect(createApiLimiter(4).load()).toEqual({ waitMs: 0, readMs: 0 });
  });

  it("is the permits asked by the reads that wait, at the time a read takes, over the permits there are", async () => {
    const l = createApiLimiter(4);
    reads(l, 4, 100);
    await vi.advanceTimersByTimeAsync(100);
    expect(l.load()).toEqual({ waitMs: 0, readMs: 100 });
    reads(l, 4, 100);
    reads(l, 6, 100);
    reads(l, 1, 100, "first", 2);
    await vi.advanceTimersByTimeAsync(0);
    expect(l.load()).toEqual({ waitMs: 200, readMs: 100 });
  });

  it("the background's lists neither count as waiting nor make a page's read look long", async () => {
    const l = createApiLimiter(4);
    reads(l, 1, 100);
    await vi.advanceTimersByTimeAsync(100);
    reads(l, 5, 4000, "background");
    // while they are under way, and once the first of them has ended
    for (const ms of [3000, 1000]) {
      await vi.advanceTimersByTimeAsync(ms);
      expect(l.stats().queued).toBeGreaterThan(0);
      expect(l.load()).toEqual({ waitMs: 0, readMs: 100 });
    }
  });

  it("an API that stopped answering ends no read: those in flight tell the time", async () => {
    const l = createApiLimiter(4);
    reads(l, 4, 20);
    await vi.advanceTimersByTimeAsync(20);
    reads(l, 6, 60_000, "first");
    await vi.advanceTimersByTimeAsync(3000);
    expect(l.load()).toEqual({ waitMs: 1500, readMs: 3000 });
  });

  it("a card the API does not give in time makes no page look long: what waits with the cards is reckoned without it", async () => {
    const l = createApiLimiter(4);
    reads(l, 4, 20);
    await vi.advanceTimersByTimeAsync(20);
    // in flight, and once they have ended late
    reads(l, 4, 3000);
    await vi.advanceTimersByTimeAsync(2000);
    reads(l, 2, 3000);
    await vi.advanceTimersByTimeAsync(0);
    expect(l.load()).toEqual({ waitMs: 10, readMs: 20 });
    await vi.advanceTimersByTimeAsync(1000);
    expect(l.load()).toEqual({ waitMs: 0, readMs: 20 });
  });

  it("a card that took half a page's time still counts, one a moment longer is late", async () => {
    for (const [ms, readMs] of [[1000, 1000], [1001, 0]] as const) {
      const l = createApiLimiter(4);
      reads(l, 1, ms);
      await vi.advanceTimersByTimeAsync(ms);
      expect(l.load().readMs, `${String(ms)} ms`).toBe(readMs);
    }
  });

  it("a card the API did not answer tells no time, however soon after its permit it was cut off; a page's own read does", async () => {
    const l = createApiLimiter(4);
    for (const lane of ["card", "first"] as const) {
      const release = await l.acquire(lane, 2000);
      await vi.advanceTimersByTimeAsync(800);
      release!(false);
      expect(l.load().readMs, lane).toBe(lane === "card" ? 0 : 800);
    }
  });

  it("the pages' own reads wait for the permits the late cards hold, at the time those hold them", async () => {
    const l = createApiLimiter(4);
    reads(l, 4, 20);
    await vi.advanceTimersByTimeAsync(20);
    reads(l, 4, 60_000);
    // the four that ended are forgotten by then
    await vi.advanceTimersByTimeAsync(12_000);
    reads(l, 2, 20, "first");
    reads(l, 40, 20);
    await vi.advanceTimersByTimeAsync(0);
    expect(l.load()).toEqual({ waitMs: 6000, readMs: 0 });
  });

  it("late cards that have ended still tell how long the pages' own reads wait", async () => {
    const l = createApiLimiter(4);
    reads(l, 4, 3000);
    await vi.advanceTimersByTimeAsync(3000);
    reads(l, 4, 100);
    reads(l, 2, 20, "first");
    await vi.advanceTimersByTimeAsync(0);
    expect(l.load()).toEqual({ waitMs: 1500, readMs: 0 });
  });

  it("a background list is no page's read, neither a short one that ended nor a long one in flight", async () => {
    const l = createApiLimiter(4);
    reads(l, 1, 500, "background");
    await vi.advanceTimersByTimeAsync(500);
    expect(l.load()).toEqual({ waitMs: 0, readMs: 0 });
    reads(l, 1, 60_000, "background");
    await vi.advanceTimersByTimeAsync(4000);
    reads(l, 3, 60_000);
    await vi.advanceTimersByTimeAsync(100);
    reads(l, 2, 20, "first");
    await vi.advanceTimersByTimeAsync(0);
    // two at the three cards' 100 ms over four permits
    expect(l.load()).toEqual({ waitMs: 50, readMs: 0 });
  });

  it("only the reads that ended lately tell the time", async () => {
    const l = createApiLimiter(1);
    reads(l, 1, 5000, "first");
    await vi.advanceTimersByTimeAsync(5000);
    reads(l, 1, 10, "first");
    await vi.advanceTimersByTimeAsync(10);
    expect(l.load().readMs).toBe(2505);
    await vi.advanceTimersByTimeAsync(9989);
    expect(l.load().readMs).toBe(2505);
    await vi.advanceTimersByTimeAsync(1);
    expect(l.load().readMs).toBe(10);
  });

  it("an API that hangs: pages are refused only while reads wait for a permit, and made again after it", async () => {
    const l = createApiLimiter(4);
    const ask = createBusy({ limits: LIMITS, now: () => Date.now() });
    const busy = (): boolean => {
      const { waitMs, readMs } = l.load();
      return ask({ loopMs: 0, queueMs: waitMs, apiMs: 0, readMs }) !== null;
    };
    reads(l, 4, 3000, "first");
    await vi.advanceTimersByTimeAsync(2000);
    expect(busy(), "all permits taken, none waited for").toBe(false);
    reads(l, 4, 3000, "first");
    expect(busy(), "four wait behind them").toBe(true);
    const closed: boolean[] = [];
    for (let s = 0; s < 20; s++) {
      await vi.advanceTimersByTimeAsync(1000);
      closed.push(busy());
    }
    // the four got their permits a second later: no wait since then, and calm five seconds after the last one seen
    expect(closed.lastIndexOf(true)).toBe(3);
  });

  it("a burst: pages are refused while the queue is long, whoever asks, and made again once it is short; none waits past its time", async () => {
    const l = createApiLimiter(4);
    const ask = createBusy({ limits: LIMITS, now: () => Date.now() });
    const worst: number[] = [];
    const made: boolean[] = [];
    // a page is four reads of 50 ms: 20 pages a second are the most four permits can make
    const page = (): void => {
      const { waitMs, readMs } = l.load();
      const ok = ask({ loopMs: 0, queueMs: waitMs, apiMs: 0, readMs }) === null;
      made.push(ok);
      if (!ok) return;
      const began = Date.now();
      for (let i = 0; i < 4; i++) void l.acquire("card", 60_000).then((release) => void setTimeout(() => (worst.push(Date.now() - began), release?.()), 50));
    };
    const second = async (pages: number): Promise<number> => {
      made.length = 0;
      for (let i = 0; i < pages; i++) {
        page();
        await vi.advanceTimersByTimeAsync(1000 / pages);
      }
      return made.filter(Boolean).length;
    };
    expect(await second(10), "within what the permits can do").toBe(10);
    let refused = 0;
    for (let s = 0; s < 10; s++) refused += 100 - (await second(100));
    expect(refused, "five times as much").toBeGreaterThan(500);
    expect(Math.max(...worst), "a page that was started had its reads within its time").toBeLessThanOrEqual(LIMITS.pageMs + 100);
    for (let s = 0; s < 6; s++) await second(10);
    expect(await second(10), "the burst is over").toBe(10);
  });
});

describe("the API's own wait", () => {
  const says = (body: string, status = 200) => ({ status, text: () => Promise.resolve(body) });

  it("is asked at most every quarter of a second, once for all who ask at the same time", async () => {
    let t = 0;
    const asked: string[] = [];
    const p = createPressure({ baseUrl: "http://api", now: () => t, fetchImpl: (u) => (asked.push(u), Promise.resolve(says(`{"data":{"state":"saturated","expectedWaitMs":${String(asked.length * 100)}}}`))) });
    expect(await Promise.all([p.waitMs(), p.waitMs()])).toEqual([100, 100]);
    t = 249;
    expect(await p.waitMs()).toBe(100);
    t = 250;
    expect(await p.waitMs()).toBe(200);
    expect(asked).toEqual(["http://api/v1/pressure", "http://api/v1/pressure"]);
  });

  it("leaves no deadline behind once the answer is there, or the API failed", async () => {
    vi.useFakeTimers();
    try {
      for (const fetchImpl of [() => Promise.resolve(says('{"data":{"expectedWaitMs":5}}')), () => Promise.reject(new Error("down"))]) {
        await createPressure({ baseUrl: "http://api", fetchImpl }).waitMs();
        expect(vi.getTimerCount()).toBe(0);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it("an API that does not answer, or does not say how long, refuses nobody", async () => {
    const of = (fetchImpl: () => Promise<ReturnType<typeof says>>): Promise<number> => createPressure({ baseUrl: "http://api", fetchImpl }).waitMs();
    expect(await of(() => Promise.reject(new Error("down")))).toBe(0);
    expect(await of(() => Promise.resolve(says('{"data":{"expectedWaitMs":900}}', 500)))).toBe(0);
    expect(await of(() => Promise.resolve(says("saturated")))).toBe(0);
    // an API before the field: its word alone is no time
    expect(await of(() => Promise.resolve(says('{"data":{"state":"saturated"}}')))).toBe(0);
    for (const ms of [-1, "900", null, Number.NaN, Number.POSITIVE_INFINITY]) expect(apiWaitMs({ data: { expectedWaitMs: ms } }), String(ms)).toBe(0);
    for (const body of [null, [], { data: null }, {}]) expect(apiWaitMs(body)).toBe(0);
    expect(apiWaitMs({ data: { expectedWaitMs: 1 } })).toBe(1);
  });
});

describe("what is not started while the server is busy", () => {
  it.each<[string, string, string, boolean]>([
    ["GET", "/de/place/koeln", "/[lang]/place/[slug]", true],
    ["HEAD", "/de/place/koeln", "/[lang]/place/[slug]", true],
    ["POST", "/de/place/koeln", "/[lang]/place/[slug]", false],
    ["GET", "/de/fuel/x", "", true],
    // an address the router normalises is the page it renders
    ["GET", "//en/%61utobahn/a3", "/[lang]/autobahn/[road]/[...rest]", true],
    ["GET", CARD_RETRY_ROUTE, "", true],
    ["GET", "//fragment/motorway%2Dcard", CARD_RETRY_ROUTE, true],
    ["GET", "/de", "/[lang]", false],
    ["GET", "/de/autobahn", "/[lang]/autobahn", false],
    ["GET", "/de/autobahn/", "/[lang]/autobahn", false],
    ["GET", "/de/news", "/[lang]/news", false],
    ["GET", "/healthz", "/healthz", false],
    ["GET", "/fragment/motorway-fuel", "/fragment/motorway-fuel", false],
  ])("%s %s (%s): %s", (method, path, route, db) => {
    expect(readsDatabase(method, path, route)).toBe(db);
  });

  const BROWSER = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
  const asked = (path: string, ua = BROWSER): Request => new Request(`http://shell${path}`, { headers: { "user-agent": ua } });

  it("a person gets the page that asks for itself again, in the address's language, no sooner than there can be room", async () => {
    const r = busyAnswer(asked("//en/autobahn/a3"), "/[lang]/autobahn/[road]/[...rest]", 17);
    expect([r.status, r.headers.get("retry-after"), r.headers.get("cache-control")]).toEqual([503, "17", "no-store"]);
    const html = await r.text();
    expect(first(html, "html")?.attrs.lang).toBe("en");
    expect(first(html, 'meta[http-equiv="refresh"]')?.attrs.content).toMatch(/^17;url=/u);
    expect(text(first(html, "h1")!)).not.toBe("");
    // the page's own growing pause stays where it is the longer one
    expect(await busyAnswer(asked("/en/autobahn/a3?vf_wait=3"), "", 17).text()).toContain('content="40;url=');
    expect(first(await busyAnswer(asked("/xx/autobahn/a3"), "", 17).text(), "html")?.attrs.lang).toBe("de");
  });

  it("a crawler gets the bare 503, a script the same without a word", () => {
    for (const [r, route] of [[asked("/de/place/koeln", "Googlebot/2.1"), ""], [asked(`${CARD_RETRY_ROUTE}?road=A3`), ""], [asked("//fragment/motorway%2Dcard"), CARD_RETRY_ROUTE]] as const) {
      const a = busyAnswer(r, route, 17);
      expect([a.status, a.headers.get("retry-after"), a.body], r.url).toEqual([503, "17", null]);
    }
  });
});
