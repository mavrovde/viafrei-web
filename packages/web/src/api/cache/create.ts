/** A cache of the API's reads, made of its parts: who is answered from the heap, who joins a running read, who starts one. */
import { API_MAX_TIMEOUT_MS, apiUrlOf, type ApiGetPath, type ApiLang, type ApiParams } from "../client.js";
import { noteFailedRead } from "../../lib/failed-reads.js";
import { OLD_SPACE_BYTES } from "../../lib/heap-budget.js";
import { readBegins, type ReadMark } from "../../lib/page-timing.js";
import { outsideRequests } from "../../lib/outside-requests.js";
import { processEnv } from "../../lib/process-env.js";
import { readSetting } from "../../lib/settings.js";
import { crawlerAgain } from "./again.js";
import { createCaller, type ReadAsk } from "./call.js";
import { anyOf, crawlerWaitMs, givenUpBy, LIMITER_MIN_START_MS, toldLeastMs } from "./deadlines.js";
import { createFlights } from "./flights.js";
import { isFresh } from "./freshness.js";
import { heapBoundsOf } from "./heap.js";
import { copyAnswer, missedAnswer } from "./held-answer.js";
import { API_MAX_IN_FLIGHT, createApiLimiter } from "./limiter.js";
import { createCacheLines, type RouteOutcome } from "./lines.js";
import { answerOfGone } from "./outcome.js";
import { type CacheRule, checkRules, DEFAULT_RULE, isVisitorsOwn, policyOf, shelfStaleMsOf } from "./rule.js";
import { createStore } from "./store.js";
import { createStoredRead } from "./stored-read.js";
import type { ApiCache, ApiCacheOptions, CachedAnswer, CachedReadOptions } from "./types.js";

/** The key of one read: the exact URL the API is asked, its `lang` among its parameters. */
export function cacheKey(url: string): string {
  return url;
}

type Answer = CachedAnswer<unknown>;
/** One caller's read: what it asked, its deadlines, when it began and its page's mark. */
type Ask = {
  readonly path: ApiGetPath;
  readonly params: unknown;
  readonly url: string;
  readonly opt: CachedReadOptions;
  readonly timeoutMs: number;
  readonly callMs: number;
  readonly began: number;
  readonly mark: ReadMark;
};
/** A read that may be shared: its key and rule, its place among the running reads, and its caller's own give-up. */
type SharedAsk = Ask & { readonly key: string; readonly rule: CacheRule; readonly slot: string; readonly giveUp: AbortSignal | undefined };

/** Notes an answer its caller cannot use, against the caller's own request: of a shared read each page says what it lacks. */
function noteFailure(path: ApiGetPath, a: Answer): void {
  if (a.state === "error" && a.why !== "given-up") noteFailedRead(path, a.why ?? "unreadable");
  // a 404 that is not the API's own word on the address says nothing about it
  if (a.state === "not-found" && a.said !== true) noteFailedRead(path, "status 404");
}

export function createApiCache(o: ApiCacheOptions): ApiCache {
  const now = o.now ?? Date.now;
  const oldSpaceBytes = o.oldSpaceBytes ?? OLD_SPACE_BYTES;
  const bounds = heapBoundsOf(o, oldSpaceBytes);
  const maxTimeoutMs = o.maxTimeoutMs ?? API_MAX_TIMEOUT_MS;
  if (!(maxTimeoutMs > 0)) throw new Error("api cache: the read deadline must be above zero");
  const rules = o.rules ?? {};
  const defaultRule = o.defaultRule ?? DEFAULT_RULE;
  checkRules(rules, defaultRule);
  const limiter = o.limiter ?? createApiLimiter(o.maxInFlight ?? API_MAX_IN_FLIGHT);
  const env = o.env ?? processEnv();
  const lines = createCacheLines({ name: o.name, routesLine: o.routesLine, heapUsed: o.heapUsed, now });
  const store = createStore({ bounds, oldSpaceBytes, shelfStaleMs: (path) => shelfStaleMsOf(rules, path), now, lines });
  const flights = createFlights();
  const { read, calls } = createCaller({ fetchImpl: o.fetchImpl ?? ((url, init) => fetch(url, init)), env, limiter, bodiesOpenMax: readSetting("apiBodiesOpenMax", env), trim: o.trim });
  const count = (path: ApiGetPath, outcome: RouteOutcome): void => lines.count(path, outcome, store.view);
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const storedRead = createStoredRead({ store, limiter, read, count, now, sleep, background: o.background === true });
  // a shared read's caller answered before it ends: it gave up, or its own shorter deadline passed
  const missed = (a: SharedAsk, why: "given-up" | "deadline"): Answer => missedAnswer(store.held(a.key), a.rule, now(), why);
  lines.made(store.view);

  // a per-visitor read is never the background's: a visitor waits on it
  const readVisitors = async (a: Ask): Promise<Answer> => {
    const { opt, path, timeoutMs, callMs } = a;
    const own = opt.essential === true || opt.first === true;
    const ask: ReadAsk = { url: a.url, path, etag: null, timeoutMs, lane: own ? "first" : "card", permits: opt.permits ?? 1, callMs, stop: opt.signal, gone: givenUpBy(timeoutMs, callMs), mark: a.mark };
    const r = await crawlerAgain(await read({ ...ask, tell: opt.tell }), { path, own, started: a.began, timeoutMs, callMs, stop: opt.signal, ask: (left) => read({ ...ask, timeoutMs: left, lane: "first" }) }, limiter, now);
    if (r.kind === "ok") return { state: "fresh", envelope: r.envelope, ageMs: 0 };
    return r.kind === "gone" ? answerOfGone(r) : { state: "error", why: r.kind === "fail" ? r.why : "status 304" };
  };

  type Running = NonNullable<ReturnType<typeof flights.of>>;
  // a caller whose own deadline ends before a verified crawler's longer read does (a person's) waits no longer than its
  // own, then is answered as a failed read of its own would be
  const waitOwn = async (a: SharedAsk, running: Running, ownMs: number): Promise<Answer> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const own = new Promise<Answer>((resolve) => {
      timer = setTimeout(() => resolve(missed(a, "deadline")), ownMs);
    });
    try {
      return await Promise.race([flights.wait(running, a.giveUp, () => missed(a, "given-up")), own]);
    } finally {
      clearTimeout(timer);
    }
  };

  // a caller on a shared read to its end; `rejoin`: it may start a read of its own, once, when the shared one does not serve it
  const waitShared = async (a: SharedAsk, running: Running, rejoin: boolean): Promise<Answer> => {
    const { opt, timeoutMs } = a;
    const joined = await flights.wait(running, a.giveUp, () => missed(a, "given-up"));
    const left = timeoutMs - (now() - a.began);
    if (!rejoin) return joined;
    // cut to the deadline of the call it shared, with time left for one of its own
    if (opt.tell !== undefined && joined.state === "fresh" && opt.tell.cut(joined.envelope) && left >= toldLeastMs(opt.tell)) return get(a.path, a.params, { ...opt, timeoutMs: left }, false, a.mark);
    // a verified crawler that joined a shorter read (a person's) does not take that read's miss as its own: with its
    // budget left past a permit's minimum it reads the key itself, once, within what is left
    const isMiss = joined.state === "error" || joined.state === "stale";
    if (running.crawler || timeoutMs <= a.callMs || !isMiss || left <= LIMITER_MIN_START_MS) return joined;
    return get(a.path, a.params, { ...opt, timeoutMs: left, ...(opt.waitMs === undefined ? {} : { waitMs: left }) }, false, a.mark);
  };

  // a caller on a read already running
  const join = (a: SharedAsk, running: Running, rejoin: boolean): Promise<Answer> => {
    // a visitor never waits on an ahead refresh while the copy it refreshes is fresh: the copy answers
    const held = store.peek(a.key);
    if (running.ahead && a.opt.aheadMs === undefined && held !== undefined && isFresh(held, now())) {
      store.touch(a.key);
      count(a.path, "fresh");
      return Promise.resolve(copyAnswer("fresh", held, a.rule, now()));
    }
    const ownMs = Math.ceil(a.timeoutMs);
    count(a.path, "joined");
    a.mark.waits(true);
    return running.crawler && now() + ownMs < running.endsAt ? waitOwn(a, running, ownMs) : waitShared(a, running, rejoin);
  };

  const start = async (a: SharedAsk): Promise<Answer> => {
    const { opt, timeoutMs, callMs, key, path, slot } = a;
    // an ahead refresh is the page's own read, so it starts before the cards' when calls queue
    const ahead = opt.aheadMs !== undefined;
    const ask = { key, url: a.url, path, rule: a.rule, timeoutMs, callMs, essential: opt.essential === true, first: opt.first === true || ahead, permits: opt.permits ?? 1, aheadMs: opt.aheadMs, mark: a.mark, tell: opt.tell };
    const flight = flights.start({ ahead, endsAt: now() + timeoutMs, crawler: timeoutMs > callMs, slot }, (stop) => storedRead({ ...ask, stop }));
    return await flights.wait(flight, a.giveUp, () => missed(a, "given-up"));
  };

  // a copy past its fresh time that answers all the same (`CacheRule.askBehind`), and the ask that renews it: no
  // request's own, so it has no crawler's longer wait and counts on no page's line
  const behind = (a: SharedAsk, running: Running | undefined): Answer | null => {
    const held = a.rule.askBehind === true ? store.held(a.key) : undefined;
    if (held === undefined || isFresh(held, now()) || now() - held.storedAt > a.rule.maxStaleMs) return null;
    if (running === undefined)
      outsideRequests(() => {
        const mark = readBegins();
        void start({ ...a, opt: {}, timeoutMs: maxTimeoutMs, callMs: maxTimeoutMs, began: now(), mark, giveUp: undefined }).finally(mark);
      });
    count(a.path, "stale");
    return copyAnswer("stale", held, a.rule, now());
  };

  const get = (path: ApiGetPath, params: unknown, opt: CachedReadOptions, rejoin: boolean, mark: ReadMark): Promise<Answer> => {
    const began = now();
    const url = apiUrlOf(o.baseUrl, path, params as ApiParams<ApiGetPath> | undefined, opt.apiLang);
    // the API call's own deadline; a verified crawler's read may wait longer for its permit (`crawlerWaitMs`)
    const callMs = Math.min(opt.timeoutMs ?? maxTimeoutMs, maxTimeoutMs);
    const timeoutMs = crawlerWaitMs(opt.timeoutMs, callMs, opt.waitMs);
    const ask: Ask = { path, params, url, opt, timeoutMs, callMs, began, mark };
    const rule = policyOf(rules, defaultRule, path, params);
    if (rule === "never" || isVisitorsOwn(path, params, opt.visitor)) return readVisitors(ask);
    const key = cacheKey(url);
    // a read that tells its deadline runs beside the others of its key: its answer may be cut to that deadline
    const slot = opt.tell === undefined ? key : `${key} ${opt.tell.param}`;
    // this caller's own give-up: its option's signal and, for a long wait, its client gone; never the shared read's
    const shared: SharedAsk = { ...ask, key, rule, slot, giveUp: anyOf(givenUpBy(timeoutMs, callMs), opt.signal) };
    const running = flights.of(slot);
    const old = behind(shared, running);
    if (old !== null) return Promise.resolve(old);
    return running === undefined ? start(shared) : join(shared, running, rejoin);
  };

  const keyOf = <P extends ApiGetPath>(path: P, params: ApiParams<P> | undefined, opt: { readonly apiLang?: ApiLang }): string => cacheKey(apiUrlOf(o.baseUrl, path, params, opt.apiLang));
  return {
    get: async <T, P extends ApiGetPath = ApiGetPath>(path: P, params: ApiParams<P> | undefined, opt: CachedReadOptions) => {
      // the page's read wait (`page_timing`): the time any read of the request was pending
      const ended = readBegins();
      try {
        const answer = await get(path, params, opt, true, ended);
        if (opt.guess !== true) noteFailure(path, answer);
        return answer as CachedAnswer<T>;
      } finally {
        ended();
      }
    },
    stats: () => {
      const { entries, bytes, budgetBytes } = store.view.cache();
      const shelf = store.view.shelf();
      return { entries, bytes, budgetBytes, apiCalls: calls(), pinned: store.pinned(), pinnedBytes: store.view.pin().pinnedBytes, shelved: shelf.entries, shelfBytes: shelf.bytes };
    },
    pin: (path, params, opt) => store.pin(keyOf(path, params, opt)),
    holds: (path, params, opt) => {
      const held = store.peek(keyOf(path, params, opt));
      return held !== undefined && isFresh(held, now());
    },
    forget: (path, params, opt) => store.drop(keyOf(path, params, opt)),
  };
}
