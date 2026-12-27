/** When a read that failed is asked again inside its caller's deadline: an essential one refused, a verified crawler's own one unanswered. */
import type { ApiGetPath } from "../client.js";
import { currentAgentClass } from "../../lib/agent-class.js";
import { logLine } from "../../lib/log.js";
import { SETTINGS } from "../../lib/settings.js";
import { LIMITER_MIN_START_MS } from "./deadlines.js";
import type { ApiLimiter } from "./limiter.js";
import type { Read, ReadOf } from "./outcome.js";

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

/**
 * The pause before an essential read's attempt `n` after the API refused it, ms, with `leftMs` of the caller's deadline
 * left; null: it is not asked again. The pause is at least the refusal's Retry-After. No attempt when what is left is
 * less than the pause and `ESSENTIAL_MIN_ATTEMPT_MS`, and none when the Retry-After alone is longer than what is left:
 * the read fails at once rather than wait to fail.
 */
export function essentialPauseMs(n: number, r: Pick<ReadOf<"fail">, "retryAfterMs">, leftMs: number): number | null {
  if (n > ESSENTIAL_RETRIES) return null;
  if (r.retryAfterMs !== undefined && r.retryAfterMs > leftMs) return null;
  const pause = Math.max(ESSENTIAL_RETRY_PAUSE_MS * n, r.retryAfterMs ?? 0);
  return leftMs < pause + ESSENTIAL_MIN_ATTEMPT_MS ? null : pause;
}

/**
 * Whether a verified crawler's read of its page's own may be asked again with `leftMs` of its budget left. Never under
 * load: with every permit held and a read queued, another call would go ahead of people's reads (the first lane) while
 * the API is slow for everyone; the read then stays failed, as before this guard.
 */
export const mayAskAgain = (leftMs: number, st: { readonly max: number; readonly inFlight: number; readonly queued: number }): boolean => leftMs > LIMITER_MIN_START_MS && !(st.inFlight >= st.max && st.queued > 0);

type CrawlersRead = {
  readonly path: ApiGetPath;
  /** The read is the page's own: first or essential. */
  readonly own: boolean;
  /** When it began, its whole deadline, and its one call's. */
  readonly started: number;
  readonly timeoutMs: number;
  readonly callMs: number;
  readonly stop: AbortSignal | undefined;
  /** Asks once more, given what is left. */
  readonly ask: (leftMs: number) => Promise<Read>;
};

/**
 * A verified crawler's read of its page's own that got no answer from the API, with its budget left (`timeoutMs` past
 * the call's `callMs`, `crawlerWaitMs`): asked again, up to `CRAWLER_READ_RETRIES` times. Prod 2026-12-22: the one call
 * of an exit page's own read ended at the cache's ceiling with about six of the crawler's eight seconds left, the page
 * had no conditions and the crawler got a 503 (`verified_refused`), while the API's own log shows such reads answered in
 * under a second. Each ask is one line at warn (`crawler_read_again`, keyed by the API path's template), so the missed
 * call stays counted when the page answers. An answer the API gave (a refusal among them) and a read the site's limiter
 * refused are not asked again here.
 * A GUARD, not the cure: why the site saw no answer in two seconds is being measured (the per-read queue and call times
 * of the page's timing line); revisit this once that is known.
 */
export async function crawlerAgain(first: Read, a: CrawlersRead, limiter: ApiLimiter, now: () => number): Promise<Read> {
  let r = first;
  if (!a.own || a.timeoutMs <= a.callMs || currentAgentClass() !== "search") return r;
  for (let n = 1; n <= CRAWLER_READ_RETRIES && r.kind === "fail" && r.unanswered === true && a.stop?.aborted !== true; n++) {
    const spent = now() - a.started;
    if (!mayAskAgain(a.timeoutMs - spent, limiter.stats())) break;
    logLine(40, { kind: "crawler_read_again", key: a.path, ms: Math.round(spent), count: n }, "a verified crawler's own read got no answer from the API (its call's deadline passed, or the connection failed): asked again inside the crawler's budget");
    r = await a.ask(a.timeoutMs - spent);
  }
  return r;
}
