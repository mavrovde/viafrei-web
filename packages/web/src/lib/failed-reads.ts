/**
 * Every API read that did not answer its caller, in the log: its operation and why, never its address (a visitor's
 * typing and point travel in the query). No reader logs one itself: the site's cache notes each read it answers with an
 * error (`api/cache/create.ts`), and what drops a read by a time of its own does so through `readWithin`.
 *
 * A request's failures stand on its one line (`page_degraded`, `route_5xx`, `page_loading`, `ssr_exception`), counted by
 * operation and reason, as its refusals do (`lib/api-problems.ts`), so a burst is one line per page. One outside a request,
 * or after its line was written, is a line of its own (`api_read_failed`). A render with one lacks a part, so it never
 * takes the place of a whole copy held for a verified crawler (`lib/page-held.ts`).
 */
import { apiRequestNow } from "./api-problems.js";
import { withDeadline } from "./read-deadline.js";
import { logLine } from "./log.js";

/**
 * Why: `deadline`, the call's own time passed; `late`, the page went on without waiting for it; `unreachable`, the
 * connection failed; `limiter`, the site's own limiter did not start it; `unreadable`, an answer of another shape;
 * `threw`, our own code failed; else the status the API gave.
 */
export type ReadFailure = "deadline" | "late" | "unreachable" | "limiter" | "unreadable" | "threw" | `status ${number}`;
/** Failed reads by operation and reason. */
export type FailedReads = Readonly<Record<string, Readonly<Record<string, number>>>>;

type Noted = { readonly reads: Record<string, Record<string, number>>; written: boolean };
const noted = new WeakMap<object, Noted>();

function notedOf(request: object): Noted {
  const own = noted.get(request) ?? { reads: {}, written: false };
  noted.set(request, own);
  return own;
}

/** Notes one read of `operation` (a path of the contract, or a name in the code: never an address). */
export function noteFailedRead(operation: string, reason: ReadFailure): void {
  const request = apiRequestNow();
  const own = request === undefined ? undefined : notedOf(request);
  if (own === undefined || own.written) {
    logLine(40, { kind: "api_read_failed", key: operation, failed: { [operation]: { [reason]: 1 } } }, "an API read outside a page's line did not answer");
    return;
  }
  const of = (own.reads[operation] ??= {});
  of[reason] = (of[reason] ?? 0) + 1;
}

/** The reads that failed a request so far; undefined for none. */
export function failedReadsOf(request: object): FailedReads | undefined {
  const own = noted.get(request);
  return own === undefined || Object.keys(own.reads).length === 0 ? undefined : own.reads;
}

/** The same for the request's line: a read that fails after it is a line of its own. */
export function failedReadsWritten(request: object): FailedReads | undefined {
  notedOf(request).written = true;
  return failedReadsOf(request);
}

/** Thrown for a read that gave no answer and is noted already: whoever leaves its part out logs nothing more. */
export class NoAnswer extends Error {
  constructor() {
    super("no answer");
  }
}

/** `p`, or null where it threw: the fault of a reader costs its part alone, and is logged with its error. */
export async function readOrNull<T>(operation: string, p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch (err) {
    if (err instanceof NoAnswer) return null;
    noteFailedRead(operation, "threw");
    logLine(50, { kind: "api_reader_threw", key: operation, err }, "the reader of an API answer threw: its part is left out");
    return null;
  }
}

const LATE = Symbol("late");
/** The same, or null once `ms` passed, noted: what comes too late is left out, never unsaid. */
export async function readWithin<T>(operation: string, p: Promise<T>, ms: number): Promise<T | null> {
  const r = await withDeadline<T | null, typeof LATE>(readOrNull(operation, p), ms, LATE);
  if (r !== LATE) return r;
  noteFailedRead(operation, "late");
  return null;
}
