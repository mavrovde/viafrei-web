/** The running reads of a cache: one per key, shared by its callers, dropped when the last of them gives it up. */
import type { CachedAnswer } from "./types.js";

type Answer = CachedAnswer<unknown>;
/**
 * A running read of a key: whether it is an ahead refresh (a visitor never waits on one while a fresh copy is held);
 * `endsAt`, when its whole deadline ends (a verified crawler's can be past a person's, `crawlerWaitMs`).
 */
type Flight = { readonly ahead: boolean; readonly endsAt: number; readonly crawler: boolean; /** its place among the running reads */ readonly slot: string };
/** `stop` drops it; `waiting`: the callers that may still give it up; `kept`: whether a caller that never gives up waits on it. */
type Running = Flight & { readonly p: Promise<Answer>; readonly stop: AbortController; waiting: number; kept: boolean };

type Flights = {
  /** The read running for a slot. */
  readonly of: (slot: string) => Running | undefined;
  /** Starts a slot's read; `read` is given the signal that drops it. */
  readonly start: (f: Flight, read: (stop: AbortSignal) => Promise<Answer>) => Running;
  /**
   * One caller's wait on a running read: with no `signal` the read is kept for it; with one, the caller is answered as a
   * missed read (`missed`) when it aborts, and the read is dropped once no caller is left waiting on it.
   */
  readonly wait: (f: Running, signal: AbortSignal | undefined, missed: () => Answer) => Promise<Answer>;
};

export function createFlights(): Flights {
  const running = new Map<string, Running>();
  // a dropped read left the map already; when it settles it must not remove the read that took its place
  const land = (f: Running): void => {
    if (running.get(f.slot) === f) running.delete(f.slot);
  };
  return {
    of: (slot) => running.get(slot),
    start: (f, read) => {
      const stop = new AbortController();
      const p = read(stop.signal).finally(() => land(own));
      const own: Running = { ...f, p, stop, waiting: 0, kept: false };
      running.set(f.slot, own);
      return own;
    },
    wait: async (f, signal, missed) => {
      if (signal === undefined) {
        f.kept = true;
        return f.p;
      }
      f.waiting++;
      let leave: (() => void) | undefined;
      const given = new Promise<Answer>((resolve) => {
        leave = (): void => {
          f.waiting--;
          // dropped: no caller is left on it, so the next caller of the key starts a read of its own, never joins this one
          if (!f.kept && f.waiting === 0) {
            f.stop.abort();
            land(f);
          }
          resolve(missed());
        };
        if (signal.aborted) leave();
        else signal.addEventListener("abort", leave, { once: true });
      });
      try {
        return await Promise.race([f.p, given]);
      } finally {
        if (leave !== undefined) signal.removeEventListener("abort", leave);
      }
    },
  };
}
