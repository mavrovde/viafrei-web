/**
 * The site's own cache of viafrei-api reads (viafrei-web#52; the owner's decision 12 in #55). It sits in addition
 * to the API's ETags and cache headers and to the edge. The heap budget and the staleness rules the digest held
 * live here now.
 *
 * - **Fresh** (younger than its rule's `freshMs`): served from the heap with no API call.
 * - **Expired**: revalidated with `If-None-Match`. A 304 keeps the copy and restarts its clock; a 200 replaces it.
 * - **The API fails or misses its deadline** (a network error, a 5xx, a 408 or a 429): the last good copy is
 *   served as `stale` with its age, as long as it is no older than the rule's `maxStaleMs`. Past that, and with
 *   no copy at all, the answer is `error`, and the card shows its error state.
 * - **A definitive 4xx** (any other than 408 and 429): the copy is dropped, never served stale. A 404
 *   answers `not-found`, and so does a 410 whose body is the API's own problem `gone` (with `gone` beside it: the
 *   address names no page any more); every other 4xx, a 410 of anybody else's among them, answers `error`. Neither is kept: the next ask reads the API again, so a station open again is a page at once.
 * - **Heap budget** (viafrei-web#116): `HEAP_SHARES.api` of the process's old space (`lib/heap-budget.ts`), never
 *   above `DEFAULT_BUDGET_BYTES`; an explicit `budgetBytes` may only lower it. On the production flags (a 96 MiB old
 *   space) that is 15.36 MiB. `stats()` is logged once when a named cache is made (info) and, at warn, when entries
 *   are evicted at the budget (at most one line a minute, counting the evictions since the last), so a later heap
 *   failure can be read from the logs. Each entry is counted as the heap it holds. That is its serialised size times
 *   `HEAP_FACTOR`, plus its key and `ENTRY_OVERHEAD_BYTES`. The factor is measured on fixture-shaped envelopes
 *   (`test/api-cache.test.ts`, AC2). At the budget the least recently used entries are evicted first, so the
 *   cache never grows past it. An entry larger than the whole budget is served but not kept.
 * - **Route quota and stale shelf** (2026-12-16 final round): one route's entries hold at most `ROUTE_QUOTA_PERCENT` of
 *   the budget, its own oldest evicted first, so a large route cannot evict the others' reads; the evicted copy of a
 *   `keepStale` route stays on a shelf of `STALE_SHELF_BYTES` beside the budget until its stale time ends, and is taken
 *   back by the next read of its key. Both off by default (100 %, 0 bytes).
 * - **Keys**: the exact request URL, and nothing else. A read whose answer depends on the language carries the API's
 *   `lang` in its URL (`apiLang`), so a German copy never answers a request that asks `lang=en`; a read without `lang`
 *   has a body in no language, the same for every page. So the 21 site languages that ask `lang=en` share one read,
 *   where each language was a key, and a read, of its own. An omitted parameter and a `0` are different URLs, so
 *   different keys. The stored envelope is the API's own, so a `null`
 *   stays `null` and a `0` stays `0`.
 * - **Per-visitor reads** are fetched every time, never stored and never served from the heap. A read is per
 *   visitor when it passes `visitor: true` (a position the visitor gave), carries `accept_terms` (either value: the
 *   consent-gated occupancy), or reads a path in `NEVER_CACHED`.
 * - **An essential read** (`essential: true`: the one read a page cannot stand without, a charging site's own) that
 *   the API refuses with a 429 while no copy is held is asked again, `ESSENTIAL_RETRIES` times at most, after
 *   `ESSENTIAL_RETRY_PAUSE_MS` times the attempt, all attempts and pauses within the caller's one deadline: the API's admission refuses a burst, not the read, so the page is a
 *   moment slower rather than a 503. Every other outcome is answered at once, as for any read.
 * - **At most `maxInFlight` API permits at once** (a read holds 1, a bundled card read `PLACE_CARDS_BUNDLE_PERMITS`; default `API_MAX_IN_FLIGHT`, 4: the site key's share of the API's
 *   admission), across every cache that is handed the same `limiter` (`siteApiLimiter`: the site's, the search's and
 *   the sitemaps' caches, one key). The rest wait in three lanes, each read under its own deadline: a read marked
 *   `first` or `essential` (the page's own: a charging site's, a place's lookup and whereabouts) starts before any card
 *   read, and a card read before a `background` cache's (the sitemaps' and the search's held lists; a verified crawler's read of one is its page's own, `storedLane`), which hold at most
 *   `BACKGROUND_MAX_IN_FLIGHT` permits at once. A read, queued or not, that cannot start with `LIMITER_MIN_START_MS` of its deadline left fails at once, as any failed
 *   read does: its stale copy, else its card's error; the page still answers. A held fresh copy never queues.
 * - **A permit covers the API's call alone** (2026-12-22): it is held from the request sent to the answer's head
 *   (status and headers) read, and goes back before the body is read, decompressed, parsed, trimmed and measured, which
 *   is this process's work on its one event loop, not the API's. The page's line says what each part took
 *   (`lib/page-timing.ts`: the permit wait, the call, the body's read, and the permit held past the head, 0). The
 *   bodies read so are bounded across the process (`WEB_API_BODIES_OPEN_MAX`: one more keeps its permit until it is
 *   read).
 * - **A verified crawler's read** (the request's class `search`, `lib/agent-class.ts`) waits for its permit through what is
 *   left of ITS page budget (#1310: the caller's `timeoutMs`, `withinBudget`), not through the cache's `maxTimeoutMs`:
 *   behind a full limiter its page was otherwise a 503 with nothing held (`lib/degraded.ts`). The API call itself, once
 *   started, still gets at most `maxTimeoutMs`, the API's own hard deadline (`crawlerWaitMs`). Everyone else's read is as
 *   before: its wait and its call within `min(timeoutMs, maxTimeoutMs)`.
 *   A call of the crawler's page's OWN read (`first` or `essential`) that ends unanswered (that deadline passed, or the
 *   connection failed) while no held copy can answer is asked again inside what is left of the budget, at most
 *   `CRAWLER_READ_RETRIES` times, each ask one `crawler_read_again` line: one missed call no longer decides a page
 *   that has six seconds left (prod 2026-12-22, ten exit pages refused to verified crawlers).
 *   The accepted trade-off (2026-12-13): a crawler's queued read holds its first-in-first-out place in its lane for up
 *   to its whole budget, and a person's read gets no priority over it. The site's mixed probe (verified crawlers and
 *   persons together, 80 in flight, 2 000 pages each) measured it: persons 0 503s before and after, degraded person
 *   pages 312 → 31, a person's station page p95 5.65 s → 4.35 s; crawlers 324 503s → 0, at a crawler station page p95
 *   of 12.2 s. A crawler whose client is gone leaves the queue at once: the request's signal (`currentRequestSignal`,
 *   the adapter aborts it when the socket closes) is handed to the limiter with the crawler's read.
 *   A crawler that joins a shorter read of the same key (a person's) which misses does not take that miss as its own:
 *   with budget left it reads the key itself, once, within what is left.
 * - **Retry-After**: an essential read's next attempt waits at least the refusal's `Retry-After`; when that is longer
 *   than what is left of the deadline, the read fails at once instead of waiting to fail.
 * - **Each 429 and 503** is counted on the request's page line by the API's problem type (`lib/api-problems.ts`).
 * - **Trimmed answers** (`trim`, the site cache's `trimSiteAnswer`): what is kept, and handed to the renderer, is the
 *   answer less the parts no renderer of the site reads, so the budget holds more of what pages re-read.
 * - **Concurrent reads of one key** share one API call, and with it the FIRST caller's deadline. A later caller
 *   with a shorter `timeoutMs` waits as long as the first one does, never longer than `API_MAX_TIMEOUT_MS` (a cache's own `maxTimeoutMs`);
 *   one whose own deadline ends before a verified crawler's longer wait does waits only its own, then is answered as a
 *   failed read: the copy held within the rule's stale time, else an error.
 *
 * Server side only, like `client.ts`, whose URL and header rules it reuses. The page's own response headers are
 * not set here. The page reads `ageMs` and keeps the headers the edge reads today, so this cache never hands the
 * edge a page it believes is newer than it is.
 */
import { API_MAX_TIMEOUT_MS, apiHeaders, readDeadline, apiUrlOf, type ApiEnvelope, type ApiFetch, type ApiGetPath, type ApiResponse, type ApiLang, type ApiParams } from "./client.js";
import { getHeapStatistics } from "node:v8";
import { HEAP_LIMIT_BYTES, HEAP_SHARES, OLD_SPACE_BYTES, checkShelfHeadroom, heapShareBytes } from "../lib/heap-budget.js";
import { logLine } from "../lib/log.js";
import { currentAgentClass, currentRequestSignal, type AgentClass } from "../lib/agent-class.js";
import { apiRequestNow, LIMITER_COLD, LIMITER_PROBLEM, LIMITER_STALE, noteApiMost, noteApiProblem, problemNameOf, problemTypeOf } from "../lib/api-problems.js";
import { readSetting, SETTING_SPECS, SETTINGS } from "../lib/settings.js";
import { answeredCards } from "./place-cards.js";
import { readBegins, type ReadMark } from "../lib/page-timing.js";
import { processEnv, type Env } from "../lib/process-env.js";

/** How long a copy is served without asking (`freshMs`), and how old the last good copy may be when the API fails. */
export type CacheRule = {
  readonly freshMs: number;
  readonly maxStaleMs: number;
  /** The rule is for the reads whose parameters it names alone (one kind of a path); every other read of the path keeps the default. */
  readonly only?: Readonly<Record<string, string>>;
  /**
   * The answer's own Cache-Control is honoured (the bundled card read's, whose max-age is the shortest of its cards',
   * a short one while a card failed): a copy is fresh for its max-age when that is shorter than `freshMs`, and a
   * no-store answer is handed on but not kept. With `partsOf`, a no-store answer that has a part (a card that
   * answered 200) is kept all the same, for `freshMs`: the API says no-store for the whole bundle when one card is
   * unversioned (an empty answer credits no source, so it carries no ETag), and each card's single read is kept for
   * `freshMs` whatever it says, so the bundle never asks more often than its cards' single reads did. A no-store answer
   * with no part (every card failed) is not kept.
   */
  readonly honourCacheControl?: boolean;
  /**
   * With `honourCacheControl`, the fresh time of an answer that names no max-age of its own (a no-store bundle kept for
   * a part that answered): `freshMs` is then only the ceiling of an answer's own max-age. Absent: `freshMs`.
   */
  readonly bareFreshMs?: number;
  /**
   * The parts of an answer that answered (the bundled read's cards with status 200), by name. With it, the cache keeps
   * each part's last good answer beside the copy (`parts`): a part the newest answer failed is answered by the one an
   * earlier answer gave, with that answer's age. A held part never refreshes: it keeps the time of the answer it came
   * from, a revalidation (304) or a newer copy does not restart it, so it ages out at `maxStaleMs` and is dropped.
   */
  readonly partsOf?: (envelope: ApiEnvelope<unknown>) => Readonly<Record<string, unknown>>;
  /**
   * Held only as long as the answer itself says, counted from its generation (`ANSWER_HELD`): its max-age minus its
   * Age header (the time it has already spent in a cache between the API and the site), never a time of the site's
   * own on top. An answer that says no-store, names no max-age, or whose Age has reached its max-age is handed on and
   * not kept, and it ends any copy held before it (the newest replaces the old, never the other way round). A held
   * copy past its time is never served: no stale copy (`freshMs` and `maxStaleMs` are 0), a failed ask is an error.
   */
  readonly holdByAnswer?: true;
  /**
   * An evicted copy (the heap budget or the route's quota) is kept on the cache's stale shelf (`STALE_SHELF_BYTES`,
   * its own bytes beside the budget) until its stale time ends: the next read of the key asks again with its ETag, and
   * a read that fails answers it as stale, as if it had never been evicted. With a shelf of 0 bytes it has no effect.
   */
  readonly keepStale?: true;
};
/** A part's last good answer (`CacheRule.partsOf`) and its age. */
type HeldPart = { readonly value: unknown; readonly ageMs: number };

/** An answer's Cache-Control as the cache honours it: no-store, else its max-age in ms when it names one. */
export function cacheControlOf(v: string | null): { readonly noStore: boolean; readonly maxAgeMs?: number } {
  const parts = (v ?? "").toLowerCase().split(",").map((x) => x.trim());
  if (parts.includes("no-store")) return { noStore: true };
  const m = parts.map((x) => /^max-age=(\d+)$/u.exec(x)).find((x) => x !== null);
  return m === undefined || m === null ? { noStore: false } : { noStore: false, maxAgeMs: Number(m[1]) * 1000 };
}
/**
 * The time an answer of a `holdByAnswer` path may be held, ms, from its Cache-Control and Age headers: max-age minus
 * Age; null (not kept) for no-store, no max-age, or an Age at or past the max-age. An Age that is no whole number of
 * seconds is read as unknown, so as at the max-age: not kept.
 */
export function answerHoldMs(cacheControl: string | null, age: string | null): number | null {
  const c = cacheControlOf(cacheControl);
  if (c.noStore || c.maxAgeMs === undefined) return null;
  const a = age === null ? 0 : /^\d+$/u.test(age.trim()) ? Number(age.trim()) * 1000 : c.maxAgeMs;
  const hold = c.maxAgeMs - a;
  return hold > 0 ? hold : null;
}
/** A path whose answers are never kept: per visitor, or consent-gated. */
type CachePolicy = CacheRule | "never";

export const DEFAULT_RULE: CacheRule = { freshMs: SETTINGS.apiDefaultFreshMs, maxStaleMs: SETTINGS.apiDefaultMaxStaleMs };
/** How often an essential read refused with a 429 is asked again, and the pause before attempt n (n times this). */
export const ESSENTIAL_RETRIES = SETTINGS.essentialRetries;
export const ESSENTIAL_RETRY_PAUSE_MS = SETTINGS.essentialRetryPauseMs;
/** The least time an essential read's next attempt is given: with less left of the caller's deadline, none is made. */
export const ESSENTIAL_MIN_ATTEMPT_MS = SETTINGS.essentialMinAttemptMs;
/**
 * How often a verified crawler's own read that got no answer from the API is asked again inside its page budget
 * (`WEB_CRAWLER_READ_RETRIES`; 0: never).
 */
export const CRAWLER_READ_RETRIES = SETTINGS.crawlerReadRetries;
/** The most API calls in flight at once by default: the site key's share of the API's admission (its tier cap). */
export const API_MAX_IN_FLIGHT = SETTING_SPECS.apiMaxInFlight.def;
/** The variable that sets another number of calls in flight (a positive integer); unset is `API_MAX_IN_FLIGHT`. */
export const API_MAX_IN_FLIGHT_ENV = SETTING_SPECS.apiMaxInFlight.env;
/**
 * A read with less than this left of its deadline is not started: it fails at once. 200 ms is the site key's measured
 * answer time once admission is out of the way: storage took 89 ms at the median and 184 ms at p90 on the API's
 * request log of the 2026-12-07 charging switch (29 109 answers of 200; `durationMs` less `admissionWaitMs`), so a
 * read started with this left answers in time about nine times in ten, and a permit is not spent on one that cannot.
 */
export const LIMITER_MIN_START_MS = SETTINGS.limiterMinStartMs;
/**
 * How long a queued read that does not fit at the head of the queue (a bundle of several permits) lets the reads behind
 * it that fit start past it, before the permits are reserved for it (`createApiLimiter`). Prod 2026-12-16 11:11-11:41:
 * strictly first in, first out, a bundle of 8 of 16 permits at the head held back every read behind it (queue median
 * 72, in flight median 13 of 16, 10 684 refusals in 30 minutes) while the API ran at a mean concurrency of 3.2.
 */
export const LIMITER_WIDE_BYPASS_MS = SETTINGS.limiterWideBypassMs;
/** A grant delayed past the queued wait (a stalled event loop) with this or less left is refused unstarted. */
export const LIMITER_LATE_START_MS = SETTINGS.limiterLateStartMs;
/**
 * The permits background reads may hold at once: the sitemaps' and the search's held lists, read with deadlines of
 * seconds. With all the permits theirs, a page's reads would wait behind them; with one, three stay for the pages.
 */
export const BACKGROUND_MAX_IN_FLIGHT = SETTINGS.backgroundMaxInFlight;

/** Who a read is for: the page's own (`first`), a card of a page (`card`), or a held list no visitor waits on (`background`). */
export type ApiLane = "first" | "card" | "background";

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
  readonly acquire: (lane: ApiLane, waitMs: number, permits?: number, signal?: AbortSignal) => Promise<(() => void) | null>;
  /** `inFlight` and `background` count permits, `queued` reads. */
  readonly stats: () => { readonly max: number; readonly inFlight: number; readonly background: number; readonly queued: number };
  /** How long the oldest permit in flight has been held, ms; 0 with none (the refusal's diagnostic, `LIMITER_DIAGNOSTICS`). */
  readonly oldestHeldMs?: () => number;
};

/** The lanes in the order their queued reads start. */
const LANES: readonly ApiLane[] = ["first", "card", "background"];

/**
 * A limiter of `max` permits in flight. Queued reads start in lane order: the page's own first, then the cards, then
 * the background lists, which hold at most `BACKGROUND_MAX_IN_FLIGHT` permits (and never all `max`) at once.
 *
 * Fairness: first in, first out within a lane. The read at the head of the first lane with a queue starts when its
 * permits are free. A head that does not fit (a read of several permits, the bundled cards') lets the reads behind it
 * that fit in the permits free start past it, in lane order and then queue order, for `wideBypassMs` from its queueing
 * (`WEB_LIMITER_WIDE_BYPASS_MS`); past that, no read behind it, in its lane or a later one, starts before it does, so
 * the permits coming back are reserved for it, and so for every queued read that does not fit and has waited that
 * long, the head or not: such a read waits its bypass time plus the time the reads in flight take to answer, besides
 * what lane order and the card lane's fair share put ahead of it (an earlier lane's reads, the head a page holding
 * fewer card permits gets), never an endless stream of one-permit reads filling around it, and the permits it cannot
 * use yet are not left idle meanwhile. 0 is strictly first in, first out (the rollback). A read of an earlier lane still
 * goes ahead of it (lane order), as it always did; every wait ends at the read's deadline. Permits equal to `max` are
 * valid but slow: such a read starts only on an idle limiter and holds back the card and background lanes behind it,
 * so `max` should be at least twice the bundle's permits (`WEB_PLACE_CARDS_BUNDLE_PERMITS`; the deploy's pairing rule).
 *
 * The card lane's fair share: the lane's head is chosen again
 * at every start and every queued card read, as the queued card read of the page holding the fewest card permits in
 * flight, the earliest of those (the page is `ownerOf`, the request the read runs for; every read outside a request is
 * charged to one shared page of its own, so such reads compete as one page and are counted for what they hold). So:
 *  - a read whose page holds no card permits is never passed by a later read;
 *  - one page's reads keep their order;
 *  - a read may be passed while it waits, even at the head (a station page's bundle waiting for its 4 permits is passed
 *    by a later read of a page holding fewer, which starts in a permit free); its wait is still bounded by its deadline,
 *    and once its page's other reads have answered it holds none and is passed no more.
 * A page that queues all its card reads at once (a station page: its own ten and the bundle) thus no longer stands its
 * whole burst ahead of a page with one card read (a charging or a place page: the bundle), which before waited out the
 * burst and failed at its deadline (prod 2026-12-09: a charging page's one lost read, the bundle, the page answered at
 * its budget).
 */
export function createApiLimiter(max: number, o: { readonly ownerOf?: () => object | undefined; readonly wideBypassMs?: number } = {}): ApiLimiter {
  if (!(Number.isInteger(max) && max > 0)) throw new Error("api limiter: the calls in flight must be a positive integer");
  const backgroundMax = Math.max(1, Math.min(BACKGROUND_MAX_IN_FLIGHT, max - 1));
  const ownerOf = o.ownerOf ?? apiRequestNow;
  const wideBypassMs = o.wideBypassMs ?? LIMITER_WIDE_BYPASS_MS;
  if (!(Number.isFinite(wideBypassMs) && wideBypassMs >= 0)) throw new Error("api limiter: the wide bypass must be a finite number of ms, 0 or more");
  // the one page every read outside a request is charged to
  const unscoped = {};
  type Waiter = { readonly permits: number; readonly owner: object; readonly queuedAt: number; readonly grant: (release: (() => void) | null) => void; timer: ReturnType<typeof setTimeout> | null };
  // the card permits each page holds in flight
  const held = new Map<object, number>();
  const heldBy = (owner: object): number => held.get(owner) ?? 0;
  const queues: Readonly<Record<ApiLane, Waiter[]>> = { first: [], card: [], background: [] };
  let inFlight = 0;
  let background = 0;
  const fits = (lane: ApiLane, permits: number): boolean => inFlight + permits <= max && (lane !== "background" || background + permits <= backgroundMax);
  // when each grant in flight started (its release removes it)
  const started = new Set<{ readonly at: number }>();
  const take = (lane: ApiLane, permits: number, owner: object): (() => void) => {
    const grant = { at: performance.now() };
    started.add(grant);
    inFlight += permits;
    if (lane === "background") background += permits;
    const mine = lane === "card" ? owner : undefined;
    if (mine !== undefined) held.set(mine, heldBy(mine) + permits);
    let done = false;
    return () => {
      if (done) return;
      done = true;
      started.delete(grant);
      inFlight -= permits;
      if (lane === "background") background -= permits;
      if (mine !== undefined) {
        const n = heldBy(mine) - permits;
        if (n > 0) held.set(mine, n);
        else held.delete(mine);
      }
      pump();
    };
  };
  // a lane's head: its earliest read, or on the card lane the earliest of the page holding fewest
  const headOf = (lane: ApiLane): number => {
    const q = queues[lane];
    if (lane !== "card") return 0;
    let best = 0;
    for (let i = 1; i < q.length; i++) if (heldBy(q[i]!.owner) < heldBy(q[best]!.owner)) best = i;
    return best;
  };
  // the first queued read from lane `lane` on that fits, in lane order then queue order (called when the lane's head
  // does not fit, so it is never the head); none past a read that does not fit and has waited its bypass time, the
  // head or not (a later lane's bundle behind a young head of an earlier lane, or a bundle the fair share does not
  // make the head): the permits are reserved for every such read, not for the head alone
  const fitBehind = (lane: ApiLane, at: number): { readonly lane: ApiLane; readonly i: number } | undefined => {
    for (const l of LANES.slice(LANES.indexOf(lane))) {
      const q = queues[l];
      for (let i = 0; i < q.length; i++) {
        const w = q[i]!;
        if (fits(l, w.permits)) return { lane: l, i };
        if (at - w.queuedAt >= wideBypassMs) return undefined;
      }
    }
    return undefined;
  };
  const start = (lane: ApiLane, i: number): void => {
    const w = queues[lane][i]!;
    queues[lane].splice(i, 1);
    if (w.timer !== null) clearTimeout(w.timer);
    w.grant(take(lane, w.permits, w.owner));
  };
  // the head of the first lane with a queue starts when it fits; a head that does not fit lets the reads behind it that
  // fit start past it within its bypass time (`wideBypassMs`), past that nothing behind it starts before it does
  const pump = (): void => {
    for (;;) {
      const lane = LANES.find((l) => queues[l].length > 0);
      if (lane === undefined) return;
      const i = headOf(lane);
      const w = queues[lane][i]!;
      if (fits(lane, w.permits)) {
        start(lane, i);
        continue;
      }
      const at = performance.now();
      if (at - w.queuedAt >= wideBypassMs) return;
      const next = fitBehind(lane, at);
      if (next === undefined) return;
      start(next.lane, next.i);
    }
  };
  const ahead = (lane: ApiLane): boolean => queues.first.length > 0 || (lane !== "first" && queues.card.length > 0) || (lane === "background" && queues.background.length > 0);
  return {
    acquire: (lane, waitMs, permits = 1, signal) => {
      const most = lane === "background" ? backgroundMax : max;
      if (!(Number.isInteger(permits) && permits >= 1 && permits <= most)) {
        return Promise.reject(new RangeError(`api limiter: a ${lane} read of ${String(permits)} permits, the lane holds at most ${String(most)}`));
      }
      if (!(waitMs > 0) || signal?.aborted === true) return Promise.resolve(null);
      const owner = ownerOf() ?? unscoped;
      if (fits(lane, permits) && !ahead(lane)) return Promise.resolve(take(lane, permits, owner));
      return new Promise((resolve) => {
        const q = queues[lane];
        // a queued read whose request is gone (its client closed, `signal`) leaves the queue at once, as at its deadline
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
          permits,
          owner,
          queuedAt: performance.now(),
          grant: (release) => {
            signal?.removeEventListener("abort", leave);
            resolve(release);
          },
          timer: null,
        };
        signal?.addEventListener("abort", leave, { once: true });
        // at the deadline the read is failed only after the answers that arrived meanwhile are read: after a stall of the
        // event loop the timers run before the I/O, so without this turn a read is failed while the permits it waits for
        // are held by calls whose answers already sit in their sockets (`setImmediate` runs after the I/O of the turn)
        w.timer = setTimeout(() => {
          w.timer = null;
          setImmediate(() => {
            const i = q.indexOf(w);
            // started meanwhile (`pump`): a permit was released by an answer read in this turn
            if (i < 0) return;
            q.splice(i, 1);
            w.grant(null);
            // the reads it held back may fit now
            pump();
          });
        }, waitMs);
        q.push(w);
        // under the fair share a read just queued may be the lane's head (its page holds fewer card permits); a read that
        // fits may start past a head that does not, within that head's bypass time
        pump();
      });
    },
    stats: () => ({ max, inFlight, background, queued: queues.first.length + queues.card.length + queues.background.length }),
    oldestHeldMs: () => {
      let oldest = Number.POSITIVE_INFINITY;
      for (const g of started) oldest = Math.min(oldest, g.at);
      return oldest === Number.POSITIVE_INFINITY ? 0 : performance.now() - oldest;
    },
  };
}

/** The calls in flight `env` sets (`API_MAX_IN_FLIGHT_ENV`, a setting), else the default; a value out of its range is refused. */
/**
 * The answers of this process whose bodies are being read with their permit already returned:
 * counted across the caches, as the permits are, and never above `WEB_API_BODIES_OPEN_MAX`.
 */
let bodiesOpen = 0;
/** The bodies being read outside a permit, now (tests, and the bound's own proof). */
export const apiBodiesOpen = (): number => bodiesOpen;

export function maxInFlightOf(env: Env): number {
  return readSetting("apiMaxInFlight", env);
}

let siteLimiter: ApiLimiter | null = null;
/** The one limiter of the site's key, for the life of the process: the site's, the search's and the sitemaps' caches. */
export function siteApiLimiter(env: Env = processEnv()): ApiLimiter {
  siteLimiter ??= createApiLimiter(maxInFlightOf(env));
  return siteLimiter;
}

/** A `Retry-After` header as milliseconds (delay-seconds or an HTTP date), or undefined without a readable one. */
export function retryAfterMsOf(v: string | null, nowMs: number = Date.now()): number | undefined {
  if (v === null || v.trim() === "") return undefined;
  const t = v.trim();
  if (/^\d+$/u.test(t)) return Number(t) * 1000;
  const at = Date.parse(t);
  return Number.isNaN(at) ? undefined : Math.max(0, at - nowMs);
}

/**
 * The site cache's own rules (`siteApiCache`): answers that change rarely are kept long, keyed as every read is.
 *  - `/v1/driving-rules`: the curated rules and the published zone boundaries, reviewed every few weeks;
 *  - `/v1/speed-cameras`: the planned enforcement of the day and OpenStreetMap's fixed sites, read per grid cell
 *    (`readSpeedCell`), so one answer serves every page of a cell for its life. The API answers for the Europe/Berlin
 *    day of its answer and leaves out an announced mobile check whose last day is past, so a fresh read never lists
 *    a past day's check; a copy held across midnight still does, and the cards drop it when they render
 *    (`speedRowsOn`);
 *  - `/v1/place-cards`: the bundled card read, kept within its own Cache-Control (`honourCacheControl`): fresh for its
 *    max-age, at most `placeCardsFreshMs`, the shortest of its cards' own (a short one while a card failed); each card's
 *    last good answer kept beside it (`partsOf`), so a card that fails is answered by an earlier one while it may. A
 *    no-store bundle with a card that answered (one unversioned card, such as an empty bays answer, makes the API say
 *    no-store) is kept for the default fresh time (`bareFreshMs`); one where every card failed is not.
 */
export const SITE_CACHE_RULES: Readonly<Partial<Record<ApiGetPath, CacheRule>>> = {
  "/v1/driving-rules": { freshMs: SETTINGS.drivingRulesFreshMs, maxStaleMs: SETTINGS.drivingRulesMaxStaleMs },
  // a page's own point (a station, a charging site, an exit, a place, a picked postcode) described by reference data;
  // a visitor's own point is read with `visitor: true` and never kept
  "/v1/location": { freshMs: SETTINGS.locationFreshMs, maxStaleMs: SETTINGS.locationMaxStaleMs },
  // the stations near a station page's point (`listStations`): register data, no live field, so kept like the point's description
  "/v1/stations": { freshMs: SETTINGS.stationsNearFreshMs, maxStaleMs: SETTINGS.stationsNearMaxStaleMs },
  // the station catalogue alone: register data, held as long as the sitemaps hold theirs, so
  // the station pages, the place cards and the stations' sitemap answer from one read (`warmStationIndex`)
  // (the road catalogue lists the roads with a situation in force, a live list: the default times)
  "/v1/catalogue/{kind}": { freshMs: SETTINGS.catalogueFreshMs, maxStaleMs: SETTINGS.catalogueMaxStaleMs, only: { kind: "stations" } },
  "/v1/speed-cameras": { freshMs: SETTINGS.speedCamerasFreshMs, maxStaleMs: SETTINGS.speedCamerasMaxStaleMs },
  // the live blocks the place, station and motorway pages read most, each with its own fresh time from its data's
  // measured change rate (`SETTINGS.parkingFreshMs` and the rest, docs/settings.md), and a stale time of its own
  "/v1/parking-options": { freshMs: SETTINGS.parkingFreshMs, maxStaleMs: SETTINGS.parkingMaxStaleMs },
  "/v1/motorways/{road}/parking-options": { freshMs: SETTINGS.parkingFreshMs, maxStaleMs: SETTINGS.parkingMaxStaleMs },
  "/v1/charging-options": { freshMs: SETTINGS.chargingFreshMs, maxStaleMs: SETTINGS.chargingMaxStaleMs },
  "/v1/motorways/{road}/charging": { freshMs: SETTINGS.chargingFreshMs, maxStaleMs: SETTINGS.chargingMaxStaleMs },
  "/v1/motorways/{road}/conditions": { freshMs: SETTINGS.conditionsFreshMs, maxStaleMs: SETTINGS.conditionsMaxStaleMs, keepStale: true },
  // a junction's exit page: the default times, its evicted copy kept on the stale shelf (2026-12-16: 840 reads, 58 held)
  "/v1/motorways/{road}/exits/{exitId}": { ...DEFAULT_RULE, keepStale: true },
  // the sites along a road (OpenStreetMap's car parks, no live field): the list changes rarely
  "/v1/motorways/{road}/car-parks": { freshMs: SETTINGS.siteListsFreshMs, maxStaleMs: SETTINGS.siteListsMaxStaleMs },
  // the bundle: its own max-age up to `placeCardsFreshMs`; one with none (no-store, kept for a card that answered)
  // `placeCardsBareFreshMs`, the default's fresh time by default, as each card's single read had before
  "/v1/place-cards": { freshMs: SETTINGS.placeCardsFreshMs, maxStaleMs: SETTINGS.placeCardsMaxStaleMs, bareFreshMs: SETTINGS.placeCardsBareFreshMs, honourCacheControl: true, partsOf: answeredCards },
};
/** The most held heap a cache may have, whatever the heap limit: the fixed budget before viafrei-web#116. */
export const DEFAULT_BUDGET_BYTES = SETTINGS.apiCacheCeilingBytes;
/** At most one eviction line a minute per cache; each counts the evictions since the last. */
export const EVICTION_LOG_INTERVAL_MS = SETTINGS.evictionLogIntervalMs;
/** Whether a named cache writes its answers by route (`api_cache_routes`), on at 1. */
const ROUTES_LINE_ON = SETTINGS.apiCacheRoutesLine;
/**
 * The share of a cache's heap budget, percent, its pinned entries may hold together (`ApiCache.pin`). Pinned entries are
 * never evicted, so the cache's total held heap can pass its budget by at most this cap.
 */
export const PIN_SHARE_PERCENT = SETTINGS.apiCachePinPercent;
/**
 * The share of a cache's heap budget, percent, one route's entries may hold together: past it the route's own least
 * recently used entries are evicted first, so one large route cannot evict every other route's reads (100: none).
 */
export const ROUTE_QUOTA_PERCENT = SETTINGS.apiCacheRouteQuotaPercent;
/** The heap, bytes, a cache keeps beside its budget for the evicted copies of the `keepStale` routes (0: none). */
export const STALE_SHELF_BYTES = SETTINGS.apiCacheStaleShelfBytes;

/**
 * A cache's heap budget, bytes: `HEAP_SHARES.api` of the old space `oldSpaceBytes`, at most `DEFAULT_BUDGET_BYTES`,
 * and an explicit budget only lowers it (viafrei-web#116).
 */
export function apiCacheBudgetBytes(oldSpaceBytes: number = OLD_SPACE_BYTES, explicitBytes?: number): number {
  const derived = heapShareBytes("api", DEFAULT_BUDGET_BYTES, oldSpaceBytes);
  return explicitBytes === undefined ? derived : Math.min(derived, explicitBytes);
}
/**
 * Heap held per serialised byte of a parsed envelope. Measured at 1.37 on fixture-shaped envelopes (records
 * with strings, numbers, booleans and nulls) under Node 26; 1.5 leaves room above that.
 */
export const HEAP_FACTOR = 1.5;
/** What one entry costs beyond its body and key: the entry object, the map slot and the ETag. */
export const ENTRY_OVERHEAD_BYTES = 256;

/**
 * Paths never kept, whatever the caller says:
 * - the key's own account (`/v1/key`);
 * - a visitor's watch (`/v1/watch`) and a visitor's refresh (`/v1/refreshes/{id}`);
 * - the API's live pressure word (`/v1/pressure`), which a copy would hide;
 * - the home's national fuel figures (`/v1/fuel/national`), read on every home view: private, no-store, and a kept
 *   copy would show a price past its time;
 * - the national fuel board (`/v1/fuel/board`) is no longer one (owner 2026-12-11, the data steward's FB8 amended the
 *   same day): it is held only as the API's answer says (`ANSWER_HELD`); under no-store it is read on every view, as
 *   since 2026-12-08;
 * - the fuel stations along a motorway (`/v1/motorways/{road}/fuel-options`), read for a person's view only: the same.
 */
export const NEVER_CACHED: ReadonlySet<ApiGetPath> = new Set<ApiGetPath>(["/v1/key", "/v1/watch", "/v1/refreshes/{id}", "/v1/pressure", "/v1/fuel/national", "/v1/motorways/{road}/fuel-options"]);
/**
 * Paths held only as long as the API's answer says (`CacheRule.holdByAnswer`), whatever the caller's rules say: the
 * fuel page's national board (`/v1/fuel/board`; owner 2026-12-11, the data steward's FB8 amended the same day). The
 * API answers it no-store today, so today none is kept; once it says `private, max-age=N`, the one latest copy is held
 * for that max-age minus the answer's Age, and the keeper refreshes it ahead of its end (`home/national-keeper.ts`).
 * The operation takes no `lang`: its URL, so its key, is the same for every language, one copy for all.
 */
export const ANSWER_HELD: Readonly<Partial<Record<ApiGetPath, CacheRule>>> = {
  "/v1/fuel/board": { freshMs: 0, maxStaleMs: 0, holdByAnswer: true },
};
/** The query parameter that carries a visitor's acceptance of the terms: a read with it is the visitor's own. */
export const CONSENT_PARAM = "accept_terms";

/** A path's cache class: `never` when no read of it is ever kept, `answer` when only as its answer says, `shared` when its reads may be. */
export function cacheClassOf(path: ApiGetPath): "shared" | "never" | "answer" {
  return NEVER_CACHED.has(path) ? "never" : ANSWER_HELD[path] !== undefined ? "answer" : "shared";
}

export type CachedAnswer<T> =
  | {
      readonly state: "fresh";
      readonly envelope: ApiEnvelope<T>;
      readonly ageMs: number;
      /** A `partsOf` path: each part's last good answer, no older than the rule's `maxStaleMs`. */
      readonly parts?: Readonly<Record<string, HeldPart>>;
    }
  | { readonly state: "stale"; readonly envelope: ApiEnvelope<T>; readonly ageMs: number; readonly parts?: Readonly<Record<string, HeldPart>> }
  /**
   * The API holds nothing under the address. `said`: by a problem of its own (`answerOfGone`), not by a 404 that may be
   * anybody's (an error page in front of it); `gone`: by its 410, the address named something once.
   */
  | { readonly state: "not-found"; readonly said?: true; readonly gone?: true }
  | { readonly state: "error" };

export type CachedReadOptions = {
  /** The API's own `lang` parameter, for an operation that takes it: part of the URL, so of the key. */
  readonly apiLang?: ApiLang;
  readonly timeoutMs?: number;
  /** A per-visitor read: never stored, never served from the heap. */
  readonly visitor?: boolean;
  /** The one read the page cannot stand without: a 429 with no copy held is asked again (`ESSENTIAL_RETRIES`). It starts first, too. */
  readonly essential?: boolean;
  /** A read of the page's own (a place's lookup, its whereabouts): started before any card read when calls queue. */
  readonly first?: boolean;
  /**
   * This caller gives the read up when `signal` aborts (a place fill whose point turned out failed, far or a border's):
   * it is answered at once as a missed read (the copy held within the rule's stale time, else an error). The API read
   * itself, queued or in flight, is dropped only when every caller waiting on it gave it up: a read another page joined
   * (single-flight) runs on for that page. An answer that already landed is stored as any other.
   */
  readonly signal?: AbortSignal;
  /** The API permits the read costs at the key's admission (`ApiLimiter`; default 1): the bundled cards' share. */
  readonly permits?: number;
  /**
   * A refresh ahead of expiry (the home's national reads, `home/national-keeper.ts`): the API is asked when no copy is
   * held or the held copy has this much or less of its fresh time left (with its ETag, in the page's own lane); a copy
   * with more left is answered without asking. A failed ask leaves the held copy as it was.
   */
  readonly aheadMs?: number;
  /**
   * How long this read may wait for a permit and call, when longer than its call (`crawlerWaitMs`): a motorway's whole
   * list (`readConditionsPages`, web 0.12.13) waits in its lane's queue through what is left of the list's own deadline,
   * as a verified crawler's read waits through its page budget; its call, once it holds a permit, still ends at
   * `maxTimeoutMs`. Waiting holds no permit, and the lanes' order and shares stay as they are.
   */
  readonly waitMs?: number;
  /**
   * The call tells the API how long it has (`TellDeadline`): for an answer the API composes of parts, where a part not
   * ready in time is that part's failure in a 200. Without it the API's clock starts later than this read's (which began
   * with the wait for its permit), so the read is given up just before the answer and every ready part is thrown away.
   */
  readonly tell?: TellDeadline;
};

/**
 * How a read tells the API its deadline: the parameter with its bounds, and the time kept for the answer's way back.
 * `cut`: whether an answer lacks a part for that deadline alone. Such an answer is its caller's only: it is not kept,
 * and a reader with more time left that shared its call asks again (the key names no deadline).
 */
export type TellDeadline = { readonly param: string; readonly minMs: number; readonly maxMs: number; readonly returnMs: number; readonly cut: (envelope: ApiEnvelope<unknown>) => boolean };

export type ApiCacheOptions = {
  readonly baseUrl: string;
  readonly fetchImpl?: ApiFetch;
  readonly env?: Env;
  /** An explicit budget, bytes: it may only lower the one derived from the heap limit (`apiCacheBudgetBytes`). */
  readonly budgetBytes?: number;
  /** The old space the budget is derived from (default: this process's, `OLD_SPACE_BYTES`). */
  readonly oldSpaceBytes?: number;
  /** The cache's name in its log lines (the boot line and the eviction lines); a cache without one logs nothing. */
  readonly name?: string;
  readonly rules?: Readonly<Partial<Record<ApiGetPath, CachePolicy>>>;
  readonly defaultRule?: CacheRule;
  readonly now?: () => number;
  /** The pause before an essential read is asked again (tests); default a timer. */
  readonly sleep?: (ms: number) => Promise<void>;
  /** The heap in use, bytes, written on the cache's lines (default: V8's `used_heap_size`). */
  readonly heapUsed?: () => number;
  /** Whether a named cache writes its answers by route (`api_cache_routes`); `WEB_API_CACHE_ROUTES_LINE` by default. */
  readonly routesLine?: boolean;
  /**
   * The longest deadline a read of this cache may have (default and at most for the page caches: `API_MAX_TIMEOUT_MS`).
   * Only a cache no visitor waits on sets more: the sitemaps' lists (`lib/sitemap-api.ts`), read with the deadline the
   * digest's lists had (8 s), whose answer is then kept for hours.
   */
  readonly maxTimeoutMs?: number;
  /** The limiter of the key this cache reads with (default: one of its own, `maxInFlight` calls). */
  readonly limiter?: ApiLimiter;
  /**
   * A cache of held lists no visitor waits on (the sitemaps', the search's): its stored reads are the limiter's
   * `background` lane. A per-visitor read through it (the search's typed asks and suggestions) never is: a visitor
   * waits on it, so it is a card read, or the page's own.
   */
  readonly background?: boolean;
  /** The calls in flight of the cache's own limiter, when it is handed none (default `API_MAX_IN_FLIGHT`). */
  readonly maxInFlight?: number;
  /**
   * The share of the heap budget, percent, that pinned entries (`ApiCache.pin`) may hold together (default
   * `PIN_SHARE_PERCENT`): an answer of a pinned key that would pass it is kept as any other, evictable, and logged.
   */
  readonly pinPercent?: number;
  /** The share of the heap budget, percent, one route's entries may hold together (default `ROUTE_QUOTA_PERCENT`). */
  readonly routeQuotaPercent?: number;
  /** The stale shelf's bytes for the evicted copies of the `keepStale` routes (default `STALE_SHELF_BYTES`; 0: none). */
  readonly staleShelfBytes?: number;
  /** What of an answer of `path` is kept and handed on (default: all of it). It must keep what every reader of `path` reads. */
  readonly trim?: (path: ApiGetPath, envelope: ApiEnvelope<unknown>) => ApiEnvelope<unknown>;
};

export type ApiCache = {
  readonly get: <T, P extends ApiGetPath = ApiGetPath>(path: P, params: ApiParams<P> | undefined, o: CachedReadOptions) => Promise<CachedAnswer<T>>;
  readonly stats: () => { readonly entries: number; readonly bytes: number; readonly budgetBytes: number; readonly apiCalls: number; readonly pinned: number; readonly pinnedBytes: number; readonly shelved: number; readonly shelfBytes: number };
  /**
   * Pins one exact key (the URL `get` reads with these arguments): its answer is never evicted by the heap budget while
   * the pinned entries stay within their share (`ApiCacheOptions.pinPercent`). The home's keeper pins its own keys, one
   * per read and API language (`home/national-keeper.ts`); no other key is pinned, so a crawler's never are.
   */
  readonly pin: <P extends ApiGetPath>(path: P, params: ApiParams<P> | undefined, o: { readonly apiLang?: ApiLang }) => void;
  /** Whether a copy of this exact key is held and still inside its fresh time (the keeper's test for a `holdByAnswer` read). */
  readonly holds: <P extends ApiGetPath>(path: P, params: ApiParams<P> | undefined, o: { readonly apiLang?: ApiLang }) => boolean;
  /** Drops the copy of this exact key: its reader found a 200 that does not hold what it must, so the next read asks again. */
  readonly forget: <P extends ApiGetPath>(path: P, params: ApiParams<P> | undefined, o: { readonly apiLang?: ApiLang }) => void;
};

/** A part's last good answer and when it was read (`CacheRule.partsOf`). */
type Part = { readonly value: unknown; readonly at: number };
/**
 * A running read of a key: whether it is an ahead refresh (a visitor never waits on one while a fresh copy is held);
 * `endsAt`, when its whole deadline ends (a verified crawler's can be past a person's, `crawlerWaitMs`); `stop`, which
 * drops it; `waiting`, the callers that may still give it up; `kept`, whether a caller that never gives up waits on it.
 */
type Flight = { readonly p: Promise<CachedAnswer<unknown>>; readonly ahead: boolean; readonly endsAt: number; readonly crawler: boolean; readonly stop: AbortController; waiting: number; kept: boolean; /** its place among the running reads */ readonly slot: string };
type Entry = { envelope: ApiEnvelope<unknown>; etag: string | null; storedAt: number; readonly bytes: number; freshMs: number; readonly parts?: ReadonlyMap<string, Part>; pinned?: true; /** the path's template, for the minute line's held bytes by route */ path?: ApiGetPath };
/**
 * What one caller of a shared path was answered with, counted by the path's template on the cache's minute line
 * (`api_cache_routes`): `fresh`, a held copy inside its fresh time, no call; `joined`, a read already running for the
 * key, shared; `read`, a new answer; `revalidated`, the held copy confirmed (304); `stale`, the held copy past its fresh
 * time after a read that failed; `error`, nothing to answer with (a 4xx, or a failed read with no copy in its stale
 * time); `refused_cold` and `refused_stale`, of the failed reads, those the site's own limiter refused, with no copy to
 * answer and with one.
 */
export const ROUTE_OUTCOMES = ["fresh", "joined", "read", "revalidated", "stale", "error", "refused_cold", "refused_stale"] as const;
type RouteOutcome = (typeof ROUTE_OUTCOMES)[number];
type Read =
  | { readonly kind: "ok"; readonly envelope: ApiEnvelope<unknown>; readonly etag: string | null; readonly bytes: number; readonly cacheControl: string | null; readonly age: string | null }
  | { readonly kind: "not-modified"; readonly cacheControl: string | null; readonly age: string | null }
  | { readonly kind: "fail"; readonly refused?: true; readonly retryAfterMs?: number; /** the site's own limiter refused it (no API call) */ readonly limiter?: true; /** the call was made and no answer came: its deadline passed, or the connection failed */ readonly unanswered?: true }
  | { readonly kind: "gone"; readonly status: number; /** the problem a JSON 404 or 410 names (`problemNameOf`) */ readonly problem?: string | null };

/**
 * One API call to make (`read`): `timeoutMs` is its whole time, the wait for a slot of the limiter and the call itself,
 * the call at most `callMs` (a verified crawler's wait may be longer than its call, `crawlerWaitMs`). `stop`: every caller
 * gave the read up (`CachedReadOptions.signal`): queued, it leaves the queue; in flight, its call is aborted. Neither is a
 * refusal, so neither is counted as the limiter's. `gone`: the one caller's client is gone (`givenUpBy`): queued, the read
 * leaves the queue. Only an unshared read (a visitor's, a never-cached path) has it: a shared read is one caller's no
 * more, so its callers give it up through `waitOn`, and it stops only when none is left waiting (`stop`).
 */
type ReadAsk = {
  readonly url: string;
  readonly path: ApiGetPath;
  readonly etag: string | null;
  readonly timeoutMs: number;
  readonly lane: ApiLane;
  readonly permits: number;
  readonly callMs: number;
  readonly stop: AbortSignal | undefined;
  readonly gone: AbortSignal | undefined;
  readonly mark: ReadMark;
  readonly tell?: TellDeadline | undefined;
};
/** One stored read (`answer`): its key and rule, its deadlines and lane, and the signal that drops it. */
type StoredAsk = {
  readonly key: string;
  readonly url: string;
  readonly path: ApiGetPath;
  readonly rule: CacheRule;
  readonly timeoutMs: number;
  readonly callMs: number;
  readonly essential: boolean;
  readonly first: boolean;
  readonly permits: number;
  readonly aheadMs: number | undefined;
  readonly stop: AbortSignal;
  readonly mark: ReadMark;
  readonly tell: TellDeadline | undefined;
};
type ReadOf<K extends Read["kind"]> = Extract<Read, { readonly kind: K }>;

/**
 * What a definitive 4xx answers its caller. The API's word on an address is its own JSON problem: a 410 of type `gone`,
 * a 404 of type `not-found` (`said`). A 410 with any other body (an HTML error page) says nothing about the address: an
 * error, never the gone page. A 404 with any other body stays `not-found` as it always was, without `said`, so no held
 * page is dropped for it. An API of before the 410 answers a closed station or site with its 404 `not-found`: the
 * 404 page, as before, and its held page is dropped all the same, so this site works in front of either.
 */
const answerOfGone = (r: ReadOf<"gone">): Extract<CachedAnswer<never>, { readonly state: "not-found" | "error" }> => {
  if (r.status === 410 && r.problem === "gone") return { state: "not-found", said: true, gone: true };
  if (r.status === 404) return r.problem === "not-found" ? { state: "not-found", said: true } : { state: "not-found" };
  return { state: "error" };
};

/** What a status alone answers, whatever the body: a 304, a settled 4xx, a refusal, no JSON; undefined for a body to read. */
function readOfStatus(res: ApiResponse, etag: string | null): Read | undefined {
  if (res.status === 304) return etag === null ? { kind: "fail" } : { kind: "not-modified", cacheControl: res.headers.get("cache-control"), age: res.headers.get("age") };
  if (isDefinitive4xx(res.status)) return { kind: "gone", status: res.status };
  if (res.status === 429) {
    const retryAfterMs = retryAfterMsOf(res.headers.get("retry-after"));
    return retryAfterMs === undefined ? { kind: "fail", refused: true } : { kind: "fail", refused: true, retryAfterMs };
  }
  if (res.status < 200 || res.status > 299) return { kind: "fail" };
  return (res.headers.get("content-type") ?? "").includes("json") ? undefined : { kind: "fail" };
}

/** A kept answer's fresh time: the rule's, or the answer's own max-age when the rule honours it and it is shorter. */
function freshMsOf(rule: CacheRule, cacheControl: string | null): number {
  const m = rule.honourCacheControl === true ? cacheControlOf(cacheControl).maxAgeMs : undefined;
  return m === undefined ? (rule.bareFreshMs ?? rule.freshMs) : Math.min(rule.freshMs, m);
}

/** The heap one stored answer costs, by its bytes and its key. */
const heldBytesOf = (key: string, answerBytes: number): number => Math.ceil(answerBytes * HEAP_FACTOR) + key.length * 2 + ENTRY_OVERHEAD_BYTES;

/**
 * Whether an answer is its reader's alone and what is held stays as it was: one cut to that caller's own deadline
 * (`TellDeadline.cut`), or, under a rule that honours it, a no-store answer without a part of its own (with one it is
 * kept for the rule's fresh time: `freshMsOf` reads no max-age from a no-store answer).
 */
function readersOnly(rule: CacheRule, tell: TellDeadline | undefined, r: ReadOf<"ok">): boolean {
  if (tell?.cut(r.envelope) === true) return true;
  if (rule.honourCacheControl !== true || !cacheControlOf(r.cacheControl).noStore) return false;
  return rule.partsOf === undefined || Object.keys(rule.partsOf(r.envelope)).length === 0;
}

/**
 * The lane of a stored read (`ApiLimiter`): the page's own (`first` or `essential`) first; a `background` cache's (the
 * sitemaps' and the search's held lists) the background lane, unless a verified crawler (the request's class
 * `search`) is waiting on it — a crawler that asked a sitemap waits on that list as on its page's own read, so it
 * reads in the first lane and is not queued behind every card read (which, behind a full limiter, ran out its deadline
 * and answered the 503); everything else a card read.
 */
export function storedLane(essential: boolean, first: boolean, background: boolean, cls: AgentClass | null = currentAgentClass()): ApiLane {
  if (essential || first) return "first";
  if (background) return cls === "search" ? "first" : "background";
  return "card";
}

/** A 4xx that settles the answer: every one but 408 (timeout) and 429 (rate limit), which are passing. */
export function isDefinitive4xx(status: number): boolean {
  return status >= 400 && status <= 499 && status !== 408 && status !== 429;
}

function checkRule(path: string, r: CacheRule): void {
  if (!(r.freshMs >= 0) || !(r.maxStaleMs >= r.freshMs) || (r.bareFreshMs !== undefined && !(r.bareFreshMs >= 0 && r.bareFreshMs <= r.maxStaleMs))) throw new Error(`api cache: the rule of ${path} needs 0 <= freshMs <= maxStaleMs`);
}

/** The key of one read: the exact URL the API is asked, its `lang` among its parameters. */
export function cacheKey(url: string): string {
  return url;
}

/**
 * #1310: the whole deadline of a read (its wait for a permit and its call), given the caller's `timeoutMs` and the
 * call's own `callMs` (`min(timeoutMs, maxTimeoutMs)`). A verified crawler's (the request's class `search`) is the
 * caller's `timeoutMs`, what is left of its page budget (`withinBudget`), so it waits behind a full limiter instead of
 * failing at the cache's two seconds; its call is still `callMs` at most. Anyone else's is `callMs`, as before.
 */
export function crawlerWaitMs(timeoutMs: number | undefined, callMs: number, waitMs?: number): number {
  if (currentAgentClass() === "search" && timeoutMs !== undefined && timeoutMs > callMs) return timeoutMs;
  // a read that asks for a longer wait of its own (`CachedReadOptions.waitMs`): the whole list's later pages
  return waitMs !== undefined && waitMs > callMs ? waitMs : callMs;
}

/**
 * The request's signal (its client gone), for a read that may queue through more than its call (a verified crawler's
 * or a longer wait's, `crawlerWaitMs`): only that one caller's give-up, never a shared read's (security review of
 * web#208: a client that left must not abort the read for the others joined on its key).
 */
function givenUpBy(timeoutMs: number, callMs: number): AbortSignal | undefined {
  return currentAgentClass() === "search" || timeoutMs > callMs ? currentRequestSignal() : undefined;
}

/** `url` with the time the API has for it: what is left of the call less the way back, inside the parameter's bounds. */
function withTold(url: string, tell: TellDeadline, leftMs: number): string {
  const u = new URL(url);
  u.searchParams.set(tell.param, String(Math.min(tell.maxMs, Math.max(tell.minMs, Math.floor(leftMs - tell.returnMs)))));
  return u.toString();
}

/** Either signal, or both as one; none when neither is given. */
function anyOf(a: AbortSignal | undefined, b: AbortSignal | undefined): AbortSignal | undefined {
  if (a === undefined) return b;
  return b === undefined ? a : AbortSignal.any([a, b]);
}

export function createApiCache(o: ApiCacheOptions): ApiCache {
  const fetchImpl: ApiFetch = o.fetchImpl ?? ((url, init) => fetch(url, init));
  const env = o.env ?? processEnv();
  const now = o.now ?? Date.now;
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const oldSpaceBytes = o.oldSpaceBytes ?? OLD_SPACE_BYTES;
  const budgetBytes = apiCacheBudgetBytes(oldSpaceBytes, o.budgetBytes);
  if (!(budgetBytes > 0)) throw new Error("api cache: the heap budget must be above zero");
  const maxTimeoutMs = o.maxTimeoutMs ?? API_MAX_TIMEOUT_MS;
  if (!(maxTimeoutMs > 0)) throw new Error("api cache: the read deadline must be above zero");
  const defaultRule = o.defaultRule ?? DEFAULT_RULE;
  checkRule("the default", defaultRule);
  for (const [p, r] of Object.entries<CachePolicy | undefined>(o.rules ?? {})) if (r !== undefined && r !== "never") checkRule(p, r);
  const limiter = o.limiter ?? createApiLimiter(o.maxInFlight ?? API_MAX_IN_FLIGHT);
  const bodiesOpenMax = readSetting("apiBodiesOpenMax", env);
  const trim = o.trim ?? ((_p: ApiGetPath, e: ApiEnvelope<unknown>) => e);
  const entries = new Map<string, Entry>();
  // the running reads by key (`Flight`)
  const inflight = new Map<string, Flight>();
  const pinPercent = o.pinPercent ?? PIN_SHARE_PERCENT;
  if (!(pinPercent > 0 && pinPercent <= 100)) throw new Error("api cache: the pinned share must be a percentage above zero");
  const pinCapBytes = Math.floor((budgetBytes * pinPercent) / 100);
  const routeQuotaPercent = o.routeQuotaPercent ?? ROUTE_QUOTA_PERCENT;
  if (!(Number.isInteger(routeQuotaPercent) && routeQuotaPercent > 0 && routeQuotaPercent <= 100)) throw new Error("api cache: the route quota must be a whole percentage above zero");
  const routeQuotaBytes = Math.floor((budgetBytes * routeQuotaPercent) / 100);
  const shelfCapBytes = o.staleShelfBytes ?? STALE_SHELF_BYTES;
  if (!(Number.isInteger(shelfCapBytes) && shelfCapBytes >= 0)) throw new Error("api cache: the stale shelf must be whole bytes, zero or more");
  // the shelf is heap beside the shares: refused when, with them, it leaves less than the headroom of this old space
  checkShelfHeadroom(shelfCapBytes, HEAP_SHARES, oldSpaceBytes);
  // the held bytes by route (the quota), and the evicted copies of the `keepStale` routes (least recently shelved first)
  const routeBytes = new Map<ApiGetPath | undefined, number>();
  const shelf = new Map<string, Entry>();
  let shelfBytes = 0;
  const pinnedKeys = new Set<string>();
  let pinnedBytes = 0;
  let pinRefusedLoggedAt = Number.NEGATIVE_INFINITY;
  let bytes = 0;
  let apiCalls = 0;
  let evicted = 0;
  let evictedByQuota = 0;
  let evictionLoggedAt = Number.NEGATIVE_INFINITY;
  const cacheFields = (): { entries: number; bytes: number; budgetBytes: number; oldSpaceBytes: number } => ({ entries: entries.size, bytes, budgetBytes, oldSpaceBytes });
  // the heap the whole process uses beside the cache's own estimate, on each line: what a larger share would leave
  const heapUsed = o.heapUsed ?? ((): number => getHeapStatistics().used_heap_size);
  const heapFields = (): { usedBytes: number; limitBytes: number } => ({ usedBytes: heapUsed(), limitBytes: HEAP_LIMIT_BYTES });
  // the answers by route since the last minute line (`ROUTE_OUTCOMES`), and how long the evicted entries had been held
  let outcomes = new Map<ApiGetPath, Record<RouteOutcome, number>>();
  let routesLoggedAt = now();
  let evictedAgeMs = 0;
  const routesOn = o.routesLine ?? ROUTES_LINE_ON === 1;
  const routesLine = (): void => {
    if (o.name === undefined || !routesOn || now() - routesLoggedAt < EVICTION_LOG_INTERVAL_MS) return;
    const routes: Record<string, Partial<Record<RouteOutcome | "entries" | "bytes", number>>> = {};
    for (const [p, c] of outcomes) routes[p] = Object.fromEntries(Object.entries(c).filter(([, n]) => n > 0));
    for (const e of entries.values()) {
      const r = (routes[e.path ?? "other"] ??= {});
      r.entries = (r.entries ?? 0) + 1;
      r.bytes = (r.bytes ?? 0) + e.bytes;
    }
    logLine(30, { kind: "api_cache_routes", key: o.name, ms: now() - routesLoggedAt, routes, heap: heapFields(), cache: cacheFields() }, "api cache: its answers and held entries by route since the last line");
    outcomes = new Map();
    routesLoggedAt = now();
  };
  const count = (path: ApiGetPath, outcome: RouteOutcome): void => {
    let c = outcomes.get(path);
    if (c === undefined) {
      c = Object.fromEntries(ROUTE_OUTCOMES.map((k) => [k, 0])) as Record<RouteOutcome, number>;
      outcomes.set(path, c);
    }
    c[outcome]++;
    routesLine();
  };
  if (o.name !== undefined) logLine(30, { kind: "api_cache_budget", key: o.name, cache: cacheFields() }, "api cache made: its heap budget");
  const evictedAtBudget = (n: number): void => {
    if (o.name === undefined) return;
    evicted += n;
    if (now() - evictionLoggedAt < EVICTION_LOG_INTERVAL_MS) return;
    logLine(40, { kind: "api_cache_evict", key: o.name, count: evicted, byQuota: evictedByQuota, heldMs: Math.round(evictedAgeMs / evicted), shelf: { entries: shelf.size, bytes: shelfBytes, capBytes: shelfCapBytes }, heap: heapFields(), cache: cacheFields() }, "api cache at its heap budget: least recently used entries evicted");
    evicted = 0;
    evictedByQuota = 0;
    evictedAgeMs = 0;
    evictionLoggedAt = now();
  };

  const drop = (key: string): void => {
    const e = entries.get(key);
    if (e === undefined) return;
    entries.delete(key);
    bytes -= e.bytes;
    routeBytes.set(e.path, (routeBytes.get(e.path) ?? 0) - e.bytes);
    if (e.pinned === true) pinnedBytes -= e.bytes;
  };
  const ruleOf = (path: ApiGetPath | undefined): CachePolicy | undefined => (path === undefined ? undefined : (ANSWER_HELD[path] ?? o.rules?.[path]));
  // a read's rule: its path's, unless that one is for other parameters
  const policyOf = (path: ApiGetPath, params: unknown): CachePolicy => {
    const r = ruleOf(path);
    if (r === undefined || (r !== "never" && r.only !== undefined && Object.entries(r.only).some(([k, v]) => (params as Readonly<Record<string, unknown>> | undefined)?.[k] !== v))) return defaultRule;
    return r;
  };
  // the stale time of a shelved copy, its route's rule's; undefined: its route keeps no copy (no `keepStale` rule)
  const shelfStaleMs = (e: Entry): number | undefined => {
    const r = ruleOf(e.path);
    return r === undefined || r === "never" || r.keepStale !== true ? undefined : r.maxStaleMs;
  };
  const withinShelfStale = (e: Entry): boolean => {
    const staleMs = shelfStaleMs(e);
    return staleMs !== undefined && now() - e.storedAt <= staleMs;
  };
  const unshelve = (key: string): Entry | undefined => {
    const e = shelf.get(key);
    if (e === undefined) return undefined;
    shelf.delete(key);
    shelfBytes -= e.bytes;
    return e;
  };
  // an evicted copy of a `keepStale` route, still within its stale time, goes to the shelf; the shelf at its cap drops
  // its oldest copies first, and a copy larger than the whole shelf is not kept
  const toShelf = (key: string, e: Entry): void => {
    if (shelfCapBytes === 0 || e.bytes > shelfCapBytes || e.pinned === true || !withinShelfStale(e)) return;
    unshelve(key);
    for (const oldest of shelf.keys()) {
      if (shelfBytes + e.bytes <= shelfCapBytes) break;
      unshelve(oldest);
    }
    shelf.set(key, e);
    shelfBytes += e.bytes;
  };
  // a key's held copy, or its shelved one taken back into the cache while within its stale time
  const heldOf = (key: string): Entry | undefined => {
    const held = entries.get(key);
    if (held !== undefined) return held;
    const e = unshelve(key);
    if (e === undefined || !withinShelfStale(e)) return undefined;
    store(key, e);
    return entries.get(key);
  };
  const evict = (key: string, held: Entry): void => {
    evictedAgeMs += now() - held.storedAt;
    drop(key);
    toShelf(key, held);
  };
  const store = (key: string, e: Entry): void => {
    drop(key);
    if (e.bytes > budgetBytes) return;
    if (pinnedKeys.has(key)) {
      if (pinnedBytes + e.bytes <= pinCapBytes) e.pinned = true;
      else if (o.name !== undefined && now() - pinRefusedLoggedAt >= EVICTION_LOG_INTERVAL_MS) {
        pinRefusedLoggedAt = now();
        logLine(40, { kind: "api_cache_pin_refused", key: o.name, pin: { pinnedBytes, capBytes: pinCapBytes }, cache: cacheFields() }, "api cache: a pinned answer past the pinned share, kept evictable");
      }
    }
    let n = 0;
    // the route's quota first: its own least recently used entries make room; an entry larger than the quota is not kept
    if (routeQuotaBytes < budgetBytes) {
      if (e.bytes > routeQuotaBytes && e.pinned !== true) return;
      for (const [oldest, held] of entries) {
        if ((routeBytes.get(e.path) ?? 0) + e.bytes <= routeQuotaBytes) break;
        if (held.path !== e.path || held.pinned === true) continue;
        evict(oldest, held);
        n++;
        evictedByQuota++;
      }
    }
    // then the budget: least recently used first; a pinned entry (`ApiCache.pin`) is never evicted
    for (const [oldest, held] of entries) {
      if (bytes + e.bytes <= budgetBytes) break;
      if (held.pinned === true) continue;
      evict(oldest, held);
      n++;
    }
    unshelve(key);
    entries.set(key, e);
    bytes += e.bytes;
    routeBytes.set(e.path, (routeBytes.get(e.path) ?? 0) + e.bytes);
    if (e.pinned === true) pinnedBytes += e.bytes;
    if (n > 0) evictedAtBudget(n);
  };
  const touch = (key: string, e: Entry): void => {
    entries.delete(key);
    entries.set(key, e);
  };

  // what the limiter held at a refusal, on the page's own line (`LIMITER_DIAGNOSTICS`)
  const limiterRefusal = (t0: number, waitMs: number): Read => {
    noteApiProblem(LIMITER_PROBLEM);
    if (waitMs > 0) noteApiMost("limiter_late_ms", Math.max(0, performance.now() - t0 - waitMs));
    else noteApiProblem("limiter_no_time");
    const st = limiter.stats();
    noteApiMost("limiter_in_flight", st.inFlight);
    noteApiMost("limiter_queued", st.queued);
    noteApiMost("limiter_oldest_ms", limiter.oldestHeldMs?.() ?? 0);
    return { kind: "fail", limiter: true };
  };

  // an answer's status, then its body (`headAt`: when its head was read); a 429 or a 503 is counted by its problem type,
  // on the request's page line
  const answered = async (a: ReadAsk, res: ApiResponse, headAt: number): Promise<Read> => {
    if (res.status === 429 || res.status === 503) noteApiProblem(`${res.status} ${problemTypeOf(await res.json().catch(() => null))}`);
    const settled = readOfStatus(res, a.etag);
    // a 404 or a 410 is the API's word only by its own problem: the body names it, any other body names none
    if (settled?.kind === "gone" && (res.status === 404 || res.status === 410) && (res.headers.get("content-type") ?? "").includes("json")) return { ...settled, problem: problemNameOf(await res.json().catch(() => null)) };
    if (settled !== undefined) return settled;
    // read whole before it is parsed (0.12.15: an answer kept whole is measured by its own bytes)
    const text = res.text === undefined ? undefined : await res.text();
    const raw: unknown = text === undefined ? await res.json() : undefined;
    a.mark.bodyRead(performance.now() - headAt);
    const body: unknown = text === undefined ? raw : JSON.parse(text);
    if (body === null || typeof body !== "object" || !("data" in body)) return { kind: "fail" };
    const kept = trim(a.path, body);
    // an answer kept whole is measured by its own bytes; only a trimmed one is written again to be measured
    return { kind: "ok", envelope: kept, etag: res.headers.get("etag"), bytes: kept === body && text !== undefined ? Buffer.byteLength(text) : Buffer.byteLength(JSON.stringify(kept)), cacheControl: res.headers.get("cache-control"), age: res.headers.get("age") };
  };

  // the call of a read that holds its permit (`release`), begun at `t0`
  const callApi = async (a: ReadAsk, t0: number, release: () => void): Promise<Read> => {
    const { stop, mark, tell } = a;
    apiCalls++;
    const headers = apiHeaders(env);
    if (a.etag !== null) headers["if-none-match"] = a.etag;
    const leftMs = Math.min(a.callMs, a.timeoutMs - (performance.now() - t0));
    const deadline = readDeadline(Math.max(1, Math.ceil(leftMs)));
    const asked = tell === undefined ? a.url : withTold(a.url, tell, leftMs);
    // this read's body is one of the open ones (its permit returned at the head), and when the head was read
    let open = false;
    let headAt: number | undefined;
    const sentAt = performance.now();
    mark.calling();
    try {
      const res = await fetchImpl(asked, { headers, signal: stop === undefined ? deadline.signal : AbortSignal.any([deadline.signal, stop]) });
      // the permit covers the API's call and nothing of this process's own: it goes back the moment the answer's head
      // (status and headers) is read, before the body is read, decompressed, parsed, trimmed and measured. The API
      // compresses every body of a kilobyte or more, so reading one is several turns of this process's one event loop
      // (socket, zlib, stream); on a loop busy rendering, each turn waited behind a render while the permit was held,
      // the API long done (prod 2026-12-22: all 22 permits held, 47 reads queued, the API at 6.8 permits' worth of work)
      // Bounded: at most `WEB_API_BODIES_OPEN_MAX` bodies are read so across the process, one more keeps its permit until
      // it is read (the queue then holds the next call back). A permit kept past the head is on the page's line
      // (`heldOverMs`)
      headAt = performance.now();
      mark.called(headAt - sentAt);
      if (bodiesOpen < bodiesOpenMax) {
        bodiesOpen++;
        open = true;
        release();
        mark.heldOver(performance.now() - headAt);
      }
      return await answered(a, res, headAt);
    } catch {
      // no answer: the call's own deadline passed (before the answer, or while its body arrived) or the connection
      // failed; a read every caller gave up (`stop`) and an answer that came but could not be read are not that
      const stopped = stop?.aborted === true;
      return !stopped && (headAt === undefined || deadline.signal.aborted) ? { kind: "fail", unanswered: true } : { kind: "fail" };
    } finally {
      deadline.clear();
      if (headAt === undefined) mark.called(performance.now() - sentAt);
      if (open) bodiesOpen--;
      else if (headAt !== undefined) mark.heldOver(performance.now() - headAt);
      release();
    }
  };

  // one API call (`ReadAsk`). A read that cannot start with `LIMITER_MIN_START_MS` left fails at once (counted as the
  // limiter's)
  const read = async (a: ReadAsk): Promise<Read> => {
    const { timeoutMs, mark, tell } = a;
    const t0 = performance.now();
    // a call that could not finish is not started: less left than the least the API takes and the way back
    const least = tell === undefined ? LIMITER_LATE_START_MS : tell.minMs + tell.returnMs;
    const waitMs = timeoutMs - (tell === undefined ? LIMITER_MIN_START_MS : least);
    const waitSignal = anyOf(a.gone, a.stop);
    // the page's line (`page_timing`): this read waits, and for how long on a permit
    mark.waits();
    const release = await limiter.acquire(a.lane, waitMs, a.permits, waitSignal);
    mark.queued(performance.now() - t0);
    if (a.stop?.aborted === true) {
      release?.();
      return { kind: "fail" };
    }
    if (release === null) return limiterRefusal(t0, waitMs);
    // a grant delayed past the wait by a stalled loop may leave too little to answer: not started
    if (timeoutMs - (performance.now() - t0) <= (tell === undefined ? least : least - 1)) {
      release();
      return limiterRefusal(t0, waitMs);
    }
    return callApi(a, t0, release);
  };

  // A verified crawler's read of its page's own (`own`: first or essential) that got no answer from the API, with its
  // budget left (`timeoutMs` past the call's `callMs`, `crawlerWaitMs`): asked again (`ask`, given what is left), up
  // to `CRAWLER_READ_RETRIES` times. Prod 2026-12-22: the one call of an exit page's own read ended at the cache's
  // ceiling with about six of the crawler's eight seconds left, the page had no conditions and the crawler got a 503
  // (`verified_refused`), while the API's own log shows such reads answered in under a second. Each ask is one line at warn
  // (`crawler_read_again`, keyed by the API path's template), so the missed call stays counted when the page answers.
  // An answer the API gave (a refusal among them) and a read the site's limiter refused are not asked again here.
  // A GUARD, not the cure: why the site saw no answer in two seconds is being measured (the per-read queue and call
  // times of the page's timing line); revisit this once that is known.
  const crawlerAgain = async (r0: Read, path: ApiGetPath, own: boolean, started: number, timeoutMs: number, callMs: number, stop: AbortSignal | undefined, ask: (leftMs: number) => Promise<Read>): Promise<Read> => {
    let r = r0;
    if (!own || timeoutMs <= callMs || currentAgentClass() !== "search") return r;
    for (let n = 1; n <= CRAWLER_READ_RETRIES && r.kind === "fail" && r.unanswered === true && stop?.aborted !== true; n++) {
      const left = timeoutMs - (now() - started);
      if (left <= LIMITER_MIN_START_MS) break;
      // never under load: with every permit held and a read queued, another call would go ahead of people's reads
      // (the first lane) while the API is slow for everyone; the read then stays failed, as before this guard
      const st = limiter.stats();
      if (st.inFlight >= st.max && st.queued > 0) break;
      logLine(40, { kind: "crawler_read_again", key: path, ms: Math.round(now() - started), count: n }, "a verified crawler's own read got no answer from the API (its call's deadline passed, or the connection failed): asked again inside the crawler's budget");
      r = await ask(left);
    }
    return r;
  };

  // `partsOf`: each part's last good answer after `envelope` (read at `at`): its own parts, else the ones held before
  // that are no older than `maxStaleMs`; and the heap the held ones cost beyond the envelope's
  const partsAfter = (rule: CacheRule, envelope: ApiEnvelope<unknown>, at: number, before: ReadonlyMap<string, Part> | undefined): { parts: Map<string, Part>; bytes: number } | undefined => {
    if (rule.partsOf === undefined) return undefined;
    const parts = new Map<string, Part>();
    let bytes = 0;
    for (const [k, v] of before ?? []) {
      if (now() - v.at > rule.maxStaleMs) continue;
      parts.set(k, v);
    }
    for (const [k, v] of Object.entries(rule.partsOf(envelope))) parts.set(k, { value: v, at });
    for (const v of parts.values()) if (v.at !== at) bytes += Math.ceil(Buffer.byteLength(JSON.stringify(v.value) ?? "") * HEAP_FACTOR);
    return { parts, bytes };
  };
  const partsNow = (rule: CacheRule, parts: ReadonlyMap<string, Part> | undefined): { parts?: Readonly<Record<string, HeldPart>> } => {
    if (parts === undefined) return {};
    const out: Record<string, HeldPart> = {};
    for (const [k, v] of parts) if (now() - v.at <= rule.maxStaleMs) out[k] = { value: v.value, ageMs: now() - v.at };
    return { parts: out };
  };

  // a read that did not answer in time: the copy held within the rule's stale time, else an error
  const missOf = (key: string, rule: CacheRule): CachedAnswer<unknown> => {
    const last = heldOf(key);
    if (last === undefined) return { state: "error" };
    const age = now() - last.storedAt;
    return age <= rule.maxStaleMs ? { state: "stale", envelope: last.envelope, ageMs: age, ...partsNow(rule, last.parts) } : { state: "error" };
  };

  // one caller's wait on a running read: with no `signal` the read is kept for it; with one, the caller is answered as a
  // missed read when it aborts, and the read is dropped once no caller is left waiting on it
  const waitOn = async (f: Flight, signal: AbortSignal | undefined, key: string, rule: CacheRule): Promise<CachedAnswer<unknown>> => {
    if (signal === undefined) {
      f.kept = true;
      return f.p;
    }
    f.waiting++;
    let leave: (() => void) | undefined;
    const given = new Promise<CachedAnswer<unknown>>((resolve) => {
      leave = (): void => {
        f.waiting--;
        // dropped: no caller is left on it, so the next caller of the key starts a read of its own, never joins this one
        if (!f.kept && f.waiting === 0) {
          f.stop.abort();
          if (inflight.get(f.slot) === f) inflight.delete(f.slot);
        }
        resolve(missOf(key, rule));
      };
      if (signal.aborted) leave();
      else signal.addEventListener("abort", leave, { once: true });
    });
    try {
      return await Promise.race([f.p, given]);
    } finally {
      if (leave !== undefined) signal.removeEventListener("abort", leave);
    }
  };

  // whether a held copy answers without a call: a fresh one; an ahead refresh asks when the copy has `aheadMs` or less of
  // its fresh time left
  const answersFresh = (held: Entry, aheadMs: number | undefined): boolean => {
    const age = now() - held.storedAt;
    return age <= held.freshMs && (aheadMs === undefined || held.freshMs - age > aheadMs);
  };

  // the reads of one stored answer: the call, and those a refusal or a missed answer leaves time for
  const readStored = async (a: StoredAsk, held: Entry | undefined): Promise<Read> => {
    const { essential, first, stop, timeoutMs } = a;
    const ask: ReadAsk = { url: a.url, path: a.path, etag: held?.etag ?? null, timeoutMs, lane: storedLane(essential, first, o.background === true), permits: a.permits, callMs: a.callMs, stop, gone: undefined, mark: a.mark };
    const started = now();
    let r = await read({ ...ask, tell: a.tell });
    // an essential read the API's admission refused, with no copy to answer from: asked again after a pause (at least
    // the refusal's Retry-After), every attempt within the one deadline of the caller (`timeoutMs` in all); no attempt
    // when what is left of it is less than the pause and `ESSENTIAL_MIN_ATTEMPT_MS`, and none when the Retry-After alone
    // is longer than what is left: the read fails at once rather than wait to fail
    for (let n = 1; essential && !stop.aborted && held === undefined && r.kind === "fail" && r.refused === true && n <= ESSENTIAL_RETRIES; n++) {
      const left = timeoutMs - (now() - started);
      if (r.retryAfterMs !== undefined && r.retryAfterMs > left) break;
      const pause = Math.max(ESSENTIAL_RETRY_PAUSE_MS * n, r.retryAfterMs ?? 0);
      if (left < pause + ESSENTIAL_MIN_ATTEMPT_MS) break;
      await sleep(pause);
      r = await read({ ...ask, etag: null, timeoutMs: left - pause, lane: "first" });
    }
    // a verified crawler's own read the API did not answer, with no copy to answer from: asked again inside its budget
    if (missOf(a.key, a.rule).state !== "error") return r;
    return crawlerAgain(r, a.path, essential || first, started, timeoutMs, a.callMs, stop, (left) => read({ ...ask, timeoutMs: left, lane: "first" }));
  };

  // a new answer, kept as the rule says and handed on
  const keepAnswer = (a: StoredAsk, r: ReadOf<"ok">): CachedAnswer<unknown> => {
    const { key, path, rule } = a;
    if (rule.holdByAnswer === true) {
      // held only as the answer says, from its generation; an answer that may not be held ends the copy before it
      const hold = answerHoldMs(r.cacheControl, r.age);
      if (hold === null) drop(key);
      else store(key, { envelope: r.envelope, etag: r.etag, storedAt: now(), bytes: heldBytesOf(key, r.bytes), freshMs: hold, path });
      count(path, "read");
      return { state: "fresh", envelope: r.envelope, ageMs: 0 };
    }
    const after = partsAfter(rule, r.envelope, now(), entries.get(key)?.parts);
    if (!readersOnly(rule, a.tell, r)) {
      const bytes = heldBytesOf(key, r.bytes) + (after?.bytes ?? 0);
      store(key, { envelope: r.envelope, etag: r.etag, storedAt: now(), bytes, freshMs: freshMsOf(rule, r.cacheControl), path, ...(after === undefined ? {} : { parts: after.parts }) });
    }
    count(path, "read");
    return { state: "fresh", envelope: r.envelope, ageMs: 0, ...partsNow(rule, after?.parts) };
  };

  // the held copy confirmed by a 304
  const confirmHeld = (a: StoredAsk, r: ReadOf<"not-modified">, last: Entry): CachedAnswer<unknown> => {
    const { key, rule } = a;
    count(a.path, "revalidated");
    const hold = rule.holdByAnswer === true ? answerHoldMs(r.cacheControl, r.age) : freshMsOf(rule, r.cacheControl);
    // under `holdByAnswer` the same answer, newly dated by the API: held for what this one says, or no longer
    if (hold === null) drop(key);
    else {
      last.storedAt = now();
      last.freshMs = hold;
      touch(key, last);
    }
    // the copy is the same answer, so its own parts keep their time: the revalidation does not restart them
    return { state: "fresh", envelope: last.envelope, ageMs: 0, ...(rule.holdByAnswer === true ? {} : partsNow(rule, last.parts)) };
  };

  // a read that failed: the held copy within its stale time, else an error
  const answerFailed = (a: StoredAsk, r: ReadOf<"fail">, last: Entry | undefined): CachedAnswer<unknown> => {
    const { path, rule } = a;
    // a read the site's own limiter refused: told apart on the page's line and the minute line by whether a copy answered
    const refused = (served: boolean): void => {
      if (r.limiter !== true) return;
      noteApiProblem(served ? LIMITER_STALE : LIMITER_COLD);
      count(path, served ? "refused_stale" : "refused_cold");
    };
    const age = last === undefined ? 0 : now() - last.storedAt;
    // an ahead refresh that failed leaves a copy still inside its fresh time fresh (a visitor who joined it gets that copy)
    const stillFresh = last !== undefined && a.aheadMs !== undefined && age <= last.freshMs;
    if (last === undefined || (!stillFresh && age > rule.maxStaleMs)) {
      refused(false);
      count(path, "error");
      return { state: "error" };
    }
    refused(true);
    const state = stillFresh ? "fresh" : "stale";
    count(path, state);
    return { state, envelope: last.envelope, ageMs: age, ...partsNow(rule, last.parts) };
  };

  const answer = async (a: StoredAsk): Promise<CachedAnswer<unknown>> => {
    const { key, path, rule } = a;
    const held = heldOf(key);
    if (held !== undefined && answersFresh(held, a.aheadMs)) {
      touch(key, held);
      count(path, "fresh");
      return { state: "fresh", envelope: held.envelope, ageMs: now() - held.storedAt, ...partsNow(rule, held.parts) };
    }
    const r = await readStored(a, held);
    if (r.kind === "ok") return keepAnswer(a, r);
    if (r.kind === "gone") {
      drop(key);
      count(path, "error");
      return answerOfGone(r);
    }
    const last = entries.get(key);
    if (r.kind === "fail") return answerFailed(a, r, last);
    if (last !== undefined) return confirmHeld(a, r, last);
    count(path, "error");
    return { state: "error" };
  };

  // `rejoin`: a verified crawler that joined a shorter read (a person's) which missed may start its own read, once
  const get = async <T, P extends ApiGetPath = ApiGetPath>(path: P, params: ApiParams<P> | undefined, opt: CachedReadOptions, rejoin: boolean, mark: ReadMark): Promise<CachedAnswer<T>> => {
    const t0 = now();
    const url = apiUrlOf(o.baseUrl, path, params, opt.apiLang);
    // the API call's own deadline; a verified crawler's read may wait longer for its permit (`crawlerWaitMs`)
    const callMs = Math.min(opt.timeoutMs ?? maxTimeoutMs, maxTimeoutMs);
    const timeoutMs = crawlerWaitMs(opt.timeoutMs, callMs, opt.waitMs);
    const policy = policyOf(path, params);
    const consent = (params as Readonly<Record<string, unknown>> | undefined)?.[CONSENT_PARAM] !== undefined;
    if (opt.visitor === true || consent || policy === "never" || NEVER_CACHED.has(path)) {
      // a per-visitor read is never the background's: a visitor waits on it
      const own = opt.essential === true || opt.first === true;
      const gone = givenUpBy(timeoutMs, callMs);
      const ask: ReadAsk = { url, path, etag: null, timeoutMs, lane: own ? "first" : "card", permits: opt.permits ?? 1, callMs, stop: opt.signal, gone, mark };
      const r = await crawlerAgain(await read({ ...ask, tell: opt.tell }), path, own, t0, timeoutMs, callMs, opt.signal, (left) => read({ ...ask, timeoutMs: left, lane: "first" }));
      if (r.kind === "ok") return { state: "fresh", envelope: r.envelope as ApiEnvelope<T>, ageMs: 0 };
      return r.kind === "gone" ? answerOfGone(r) : { state: "error" };
    }
    const key = cacheKey(url);
    // this caller's own give-up: its option's signal and, for a long wait, its client gone; never the shared read's
    const giveUp = anyOf(givenUpBy(timeoutMs, callMs), opt.signal);
    // a read that tells its deadline runs beside the others of its key: its answer may be cut to that deadline
    const slot = opt.tell === undefined ? key : `${key} ${opt.tell.param}`;
    const running = inflight.get(slot);
    if (running !== undefined) {
      // a visitor never waits on an ahead refresh while the copy it refreshes is fresh: the copy answers
      const held = entries.get(key);
      if (running.ahead && opt.aheadMs === undefined && held !== undefined && now() - held.storedAt <= held.freshMs) {
        touch(key, held);
        count(path, "fresh");
        return { state: "fresh", envelope: held.envelope as ApiEnvelope<T>, ageMs: now() - held.storedAt, ...partsNow(policy, held.parts) };
      }
      // the running read a verified crawler's longer wait (`crawlerWaitMs`): a caller whose own deadline ends first (a
      // person's) waits no longer than its own, then is answered as a failed read of its own would be, the copy held
      // within the rule's stale time, else an error; any other running read is joined as before
      const ownMs = Math.ceil(timeoutMs);
      count(path, "joined");
      mark.waits(true);
      if (!running.crawler || now() + ownMs >= running.endsAt) {
        const joined = (await waitOn(running, giveUp, key, policy)) as CachedAnswer<T>;
        // a verified crawler that joined a shorter read (a person's) does not take that read's miss as its own: with
        // its budget left past a permit's minimum it reads the key itself, once, within what is left
        const left = timeoutMs - (now() - t0);
        const missed = joined.state === "error" || joined.state === "stale";
        // cut to the deadline of the call it shared, with time left for one of its own
        if (rejoin && opt.tell !== undefined && joined.state === "fresh" && opt.tell.cut(joined.envelope) && left >= opt.tell.minMs + opt.tell.returnMs) return get<T, P>(path, params, { ...opt, timeoutMs: left }, false, mark);
        if (!rejoin || running.crawler || timeoutMs <= callMs || !missed || left <= LIMITER_MIN_START_MS) return joined;
        return get<T, P>(path, params, { ...opt, timeoutMs: left, ...(opt.waitMs === undefined ? {} : { waitMs: left }) }, false, mark);
      }
      let timer: ReturnType<typeof setTimeout> | undefined;
      const own = new Promise<CachedAnswer<unknown>>((resolve) => {
        timer = setTimeout(() => resolve(missOf(key, policy)), ownMs);
      });
      try {
        return (await Promise.race([waitOn(running, giveUp, key, policy), own])) as CachedAnswer<T>;
      } finally {
        clearTimeout(timer);
      }
    }
    // an ahead refresh is the page's own read, so it starts before the cards' when calls queue
    const ahead = opt.aheadMs !== undefined;
    const stop = new AbortController();
    // a dropped read (`waitOn`) left the map already; when it settles it must not remove the read that took its place
    const settled = { flight: undefined as Flight | undefined };
    const stored: StoredAsk = { key, url, path, rule: policy, timeoutMs, callMs, essential: opt.essential === true, first: opt.first === true || ahead, permits: opt.permits ?? 1, aheadMs: opt.aheadMs, stop: stop.signal, mark, tell: opt.tell };
    const p = answer(stored).finally(() => {
      if (inflight.get(slot) === settled.flight) inflight.delete(slot);
    });
    const flight: Flight = { p, ahead, endsAt: now() + timeoutMs, crawler: timeoutMs > callMs, stop, waiting: 0, kept: false, slot };
    settled.flight = flight;
    inflight.set(slot, flight);
    return (await waitOn(flight, giveUp, key, policy)) as CachedAnswer<T>;
  };
  return {
    get: async <T, P extends ApiGetPath = ApiGetPath>(path: P, params: ApiParams<P> | undefined, opt: CachedReadOptions) => {
      // the page's read wait (`page_timing`): the time any read of the request was pending
      const ended = readBegins();
      try {
        return await get<T, P>(path, params, opt, true, ended);
      } finally {
        ended();
      }
    },
    stats: () => ({ entries: entries.size, bytes, budgetBytes, apiCalls, pinned: [...entries.values()].filter((e) => e.pinned === true).length, pinnedBytes, shelved: shelf.size, shelfBytes }),
    pin: (path, params, opt) => {
      pinnedKeys.add(cacheKey(apiUrlOf(o.baseUrl, path, params, opt.apiLang)));
    },
    holds: (path, params, opt) => {
      const held = entries.get(cacheKey(apiUrlOf(o.baseUrl, path, params, opt.apiLang)));
      return held !== undefined && now() - held.storedAt <= held.freshMs;
    },
    forget: (path, params, opt) => {
      drop(cacheKey(apiUrlOf(o.baseUrl, path, params, opt.apiLang)));
    },
  };
}
