/** Whether a copy may still be served and how long a new one may be: decisions on ages and headers, the time handed in. */
import type { CacheRule } from "./rule.js";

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
  const seconds = age === null ? "0" : age.trim();
  const hold = /^\d+$/u.test(seconds) ? c.maxAgeMs - Number(seconds) * 1000 : 0;
  return hold > 0 ? hold : null;
}

/** When a copy was stored, and for how long it is fresh from then on. */
type Dated = { readonly storedAt: number; readonly freshMs: number };

/** A kept answer's fresh time: the rule's, or the answer's own max-age when the rule honours it and it is shorter. */
export function freshMsOf(rule: CacheRule, cacheControl: string | null): number {
  const m = rule.honourCacheControl === true ? cacheControlOf(cacheControl).maxAgeMs : undefined;
  return m === undefined ? (rule.bareFreshMs ?? rule.freshMs) : Math.min(rule.freshMs, m);
}

/** How long an answer may be held from now on under its rule, ms; null: it may not be held (`holdByAnswer`). */
export const holdMsOf = (rule: CacheRule, r: { readonly cacheControl: string | null; readonly age: string | null }): number | null => (rule.holdByAnswer === true ? answerHoldMs(r.cacheControl, r.age) : freshMsOf(rule, r.cacheControl));

/** Whether a copy is still inside its fresh time. */
export const isFresh = (e: Dated, now: number): boolean => now - e.storedAt <= e.freshMs;

/**
 * Whether a held copy answers without a call: a fresh one; an ahead refresh (`aheadMs`) asks when the copy has that much
 * or less of its fresh time left.
 */
export const answersFresh = (e: Dated, aheadMs: number | undefined, now: number): boolean => isFresh(e, now) && (aheadMs === undefined || e.freshMs - (now - e.storedAt) > aheadMs);

/**
 * What a held copy may answer as after a read that failed. An ahead refresh that failed leaves a copy still inside its
 * fresh time fresh (a visitor who joined it gets that copy); any other copy is stale up to `maxStaleMs`, then nothing.
 */
export function afterFailure(e: Dated, aheadMs: number | undefined, maxStaleMs: number, now: number): "fresh" | "stale" | "error" {
  if (aheadMs !== undefined && isFresh(e, now)) return "fresh";
  return now - e.storedAt <= maxStaleMs ? "stale" : "error";
}
