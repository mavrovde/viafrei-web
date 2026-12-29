/**
 * "If the server is busy, it is busy" (owner 2026-12-28): the waits this process measures, the one judgement made of
 * them, and what is answered. Every clock here is a fake one: no test waits, and none depends on the machine's speed.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { first, text } from "@viafrei/design/testing";
import { createApiLimiter } from "../src/api/cache.js";
import { CARD_RETRY_ROUTE } from "../src/lib/motorway-retry-href.js";
import { type Busy, busyAnswer, createBusy, createLoopDelay, type Load, readsDatabase } from "../src/overload/busy.js";

const LIMITS = { pageMs: 1000, readsInTurn: 1, afterMs: 0, alertMs: 60_000, retryAfterMinS: 2, retryAfterMaxS: 30 };
const load = (o: Partial<Load> = {}): Load => ({ loopMs: 0, ownMs: 0, cardsMs: Math.max(o.ownMs ?? 0, o.cardsMs ?? 0), readMs: 50, ...o });
/** A judge on a clock of its own: `at(ms, load)` moves the clock there and asks. */
function judge() {
  let t = 0;
  const ask = createBusy({ limits: LIMITS, now: () => t });
  return (ms: number, l: Load): Busy | null => ((t = ms), ask(l));
}

describe("whether the server is busy", () => {
  it.each<[string, Partial<Load>, boolean]>([
    ["nothing waits", {}, false],
    ["the wait and a read fill a page's time to the last ms", { ownMs: 950 }, false],
    ["one ms more", { ownMs: 951 }, true],
    ["the event loop alone", { loopMs: 951 }, true],
    ["the two waits, each short, that are long together", { loopMs: 480, ownMs: 480 }, true],
    ["reads that take longer than a page has, with nothing that waits: slow is not busy", { readMs: 5000 }, false],
    ["such reads count for half a page's time", { ownMs: 500, readMs: 5000 }, false],
    ["and one ms of waiting more is too much", { ownMs: 501, readMs: 5000 }, true],
  ])("%s", (_, l, busy) => {
    expect(judge()(1, load(l)) !== null).toBe(busy);
  });

  it.each<[string, Partial<Load>, boolean]>([
    ["fills a page's time to the last ms", { loopMs: 100, ownMs: 200, readMs: 33 }, false],
    ["and one ms more in each read is too much", { loopMs: 101, ownMs: 200, readMs: 33 }, true],
    ["three slow reads, with nothing that waits: slow is not busy", { readMs: 5000 }, false],
    ["they count for half a page's time together", { ownMs: 166, readMs: 170 }, false],
    ["and the wait beside them for the other half", { ownMs: 167, readMs: 170 }, true],
  ])("a page's three reads wait one after the other: %s", (_, l, busy) => {
    expect(createBusy({ limits: { ...LIMITS, readsInTurn: 3 }, now: () => 1 })(load(l)) !== null).toBe(busy);
  });

  it("a queue of cards refuses a page only when not even one card would come in a page's time, and says that it was the cards", () => {
    const three = { ...LIMITS, readsInTurn: 3 };
    // three times this wait is more than a page has, but no page's own read waits it
    expect(createBusy({ limits: three, now: () => 1 })(load({ cardsMs: 950 }))).toBeNull();
    expect(createBusy({ limits: three, now: () => 1 })(load({ cardsMs: 951 }))).toEqual({ busyBy: "cards", expectedWaitMs: 951, retryAfterS: 2 });
    // a card's read counts for half a page's time at the most too
    expect(createBusy({ limits: three, now: () => 1 })(load({ cardsMs: 500, readMs: 5000 }))).toBeNull();
    expect(createBusy({ limits: three, now: () => 1 })(load({ cardsMs: 501, readMs: 5000 }))?.busyBy).toBe("cards");
    // both: the page itself is the worse of the two
    expect(createBusy({ limits: three, now: () => 1 })(load({ ownMs: 900, cardsMs: 951 }))?.busyBy).toBe("page");
  });

  it("stays closed while a card would wait half a page's time", () => {
    const at = judge();
    expect(at(1, load({ cardsMs: 2000 }))).not.toBeNull();
    expect(at(4000, load({ cardsMs: 500 }))).not.toBeNull();
    expect(at(4001, load({ cardsMs: 499 }))).toBeNull();
  });

  it("opens when what a page would wait is under half its time, every read of it counted", () => {
    let t = 0;
    const ask = createBusy({ limits: { ...LIMITS, readsInTurn: 3 }, now: () => t });
    expect(ask(load({ ownMs: 900 }))).toEqual({ busyBy: "page", expectedWaitMs: 900, retryAfterS: 2 });
    t = 100;
    expect(ask(load({ ownMs: 167 }))).not.toBeNull();
    t = 101;
    expect(ask(load({ ownMs: 166 }))).toBeNull();
  });

  it("refuses only once the wait has been too long for the whole time set, and one measurement that fits begins it anew", () => {
    let t = 0;
    const ask = createBusy({ limits: { ...LIMITS, afterMs: 500, alertMs: 1000 }, now: () => t });
    const at = (ms: number, ownMs: number): boolean => ((t = ms), ask(load({ ownMs })) !== null);
    expect([at(1000, 2000), at(1499, 2000), at(1500, 100), at(1501, 2000), at(2000, 2000)]).toEqual([false, false, false, false, false]);
    expect([at(2001, 2000), at(2002, 600), at(2003, 100)]).toEqual([true, true, false]);
  });

  it("a measurement of long ago says nothing of now: after a quiet time the wait has to last anew", () => {
    let t = 0;
    const ask = createBusy({ limits: { ...LIMITS, afterMs: 500, alertMs: 10_000 }, now: () => t });
    const at = (ms: number): boolean => ((t = ms), ask(load({ ownMs: 2000 })) !== null);
    expect([at(20_000), at(30_001), at(30_501)]).toEqual([false, false, true]);
    // it was busy, and nobody asked for longer than it stays alert
    expect([at(40_502), at(41_002)]).toEqual([false, true]);
    const seldom = createBusy({ limits: { ...LIMITS, afterMs: 500, alertMs: 10_000 }, now: () => t });
    t = 50_000;
    expect(seldom(load({ ownMs: 2000 }))).toBeNull();
    t = 60_000;
    expect(seldom(load({ ownMs: 2000 }))).not.toBeNull();
  });

  it("refuses at once for a time after it was busy, and waits again when that is over", () => {
    let t = 0;
    const ask = createBusy({ limits: { ...LIMITS, afterMs: 500, alertMs: 10_000 }, now: () => t });
    const at = (ms: number, ownMs: number): boolean => ((t = ms), ask(load({ ownMs })) !== null);
    expect([at(1000, 2000), at(1500, 2000), at(1600, 0), at(11_499, 2000)]).toEqual([false, true, false, true]);
    // the last refusal counts: alert until 21 499
    expect([at(11_600, 0), at(21_499, 2000), at(21_998, 2000), at(21_999, 2000)]).toEqual([false, false, false, true]);
  });

  it("opens at the first wait under half a page's time, not at one that would only just fit", () => {
    const at = judge();
    expect(at(0, load())).toBeNull();
    expect(at(1000, load({ ownMs: 2000 }))).not.toBeNull();
    // room for a page again, but only just: half a page's time is 500 ms
    expect(at(4000, load({ loopMs: 100, ownMs: 400 }))).not.toBeNull();
    // under half, however slow the reads
    expect(at(4001, load({ ownMs: 499, readMs: 5000 }))).toBeNull();
    // open again: a wait that is long but fits is no reason to close
    expect(at(4002, load({ ownMs: 900 }))).toBeNull();
  });

  it("is open to the first who asks after a quiet time: nothing was measured in between, and nothing waits now", () => {
    const at = judge();
    at(0, load({ ownMs: 5000 }));
    expect(at(60_000, load())).toBeNull();
  });

  it("says the expected wait, and when to come back: the queue's time, within the two bounds", () => {
    const at = judge();
    expect(at(0, load({ loopMs: 100.4, ownMs: 3900 }))).toEqual({ busyBy: "page", expectedWaitMs: 4000, retryAfterS: 5 });
    expect(at(1, load({ ownMs: 90_000 }))).toEqual({ busyBy: "page", expectedWaitMs: 90_000, retryAfterS: 30 });
    // nobody is told less than the lower bound
    expect(at(2, load({ ownMs: 600 }))).toEqual({ busyBy: "page", expectedWaitMs: 600, retryAfterS: 2 });
  });

  it("only a page's own reads close at once after it was busy: a card's wait has to last each time", () => {
    let t = 0;
    const ask = createBusy({ limits: { ...LIMITS, afterMs: 500, alertMs: 10_000 }, now: () => t });
    const at = (ms: number, l: Partial<Load>): Busy["busyBy"] | null => ((t = ms), ask(load(l))?.busyBy ?? null);
    expect([at(1000, { cardsMs: 2000 }), at(1500, { cardsMs: 2000 }), at(1600, {})]).toEqual([null, "cards", null]);
    expect([at(1700, { cardsMs: 2000 }), at(2199, { cardsMs: 2000 }), at(2200, { cardsMs: 2000 })]).toEqual([null, null, "cards"]);
    // closed for the cards alone is no reason to close at once for a page's own reads
    expect([at(2300, {}), at(2400, { ownMs: 2000 }), at(2900, { ownMs: 2000 })]).toEqual([null, null, "page"]);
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
    expect(createApiLimiter(4).load()).toEqual({ ownMs: 0, cardsMs: 0, readMs: 0 });
  });

  it("is the permits asked by the reads that wait, at the time a read takes, over the permits there are", async () => {
    const l = createApiLimiter(4);
    reads(l, 4, 100);
    await vi.advanceTimersByTimeAsync(100);
    expect(l.load()).toEqual({ ownMs: 0, cardsMs: 0, readMs: 100 });
    reads(l, 4, 100);
    reads(l, 6, 100);
    reads(l, 1, 100, "first", 2);
    await vi.advanceTimersByTimeAsync(0);
    expect(l.load()).toEqual({ ownMs: 50, cardsMs: 200, readMs: 100 });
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
      expect(l.load()).toEqual({ ownMs: 0, cardsMs: 0, readMs: 100 });
    }
  });

  it("an API that stopped answering ends no read: those in flight tell the time", async () => {
    const l = createApiLimiter(4);
    reads(l, 4, 20);
    await vi.advanceTimersByTimeAsync(20);
    reads(l, 6, 60_000, "first");
    await vi.advanceTimersByTimeAsync(3000);
    expect(l.load()).toEqual({ ownMs: 1500, cardsMs: 1500, readMs: 3000 });
  });

  it("a page's own read waits behind the pages' own reads alone, a card behind those and every card", async () => {
    const l = createApiLimiter(4);
    reads(l, 4, 100);
    await vi.advanceTimersByTimeAsync(100);
    reads(l, 44, 100);
    await vi.advanceTimersByTimeAsync(0);
    expect(l.load()).toEqual({ ownMs: 0, cardsMs: 1000, readMs: 100 });
    reads(l, 4, 100, "first");
    await vi.advanceTimersByTimeAsync(0);
    expect(l.load()).toEqual({ ownMs: 100, cardsMs: 1100, readMs: 100 });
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
    expect(l.load()).toEqual({ ownMs: 0, cardsMs: 10, readMs: 20 });
    await vi.advanceTimersByTimeAsync(1000);
    expect(l.load()).toEqual({ ownMs: 0, cardsMs: 0, readMs: 20 });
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
    expect(l.load()).toEqual({ ownMs: 6000, cardsMs: 6000, readMs: 0 });
  });

  it("late cards that have ended still tell how long the pages' own reads wait", async () => {
    const l = createApiLimiter(4);
    reads(l, 4, 3000);
    await vi.advanceTimersByTimeAsync(3000);
    reads(l, 4, 100);
    reads(l, 2, 20, "first");
    await vi.advanceTimersByTimeAsync(0);
    expect(l.load()).toEqual({ ownMs: 1500, cardsMs: 1500, readMs: 0 });
  });

  it("a background list is no page's read, neither a short one that ended nor a long one in flight", async () => {
    const l = createApiLimiter(4);
    reads(l, 1, 500, "background");
    await vi.advanceTimersByTimeAsync(500);
    expect(l.load()).toEqual({ ownMs: 0, cardsMs: 0, readMs: 0 });
    reads(l, 1, 60_000, "background");
    await vi.advanceTimersByTimeAsync(4000);
    reads(l, 3, 60_000);
    await vi.advanceTimersByTimeAsync(100);
    reads(l, 2, 20, "first");
    await vi.advanceTimersByTimeAsync(0);
    // two at the three cards' 100 ms over four permits
    expect(l.load()).toEqual({ ownMs: 50, cardsMs: 50, readMs: 0 });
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
    const busy = (): boolean => ask({ loopMs: 0, ...l.load() }) !== null;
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
    // the four got their permits a second later: no wait since then
    expect(closed).not.toContain(true);
  });

  it("a burst: pages are refused while the queue is long, whoever asks, and made again once it is short; none waits past its time", async () => {
    const l = createApiLimiter(4);
    const ask = createBusy({ limits: LIMITS, now: () => Date.now() });
    const worst: number[] = [];
    const made: boolean[] = [];
    // a page is four reads of 50 ms: 20 pages a second are the most four permits can make
    const page = (): void => {
      const ok = ask({ loopMs: 0, ...l.load() }) === null;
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
