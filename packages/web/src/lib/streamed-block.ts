/**
 * A block the page writes after its first byte left (`lib/html-stream.ts`): the status and the head are already sent,
 * so a read that throws can no longer turn the page into an error page. It becomes the block's own degraded markup
 * instead, and the document goes on to its end, whole; the failure is logged at error level with the block's key and
 * the error, never swallowed, and counted against the request (`BLOCK_FAILED`): the middleware never holds that render
 * for a crawler, and a failure counted before the first byte left gives a crawler main's 503. A read that answers is
 * the block as before.
 */
import { BLOCK_FAILED, noteApiProblem } from "./api-problems.js";
import { logLine } from "./log.js";

export type StreamedBlock<T> = { readonly ok: true; readonly value: T } | { readonly ok: false };

export async function streamedBlock<T>(key: string, read: () => Promise<T>): Promise<StreamedBlock<T>> {
  try {
    return { ok: true, value: await read() };
  } catch (err) {
    noteApiProblem(BLOCK_FAILED);
    logLine(50, { kind: "block_failed", key, err }, "a block written after the page's first byte failed: its degraded markup stands in its place");
    return { ok: false };
  }
}
