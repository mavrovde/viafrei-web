/** How long a read may wait and call, in which lane it waits, and what of its deadline it tells the API. */
import { currentAgentClass, currentRequestSignal, type AgentClass } from "../../lib/agent-class.js";
import { SETTINGS } from "../../lib/settings.js";
import type { ApiLane } from "./limiter-queue.js";
import type { TellDeadline } from "./types.js";

/**
 * A read with less than this left of its deadline is not started: it fails at once. 200 ms is the site key's measured
 * answer time once admission is out of the way: storage took 89 ms at the median and 184 ms at p90 on the API's
 * request log of the 2026-12-07 charging switch (29 109 answers of 200; `durationMs` less `admissionWaitMs`), so a
 * read started with this left answers in time about nine times in ten, and a permit is not spent on one that cannot.
 */
export const LIMITER_MIN_START_MS = SETTINGS.limiterMinStartMs;
/** A grant delayed past the queued wait (a stalled event loop) with this or less left is refused unstarted. */
export const LIMITER_LATE_START_MS = SETTINGS.limiterLateStartMs;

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
export function givenUpBy(timeoutMs: number, callMs: number): AbortSignal | undefined {
  return currentAgentClass() === "search" || timeoutMs > callMs ? currentRequestSignal() : undefined;
}

/** Either signal, or both as one; none when neither is given. */
export function anyOf(a: AbortSignal | undefined, b: AbortSignal | undefined): AbortSignal | undefined {
  if (a === undefined) return b;
  return b === undefined ? a : AbortSignal.any([a, b]);
}

/** The least a call that tells its deadline needs: the least the API takes, and the answer's way back. */
export const toldLeastMs = (tell: TellDeadline): number => tell.minMs + tell.returnMs;

/** How long a read of `timeoutMs` in all may wait for its permit, so that its call still has the least it needs. */
export const permitWaitMs = (timeoutMs: number, tell: TellDeadline | undefined): number => timeoutMs - (tell === undefined ? LIMITER_MIN_START_MS : toldLeastMs(tell));

/** Whether a granted read has too little left to answer (a grant delayed past its wait by a stalled loop): not started. */
export const isTooLate = (leftMs: number, tell: TellDeadline | undefined): boolean => leftMs <= (tell === undefined ? LIMITER_LATE_START_MS : toldLeastMs(tell) - 1);

/** `url` with the time the API has for it: what is left of the call less the way back, inside the parameter's bounds. */
export function withTold(url: string, tell: TellDeadline, leftMs: number): string {
  const u = new URL(url);
  u.searchParams.set(tell.param, String(Math.min(tell.maxMs, Math.max(tell.minMs, Math.floor(leftMs - tell.returnMs)))));
  return u.toString();
}
