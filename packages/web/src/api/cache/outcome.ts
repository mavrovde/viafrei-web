/** What one API call came to: its outcome by the answer's status, and what a definitive refusal answers its caller. */
import type { ApiEnvelope, ApiResponse } from "../client.js";
import type { ReadFailure } from "../../lib/failed-reads.js";
import type { CachedAnswer } from "./types.js";

export type Read =
  | { readonly kind: "ok"; readonly envelope: ApiEnvelope<unknown>; readonly etag: string | null; readonly bytes: number; readonly cacheControl: string | null; readonly age: string | null }
  | { readonly kind: "not-modified"; readonly cacheControl: string | null; readonly age: string | null }
  | { readonly kind: "fail"; /** `given-up`: its callers no longer want it, which is no failure */ readonly why: ReadFailure | "given-up"; readonly refused?: true; readonly retryAfterMs?: number; /** the site's own limiter refused it (no API call) */ readonly limiter?: true; /** the call was made and no answer came: its deadline passed, or the connection failed */ readonly unanswered?: true }
  | { readonly kind: "gone"; readonly status: number; /** the problem a JSON 404 or 410 names (`problemNameOf`) */ readonly problem?: string | null };
export type ReadOf<K extends Read["kind"]> = Extract<Read, { readonly kind: K }>;

/**
 * What a definitive 4xx answers its caller. The API's word on an address is its own JSON problem: a 410 of type `gone`,
 * a 404 of type `not-found` (`said`). A 410 with any other body (an HTML error page) says nothing about the address: an
 * error, never the gone page. A 404 with any other body stays `not-found` as it always was, without `said`, so no held
 * page is dropped for it. An API of before the 410 answers a closed station or site with its 404 `not-found`: the
 * 404 page, as before, and its held page is dropped all the same, so this site works in front of either.
 */
export function answerOfGone(r: ReadOf<"gone">): Extract<CachedAnswer<never>, { readonly state: "not-found" | "error" }> {
  if (r.status === 410 && r.problem === "gone") return { state: "not-found", said: true, gone: true };
  if (r.status === 404) return r.problem === "not-found" ? { state: "not-found", said: true } : { state: "not-found" };
  return { state: "error", why: `status ${r.status}` };
}

/** A 4xx that settles the answer: every one but 408 (timeout) and 429 (rate limit), which are passing. */
export function isDefinitive4xx(status: number): boolean {
  return status >= 400 && status <= 499 && status !== 408 && status !== 429;
}

/** A `Retry-After` header as milliseconds (delay-seconds or an HTTP date), or undefined without a readable one. */
export function retryAfterMsOf(v: string | null, nowMs: number = Date.now()): number | undefined {
  if (v === null || v.trim() === "") return undefined;
  const t = v.trim();
  if (/^\d+$/u.test(t)) return Number(t) * 1000;
  const at = Date.parse(t);
  return Number.isNaN(at) ? undefined : Math.max(0, at - nowMs);
}

/** The headers a kept answer's hold is read from. */
export const holdHeaders = (res: ApiResponse): { readonly cacheControl: string | null; readonly age: string | null } => ({ cacheControl: res.headers.get("cache-control"), age: res.headers.get("age") });
/** Whether an answer says its body is JSON. */
export const saysJson = (res: ApiResponse): boolean => (res.headers.get("content-type") ?? "").includes("json");

/** What a status alone answers at the time `nowMs`, whatever the body: a 304, a settled 4xx, a refusal, no JSON; undefined for a body to read. */
export function readOfStatus(res: ApiResponse, etag: string | null, nowMs: number): Read | undefined {
  if (res.status === 304) return etag === null ? { kind: "fail", why: "status 304" } : { kind: "not-modified", ...holdHeaders(res) };
  if (isDefinitive4xx(res.status)) return { kind: "gone", status: res.status };
  if (res.status === 429) {
    const retryAfterMs = retryAfterMsOf(res.headers.get("retry-after"), nowMs);
    return retryAfterMs === undefined ? { kind: "fail", why: "status 429", refused: true } : { kind: "fail", why: "status 429", refused: true, retryAfterMs };
  }
  if (res.status < 200 || res.status > 299) return { kind: "fail", why: `status ${res.status}` };
  return saysJson(res) ? undefined : { kind: "fail", why: "unreadable" };
}
