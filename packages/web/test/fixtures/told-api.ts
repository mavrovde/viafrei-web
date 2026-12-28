/**
 * An API and a limiter for the tests of one read: the API answers call by call as the test says; the limiter lets every
 * read start, after a wait of the test's, and names what each asked.
 */
import type { ApiLimiter } from "../../src/api/cache/limiter.js";
import type { ApiLane } from "../../src/api/cache/limiter-queue.js";
import type { TellDeadline } from "../../src/api/cache/types.js";
import type { ApiResponse } from "../../src/api/client.js";

export type Said = { readonly status?: number; readonly headers?: Readonly<Record<string, string>>; readonly body?: unknown; readonly noText?: true };
export const say = ({ status = 200, headers = {}, body = { data: "x" }, noText }: Said = {}): ApiResponse => {
  const all: Readonly<Record<string, string>> = { "content-type": "application/json", ...headers };
  return { status, headers: { get: (n) => all[n] ?? null }, json: () => Promise.resolve(body), ...(noText ? {} : { text: () => Promise.resolve(JSON.stringify(body)) }) };
};
export type Call = { readonly url: string; readonly headers: Readonly<Record<string, string>>; readonly signal: AbortSignal; readonly at: number; readonly answer: (s?: Said) => void; readonly fail: () => void };
/** An API whose answers the test gives, call by call; a call ends with its signal, as fetch's does. */
export function api() {
  const calls: Call[] = [];
  const fetchImpl = (url: string, init: { readonly headers: Record<string, string>; readonly signal: AbortSignal }): Promise<ApiResponse> =>
    new Promise((resolve, reject) => {
      init.signal.addEventListener("abort", () => reject(new Error("aborted")));
      calls.push({ url, headers: init.headers, signal: init.signal, at: Date.now(), answer: (s) => resolve(say(s)), fail: () => reject(new Error("refused")) });
    });
  return { calls, fetchImpl };
}
/** A limiter that lets every read start after `waits`, and names what each asked and whether the API answered it (`answers`). */
export function open(waits = 0) {
  const asked: { lane: ApiLane; waitMs: number; permits: number | undefined }[] = [];
  const answers: (boolean | undefined)[] = [];
  let held = 0;
  const limiter: ApiLimiter = {
    acquire: async (lane, waitMs, permits) => {
      asked.push({ lane, waitMs, permits });
      if (waits > 0) await new Promise((r) => setTimeout(r, waits));
      held++;
      let done = false;
      return (answered) => {
        if (!done) answers.push(answered);
        if (!done) held--;
        done = true;
      };
    },
    stats: () => ({ max: 4, inFlight: held, background: 0, queued: 0 }),
  };
  return { limiter, asked, answers, held: () => held };
}
/** A read that tells its deadline; an answer whose data is "cut" lacks a part for it. */
export const TELL: TellDeadline = { param: "time_budget_ms", minMs: 300, maxMs: 1500, returnMs: 100, cut: (e) => e.data === "cut" };
