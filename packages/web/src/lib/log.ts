/**
 * The site shell's structured log (#741). The shell may import none of our
 * database-holding workspaces (`scripts/check_web_boundary.sh`), so it does not
 * share `@viafrei/ingest`'s pino logger: it writes the same shape — one JSON
 * line on stderr, pino's numeric levels — through `log-mask.ts`, a
 * byte-identical copy of the ingest mask held equal by `test/log-mask-drift.test.ts`.
 *
 * Masked HERE, at the source (data-steward T3/T5): the message is a constant
 * sentence, the `key` a route template or a fragment's path (never its query),
 * `err` reduced to its name, code, message and bounded stack.
 */
import { boundKey, boundMessage, serializeLogError } from "./log-mask.js";
import { isApiProblemKey } from "./api-problems.js";

/** pino's numbers; 30 (info) only for a COUNT line, the legacy redirects' (#892, `legacy-redirects.ts`), and an API cache's boot line (viafrei-web#116) — the collector keeps 40 and up. */
export type LogLevel = 30 | 40 | 50 | 60;
export type LogFields = {
  readonly kind: string;
  readonly key?: string | null;
  readonly status?: number | null;
  readonly ms?: number;
  /** A COUNT line's number (#936: the fragment cache's outcomes over five minutes). */
  readonly count?: number;
  readonly err?: unknown;
  /** viafrei-web#116: an API cache's `stats()` beside the old space it was sized from, bytes. */
  readonly cache?: { readonly entries: number; readonly bytes: number; readonly budgetBytes: number; readonly oldSpaceBytes: number };
  /** The API's refusals a page met, by status and problem type (`lib/api-problems.ts`): only the fixed keys are written. */
  readonly problems?: Readonly<Record<string, number | undefined>>;
  /** An API cache's pinned entries at a refused pin (`ApiCache.pin`): the bytes pinned and their cap, bytes. */
  readonly pin?: { readonly pinnedBytes: number; readonly capBytes: number };
  /** An API cache's eviction line: of its evictions, those its route quota made (`ROUTE_QUOTA_PERCENT`). */
  readonly byQuota?: number;
  /** An API cache's stale shelf at an eviction line (`STALE_SHELF_BYTES`): its copies, bytes and cap, bytes. */
  readonly shelf?: { readonly entries: number; readonly bytes: number; readonly capBytes: number };
  /** A page's `page_timing` line: the ms at least one of its API reads was pending, and the rest of its total. */
  readonly readWaitMs?: number;
  readonly renderMs?: number;
  /** A page's `page_timing` line: the API reads it asked for (fresh copies included). */
  readonly reads?: number;
  /** A page's `page_timing` line (`lib/page-timing.ts`): its API calls, the reads that joined a running call, its stages of dependent reads. */
  readonly calls?: number;
  readonly joined?: number;
  readonly stages?: number;
  /** A page's `page_timing` line: the wait for a permit, the call up to the answer's head, the body's read and the permit held past the head, each summed over the page's reads and its longest, ms. */
  readonly queueMs?: number;
  readonly queueMaxMs?: number;
  readonly callMs?: number;
  readonly callMaxMs?: number;
  readonly bodyMs?: number;
  readonly bodyMaxMs?: number;
  readonly heldOverMs?: number;
  readonly heldOverMaxMs?: number;
  /** A page's `page_timing` line: how often it asked its point's description because its own answer's could not be used. */
  readonly locationAsks?: number;
  /** A place page's `page_timing` line when it ended with the late block instead of its cards: why (`lib/late-reload.ts`). A line without it is a complete page. */
  readonly late?: "late" | "refused" | "failed";
  /** A `page_timing` line of a request that was a browser's reload (its `Cache-Control`): 1; the late block's one reload is such a request, as a reader's own is. */
  readonly reload?: number;
  /** An API cache's minute line (`api_cache_routes`): each path template's answers by outcome and its held entries and bytes. */
  readonly routes?: Readonly<Record<string, Readonly<Record<string, number | undefined>>>>;
  /** The process's heap beside an API cache's line: in use and its limit, bytes. */
  readonly heap?: { readonly usedBytes: number; readonly limitBytes: number };
  /** An eviction line's evicted entries: how long they had been held, ms, on average. */
  readonly heldMs?: number;
  /** An overload refusal's reason (`overload/challenge.ts`): a closed word, never free text. */
  readonly reason?: RefusalReason;
  /** An overload refusal's client class and claimed family (`refusalLabel`), never a User-Agent or an address. */
  readonly agent?: string;
};

/** Why the overload gate refused a page: past its share with an address, or past the one share of every request without one. */
export const REFUSAL_REASONS = ["over_share", "over_share_no_address"] as const;
export type RefusalReason = (typeof REFUSAL_REASONS)[number];
const AGENT_LABEL = /^[a-z]{1,16}(?::[a-z0-9-]{1,32})?$/;

/** The bounded key of a line, null without a key. */
function keyOf(fields: LogFields): string | null {
  return typeof fields.key === "string" ? boundKey(fields.key) : null;
}

/** The line `logLine` would write, without writing it — what the tests read. */
export function formatLogLine(level: LogLevel, fields: LogFields, message: string, now: () => number = Date.now): string {
  const out: Record<string, unknown> = { level, time: now(), kind: fields.kind };
  const key = keyOf(fields);
  if (key !== null) out["key"] = key;
  if (typeof fields.status === "number") out["status"] = fields.status;
  if (typeof fields.ms === "number") out["ms"] = fields.ms;
  if (typeof fields.count === "number") out["count"] = fields.count;
  if (fields.cache !== undefined) out["cache"] = { entries: fields.cache.entries, bytes: fields.cache.bytes, budgetBytes: fields.cache.budgetBytes, oldSpaceBytes: fields.cache.oldSpaceBytes };
  if (fields.pin !== undefined) out["pin"] = { pinnedBytes: fields.pin.pinnedBytes, capBytes: fields.pin.capBytes };
  if (typeof fields.heldMs === "number") out["heldMs"] = fields.heldMs;
  if (typeof fields.byQuota === "number") out["byQuota"] = fields.byQuota;
  if (fields.shelf !== undefined) out["shelf"] = { entries: fields.shelf.entries, bytes: fields.shelf.bytes, capBytes: fields.shelf.capBytes };
  if (typeof fields.readWaitMs === "number") out["readWaitMs"] = fields.readWaitMs;
  if (typeof fields.renderMs === "number") out["renderMs"] = fields.renderMs;
  if (typeof fields.reads === "number") out["reads"] = fields.reads;
  // where a page's read wait went (`lib/page-timing.ts`): numbers alone, each under its own name
  for (const k of ["calls", "joined", "stages", "queueMs", "queueMaxMs", "callMs", "callMaxMs", "bodyMs", "bodyMaxMs", "heldOverMs", "heldOverMaxMs", "locationAsks"] as const) {
    const v = fields[k];
    if (typeof v === "number") out[k] = v;
  }
  if (fields.late === "late" || fields.late === "refused" || fields.late === "failed") out["late"] = fields.late;
  if (fields.reload === 1) out["reload"] = 1;
  if (fields.reason !== undefined && (REFUSAL_REASONS as readonly string[]).includes(fields.reason)) out["reason"] = fields.reason;
  if (typeof fields.agent === "string" && AGENT_LABEL.test(fields.agent)) out["agent"] = fields.agent;
  if (fields.heap !== undefined) out["heap"] = { usedBytes: fields.heap.usedBytes, limitBytes: fields.heap.limitBytes };
  if (fields.routes !== undefined) out["routes"] = fields.routes;
  if (fields.problems !== undefined) {
    const kept = Object.entries(fields.problems).filter((e): e is [string, number] => isApiProblemKey(e[0]) && typeof e[1] === "number");
    if (kept.length > 0) out["problems"] = Object.fromEntries(kept);
  }
  if (fields.err !== undefined) out["err"] = serializeLogError(fields.err);
  out["msg"] = boundMessage(message);
  return `${JSON.stringify(out)}\n`;
}

let sink: (line: string) => void = (line) => { process.stderr.write(line); };

/** One structured line on stderr. Never throws: a log line never fails a page. */
export function logLine(level: LogLevel, fields: LogFields, message: string): void {
  try {
    sink(formatLogLine(level, fields, message));
  } catch { /* a log line never fails a page */ }
}

/** Tests only: where the lines go, and the previous sink back. */
export function setLogSink(next: (line: string) => void): () => void {
  const prev = sink;
  sink = next;
  return () => { sink = prev; };
}

/**
 * A read that did not arrive (#741): the 2026-10-14 incident was seven of these on the place suggestions that nobody
 * could see. Keyed by the PATH alone — the query is where a visitor's typing travels. The slug-keeping exception of
 * 2.6.19 (#1312) kept a long slug of the digest's own fragment routes; the site reads no such route any more, so every
 * key is `boundKey`'s.
 */
export function logFragmentFailure(url: string, status: number | null, reason: string, ms: number): void {
  let key: string | null = null;
  try {
    key = new URL(url).pathname;
  } catch {
    key = null;
  }
  const timeout = reason.startsWith("timeout");
  logLine(40, { kind: timeout ? "fragment_timeout" : "fragment_upstream", key, status, ms }, timeout ? "an API read missed its deadline" : "an API read could not be used");
}
