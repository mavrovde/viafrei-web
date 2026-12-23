/**
 * One page's time split (`page_timing`, WEB_PAGE_TIMING_LINE): how long at least one of its API reads was pending, and
 * how many it asked for. The reads of a page run side by side, so their durations are never summed: the wait is the wall
 * time during which any read was open, and the rest of the page's total is its own work (render and stream).
 *
 * The split rides the request's scope the middleware opens around the render (`apiRequestNow`, `lib/api-problems.ts`),
 * keyed by that scope's object, so a read outside any request (a background refresh) counts for no page.
 *
 * Since 2026-12-22 the line also says where the wait went, as aggregates over the page's reads (never a line per read):
 *  - `queueMs` / `queueMaxMs`: the wait for a permit of the site's limiter, summed over the reads and the longest one;
 *  - `callMs` / `callMaxMs`: an API call as this process sees it, from the request sent to the answer's head (status and
 *    headers) read: the API's own time, the network, and this process's turn to read the head. The API states no
 *    duration of its own on an answer, so its own share of a call is not known here;
 *  - `bodyMs` / `bodyMaxMs`: from the answer's head to its body read whole (this process's read and decompression);
 *  - `heldOverMs` / `heldOverMaxMs`: how long a permit was still held after the answer's head was read. The permit
 *    covers the API's call alone (`api/cache.ts` `read`), so this is 0 unless the read kept its permit through its body:
 *    the rollback (`WEB_API_PERMIT_AT_HEAD` 0), or a body one too many (`WEB_API_BODIES_OPEN_MAX`);
 *    A call that got no answer counts too, up to its end or, still open when the line is written, up to then: a page that
 *    spent its time on calls the API never answered says so (prod 2026-12-23: two such pages said 0 calls, 0 ms);
 *  - `calls`: the API calls made for the page; `joined`: the reads that waited on a call another read had started
 *    (theirs is that read's time, on its page's line, as a refusal is: `lib/api-problems.ts`);
 *  - `stages`: the longest run of reads each begun after an earlier one had ended, counted over the reads that waited
 *    (a held fresh copy is no stage): 1 when the page's reads all start together, 3 for a read, then one that needs its
 *    answer, then one that needs that one's;
 *  - `locationAsks`: how often a station's or a charging site's page asked `describeLocation` for its point because its own
 *    answer's `whereabouts` could not be used (`blocks/charging-page.ts` `whereaboutsReadOf`), a held copy's answer
 *    included: 0 on such a page is the read saved, and always 0 on every other page.
 */
import { apiRequestNow } from "./api-problems.js";

type Sum = { sum: number; max: number };
type Timing = { /** The API calls without an answer yet, each with when it was sent. */ readonly openCalls: Set<{ readonly since: number }>; pending: number; since: number; waitMs: number; reads: number; calls: number; joined: number; stages: number; endedStage: number; locationAsks: number; readonly queue: Sum; readonly call: Sum; readonly body: Sum; readonly heldOver: Sum };

const timings = new WeakMap<object, Timing>();

/**
 * One read's mark on its page's line. Calling it marks the read ended (once); its members say what the read did while
 * it was open. Every member is a no-op outside a request.
 */
export type ReadMark = (() => void) & {
  /** The read is not answered by a held fresh copy: it waits, on its own API call or (`joined`) on one already running. */
  readonly waits: (joined?: boolean) => void;
  /** How long it waited for a permit, ms (a refused wait too). */
  readonly queued: (ms: number) => void;
  /** An API call of it is sent: it counts from here, answered or not. */
  readonly calling: () => void;
  /** That call ended: from the request sent to the answer's head read, or to its end without one, ms. */
  readonly called: (ms: number) => void;
  /** From the answer's head to its body read whole, ms. */
  readonly bodyRead: (ms: number) => void;
  /** How long its permit was held after the answer's head was read, ms. */
  readonly heldOver: (ms: number) => void;
};

const nothing = (): void => undefined;
/** The mark of a read outside any request: it counts for no page. */
export const NO_MARK: ReadMark = Object.assign((): void => undefined, { waits: nothing, queued: nothing, calling: nothing, called: nothing, bodyRead: nothing, heldOver: nothing });

const add = (s: Sum, ms: number): void => {
  const v = Number.isFinite(ms) && ms > 0 ? ms : 0;
  s.sum += v;
  if (v > s.max) s.max = v;
};

/** The request's timing, begun at its first mark. */
function timingOf(req: object): Timing {
  let t = timings.get(req);
  if (t === undefined) {
    t = { openCalls: new Set(), pending: 0, since: 0, waitMs: 0, reads: 0, calls: 0, joined: 0, stages: 0, endedStage: 0, locationAsks: 0, queue: { sum: 0, max: 0 }, call: { sum: 0, max: 0 }, body: { sum: 0, max: 0 }, heldOver: { sum: 0, max: 0 } };
    timings.set(req, t);
  }
  return t;
}

/** Counts one `locationAsks` against the current request; nothing outside one. */
export function noteLocationAsked(): void {
  const req = apiRequestNow();
  if (req !== undefined) timingOf(req).locationAsks++;
}

/** A page that ended with a place's late block, by request: why (`lib/late-reload.ts`). */
const lates = new WeakMap<object, "late" | "refused" | "failed">();
/** The current request's page ended with the late block: its cards' reads were still running, were refused, or had failed. */
export function notePageLate(reason: "late" | "refused" | "failed"): void {
  const req = apiRequestNow();
  if (req !== undefined) lates.set(req, reason);
}
/** Why the request's page ended with the late block; undefined for a page with its cards (a complete page). */
export const pageLateOf = (req: object): "late" | "refused" | "failed" | undefined => lates.get(req);

/**
 * Whether a request is a browser's reload of the page: a reload, the late block's by script or a reader's own, carries
 * `Cache-Control: max-age=0` (a forced one `no-cache`); a navigation carries neither.
 */
export const isBrowserReload = (cacheControl: string | null): boolean => cacheControl !== null && /(?:^|,)\s*(?:max-age=0|no-cache)\s*(?:,|$)/iu.test(cacheControl);

/** Marks one API read of the current request begun; the returned mark, called, marks it ended (once). */
export function readBegins(clock: () => number = () => performance.now()): ReadMark {
  const req = apiRequestNow();
  if (req === undefined) return NO_MARK;
  const own = timingOf(req);
  if (own.pending === 0) own.since = clock();
  own.pending++;
  own.reads++;
  let ended = false;
  // the read's stage once it waits: one past the deepest stage of the page's reads that had ended by then
  let stage = 0;
  let call: { readonly since: number } | undefined;
  const end = (): void => {
    if (ended) return;
    ended = true;
    own.pending--;
    if (own.pending === 0) own.waitMs += clock() - own.since;
    if (stage > own.endedStage) own.endedStage = stage;
  };
  return Object.assign(end, {
    waits: (joined?: boolean): void => {
      if (ended || stage > 0) return;
      stage = own.endedStage + 1;
      if (stage > own.stages) own.stages = stage;
      if (joined === true) own.joined++;
    },
    queued: (ms: number): void => add(own.queue, ms),
    calling: (): void => {
      own.calls++;
      call = { since: clock() };
      own.openCalls.add(call);
    },
    called: (ms: number): void => {
      if (call !== undefined) own.openCalls.delete(call);
      add(own.call, ms);
    },
    bodyRead: (ms: number): void => add(own.body, ms),
    heldOver: (ms: number): void => add(own.heldOver, ms),
  });
}

/** A page's line fields (`page_timing`): whole ms. */
export type PageTiming = {
  readonly readWaitMs: number;
  readonly reads: number;
  readonly calls: number;
  readonly joined: number;
  readonly stages: number;
  readonly queueMs: number;
  readonly queueMaxMs: number;
  readonly callMs: number;
  readonly callMaxMs: number;
  readonly bodyMs: number;
  readonly bodyMaxMs: number;
  readonly heldOverMs: number;
  readonly heldOverMaxMs: number;
  readonly locationAsks: number;
};

/** The read wait (ms, a read still open counted up to now), the reads and where their wait went, of one request's scope object. */
export function pageTimingOf(req: object, clock: () => number = () => performance.now()): PageTiming {
  const t = timings.get(req);
  if (t === undefined) return { readWaitMs: 0, reads: 0, calls: 0, joined: 0, stages: 0, queueMs: 0, queueMaxMs: 0, callMs: 0, callMaxMs: 0, bodyMs: 0, bodyMaxMs: 0, heldOverMs: 0, heldOverMaxMs: 0, locationAsks: 0 };
  const open = t.pending > 0 ? clock() - t.since : 0;
  const call = { ...t.call };
  for (const c of t.openCalls) add(call, clock() - c.since);
  const r = Math.round;
  return {
    readWaitMs: r(t.waitMs + open),
    reads: t.reads,
    calls: t.calls,
    joined: t.joined,
    stages: t.stages,
    queueMs: r(t.queue.sum),
    queueMaxMs: r(t.queue.max),
    callMs: r(call.sum),
    callMaxMs: r(call.max),
    bodyMs: r(t.body.sum),
    bodyMaxMs: r(t.body.max),
    heldOverMs: r(t.heldOver.sum),
    heldOverMaxMs: r(t.heldOver.max),
    locationAsks: t.locationAsks,
  };
}
