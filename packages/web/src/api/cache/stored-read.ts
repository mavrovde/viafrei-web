/** One read of an answer that may be kept: the held copy while it is fresh, else the API's answer, kept as its rule says. */
import type { ApiGetPath } from "../client.js";
import { LIMITER_COLD, LIMITER_STALE, noteApiProblem } from "../../lib/api-problems.js";
import type { ReadMark } from "../../lib/page-timing.js";
import { crawlerAgain, essentialPauseMs } from "./again.js";
import type { ReadAsk } from "./call.js";
import { storedLane } from "./deadlines.js";
import { afterFailure, answersFresh, cacheControlOf, holdMsOf } from "./freshness.js";
import { heldBytesOf } from "./heap.js";
import { copyAnswer, missedAnswer, partsAfter } from "./held-answer.js";
import type { ApiLimiter } from "./limiter.js";
import type { RouteOutcome } from "./lines.js";
import { answerOfGone, type Read, type ReadOf } from "./outcome.js";
import type { CacheRule } from "./rule.js";
import type { Entry, Store } from "./store.js";
import type { CachedAnswer, TellDeadline } from "./types.js";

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

/** What the reads of one cache work with. */
type StoredReads = {
  readonly store: Store;
  readonly limiter: ApiLimiter;
  readonly read: (a: ReadAsk) => Promise<Read>;
  readonly count: (path: ApiGetPath, outcome: RouteOutcome) => void;
  readonly now: () => number;
  readonly sleep: (ms: number) => Promise<void>;
  /** The cache's own reads are the limiter's background lane (`ApiCacheOptions.background`). */
  readonly background: boolean;
};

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

/** The read of a stored answer (`StoredAsk`) in a cache made of `o`. */
export function createStoredRead(o: StoredReads): (a: StoredAsk) => Promise<CachedAnswer<unknown>> {
  const { store, read, count, now } = o;

  // the reads of one stored answer: the call, and those a refusal or a missed answer leaves time for
  const readStored = async (a: StoredAsk, held: Entry | undefined): Promise<Read> => {
    const { essential, first, stop, timeoutMs, path, callMs } = a;
    const ask: ReadAsk = { url: a.url, path, etag: held?.etag ?? null, timeoutMs, lane: storedLane(essential, first, o.background), permits: a.permits, callMs, stop, gone: undefined, mark: a.mark };
    const started = now();
    let r = await read({ ...ask, tell: a.tell });
    // an essential read the API's admission refused, with no copy to answer from: asked again after a pause, every
    // attempt within the one deadline of the caller (`timeoutMs` in all)
    for (let n = 1; essential && !stop.aborted && held === undefined && r.kind === "fail" && r.refused === true; n++) {
      const left = timeoutMs - (now() - started);
      const pause = essentialPauseMs(n, r, left);
      if (pause === null) break;
      await o.sleep(pause);
      r = await read({ ...ask, etag: null, timeoutMs: left - pause, lane: "first" });
    }
    // a verified crawler's own read the API did not answer, with no copy to answer from: asked again inside its budget
    if (missedAnswer(store.held(a.key), a.rule, now()).state !== "error") return r;
    return crawlerAgain(r, { path, own: essential || first, started, timeoutMs, callMs, stop, ask: (left) => read({ ...ask, timeoutMs: left, lane: "first" }) }, o.limiter, now);
  };

  // a new answer, kept as the rule says and handed on
  const keepAnswer = (a: StoredAsk, r: ReadOf<"ok">): CachedAnswer<unknown> => {
    const { key, path, rule } = a;
    const { envelope, etag } = r;
    const at = now();
    // an answer held only as it says itself (`holdByAnswer`) keeps no parts
    const after = rule.holdByAnswer === true ? undefined : partsAfter(rule, envelope, at, store.peek(key)?.parts);
    const copy = { envelope, etag, storedAt: at, path, ...(after === undefined ? {} : { parts: after.parts }) };
    const freshMs = holdMsOf(rule, r);
    // an answer that may not be held ends the copy before it; one that is its reader's alone leaves it as it was
    if (freshMs === null) store.drop(key);
    else if (rule.holdByAnswer === true || !readersOnly(rule, a.tell, r)) store.put(key, { ...copy, bytes: heldBytesOf(key, r.bytes) + (after?.bytes ?? 0), freshMs });
    count(path, "read");
    return copyAnswer("fresh", copy, rule, at);
  };

  // the held copy confirmed by a 304: the same answer, so its own parts keep their time
  const confirmHeld = (a: StoredAsk, r: ReadOf<"not-modified">, last: Entry): CachedAnswer<unknown> => {
    const { key, rule } = a;
    count(a.path, "revalidated");
    const at = now();
    const freshMs = holdMsOf(rule, r);
    if (freshMs === null) store.drop(key);
    else store.confirm(key, at, freshMs);
    return copyAnswer("fresh", { ...last, storedAt: at }, rule, at);
  };

  // a read that failed: the held copy within its stale time, else an error
  const answerFailed = (a: StoredAsk, r: ReadOf<"fail">, last: Entry | undefined): CachedAnswer<unknown> => {
    const { path, rule } = a;
    const at = now();
    const state = last === undefined ? "error" : afterFailure(last, a.aheadMs, rule.maxStaleMs, at);
    // a read the site's own limiter refused: told apart on the page's line and the minute line by whether a copy answered
    if (r.limiter === true) {
      noteApiProblem(state === "error" ? LIMITER_COLD : LIMITER_STALE);
      count(path, state === "error" ? "refused_cold" : "refused_stale");
    }
    count(path, state);
    return last === undefined || state === "error" ? { state: "error" } : copyAnswer(state, last, rule, at);
  };

  return async (a) => {
    const { key, path, rule } = a;
    const held = store.held(key);
    if (held !== undefined && answersFresh(held, a.aheadMs, now())) {
      store.touch(key);
      count(path, "fresh");
      return copyAnswer("fresh", held, rule, now());
    }
    const r = await readStored(a, held);
    if (r.kind === "ok") return keepAnswer(a, r);
    if (r.kind === "gone") {
      store.drop(key);
      count(path, "error");
      return answerOfGone(r);
    }
    const last = store.peek(key);
    if (r.kind === "fail") return answerFailed(a, r, last);
    if (last !== undefined) return confirmHeld(a, r, last);
    count(path, "error");
    return { state: "error" };
  };
}
