/**
 * One page's time split (`page_timing`, WEB_PAGE_TIMING_LINE): how long at least one of its API reads was pending, and
 * how many it asked for. The reads of a page run side by side, so their durations are never summed: the wait is the wall
 * time during which any read was open, and the rest of the page's total is its own work (render and stream).
 *
 * The split rides the request's scope the middleware opens around the render (`apiRequestNow`, `lib/api-problems.ts`),
 * keyed by that scope's object, so a read outside any request (a background refresh) counts for no page.
 */
import { apiRequestNow } from "./api-problems.js";

type Timing = { pending: number; since: number; waitMs: number; reads: number };

const timings = new WeakMap<object, Timing>();

/** Marks one API read of the current request begun; the returned function marks it ended (called once). */
export function readBegins(clock: () => number = () => performance.now()): () => void {
  const req = apiRequestNow();
  if (req === undefined) return () => undefined;
  let t = timings.get(req);
  if (t === undefined) {
    t = { pending: 0, since: 0, waitMs: 0, reads: 0 };
    timings.set(req, t);
  }
  const own = t;
  if (own.pending === 0) own.since = clock();
  own.pending++;
  own.reads++;
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    own.pending--;
    if (own.pending === 0) own.waitMs += clock() - own.since;
  };
}

/** The read wait (ms, a read still open counted up to now) and the reads of one request's scope object. */
export function pageTimingOf(req: object, clock: () => number = () => performance.now()): { readonly readWaitMs: number; readonly reads: number } {
  const t = timings.get(req);
  if (t === undefined) return { readWaitMs: 0, reads: 0 };
  const open = t.pending > 0 ? clock() - t.since : 0;
  return { readWaitMs: Math.round(t.waitMs + open), reads: t.reads };
}
