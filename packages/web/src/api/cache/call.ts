/** One API call: its wait for a permit, the call under its deadline, and its body read once the permit is given back. */
import { apiHeaders, readDeadline, type ApiEnvelope, type ApiFetch, type ApiGetPath, type ApiResponse } from "../client.js";
import { LIMITER_PROBLEM, noteApiMost, noteApiProblem, problemNameOf, problemTypeOf } from "../../lib/api-problems.js";
import type { ReadMark } from "../../lib/page-timing.js";
import type { Env } from "../../lib/process-env.js";
import { anyOf, isTooLate, permitWaitMs, withTold } from "./deadlines.js";
import type { ApiLane } from "./limiter-queue.js";
import type { ApiLimiter, Release } from "./limiter.js";
import { holdHeaders, readOfStatus, saysJson, type Read } from "./outcome.js";
import type { TellDeadline } from "./types.js";

/**
 * One API call to make (`read`): `timeoutMs` is its whole time, the wait for a slot of the limiter and the call itself,
 * the call at most `callMs` (a verified crawler's wait may be longer than its call, `crawlerWaitMs`). `stop`: every caller
 * gave the read up (`CachedReadOptions.signal`): queued, it leaves the queue; in flight, its call is aborted. Neither is a
 * refusal, so neither is counted as the limiter's. `gone`: the one caller's client is gone (`givenUpBy`): queued, the read
 * leaves the queue. Only an unshared read (a visitor's, a never-cached path) has it: a shared read is one caller's no
 * more, so its callers give it up through `Flights.wait`, and it stops only when none is left waiting (`stop`).
 */
export type ReadAsk = {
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

/**
 * The answers of this process whose bodies are being read with their permit already returned:
 * counted across the caches, as the permits are, and never above `WEB_API_BODIES_OPEN_MAX`.
 */
let bodiesOpen = 0;
/** The bodies being read outside a permit, now (tests, and the bound's own proof). */
export const apiBodiesOpen = (): number => bodiesOpen;

type CallerOptions = {
  readonly fetchImpl: ApiFetch;
  readonly env: Env;
  readonly limiter: ApiLimiter;
  readonly bodiesOpenMax: number;
  readonly trim: ((path: ApiGetPath, envelope: ApiEnvelope<unknown>) => ApiEnvelope<unknown>) | undefined;
};

/** The body read as JSON, or null for one that is none. */
const jsonOrNull = (res: ApiResponse): Promise<unknown> => res.json().catch(() => null);

/** The calls of one cache: `read` makes one (`ReadAsk`), `calls` counts those sent. */
export function createCaller(o: CallerOptions): { readonly read: (a: ReadAsk) => Promise<Read>; readonly calls: () => number } {
  const { limiter } = o;
  let calls = 0;

  // what the limiter held at a refusal, on the page's own line (`LIMITER_DIAGNOSTICS`)
  const limiterRefusal = (t0: number, waitMs: number): Read => {
    noteApiProblem(LIMITER_PROBLEM);
    if (waitMs > 0) noteApiMost("limiter_late_ms", Math.max(0, performance.now() - t0 - waitMs));
    else noteApiProblem("limiter_no_time");
    const st = limiter.stats();
    noteApiMost("limiter_in_flight", st.inFlight);
    noteApiMost("limiter_queued", st.queued);
    noteApiMost("limiter_oldest_ms", limiter.oldestHeldMs?.() ?? 0);
    return { kind: "fail", why: "limiter", limiter: true };
  };

  // an answer's status, then its body (`headAt`: when its head was read); a 429 or a 503 is counted by its problem type,
  // on the request's page line
  const answered = async (a: ReadAsk, res: ApiResponse, headAt: number): Promise<Read> => {
    if (res.status === 429 || res.status === 503) noteApiProblem(`${res.status} ${problemTypeOf(await jsonOrNull(res))}`);
    const settled = readOfStatus(res, a.etag, Date.now());
    // a 404 or a 410 is the API's word only by its own problem: the body names it, any other body names none
    if (settled?.kind === "gone" && (res.status === 404 || res.status === 410) && saysJson(res)) return { ...settled, problem: problemNameOf(await jsonOrNull(res)) };
    if (settled !== undefined) return settled;
    // read whole before it is parsed (0.12.15: an answer kept whole is measured by its own bytes)
    const text = res.text === undefined ? undefined : await res.text();
    const raw: unknown = text === undefined ? await res.json() : undefined;
    a.mark.bodyRead(performance.now() - headAt);
    const body: unknown = text === undefined ? raw : JSON.parse(text);
    if (body === null || typeof body !== "object" || !("data" in body)) return { kind: "fail", why: "unreadable" };
    const kept = o.trim === undefined ? body : o.trim(a.path, body);
    // an answer kept whole is measured by its own bytes; only a trimmed one is written again to be measured
    const bytes = Buffer.byteLength(kept === body && text !== undefined ? text : JSON.stringify(kept));
    return { kind: "ok", envelope: kept, etag: res.headers.get("etag"), bytes, ...holdHeaders(res) };
  };

  // the call of a read that holds its permit (`release`), begun at `t0`
  const callApi = async (a: ReadAsk, t0: number, release: Release): Promise<Read> => {
    const { stop, mark, tell } = a;
    calls++;
    const headers = apiHeaders(o.env);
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
      const res = await o.fetchImpl(asked, { headers, signal: stop === undefined ? deadline.signal : AbortSignal.any([deadline.signal, stop]) });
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
      if (bodiesOpen < o.bodiesOpenMax) {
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
      if (stopped) return { kind: "fail", why: "given-up" };
      if (deadline.signal.aborted) return { kind: "fail", why: "deadline", unanswered: true };
      return headAt === undefined ? { kind: "fail", why: "unreachable", unanswered: true } : { kind: "fail", why: "unreadable" };
    } finally {
      deadline.clear();
      if (headAt === undefined) mark.called(performance.now() - sentAt);
      if (open) bodiesOpen--;
      else if (headAt !== undefined) mark.heldOver(performance.now() - headAt);
      release(headAt !== undefined);
    }
  };

  return {
    calls: () => calls,
    // a read that cannot start with `LIMITER_MIN_START_MS` left fails at once (counted as the limiter's)
    read: async (a) => {
      const { timeoutMs, mark, tell } = a;
      const t0 = performance.now();
      const waitMs = permitWaitMs(timeoutMs, tell);
      // the page's line (`page_timing`): this read waits, and for how long on a permit
      mark.waits();
      const release = await limiter.acquire(a.lane, waitMs, a.permits, anyOf(a.gone, a.stop));
      mark.queued(performance.now() - t0);
      if (a.stop?.aborted === true) {
        release?.(false);
        return { kind: "fail", why: "given-up" };
      }
      if (release === null) return limiterRefusal(t0, waitMs);
      if (isTooLate(timeoutMs - (performance.now() - t0), tell)) {
        release(false);
        return limiterRefusal(t0, waitMs);
      }
      return callApi(a, t0, release);
    },
  };
}
