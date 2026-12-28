/**
 * How many pages a site makes under a lasting overload, with the real permits (`createApiLimiter`) and the real judge
 * (`createBusy`) at their defaults, on a clock of the test's own: a gate that closed too long would leave the permits
 * idle, one that closed too late would start pages that nobody gets. Review of 2026-12-28: 5 s of calm made a fifth
 * fewer pages than no gate at all at 1.3 times the load. A page is made when its five reads have ended within its time.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApiLimiter } from "../src/api/cache.js";
import { SETTINGS } from "../src/lib/settings.js";
import { createBusy } from "../src/overload/busy.js";

const PERMITS = 15;
const READS = 5;
const SECONDS = 30;
/** The most pages the permits can make in that time. */
const roomFor = (readMs: number): number => (PERMITS * SECONDS * 1000) / (READS * readMs);

/** The pages made of those asked at `load` times what there is room for; `steps`: how many reads each step of a page has, one step after the other. */
async function pagesMade(gated: boolean, load: number, readMs: number, steps: readonly number[]): Promise<number> {
  let page: object = {};
  const limiter = createApiLimiter(PERMITS, { ownerOf: () => page });
  const ask = createBusy({ now: () => Date.now() });
  let made = 0;
  const start = async (): Promise<void> => {
    const { waitMs, readMs: took } = limiter.load();
    if (ask({ loopMs: 0, queueMs: waitMs, apiMs: 0, readMs: took }) !== null && gated) return;
    const me = {};
    const endsAt = Date.now() + SETTINGS.pageBudgetMs;
    const read = async (_: unknown, step: number): Promise<boolean> => {
      page = me;
      const release = await limiter.acquire(step === 0 ? "first" : "card", endsAt - Date.now());
      if (release === null) return false;
      await new Promise((done) => setTimeout(done, readMs));
      release();
      return Date.now() <= endsAt;
    };
    for (const [step, n] of steps.entries()) if ((await Promise.all(Array.from({ length: n }, () => read(null, step)))).includes(false)) return;
    made++;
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
  return made;
}

describe("the pages made while more are asked than there is room for", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const ALL_AT_ONCE = [5];
  // one step more than `WEB_BUSY_READS_IN_TURN` counts (the setting says why): some pages are started that end too late
  const IN_TURN = [1, 2, 2];
  it.each<[string, readonly number[], number, number, number]>([
    ["a mild overload", ALL_AT_ONCE, 1.3, 100, 0.85],
    ["a strong one", ALL_AT_ONCE, 2, 100, 0.85],
    ["a mild one, slow reads", ALL_AT_ONCE, 1.3, 400, 0.8],
    ["a strong one, slow reads", ALL_AT_ONCE, 2, 400, 0.8],
    ["a mild overload, the reads in three steps", IN_TURN, 1.3, 100, 0.7],
    ["a strong one, the reads in three steps", IN_TURN, 2, 100, 0.7],
  ])("%s: most of what there is room for, and never fewer than without the gate", async (_, steps, load, readMs, share) => {
    const made = await pagesMade(true, load, readMs, steps);
    expect(made / roomFor(readMs)).toBeGreaterThan(share);
    expect(made).toBeGreaterThanOrEqual(await pagesMade(false, load, readMs, steps));
  }, 30_000);

  it("where there is room nearly every page is made", async () => {
    for (const steps of [ALL_AT_ONCE, IN_TURN]) expect(await pagesMade(true, 0.8, 100, steps)).toBeGreaterThan(0.98 * (await pagesMade(false, 0.8, 100, steps)));
  }, 30_000);
});
