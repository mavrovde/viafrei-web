/** The API permits a key may have in flight, and the queue of the reads that wait for one (`limiter-queue.ts` decides whose turn it is). */
import { apiRequestNow } from "../../lib/api-problems.js";
import { processEnv, type Env } from "../../lib/process-env.js";
import { readSetting, SETTING_SPECS, SETTINGS } from "../../lib/settings.js";
import { type ApiLane, fits, isBehind, nextStart, type Permits, type Queued, type Queues } from "./limiter-queue.js";

/** The most API calls in flight at once by default: the site key's share of the API's admission (its tier cap). */
export const API_MAX_IN_FLIGHT = SETTING_SPECS.apiMaxInFlight.def;
/** The variable that sets another number of calls in flight (a positive integer); unset is `API_MAX_IN_FLIGHT`. */
export const API_MAX_IN_FLIGHT_ENV = SETTING_SPECS.apiMaxInFlight.env;
/**
 * How long a queued read that does not fit at the head of the queue (a bundle of several permits) lets the reads behind
 * it that fit start past it, before the permits are reserved for it (`createApiLimiter`). Prod 2026-12-16 11:11-11:41:
 * strictly first in, first out, a bundle of 8 of 16 permits at the head held back every read behind it (queue median
 * 72, in flight median 13 of 16, 10 684 refusals in 30 minutes) while the API ran at a mean concurrency of 3.2.
 */
export const LIMITER_WIDE_BYPASS_MS = SETTINGS.limiterWideBypassMs;
/**
 * The permits background reads may hold at once: the sitemaps' and the search's held lists, read with deadlines of
 * seconds. With all the permits theirs, a page's reads would wait behind them; with one, three stay for the pages.
 */
export const BACKGROUND_MAX_IN_FLIGHT = SETTINGS.backgroundMaxInFlight;

/** Gives a read's permits back, once; `answered`: whether the API answered it (a read without an answer says nothing of how long one takes). */
export type Release = (answered?: boolean) => void;

/**
 * The API permits one key may have in flight, shared by the caches that read with that key. A read takes the permits
 * the API's admission charges it (`permits`, default 1: the bundled cards take `PLACE_CARDS_BUNDLE_PERMITS`, the
 * API's `cards_inflight` share), so the site never asks more of the key than its share. `acquire` resolves with the
 * release of its permits, or null when the read could not start within `waitMs` (it is then failed, never started
 * late); a read with no wait left (`waitMs <= 0`, less than `LIMITER_MIN_START_MS` of its deadline) is refused at once,
 * even with permits free. A read asking more permits than its lane may ever hold is refused with a RangeError, never
 * queued to wait for ever (the site's setting is refused at boot first: `WEB_PLACE_CARDS_BUNDLE_PERMITS`).
 */
export type ApiLimiter = {
  /** `signal`: when it aborts, a read still queued leaves the queue and is answered null, as at its deadline. */
  readonly acquire: (lane: ApiLane, waitMs: number, permits?: number, signal?: AbortSignal) => Promise<Release | null>;
  /** `inFlight` and `background` count permits, `queued` reads. */
  readonly stats: () => { readonly max: number; readonly inFlight: number; readonly background: number; readonly queued: number };
  /** How long the oldest permit in flight has been held, ms; 0 with none (the refusal's diagnostic, `LIMITER_DIAGNOSTICS`). */
  readonly oldestHeldMs?: () => number;
};

/**
 * A limiter that also says how long a page's read asked now would wait for its permits: the permits the reads ahead of it
 * ask, at the time a read holds one, over the permits there are; and that time itself (`readMs`). `ownMs`: a page's own
 * read, which starts before every card, so only the pages' own reads are ahead of it. `cardsMs`: a card, behind both.
 * The background lists wait behind the pages, so neither their place in the queue nor their long reads count. A card the API
 * does not give in time holds its permits, but it keeps no page from being made: the pages' own reads start before every
 * card (their queue alone waits at the time all reads take, the late cards' too), and what waits with the cards is
 * reckoned at the time the cards take that the API answered, and not late. So a few hanging cards close no site (run of
 * 2026-12-28: one card bundle that hung made the next page a 503).
 */
type MeasuredLimiter = ApiLimiter & { readonly load: () => { readonly ownMs: number; readonly cardsMs: number; readonly readMs: number } };

type Grant = (release: Release | null) => void;
type Waiter = Queued & { readonly grant: Grant; timer: ReturnType<typeof setTimeout> | null };

/** A card read that takes longer is late (half of a page's time): the page stands without it and says so in the card's place. */
const cardLateMs = (): number => SETTINGS.pageBudgetMs / 2;

const mean = (ms: readonly number[]): number => (ms.length === 0 ? 0 : ms.reduce((a, b) => a + b, 0) / ms.length);

/** The permits taken: by lane, by the page each card read is charged to, and since when. */
function createPermits(max: number, backgroundMax: number, returned: () => void) {
  let inFlight = 0;
  let background = 0;
  // the card permits each page holds in flight
  const held = new Map<object, number>();
  // when each grant in flight started (its release removes it)
  const started = new Set<{ readonly at: number; readonly lane: ApiLane }>();
  // how long the page reads that ended of late held theirs
  let ended: { readonly at: number; readonly ms: number; readonly lane: ApiLane; readonly answered: boolean }[] = [];
  const endedLately = (now: number): typeof ended => (ended = ended.filter((r) => now - r.at < SETTINGS.limiterReadWindowMs));
  const heldBy = (owner: object): number => held.get(owner) ?? 0;
  const count = (lane: ApiLane, permits: number, owner: object): void => {
    inFlight += permits;
    if (lane === "background") background += permits;
    if (lane !== "card") return;
    const n = heldBy(owner) + permits;
    if (n > 0) held.set(owner, n);
    else held.delete(owner);
  };
  return {
    now: (): Permits => ({ max, backgroundMax, inFlight, background }),
    heldBy,
    /** Takes a read's permits; the returned release gives them back, once, and tells `returned`. */
    take: (lane: ApiLane, permits: number, owner: object): Release => {
      const grant = { at: performance.now(), lane };
      started.add(grant);
      count(lane, permits, owner);
      let done = false;
      return (answered = true) => {
        if (done) return;
        done = true;
        started.delete(grant);
        const now = performance.now();
        if (lane !== "background") endedLately(now).push({ at: now, ms: now - grant.at, lane, answered });
        count(lane, -permits, owner);
        returned();
      };
    },
    /**
     * A page read's time: the mean of those that ended lately, or of those in flight when they already take longer (an API
     * that stopped answering ends none). Of late only: a site that starts no page measures no new one, and would judge by
     * the slow ones of its worst minute. `every`: with all the cards; else without the late ones, those without an
     * answer (one that waited long for its permit is cut off soon after it, and looks short), and those in flight, which
     * nobody can tell from a late one yet.
     */
    readMs: (every: boolean): number => {
      const now = performance.now();
      const done = endedLately(now).filter((r) => every || r.lane === "first" || (r.answered && r.ms <= cardLateMs()));
      const ages = [...started].filter((g) => g.lane === "first" || (every && g.lane === "card")).map((g) => now - g.at);
      return Math.max(mean(done.map((r) => r.ms)), mean(ages));
    },
    oldestHeldMs: (): number => {
      let oldest = Number.POSITIVE_INFINITY;
      for (const g of started) oldest = Math.min(oldest, g.at);
      return oldest === Number.POSITIVE_INFINITY ? 0 : performance.now() - oldest;
    },
  };
}

/**
 * A limiter of `max` permits in flight. Queued reads start in lane order: the page's own first, then the cards, then
 * the background lists, which hold at most `BACKGROUND_MAX_IN_FLIGHT` permits (and never all `max`) at once; a card read
 * is charged to the page `ownerOf` names (the request the read runs for), and a wide read is passed for `wideBypassMs`.
 */
export function createApiLimiter(max: number, o: { readonly ownerOf?: () => object | undefined; readonly wideBypassMs?: number } = {}): MeasuredLimiter {
  if (!(Number.isInteger(max) && max > 0)) throw new Error("api limiter: the calls in flight must be a positive integer");
  const backgroundMax = Math.max(1, Math.min(BACKGROUND_MAX_IN_FLIGHT, max - 1));
  const ownerOf = o.ownerOf ?? apiRequestNow;
  const wideBypassMs = o.wideBypassMs ?? LIMITER_WIDE_BYPASS_MS;
  if (!(Number.isFinite(wideBypassMs) && wideBypassMs >= 0)) throw new Error("api limiter: the wide bypass must be a finite number of ms, 0 or more");
  // the one page every read outside a request is charged to
  const unscoped = {};
  const queues: Queues<Waiter> = { first: [], card: [], background: [] };
  // starts every queued read that may start now
  const pump = (): void => {
    for (;;) {
      const next = nextStart(queues, permits.now(), permits.heldBy, wideBypassMs, performance.now());
      if (next === undefined) return;
      const [w] = queues[next.lane].splice(next.i, 1);
      if (w!.timer !== null) clearTimeout(w!.timer);
      w!.grant(permits.take(next.lane, w!.permits, w!.owner));
    }
  };
  const permits = createPermits(max, backgroundMax, pump);

  /** Queues a read until a permit, its deadline (`waitMs`) or its `signal`; the last two answer null. */
  const queue = (lane: ApiLane, waitMs: number, n: number, owner: object, signal: AbortSignal | undefined): Promise<Release | null> =>
    new Promise((resolve) => {
      const q = queues[lane];
      // out of the queue without a permit; the reads it held back may fit now. Nothing for a read started meanwhile
      const leave = (): void => {
        const i = q.indexOf(w);
        if (i < 0) return;
        q.splice(i, 1);
        if (w.timer !== null) clearTimeout(w.timer);
        w.timer = null;
        w.grant(null);
        pump();
      };
      const w: Waiter = {
        permits: n,
        owner,
        queuedAt: performance.now(),
        grant: (release) => {
          signal?.removeEventListener("abort", leave);
          resolve(release);
        },
        timer: null,
      };
      // a queued read whose request is gone (its client closed) leaves the queue at once, as at its deadline
      signal?.addEventListener("abort", leave, { once: true });
      // at the deadline the read is failed only after the answers that arrived meanwhile are read: after a stall of the
      // event loop the timers run before the I/O, so without this turn a read is failed while the permits it waits for
      // are held by calls whose answers already sit in their sockets (`setImmediate` runs after the I/O of the turn)
      w.timer = setTimeout(() => {
        w.timer = null;
        setImmediate(leave);
      }, waitMs);
      q.push(w);
      // under the fair share a read just queued may be the lane's head (its page holds fewer card permits); a read that
      // fits may start past a head that does not, within that head's bypass time
      pump();
    });

  return {
    acquire: (lane, waitMs, n = 1, signal) => {
      const most = lane === "background" ? backgroundMax : max;
      if (!(Number.isInteger(n) && n >= 1 && n <= most)) {
        return Promise.reject(new RangeError(`api limiter: a ${lane} read of ${String(n)} permits, the lane holds at most ${String(most)}`));
      }
      if (!(waitMs > 0) || signal?.aborted === true) return Promise.resolve(null);
      const owner = ownerOf() ?? unscoped;
      if (fits(permits.now(), lane, n) && !isBehind(queues, lane)) return Promise.resolve(permits.take(lane, n, owner));
      return queue(lane, waitMs, n, owner, signal);
    },
    stats: () => {
      const { inFlight, background } = permits.now();
      return { max, inFlight, background, queued: queues.first.length + queues.card.length + queues.background.length };
    },
    oldestHeldMs: permits.oldestHeldMs,
    load: () => {
      const permitsOf = (q: readonly Waiter[]): number => q.reduce((n, w) => n + w.permits, 0);
      const readMs = permits.readMs(false);
      const own = permitsOf(queues.first);
      const ownMs = (own * permits.readMs(true)) / max;
      return { ownMs, cardsMs: Math.max(ownMs, ((own + permitsOf(queues.card)) * readMs) / max), readMs };
    },
  };
}

/** The calls in flight `env` sets (`API_MAX_IN_FLIGHT_ENV`, a setting), else the default; a value out of its range is refused. */
export function maxInFlightOf(env: Env): number {
  return readSetting("apiMaxInFlight", env);
}

let siteLimiter: MeasuredLimiter | null = null;
/** The one limiter of the site's key, for the life of the process: the site's, the search's and the sitemaps' caches. */
export function siteApiLimiter(env: Env = processEnv()): MeasuredLimiter {
  siteLimiter ??= createApiLimiter(maxInFlightOf(env));
  return siteLimiter;
}
